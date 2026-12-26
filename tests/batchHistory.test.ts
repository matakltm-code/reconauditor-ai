import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AuditBatch } from '../src/types.ts';
import {
  compareWithPriorBatch,
  duplicateAuditBatch,
  rerunBatchWithTolerances,
  sortBatchesNewestFirst,
} from '../src/lib/batchHistory.ts';

function makeBatch(overrides: Partial<AuditBatch> = {}): AuditBatch {
  const id = overrides.id ?? 'Q4-2026-W50';
  return {
    id,
    title: 'Weekly Settlement Audit',
    periodLabel: 'Q4 2026',
    dateLabel: 'Dec 15, 2026',
    isoDate: '2026-12-15',
    status: 'review',
    runDurationSec: 0.4,
    ledgerFileName: 'ledger.csv',
    processorLabel: 'Stripe',
    processorFileName: 'stripe.csv',
    bankLabel: 'Chase',
    bankFileName: 'chase.csv',
    ledgerRows: 100,
    processorRows: 100,
    bankBatches: 4,
    totalProcessed: 10000,
    matchedCount: 96,
    matchedVolume: 9600,
    matchRatePct: 96.0,
    unmatchedDelta: 400,
    feeVariance: 5.5,
    currency: 'USD',
    rules: {
      primaryKeyStrategy: 'exact_id',
      amountTolerance: 0.05,
      dateWindowDays: 2,
      feeVariancePct: 0.1,
    },
    insights: {
      duplicateClusters: 0,
      duplicateTotal: 0,
      duplicateSummary: 'None',
      estimatedHoursSaved: 2,
      hoursSavedSummary: 'Saved 2 hrs',
      modelLabel: 'Local',
    },
    exceptions: [
      {
        id: `${id}-exc-1`,
        batchId: id,
        referenceId: 'TXN-100',
        channel: 'Stripe',
        dateLabel: 'Dec 15, 2026',
        isoDate: '2026-12-15',
        category: 'fee_mismatch',
        status: 'open',
        delta: 1.5,
        aiNote: 'Fee variance',
        resolutionNote: '',
        ledger: {
          present: true,
          amount: 1000,
          secondaryLine: 'Gross',
          statusLine: 'Recorded',
          statusTone: 'neutral',
        },
        processor: {
          present: true,
          amount: 998.5,
          secondaryLine: 'Net',
          statusLine: 'Fee mismatch',
          statusTone: 'warning',
        },
        bank: {
          present: true,
          amount: 998.5,
          secondaryLine: 'Deposit',
          statusLine: 'Cleared',
          statusTone: 'success',
        },
      },
      {
        id: `${id}-exc-2`,
        batchId: id,
        referenceId: 'TXN-200',
        channel: 'Stripe',
        dateLabel: 'Dec 15, 2026',
        isoDate: '2026-12-15',
        category: 'duplicate',
        status: 'open',
        delta: 100,
        aiNote: 'Duplicate charge',
        resolutionNote: '',
        ledger: {
          present: true,
          amount: 100,
          secondaryLine: 'Gross',
          statusLine: 'Recorded',
          statusTone: 'neutral',
        },
        processor: {
          present: true,
          amount: 200,
          secondaryLine: 'Net',
          statusLine: 'Duplicate',
          statusTone: 'danger',
        },
        bank: {
          present: true,
          amount: 200,
          secondaryLine: 'Deposit',
          statusLine: 'Cleared',
          statusTone: 'warning',
        },
      },
      {
        id: `${id}-exc-3`,
        batchId: id,
        referenceId: 'TXN-300',
        channel: 'Stripe',
        dateLabel: 'Dec 15, 2026',
        isoDate: '2026-12-15',
        category: 'pending_bank_batch',
        status: 'open',
        delta: 50,
        aiNote: 'Pending bank',
        resolutionNote: '',
        ledger: {
          present: true,
          amount: 50,
          secondaryLine: 'Gross',
          statusLine: 'Recorded',
          statusTone: 'neutral',
        },
        processor: {
          present: true,
          amount: 50,
          secondaryLine: 'Net',
          statusLine: 'Settled',
          statusTone: 'info',
        },
        bank: {
          present: false,
          amount: null,
          secondaryLine: 'Missing',
          statusLine: 'Pending',
          statusTone: 'warning',
        },
      },
    ],
    ...overrides,
  };
}

describe('batchHistory helpers', () => {
  it('sorts batches newest-first and computes deltas against prior run', () => {
    const older = makeBatch({
      id: 'Q4-2026-W49',
      isoDate: '2026-12-08',
      matchRatePct: 92.5,
      unmatchedDelta: 650,
    });
    const newer = makeBatch({
      id: 'Q4-2026-W50',
      isoDate: '2026-12-15',
      matchRatePct: 96.0,
      unmatchedDelta: 400,
      exceptions: older.exceptions.slice(0, 1),
    });

    const sorted = sortBatchesNewestFirst([older, newer]);
    assert.equal(sorted[0].id, 'Q4-2026-W50');

    const cmp = compareWithPriorBatch([older, newer], newer);
    assert.ok(cmp);
    assert.equal(cmp.priorBatch.id, 'Q4-2026-W49');
    assert.equal(cmp.matchRateDeltaPct, 3.5);
    assert.equal(cmp.exceptionCountDelta, -2);
    assert.equal(cmp.unmatchedDeltaDiff, -250);
    assert.equal(compareWithPriorBatch([older, newer], older), null);
  });

  it('duplicates a batch with unique ID and cloned exceptions without mutating parent', () => {
    const parent = makeBatch({ id: 'Q4-2026-W50' });
    const copy1 = duplicateAuditBatch(parent, [parent], 'USD');
    const copy2 = duplicateAuditBatch(parent, [parent, copy1], 'USD');

    assert.equal(copy1.id, 'Q4-2026-W50-COPY');
    assert.equal(copy2.id, 'Q4-2026-W50-COPY-2');
    assert.equal(copy1.parentBatchId, parent.id);
    assert.equal(copy1.exceptions.length, parent.exceptions.length);
    assert.equal(copy1.exceptions[0].batchId, copy1.id);
    assert.notEqual(copy1.exceptions[0].id, parent.exceptions[0].id);
  });

  it('re-runs a batch with widened tolerances and keeps duplicates flagged', () => {
    const parent = makeBatch({ id: 'Q4-2026-W50' });
    const rerun = rerunBatchWithTolerances(
      parent,
      {
        primaryKeyStrategy: 'exact_id',
        amountTolerance: 2.0,
        dateWindowDays: 4,
        feeVariancePct: 0.2,
      },
      { id: 'Q4-2026-W50-RERUN', periodLabel: 'Q4 2026 · Rev 2', currency: 'USD' },
      [parent]
    );

    assert.equal(rerun.id, 'Q4-2026-W50-RERUN');
    assert.equal(rerun.parentBatchId, parent.id);
    assert.equal(rerun.exceptions.length, 1);
    assert.equal(rerun.exceptions[0].category, 'duplicate');
    assert.equal(rerun.matchedCount, 98);
    assert.equal(rerun.matchRatePct, 98.0);
    assert.equal(parent.exceptions.length, 3);
  });
});
