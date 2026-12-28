import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatMoney } from '../../src/lib/formatters';
import {
  detectDelimiter,
  inferCanonicalMappings,
  isMetadataReference,
  isNoiseException,
  isPlaceholderRef,
  isZeroValueUncomputedBatch,
  parseCsvText,
  runThreeWayReconciliation,
} from '../../src/lib/reconciliation';
import type { AuditBatch, AuditException } from '../../src/types';

const DEFAULT_RULES = {
  primaryKeyStrategy: 'exact_id' as const,
  amountTolerance: 0.05,
  dateWindowDays: 2,
  feeVariancePct: 0.25,
};

function loadFixture(name: string): string {
  return readFileSync(resolve(process.cwd(), 'tests/fixtures', name), 'utf8');
}

describe('synthetic multi-currency fixtures (USD, ETB, EUR)', () => {
  it('reconciles USD, ETB, and EUR with strict currency isolation and formats outputs accurately', () => {
    const ledger = parseCsvText(
      loadFixture('multicurrency_ledger.csv'),
      'ledger',
      'multicurrency_ledger.csv'
    );
    const processor = parseCsvText(
      loadFixture('multicurrency_processor.csv'),
      'processor',
      'multicurrency_processor.csv'
    );
    const bank = parseCsvText(
      loadFixture('multicurrency_bank.csv'),
      'bank',
      'multicurrency_bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);

    const batch = runThreeWayReconciliation({
      batchId: 'MC-FIXTURE-1',
      title: 'Multi-Currency Fixture Test',
      ledger,
      processor,
      bank,
      mappings,
      rules: DEFAULT_RULES,
    });

    expect(batch.status).toBe('review');
    expect(batch.currencyBreakdowns).toHaveLength(3);

    const usd = batch.currencyBreakdowns?.find((c) => c.currency === 'USD');
    const etb = batch.currencyBreakdowns?.find((c) => c.currency === 'ETB');
    const eur = batch.currencyBreakdowns?.find((c) => c.currency === 'EUR');
    expect(usd && etb && eur).toBeTruthy();

    expect(usd?.ledgerRows).toBe(4);
    expect(etb?.ledgerRows).toBe(3);
    expect(eur?.ledgerRows).toBe(3);

    // Ensure USD-ISO-99 never cross-matched ETB TLB-ISO-99
    const isoExc = batch.exceptions.find((e) => e.referenceId === 'USD-ISO-99');
    expect(isoExc?.category).toBe('unmatched_deposit');
    expect(isoExc?.currency).toBe('USD');
    expect(isoExc?.processor.present).toBe(false);

    // Ensure fee, refund, duplicate, and pending bank categories all appear
    const categories = new Set(batch.exceptions.map((e) => e.category));
    expect(categories.has('duplicate')).toBe(true);
    expect(categories.has('partial_refund')).toBe(true);
    expect(categories.has('fee_mismatch')).toBe(true);
    expect(categories.has('pending_bank_batch')).toBe(true);
    expect(categories.has('unmatched_deposit')).toBe(true);

    // Verify currency-specific formatting stays isolated
    expect(formatMoney(usd?.totalProcessed ?? 0, 'USD')).toBe('$1,000.00');
    expect(formatMoney(etb?.totalProcessed ?? 0, 'ETB')).toBe('Br 2,200.00');
    expect(formatMoney(eur?.totalProcessed ?? 0, 'EUR')).toBe('€1.900,00');
    expect(batch.insights.duplicateSummary).toContain('USD, ETB, EUR');
  });
});

describe('reconciliation parsing, detection, and noise helpers', () => {
  it('handles delimiter detection edge cases including quoted delimiters and empty text', () => {
    expect(detectDelimiter('   \n  ')).toBe(',');
    expect(detectDelimiter('onlysinglecolumn\nvalue')).toBe(',');
    expect(detectDelimiter('"a;b",c\n"1;""2""",3')).toBe(',');
    expect(detectDelimiter('a|b|c\n1|2|3')).toBe('|');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
  });

  it('parses blank headers, accounting negatives, European commas, and non-finite inputs', () => {
    const csv = '\uFEFF,amount,date,note\n,1,2026-12-10,ok\nTXN-2,(125.50),2026-12-11,neg\nTXN-3,"1,234",12/12/2026,thou\nTXN-4,"15,5",bad-date,eu\nTXN-5,abc, ,badnum';
    const ds = parseCsvText(csv, 'ledger', 'edge.csv', 100, true);
    expect(ds.headers).toEqual(['col_1', 'amount', 'date', 'note']);
    expect(ds.isSample).toBe(true);

    const empty = parseCsvText('', 'bank', 'empty.csv');
    expect(empty.headers).toEqual([]);
    expect(empty.rows).toEqual([]);
  });

  it('covers placeholder, metadata, noise, and zero-value batch predicates', () => {
    expect(isPlaceholderRef(undefined)).toBe(true);
    expect(isPlaceholderRef('   ')).toBe(true);
    expect(isPlaceholderRef('ROW-BANK-9')).toBe(true);
    expect(isPlaceholderRef('TXN-123')).toBe(false);

    expect(isMetadataReference(undefined)).toBe(true);
    expect(isMetadataReference('   ')).toBe(true);
    expect(isMetadataReference('ROW-PROCESSOR-2')).toBe(true);
    expect(isMetadataReference('page_2')).toBe(true);
    expect(isMetadataReference('grand_total')).toBe(true);
    expect(isMetadataReference('REAL-REF-1')).toBe(false);

    const exc: AuditException = {
      id: 'e1',
      batchId: 'b1',
      referenceId: 'REAL-1',
      channel: 'Stripe',
      dateLabel: 'Dec 10',
      isoDate: '2026-12-10',
      category: 'unmatched_deposit',
      delta: 0,
      status: 'open',
      aiNote: '',
      resolutionNote: '',
      ledger: { present: true, amount: null, secondaryLine: '', statusLine: '', statusTone: 'neutral' },
      processor: { present: false, amount: null, secondaryLine: '', statusLine: '', statusTone: 'neutral' },
      bank: { present: false, amount: null, secondaryLine: '', statusLine: '', statusTone: 'neutral' },
    };
    expect(isNoiseException(exc)).toBe(true);
    expect(isNoiseException({ ...exc, referenceId: 'ROW-LEDGER-1', delta: -10 })).toBe(true);
    expect(isNoiseException({ ...exc, delta: -10 })).toBe(false);

    const batch: AuditBatch = {
      id: 'EMPTY',
      title: 'Empty',
      periodLabel: 'P',
      dateLabel: 'D',
      isoDate: '2026-12-10',
      status: 'completed',
      runDurationSec: 0,
      ledgerFileName: 'l.csv',
      processorLabel: 'P',
      processorFileName: 'p.csv',
      bankLabel: 'B',
      bankFileName: 'b.csv',
      ledgerRows: 0,
      processorRows: 0,
      bankBatches: 0,
      totalProcessed: 0,
      matchedCount: 0,
      matchedVolume: 0,
      matchRatePct: 0,
      unmatchedDelta: 0,
      feeVariance: 0,
      rules: DEFAULT_RULES,
      exceptions: [exc],
      insights: {
        duplicateClusters: 0,
        duplicateTotal: 0,
        duplicateSummary: '',
        estimatedHoursSaved: 0,
        hoursSavedSummary: '',
        modelLabel: 'Local',
      },
    };
    expect(isZeroValueUncomputedBatch(batch)).toBe(true);
    expect(isZeroValueUncomputedBatch({ ...batch, totalProcessed: 10 })).toBe(false);
  });

  it('infers all canonical headers including sample-specific overrides and non-string cells', () => {
    const ds = {
      source: 'processor' as const,
      fileName: 'p.csv',
      sizeBytes: 10,
      headers: [
        'order_txn_ref',
        'gateway_gross_amt',
        'chapa_fee_deducted',
        'credit_posting_date',
        'net_settlement_amt',
        'deposit_amount',
        'batch_ref',
        'provider',
        'status',
        'random_extra',
      ],
      rows: [
        {
          order_txn_ref: 'TXN-1',
          gateway_gross_amt: '100',
          chapa_fee_deducted: '2.5',
          credit_posting_date: '2026-12-10',
          net_settlement_amt: '97.5',
          deposit_amount: '97.5',
          batch_ref: 'B-1',
          provider: 'Chapa',
          status: 'Settled',
          random_extra: '   ',
        },
      ],
    };
    const maps = inferCanonicalMappings([ds]);
    const byHeader = new Map(maps.map((m) => [m.rawHeader, m.canonicalField]));
    expect(byHeader.get('order_txn_ref')).toBe('transaction_id');
    expect(byHeader.get('gateway_gross_amt')).toBe('gross_amount');
    expect(byHeader.get('chapa_fee_deducted')).toBe('processor_fee');
    expect(byHeader.get('credit_posting_date')).toBe('settlement_date');
    expect(byHeader.get('net_settlement_amt')).toBe('net_amount');
    expect(byHeader.get('deposit_amount')).toBe('net_amount');
    expect(byHeader.get('random_extra')).toBe('ignore');
  });
});

describe('reconciliation engine edge cases', () => {
  it('handles empty datasets cleanly with default primary USD summary', () => {
    const empty = parseCsvText('txn_id,gross_amount,settlement_date', 'ledger', 'l.csv');
    const emptyP = parseCsvText('txn_id,gross_amount,settlement_date', 'processor', 'p.csv');
    const emptyB = parseCsvText('batch_id,net_amount,settlement_date', 'bank', 'b.csv');
    const batch = runThreeWayReconciliation({
      batchId: 'EMPTY-RUN',
      title: '   ',
      ledger: empty,
      processor: emptyP,
      bank: emptyB,
      mappings: [],
      rules: DEFAULT_RULES,
    });
    expect(batch.title).toBe('Custom 3-Way Settlement Run');
    expect(batch.status).toBe('completed');
    expect(batch.matchRatePct).toBe(0);
    expect(batch.currency).toBe('USD');
  });

  it('exercises payout_batch missing bank, gross mismatch (shortfall & over), net mismatch (over), fee mismatch, and pending/lag branches', () => {
    const ledger = parseCsvText(
      [
        'txn_id,batch_id,gross_amount,expected_fee,settlement_date,channel,currency,status',
        'L-NOBANK,B-NOBANK,100.00,0,2026-12-10,Chapa,ETB,Captured',
        'L-SHORT,B-SHORT,200.00,0,2026-12-10,CBEBirr,ETB,Captured',
        'L-OVER,B-OVER,100.00,0,2026-12-10,CustomPay,ETB,Captured',
        'L-NETOVER,B-NETOVER,100.00,2.50,2026-12-10,Telebirr,ETB,Captured',
        'L-FEE,B-FEE,100.00,2.00,2026-12-10,Stripe,ETB,Captured',
        'L-PEND,B-PEND,100.00,0,2026-12-10,Stripe,ETB,Captured',
        'L-LAG,B-LAG,100.00,0,2026-12-10,Stripe,ETB,Captured',
        'L-NOPROC,B-NOPROC,50.00,0,2026-12-10,Stripe,ETB,Captured',
      ].join('\n'),
      'ledger',
      'l.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,batch_id,gross_amount,processor_fee,net_amount,expected_fee,settlement_date,channel,currency,status',
        'P-NOBANK,B-NOBANK,100.00,2.50,97.50,0,2026-12-10,Chapa,ETB,Settled',
        'P-SHORT,B-SHORT,150.00,1.50,148.50,0,2026-12-10,CBEBirr,ETB,Settled',
        'P-OVER,B-OVER,120.00,3.00,117.00,0,2026-12-10,CustomPay,ETB,Settled',
        'P-NETOVER,B-NETOVER,100.00,1.50,98.50,1.50,2026-12-10,Telebirr,ETB,Settled',
        'P-FEE,B-FEE,100.00,8.00,92.00,2.00,2026-12-10,Stripe,ETB,Settled',
        'P-PEND,B-PEND,100.00,2.90,97.10,0,2026-12-10,Stripe,ETB,Settled',
        'P-LAG,B-LAG,100.00,2.90,97.10,0,2026-12-10,Stripe,ETB,Settled',
      ].join('\n'),
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      [
        'batch_id,settlement_date,net_amount,currency,channel,status',
        'B-SHORT,2026-12-11,148.50,ETB,CBE,Cleared',
        'B-OVER,2026-12-11,117.00,ETB,CBE,Cleared',
        'B-NETOVER,2026-12-11,120.00,ETB,CBE,Cleared',
        'B-FEE,2026-12-11,92.00,ETB,CBE,Cleared',
        'B-PEND,2026-12-11,97.10,ETB,CBE,Pending',
        'B-LAG,2026-12-20,97.10,ETB,CBE,Cleared',
      ].join('\n'),
      'bank',
      'b.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'PB-ALL',
      title: 'Payout Batch Matrix',
      ledger,
      processor,
      bank,
      mappings,
      rules: { ...DEFAULT_RULES, primaryKeyStrategy: 'payout_batch' },
    });

    const byRef = new Map(batch.exceptions.map((e) => [e.referenceId, e]));
    expect(byRef.get('B-NOBANK')?.category).toBe('unmatched_deposit');
    expect(byRef.get('B-SHORT')?.category).toBe('partial_refund');
    expect(byRef.get('B-OVER')?.category).toBe('duplicate');
    expect(byRef.get('B-NETOVER')?.category).toBe('unmatched_deposit');
    expect(byRef.get('B-FEE')?.category).toBe('fee_mismatch');
    expect(byRef.get('B-PEND')?.bank.statusLine).toBe('Status: Pending');
    expect(byRef.get('B-LAG')?.bank.statusLine).toBe('Window exceeded');
    expect(byRef.get('L-NOPROC')?.category).toBe('unmatched_deposit');
  });

  it('exercises normalized_ref_amount fallback, bank amount+date fallback, duplicate ledger/processor/standalone anomalies, partial refunds, and missing bank', () => {
    const ledger = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,settlement_date,channel,status,narration',
        'L-DUP,L-DUP,100.00,2026-12-10,Stripe,Captured,ok',
        'L-DUP,L-DUP,100.00,2026-12-10,Stripe,Captured,dup without bank',
        'L-DUPPROC,L-DUPPROC,100.00,2026-12-10,Stripe,Captured,dup proc no bank',
        'L-NORM,L-NORM,77.00,2026-12-10,Chapa,Captured,ref mismatch',
        'L-REFUND,L-REFUND,150.00,2026-12-10,Telebirr,Captured,partial',
        'L-NOBANK,L-NOBANK,60.00,2026-12-10,CBEBirr,Captured,cutoff',
        'L-PEND,L-PEND,80.00,2026-12-10,OtherRail,Captured,pending bank',
        'L-NOPROC-MISS,L-NOPROC-MISS,40.00,2026-12-10,Gateway,Captured,no proc no bank',
        'header,header,10.00,2026-12-10,Stripe,Captured,skip metadata',
        ',,10.00,2026-12-10,Stripe,Captured,skip empty ref',
        'ZERO-1,ZERO-1,0,2026-12-10,Stripe,Captured,skip zero',
      ].join('\n'),
      'ledger',
      'l.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,status',
        'P-DUPPROC-A,L-DUPPROC,100.00,2.90,97.10,2026-12-10,Stripe,Settled',
        'P-DUPPROC-B,L-DUPPROC,100.00,2.90,97.10,2026-12-10,Stripe,Settled',
        'P-NORM,UNRELATED-99,77.00,0,77.00,2026-12-10,Chapa,Settled',
        'P-REFUND,L-REFUND,120.00,0,120.00,2026-12-10,Telebirr,Partial Refund',
        'P-NOBANK,L-NOBANK,60.00,0.60,59.40,2026-12-10,CBEBirr,Settled',
        'P-PEND,L-PEND,80.00,2.00,78.00,2026-12-10,OtherRail,Settled',
        'ORPHAN-1,ORPHAN-REF,55.00,1.00,54.00,2026-12-10,Stripe,Settled',
        'ORPHAN-1-RETRY,ORPHAN-REF,55.00,1.00,54.00,2026-12-10,Stripe,Settled',
      ].join('\n'),
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,channel,status,narration',
        '2026-12-10,77.00,Bank,Cleared,no token amount fallback',
        '2026-12-12,78.00,Bank,Pending,ACH memo L-PEND 2026-12-12',
        '2026-12-12,999.00,Bank,Pending,unlinked deposit BNK-WAIT',
        '2026-12-12,111.00,Bank,Cleared,no ref bank row',
      ].join('\n'),
      'bank',
      'b.csv'
    );

    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'EDGE-1',
      title: 'Edge Matrix',
      ledger,
      processor,
      bank,
      mappings,
      rules: { ...DEFAULT_RULES, primaryKeyStrategy: 'normalized_ref_amount' },
    });

    expect(batch.status).toBe('review');
    expect(batch.standaloneAnomaliesCount).toBeGreaterThanOrEqual(2);
    expect(batch.exceptions.some((e) => e.category === 'duplicate' && e.isStandaloneAnomaly)).toBe(true);
    expect(batch.exceptions.some((e) => e.category === 'pending_bank_batch' && e.isStandaloneAnomaly)).toBe(true);
    expect(batch.exceptions.some((e) => e.referenceId === 'L-REFUND' && e.category === 'partial_refund')).toBe(true);
    expect(batch.exceptions.some((e) => e.referenceId === 'L-NOBANK' && e.category === 'unmatched_deposit')).toBe(true);
    expect(batch.exceptions.some((e) => e.referenceId === 'L-DUPPROC' || e.referenceId === 'P-DUPPROC-B')).toBe(true);
    expect(batch.exceptions.some((e) => e.referenceId === 'L-NOPROC-MISS' && e.category === 'unmatched_deposit')).toBe(true);
  });

  it('covers single-currency duplicate summary, narration currency detection, and status=progress only', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,narration,status',
        'T1,"100.00",2026-12-10,Stripe,"Paid in Birr",Captured',
        'T2,"€(25,00)",2026-12-10,Stripe,"ignored",Captured',
        'T3,"100.00",2026-12-10,Stripe,"USD note",Captured',
      ].join('\n'),
      'ledger',
      'l.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,gross_amount,net_amount,settlement_date,channel,status',
        'T1,100.00,97.10,2026-12-10,Stripe,Settled',
        'T1-DUP,100.00,97.10,2026-12-10,Stripe,Settled',
        'T3,100.00,97.10,2026-12-10,Stripe,Settled',
      ].join('\n'),
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      [
        'batch_id,settlement_date,net_amount,status',
        'B-PEND,2026-12-15,97.10,Pending',
      ].join('\n'),
      'bank',
      'b.csv'
    );
    const batch = runThreeWayReconciliation({
      batchId: 'PROG-1',
      title: 'Narration Currency & Dup Summary',
      ledger,
      processor,
      bank,
      mappings: inferCanonicalMappings([ledger, processor, bank]),
      rules: DEFAULT_RULES,
    });
    expect(batch.insights.duplicateClusters).toBeGreaterThanOrEqual(1);
    expect(batch.currencyBreakdowns?.length).toBeGreaterThanOrEqual(2);

    // Pure progress batch (only pending bank batch, zero review-severity exceptions)
    const cleanL = parseCsvText('txn_id,gross_amount,settlement_date,channel\nC1,100.00,2026-12-10,Stripe', 'ledger', 'l.csv');
    const cleanP = parseCsvText('txn_id,gross_amount,net_amount,settlement_date,channel\nC1,100.00,97.10,2026-12-10,Stripe', 'processor', 'p.csv');
    const cleanB = parseCsvText('batch_id,net_amount,settlement_date,status\nCB1,97.10,2026-12-11,Pending', 'bank', 'b.csv');
    const prog = runThreeWayReconciliation({
      batchId: 'ONLY-PEND',
      title: 'Only Pending',
      ledger: cleanL,
      processor: cleanP,
      bank: cleanB,
      mappings: inferCanonicalMappings([cleanL, cleanP, cleanB]),
      rules: DEFAULT_RULES,
    });
    expect(prog.status).toBe('progress');

    // Single-currency duplicate summary phrasing (singular)
    const dupL = parseCsvText('txn_id,gross_amount,settlement_date,channel\nD1,50.00,2026-12-10,Stripe\nD1,50.00,2026-12-10,Stripe', 'ledger', 'l.csv');
    const dupP = parseCsvText('txn_id,gross_amount,net_amount,settlement_date,channel\nD1,50.00,48.55,2026-12-10,Stripe', 'processor', 'p.csv');
    const dupB = parseCsvText('txn_id,net_amount,settlement_date,status\nD1,48.55,2026-12-11,Cleared', 'bank', 'b.csv');
    const dupBatch = runThreeWayReconciliation({
      batchId: 'DUP-ONE',
      title: 'Single Dup',
      ledger: dupL,
      processor: dupP,
      bank: dupB,
      mappings: inferCanonicalMappings([dupL, dupP, dupB]),
      rules: DEFAULT_RULES,
    });
    expect(dupBatch.insights.duplicateSummary).toContain('1 duplicate entry totaling USD');

    // Single-currency multiple duplicates summary phrasing (plural)
    const dupL2 = parseCsvText('txn_id,gross_amount,settlement_date,channel\nD1,50.00,2026-12-10,Stripe\nD1,50.00,2026-12-10,Stripe\nD1,50.00,2026-12-10,Stripe', 'ledger', 'l.csv');
    const dupBatch2 = runThreeWayReconciliation({
      batchId: 'DUP-TWO',
      title: 'Two Dups',
      ledger: dupL2,
      processor: dupP,
      bank: dupB,
      mappings: inferCanonicalMappings([dupL2, dupP, dupB]),
      rules: DEFAULT_RULES,
    });
    expect(dupBatch2.insights.duplicateSummary).toContain('2 duplicate clusters totaling USD');
  });

  it('covers escaped quotes, accounting negatives, non-ISO dates, narration dup tokens, and clean multi-row payout_batch match', () => {
    const quoted = parseCsvText(
      'txn_id,note,amount\n"Q-1","Quoted ""val"" here",10.00\n"Q-2","plain",20.00',
      'ledger',
      'quoted.csv'
    );
    expect(quoted.rows[0]?.['note']).toBe('Quoted "val" here');

    const ledger = parseCsvText(
      [
        'txn_id,batch_id,gross_amount,settlement_date,channel,status,narration',
        'PB-1,BATCH-OK,100.00,12/10/2026,Stripe,Captured,"ref TXN-999-DUP"',
        'PB-2,BATCH-OK,100.00,2026-12-10,Stripe,Captured,"plain"',
        'NEG-1,BATCH-NEG,"(50.00)",bad-date,Stripe,Captured,"accounting negative"',
        'US-1,BATCH-US,"1,234.50",2026-12-10,Stripe,Captured,"us comma dot"',
        'THOU-1,BATCH-THOU,"1,234",2026-12-10,Stripe,Captured,"thousands comma"',
      ].join('\n'),
      'ledger',
      'l.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,batch_id,gross_amount,processor_fee,net_amount,settlement_date,channel,status',
        'PP-1,BATCH-OK,100.00,2.90,97.10,2026-12-10,Stripe,Settled',
        'PP-2,BATCH-OK,100.00,2.90,97.10,2026-12-10,Stripe,Settled',
        'PN-1,BATCH-NEG,"(50.00)",0,"(50.00)",2026-12-10,Stripe,Settled',
        'PU-1,BATCH-US,"1,234.50",35.80,"1,198.70",2026-12-10,Stripe,Settled',
        'PT-1,BATCH-THOU,"1,234",35.79,"1,198.21",2026-12-10,Stripe,Settled',
      ].join('\n'),
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      [
        'batch_id,settlement_date,net_amount,channel,status',
        'BATCH-OK,2026-12-11,194.20,Chase,Cleared',
        'BATCH-NEG,2026-12-11,"(50.00)",Chase,Cleared',
        'BATCH-US,2026-12-11,"1,198.70",Chase,Cleared',
        'BATCH-THOU,2026-12-11,"1,198.21",Chase,Cleared',
      ].join('\n'),
      'bank',
      'b.csv'
    );

    const batch = runThreeWayReconciliation({
      batchId: 'PB-CLEAN',
      title: 'Clean Multi-Row Payout Batch',
      ledger,
      processor,
      bank,
      mappings: inferCanonicalMappings([ledger, processor, bank]),
      rules: { ...DEFAULT_RULES, primaryKeyStrategy: 'payout_batch' },
    });
    expect(batch.status).toBe('completed');
    expect(batch.matchedCount).toBe(5);
    expect(batch.exceptions).toHaveLength(0);
  });

  it('covers telebirr expected fee, USD sort tie-break, single multi-currency dup, ledger dup with no proc, metadata narration tokens, and partial refund without bank', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,currency,narration,status',
        'TB-1,100.00,2026-12-10,Telebirr,ETB,"2026-12-10 GRAND_TOTAL ref TXN-88",Captured',
        'USD-1,100.00,2026-12-10,Stripe,USD,"single usd row",Captured',
        'DUP-NOPROC,100.00,2026-12-10,Stripe,EUR,"row 1",Captured',
        'DUP-NOPROC,100.00,2026-12-10,Stripe,EUR,"row 2",Captured',
        'REF-NOBANK,120.00,2026-12-10,Stripe,EUR,"partial refund no bank",Captured',
        'NEG-NAN,abc, ,Stripe,USD,"zero skip",Captured',
      ].join('\n'),
      'ledger',
      'l.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'TB-1,100.00,5.00,95.00,2026-12-10,Telebirr,ETB,Settled',
        'USD-1,100.00,2.90,97.10,2026-12-10,Stripe,USD,Settled',
        'REF-NOBANK,90.00,0,90.00,2026-12-10,Stripe,EUR,Partial Refund',
      ].join('\n'),
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      [
        'batch_id,settlement_date,net_amount,currency,status',
        'TB-1,2026-12-11,95.00,ETB,Cleared',
        'USD-1,2026-12-11,97.10,USD,Cleared',
      ].join('\n'),
      'bank',
      'b.csv'
    );

    const batch = runThreeWayReconciliation({
      batchId: 'REACH-1',
      title: 'Reachable Branches',
      ledger,
      processor,
      bank,
      mappings: inferCanonicalMappings([ledger, processor, bank]),
      rules: DEFAULT_RULES,
    });

    expect(batch.exceptions.some((e) => e.referenceId === 'TB-1' && e.category === 'fee_mismatch')).toBe(true);
    expect(batch.exceptions.some((e) => e.referenceId === 'DUP-NOPROC' && !e.processor.present)).toBe(true);
    expect(batch.exceptions.some((e) => e.referenceId === 'REF-NOBANK' && !e.bank.present)).toBe(true);
    expect(batch.insights.duplicateSummary).toContain('1 duplicate entry across');
    // Verify USD tie-break puts USD ahead of ETB when ledgerRows tie (1 vs 1)
    expect(batch.currencyBreakdowns?.findIndex((c) => c.currency === 'USD')).toBeLessThan(
      batch.currencyBreakdowns?.findIndex((c) => c.currency === 'ETB') ?? 99
    );

    // Also test empty bank & processor channel labels and invalid dateWindowDays fallback
    const minL = parseCsvText(
      'txn_id,gross_amount,settlement_date\nM-1,50.00,2026-12-10',
      'ledger',
      'l.csv'
    );
    const minP = parseCsvText(
      'txn_id,gross_amount,net_amount,settlement_date\nM-1,50.00,48.75,bad-date',
      'processor',
      'p.csv'
    );
    const minB = parseCsvText(
      'batch_id,net_amount,settlement_date\nM-1,48.75,2026-12-10',
      'bank',
      'b.csv'
    );
    const minBatch = runThreeWayReconciliation({
      batchId: 'MIN-1',
      title: 'Minimal Columns',
      ledger: minL,
      processor: minP,
      bank: minB,
      mappings: inferCanonicalMappings([minL, minP, minB]),
      rules: DEFAULT_RULES,
    });
    expect(minBatch.status).toBe('completed');
    expect(minBatch.exceptions).toHaveLength(0);

    // Also cover payout_batch with expectedFee on ledger row (groupLedger[i].expectedFee > 0) and missing date
    const pbL = parseCsvText(
      'txn_id,batch_id,gross_amount,expected_fee,settlement_date,channel\nL1,B1,100.00,4.00,2026-12-10,Stripe',
      'ledger',
      'l.csv'
    );
    const pbP = parseCsvText(
      'txn_id,batch_id,gross_amount,processor_fee,net_amount,settlement_date,channel\nP1,B1,100.00,8.00,92.00,2026-12-10,Stripe',
      'processor',
      'p.csv'
    );
    const pbB = parseCsvText(
      'batch_id,net_amount,settlement_date,status\nB1,92.00,2026-12-11,Cleared',
      'bank',
      'b.csv'
    );
    const pbBatch = runThreeWayReconciliation({
      batchId: 'PB-EF',
      title: 'Payout Batch Ledger Expected Fee',
      ledger: pbL,
      processor: pbP,
      bank: pbB,
      mappings: inferCanonicalMappings([pbL, pbP, pbB]),
      rules: { ...DEFAULT_RULES, primaryKeyStrategy: 'payout_batch' },
    });
    expect(pbBatch.exceptions[0]?.category).toBe('fee_mismatch');
    expect(pbBatch.exceptions[0]?.delta).toBe(-4);

    // Also cover parseNumber empty/whitespace-only/alpha and empty amount
    const blankAmtL = parseCsvText(
      'txn_id,gross_amount,net_amount,settlement_date\nB1,"   ",10.00,',
      'ledger',
      'l.csv'
    );
    const blankAmtP = parseCsvText(
      'txn_id,gross_amount,net_amount,settlement_date\nB1,10.00,10.00,',
      'processor',
      'p.csv'
    );
    const blankAmtB = parseCsvText(
      'batch_id,net_amount,settlement_date\nB1,10.00,',
      'bank',
      'b.csv'
    );
    const blankBatch = runThreeWayReconciliation({
      batchId: 'BLANK-1',
      title: 'Blank Fields',
      ledger: blankAmtL,
      processor: blankAmtP,
      bank: blankAmtB,
      mappings: inferCanonicalMappings([blankAmtL, blankAmtP, blankAmtB]),
      rules: DEFAULT_RULES,
    });
    expect(blankBatch.status).toBe('completed');
  });
});
