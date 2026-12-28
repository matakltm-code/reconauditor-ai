import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  inferCanonicalMappings,
  isMetadataReference,
  isNoiseException,
  isZeroValueUncomputedBatch,
  parseCsvText,
  runThreeWayReconciliation,
} from '../src/lib/reconciliation';
import {
  SAMPLE_BANK_CSV,
  SAMPLE_LEDGER_CSV,
  SAMPLE_PROCESSOR_CSV,
} from '../src/lib/sampleData';
import { generateWizardAutofill } from '../src/lib/geminiClient';

describe('parseCsvText', () => {
  it('parses standard headers, quoted commas, escaped quotes, and ignores blank lines', () => {
    const csv = [
      '\uFEFFtxn_id,description,amount',
      'TXN-1,"Card, ""Stripe""",120.50',
      '',
      'TXN-2,Wallet payout,45.00',
    ].join('\r\n');

    const dataset = parseCsvText(csv, 'ledger', 'test.csv');
    assert.deepEqual(dataset.headers, ['txn_id', 'description', 'amount']);
    assert.equal(dataset.rows.length, 2);
    assert.equal(dataset.rows[0]?.['description'], 'Card, "Stripe"');
    assert.equal(dataset.rows[1]?.['amount'], '45.00');
  });

  it('returns empty structure for blank input', () => {
    const dataset = parseCsvText('   \n\n', 'bank', 'empty.csv');
    assert.deepEqual(dataset.headers, []);
    assert.deepEqual(dataset.rows, []);
  });
});

describe('inferCanonicalMappings', () => {
  it('maps well-known sample headers to expected canonical fields', () => {
    const ledger = parseCsvText(SAMPLE_LEDGER_CSV, 'ledger', 'ledger.csv');
    const processor = parseCsvText(
      SAMPLE_PROCESSOR_CSV,
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(SAMPLE_BANK_CSV, 'bank', 'bank.csv');

    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const byId = new Map(mappings.map((m) => [m.id, m]));

    assert.equal(byId.get('ledger:order_txn_ref')?.canonicalField, 'transaction_id');
    assert.equal(
      byId.get('processor:gateway_gross_amt')?.canonicalField,
      'gross_amount'
    );
    assert.equal(
      byId.get('processor:chapa_fee_deducted')?.canonicalField,
      'processor_fee'
    );
    assert.equal(
      byId.get('bank:credit_posting_date')?.canonicalField,
      'settlement_date'
    );
  });
});

describe('runThreeWayReconciliation', () => {
  it('detects duplicates, fee mismatches, partial refunds, unmatched deposits, and pending batches', () => {
    const ledger = parseCsvText(SAMPLE_LEDGER_CSV, 'ledger', 'ledger.csv');
    const processor = parseCsvText(
      SAMPLE_PROCESSOR_CSV,
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(SAMPLE_BANK_CSV, 'bank', 'bank.csv');
    const mappings = inferCanonicalMappings([ledger, processor, bank]);

    const batch = runThreeWayReconciliation({
      batchId: 'TEST-W51',
      title: 'Unit Test Batch',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    assert.equal(batch.id, 'TEST-W51');
    assert.equal(batch.ledgerRows, 16);
    assert.equal(batch.processorRows, 15);
    assert.equal(batch.bankBatches, 4);
    assert.equal(batch.status, 'review');

    const categories = batch.exceptions.map((e) => e.category);
    assert.ok(categories.includes('duplicate'), 'should detect duplicate row');
    assert.ok(
      categories.includes('unmatched_deposit'),
      'should detect missing bank deposit'
    );
    assert.ok(
      categories.includes('fee_mismatch'),
      'should detect gateway fee overcharge'
    );
    assert.ok(
      categories.includes('partial_refund'),
      'should detect partial refund'
    );
    assert.ok(
      categories.includes('pending_bank_batch'),
      'should detect pending bank batch'
    );
    assert.equal(batch.insights.duplicateClusters, 1);
  });

  it('produces a completed batch with zero exceptions when all 3 legs align', () => {
    const ledger = parseCsvText(
      'txn_id,gross_amount,settlement_date,channel,batch_id,status\nTXN-1,100.00,2026-12-15,Stripe,B-1,Captured',
      'ledger',
      'l.csv'
    );
    const processor = parseCsvText(
      'txn_id,gross_amount,processor_fee,net_amount,settlement_date,channel,batch_id,status\nTXN-1,100.00,2.90,97.10,2026-12-15,Stripe,B-1,Settled',
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      'batch_id,settlement_date,net_amount,channel,status\nB-1,2026-12-16,97.10,Chase,Cleared',
      'bank',
      'b.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);

    const batch = runThreeWayReconciliation({
      batchId: 'CLEAN-1',
      title: 'Clean Match',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    assert.equal(batch.status, 'completed');
    assert.equal(batch.exceptions.length, 0);
    assert.equal(batch.matchRatePct, 100);
    assert.equal(batch.unmatchedDelta, 0);
    assert.equal(batch.feeVariance, 0);
  });

  it('strips repeated header rows, placeholder IDs, and zero-value metadata rows', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,batch_id,status',
        'order_date,0.00,2026-12-15,Ledger,header,Header',
        'ledger_ref,0.00,2026-12-15,Ledger,header,Header',
        'ROW-LEDGER-1,125.00,2026-12-15,Stripe,B-1,Captured',
        'total,0.00,2026-12-15,Ledger,summary,Summary',
        'TXN-REAL-1,100.00,2026-12-15,Stripe,B-1,Captured',
      ].join('\n'),
      'ledger',
      'noisy_ledger.csv'
    );
    const processor = parseCsvText(
      'txn_id,gross_amount,processor_fee,net_amount,settlement_date,channel,batch_id,status\nTXN-REAL-1,100.00,2.90,97.10,2026-12-15,Stripe,B-1,Settled',
      'processor',
      'p.csv'
    );
    const bank = parseCsvText(
      'batch_id,settlement_date,net_amount,channel,status\nB-1,2026-12-16,97.10,Chase,Cleared',
      'bank',
      'b.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'NOISE-FILTER',
      title: 'Metadata Filter Test',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    assert.equal(batch.ledgerRows, 1);
    assert.equal(batch.matchRatePct, 100);
    assert.equal(batch.exceptions.length, 0);
  });
});

describe('metadata and noise hygiene helpers', () => {
  it('flags header tokens and ROW-*-* placeholders as metadata references', () => {
    assert.equal(isMetadataReference('order_date'), true);
    assert.equal(isMetadataReference('ledger_ref'), true);
    assert.equal(isMetadataReference('ROW-LEDGER-42'), true);
    assert.equal(isMetadataReference('total'), true);
    assert.equal(isMetadataReference(''), true);
    assert.equal(isMetadataReference('TXN-88412-CHP'), false);
    assert.equal(isMetadataReference('BCH-4491-CHS'), false);
  });

  it('identifies zero-value metadata exceptions and uncomputed batches', () => {
    const baseExc = {
      id: 'exc-1',
      batchId: 'B1',
      referenceId: 'TXN-100',
      channel: 'Stripe',
      dateLabel: 'Dec 15',
      isoDate: '2026-12-15',
      category: 'unmatched_deposit' as const,
      delta: 0,
      status: 'open' as const,
      aiNote: '',
      resolutionNote: '',
      ledger: { present: true, amount: 0, secondaryLine: '', statusLine: '', statusTone: 'neutral' as const },
      processor: { present: false, amount: 0, secondaryLine: '', statusLine: '', statusTone: 'neutral' as const },
      bank: { present: false, amount: 0, secondaryLine: '', statusLine: '', statusTone: 'neutral' as const },
    };

    assert.equal(isNoiseException(baseExc), true);
    assert.equal(
      isNoiseException({ ...baseExc, referenceId: 'ROW-LEDGER-3', delta: -50 }),
      true
    );
    assert.equal(
      isNoiseException({ ...baseExc, delta: -120, ledger: { ...baseExc.ledger, amount: 120 } }),
      false
    );

    const emptyBatch = {
      id: 'EMPTY',
      title: 'Empty',
      periodLabel: 'Dec 15, 2026',
      dateLabel: 'Dec 15',
      isoDate: '2026-12-15',
      status: 'completed' as const,
      runDurationSec: 0,
      ledgerFileName: 'ledger.csv',
      processorLabel: 'Stripe',
      processorFileName: 'processor.csv',
      bankLabel: 'Chase',
      bankFileName: 'bank.csv',
      ledgerRows: 0,
      processorRows: 0,
      bankBatches: 0,
      totalProcessed: 0,
      matchedCount: 0,
      matchedVolume: 0,
      matchRatePct: 0,
      unmatchedDelta: 0,
      feeVariance: 0,
      rules: {
        primaryKeyStrategy: 'exact_id' as const,
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
      exceptions: [baseExc],
      insights: {
        duplicateClusters: 0,
        duplicateTotal: 0,
        duplicateSummary: '',
        estimatedHoursSaved: 0,
        hoursSavedSummary: '',
        modelLabel: 'Deterministic',
        narrative: '',
      },
    };

    assert.equal(isZeroValueUncomputedBatch(emptyBatch), true);
    assert.equal(
      isZeroValueUncomputedBatch({ ...emptyBatch, totalProcessed: 1250 }),
      false
    );
  });
});

describe('multi-channel 3-way matching fixes', () => {
  it('matches bank narration tokens when batch_id/txn_id are blank and keeps bankBatches > 0', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,currency,status',
        'TXN-1001,250.00,2026-12-10,Stripe,USD,Captured',
        'ETH-3001,1500.00,2026-12-10,Telebirr,ETB,Captured',
        'CHP-4001,800.00,2026-12-10,Chapa,ETB,Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'STR-9001,TXN-1001,250.00,7.25,242.75,2026-12-10,Stripe,USD,Settled',
        'TB-8801,ETH-3001,1500.00,15.00,1485.00,2026-12-10,Telebirr,ETB,Settled',
        'CH-7701,CHP-4001,800.00,20.00,780.00,2026-12-10,Chapa,ETB,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,currency,narration,status',
        '2026-12-11,242.75,USD,"ACH payout for TXN-1001 Stripe settlement",Cleared',
        '2026-12-11,1485.00,ETB,"Telebirr deposit ref ETH-3001",Cleared',
        '2026-12-11,780.00,ETB,"Chapa settlement credit CHP-4001",Cleared',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'NARR-1',
      title: 'Narration & Multi-Currency Test',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.5,
      },
    });

    assert.equal(batch.bankBatches, 3);
    assert.equal(batch.exceptions.length, 0);
    assert.equal(batch.matchedCount, 3);
    assert.equal(batch.matchRatePct, 100);
    assert.ok(batch.currencyBreakdowns && batch.currencyBreakdowns.length === 2);

    const etb = batch.currencyBreakdowns.find((c) => c.currency === 'ETB');
    const usd = batch.currencyBreakdowns.find((c) => c.currency === 'USD');
    assert.ok(etb && usd);
    assert.equal(etb.totalProcessed, 2300);
    assert.equal(usd.totalProcessed, 250);
    // Top-level totals must reflect primary currency (ETB has 2 rows vs USD 1 row) — never USD+ETB = 2550
    assert.equal(batch.currency, 'ETB');
    assert.equal(batch.totalProcessed, 2300);
  });

  it('detects duplicate processor charges sharing ledger_ref (TB-8802 & TB-8802-DUP)', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,currency,status',
        'ETH-3002,500.00,2026-12-12,Telebirr,ETB,Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'TB-8802,ETH-3002,500.00,5.00,495.00,2026-12-12,Telebirr,ETB,Settled',
        'TB-8802-DUP,ETH-3002,500.00,5.00,495.00,2026-12-12,Telebirr,ETB,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,currency,narration,status',
        '2026-12-12,495.00,ETB,"Telebirr deposit ETH-3002",Cleared',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'DUP-PROC-1',
      title: 'Duplicate Processor Test',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    const dup = batch.exceptions.find((e) => e.category === 'duplicate');
    assert.ok(dup, 'should flag duplicate processor charge');
    assert.equal(dup.referenceId, 'TB-8802-DUP');
    assert.equal(dup.currency, 'ETB');
    assert.ok(dup.aiNote.includes('TB-8802'));
    assert.ok(dup.aiNote.includes('TB-8802-DUP'));
    assert.ok(dup.aiNote.includes('495.00'), 'should cite actual bank evidence');
  });

  it('compares explicit expected_fee vs processor_fee and cites bank evidence for missing processor rows', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,expected_fee,settlement_date,channel,currency,status',
        'TXN-FEE-1,200.00,5.80,2026-12-12,Stripe,USD,Captured',
        'TXN-NOPROC-1,300.00,0.00,2026-12-12,Stripe,USD,Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'STR-FEE-1,TXN-FEE-1,200.00,9.80,190.20,2026-12-12,Stripe,USD,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,currency,narration,status',
        '2026-12-13,190.20,USD,"Stripe payout TXN-FEE-1",Cleared',
        '2026-12-13,291.30,USD,"Direct bank wire TXN-NOPROC-1",Cleared',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'FEE-EXP-1',
      title: 'Expected Fee & Evidence Test',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    const feeExc = batch.exceptions.find((e) => e.referenceId === 'TXN-FEE-1');
    assert.ok(feeExc);
    assert.equal(feeExc.category, 'fee_mismatch');
    assert.equal(feeExc.delta, -4.0);
    assert.ok(feeExc.aiNote.includes('5.80'));
    assert.ok(feeExc.aiNote.includes('9.80'));

    const noProcExc = batch.exceptions.find((e) => e.referenceId === 'TXN-NOPROC-1');
    assert.ok(noProcExc);
    assert.equal(noProcExc.bank.present, true);
    assert.ok(
      noProcExc.aiNote.includes('matched in bank') && noProcExc.aiNote.includes('291.30'),
      'AI note should cite real bank deposit instead of claiming it is missing'
    );
    // Fee mismatch rows must NOT be double-counted in matchedCount
    assert.equal(batch.matchedCount, 0);
    assert.equal(batch.matchedCount + batch.exceptions.length, batch.ledgerRows);
    assert.equal(batch.ledgerExceptionsCount, 2);
    assert.equal(batch.standaloneAnomaliesCount, 0);
  });

  it('tracks standalone post-loop anomalies separately from ledgerExceptionsCount', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,currency,status',
        'TXN-OK-1,100.00,2026-12-12,Stripe,USD,Captured',
        'TXN-MISS-1,200.00,2026-12-12,Stripe,USD,Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'STR-OK-1,TXN-OK-1,100.00,2.90,97.10,2026-12-12,Stripe,USD,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,currency,narration,status',
        '2026-12-13,97.10,USD,"Stripe deposit TXN-OK-1",Cleared',
        '2026-12-13,550.00,USD,"Unlinked batch deposit BCH-PEND-99",Pending',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'STANDALONE-1',
      title: 'Standalone Anomaly Split Test',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    assert.equal(batch.ledgerRows, 2);
    assert.equal(batch.matchedCount, 1);
    assert.equal(batch.ledgerExceptionsCount, 1);
    assert.equal(batch.standaloneAnomaliesCount, 1);
    assert.equal(batch.exceptions.length, 2);
    assert.equal(batch.matchedCount + (batch.ledgerExceptionsCount ?? 0), batch.ledgerRows);
    assert.equal(
      batch.exceptions.filter((e) => e.isStandaloneAnomaly).length,
      1
    );
    assert.equal(batch.openExceptionsCount, 2);
    assert.equal(batch.resolvedExceptionsCount, 0);
    assert.equal(batch.effectiveMatchRatePct, batch.matchRatePct);
  });

  it('parses European decimal commas, respects explicit currency precedence, and prevents cross-currency collisions', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,currency,narration,status',
        'EUR-100,"€1.234,56",2026-12-12,Stripe,EUR,"EU checkout",Captured',
        'USD-100,200.00,2026-12-12,Stripe,USD,"Mentioned Birr desk note",Captured',
        'SHARED-REF,100.00,2026-12-12,Stripe,USD,"US order",Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'STR-EU-1,EUR-100,"1.234,56","35,80","1.198,76",2026-12-12,Stripe,EUR,Settled',
        'STR-US-1,USD-100,200.00,5.80,194.20,2026-12-12,Stripe,USD,Settled',
        'TB-ETB-1,SHARED-REF,100.00,1.50,98.50,2026-12-12,Telebirr,ETB,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,currency,narration,status',
        '2026-12-13,"1.198,76",EUR,"Stripe EUR-100",Cleared',
        '2026-12-13,194.20,USD,"Stripe USD-100",Cleared',
        '2026-12-13,98.50,ETB,"Telebirr SHARED-REF",Cleared',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'FX-ISO-1',
      title: 'FX Isolation & EU Number Format',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    const eur = batch.currencyBreakdowns?.find((c) => c.currency === 'EUR');
    const usd = batch.currencyBreakdowns?.find((c) => c.currency === 'USD');
    assert.ok(eur && usd);
    assert.equal(eur.totalProcessed, 1234.56);
    assert.equal(eur.matchedCount, 1);
    assert.equal(usd.ledgerRows, 2);
    // USD-100 matches cleanly (narration word "Birr" does not override explicit USD);
    // SHARED-REF does NOT cross-match ETB processor row.
    assert.equal(usd.matchedCount, 1);
    const crossExc = batch.exceptions.find((e) => e.referenceId === 'SHARED-REF');
    assert.ok(crossExc);
    assert.equal(crossExc.category, 'unmatched_deposit');
    assert.equal(crossExc.processor.present, false);
  });

  it('catches -RETRY and -REV2 duplicate processor suffixes and separates partial refunds from fee variances', () => {
    const ledger = parseCsvText(
      [
        'txn_id,gross_amount,settlement_date,channel,currency,status',
        'ORD-500,100.00,2026-12-12,Stripe,USD,Captured',
        'ORD-600,200.00,2026-12-12,Stripe,USD,Captured',
        'ORD-700,100.00,2026-12-12,Stripe,USD,Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,ledger_ref,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'ORD-500,ORD-500,100.00,2.90,97.10,2026-12-12,Stripe,USD,Settled',
        'ORD-500-RETRY,ORD-500,100.00,2.90,97.10,2026-12-12,Stripe,USD,Settled',
        'ORD-600,ORD-600,200.00,5.80,154.20,2026-12-12,Stripe,USD,Settled',
        'ORD-700,ORD-700,100.00,4.90,95.10,2026-12-12,Stripe,USD,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'settlement_date,net_amount,currency,narration,status',
        '2026-12-13,97.10,USD,"Stripe ORD-500",Cleared',
        '2026-12-13,154.20,USD,"Stripe ORD-600",Cleared',
        '2026-12-13,95.10,USD,"Stripe ORD-700",Cleared',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'DUP-REF-1',
      title: 'Duplicate Suffix & Refund Split',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    const dup = batch.exceptions.find((e) => e.category === 'duplicate');
    const refund = batch.exceptions.find((e) => e.referenceId === 'ORD-600');
    const fee = batch.exceptions.find((e) => e.referenceId === 'ORD-700');
    assert.ok(dup && dup.referenceId === 'ORD-500-RETRY');
    assert.ok(refund && refund.category === 'partial_refund');
    assert.equal(refund.delta, -40);
    assert.ok(fee && fee.category === 'fee_mismatch');
    assert.equal(fee.delta, -2);
  });

  it('aggregates rows by payout_batch + currency and catches batch-level deposit variances', () => {
    const ledger = parseCsvText(
      [
        'txn_id,batch_id,gross_amount,settlement_date,channel,currency,status',
        'TXN-B1,BATCH-10,100.00,2026-12-10,Stripe,USD,Captured',
        'TXN-B2,BATCH-10,200.00,2026-12-10,Stripe,USD,Captured',
        'TXN-B3,BATCH-20,150.00,2026-12-10,Stripe,USD,Captured',
        'TXN-B4,BATCH-20,50.00,2026-12-10,Stripe,USD,Captured',
      ].join('\n'),
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      [
        'txn_id,batch_id,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status',
        'STR-B1,BATCH-10,100.00,2.90,97.10,2026-12-10,Stripe,USD,Settled',
        'STR-B2,BATCH-10,200.00,5.80,194.20,2026-12-10,Stripe,USD,Settled',
        'STR-B3,BATCH-20,150.00,4.35,145.65,2026-12-10,Stripe,USD,Settled',
        'STR-B4,BATCH-20,50.00,1.45,48.55,2026-12-10,Stripe,USD,Settled',
      ].join('\n'),
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      [
        'batch_id,settlement_date,net_amount,currency,channel,status',
        'BATCH-10,2026-12-11,291.30,USD,Chase,Cleared',
        'BATCH-20,2026-12-11,174.20,USD,Chase,Cleared',
      ].join('\n'),
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'BATCH-AGG-1',
      title: 'Payout Batch Aggregation',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'payout_batch',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    // BATCH-10 (2 rows) matches cleanly; BATCH-20 (2 rows) has -$20.00 net shortfall
    assert.equal(batch.ledgerRows, 4);
    assert.equal(batch.matchedCount, 2);
    assert.equal(batch.ledgerExceptionsCount, 2);
    assert.equal(batch.matchedCount + (batch.ledgerExceptionsCount ?? 0), batch.ledgerRows);
    assert.equal(batch.exceptions.length, 1);
    const exc = batch.exceptions[0];
    assert.ok(exc);
    assert.equal(exc.referenceId, 'BATCH-20');
    assert.equal(exc.delta, -20);
  });

  it('gracefully falls back to row-level matching when payout_batch is selected but batch_id is absent', () => {
    const ledger = parseCsvText(
      'txn_id,gross_amount,settlement_date,channel,currency,status\nTXN-NO-BATCH,100.00,2026-12-10,Stripe,USD,Captured',
      'ledger',
      'ledger.csv'
    );
    const processor = parseCsvText(
      'txn_id,gross_amount,processor_fee,net_amount,settlement_date,channel,currency,status\nTXN-NO-BATCH,100.00,2.90,97.10,2026-12-10,Stripe,USD,Settled',
      'processor',
      'processor.csv'
    );
    const bank = parseCsvText(
      'settlement_date,net_amount,currency,narration,status\n2026-12-11,97.10,USD,"Stripe TXN-NO-BATCH",Cleared',
      'bank',
      'bank.csv'
    );
    const mappings = inferCanonicalMappings([ledger, processor, bank]);
    const batch = runThreeWayReconciliation({
      batchId: 'BATCH-FALLBACK-1',
      title: 'Missing Batch ID Fallback',
      ledger,
      processor,
      bank,
      mappings,
      rules: {
        primaryKeyStrategy: 'payout_batch',
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
    });

    assert.equal(batch.status, 'completed');
    assert.equal(batch.matchedCount, 1);
    assert.equal(batch.exceptions.length, 0);
  });
});

describe('generateWizardAutofill', () => {
  const baseCtx = {
    field: 'batchTitle' as const,
    fileNames: {
      ledger: 'ledger.csv',
      processor: 'stripe_chapa.csv',
      bank: 'bank.csv',
    },
    rowCounts: { ledger: 12, processor: 13, bank: 4 },
    channels: ['Stripe', 'Chapa'],
    currencies: ['USD', 'ETB'] as Array<'USD' | 'ETB'>,
    rules: {
      primaryKeyStrategy: 'exact_id' as const,
      amountTolerance: 0.05,
      dateWindowDays: 2,
      feeVariancePct: 0.25,
    },
    existingBatchCount: 2,
  };

  it('requires BYOK key when Demo Mode is off', async () => {
    const res = await generateWizardAutofill({
      ...baseCtx,
      apiKey: '',
      demoMode: false,
    });
    assert.equal(res.ok, false);
    assert.equal(res.requiresByok, true);
  });

  it('returns honest local suggestion when Demo Mode is active', async () => {
    const res = await generateWizardAutofill({
      ...baseCtx,
      apiKey: '',
      demoMode: true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.mode, 'local');
    assert.ok(res.value.includes('Stripe'));
    assert.ok(res.value.includes('USD/ETB'));
    assert.ok(!/gemini/i.test(res.notice));
  });
});

