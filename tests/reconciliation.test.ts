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
    assert.equal(dataset.rows[0].description, 'Card, "Stripe"');
    assert.equal(dataset.rows[1].amount, '45.00');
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
