import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  inferCanonicalMappings,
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
});
