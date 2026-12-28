import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AuditBatch } from '../src/types.ts';
import {
  compareWithPriorBatch,
  duplicateAuditBatch,
  recomputeBatchResolutionMetrics,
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
          present: true,
          amount: 50,
          secondaryLine: '2026-12-18 (3d lag)',
          statusLine: 'Status: Cleared',
          statusTone: 'info',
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
    assert.equal(sorted[0]?.id, 'Q4-2026-W50');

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
    assert.equal(copy1.exceptions[0]?.batchId, copy1.id);
    assert.notEqual(copy1.exceptions[0]?.id, parent.exceptions[0]?.id);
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
    assert.equal(rerun.exceptions[0]?.category, 'duplicate');
    assert.equal(rerun.matchedCount, 98);
    assert.equal(rerun.matchRatePct, 98.0);
    assert.equal(parent.exceptions.length, 3);
  });

  it('scopes Variance Δ to matching currencies instead of mixing USD and ETB', () => {
    const usdRun = makeBatch({
      id: 'Q4-USD',
      isoDate: '2026-12-10',
      currency: 'USD',
      unmatchedDelta: 300,
    });
    const etbRun = makeBatch({
      id: 'Q4-ETB',
      isoDate: '2026-12-17',
      currency: 'ETB',
      unmatchedDelta: 5000,
    });

    const crossCmp = compareWithPriorBatch([usdRun, etbRun], etbRun);
    assert.ok(crossCmp);
    assert.equal(crossCmp.sameCurrency, false);
    assert.equal(crossCmp.currencyDeltas.length, 0);
    assert.equal(crossCmp.unmatchedDeltaDiff, 0);

    const multiPrev = makeBatch({
      id: 'Q4-MC-1',
      isoDate: '2026-12-10',
      currency: 'USD',
      currencyBreakdowns: [
        {
          currency: 'USD',
          ledgerRows: 5,
          matchedCount: 4,
          totalProcessed: 500,
          matchedVolume: 400,
          matchRatePct: 80,
          unmatchedDelta: 100,
          feeVariance: 5,
          exceptionCount: 1,
        },
        {
          currency: 'ETB',
          ledgerRows: 5,
          matchedCount: 3,
          totalProcessed: 5000,
          matchedVolume: 3000,
          matchRatePct: 60,
          unmatchedDelta: 2000,
          feeVariance: 0,
          exceptionCount: 2,
        },
      ],
    });
    const multiCurr = makeBatch({
      id: 'Q4-MC-2',
      isoDate: '2026-12-17',
      currency: 'USD',
      currencyBreakdowns: [
        {
          currency: 'USD',
          ledgerRows: 5,
          matchedCount: 5,
          totalProcessed: 500,
          matchedVolume: 500,
          matchRatePct: 100,
          unmatchedDelta: 0,
          feeVariance: 0,
          exceptionCount: 0,
        },
        {
          currency: 'ETB',
          ledgerRows: 5,
          matchedCount: 4,
          totalProcessed: 5000,
          matchedVolume: 4000,
          matchRatePct: 80,
          unmatchedDelta: 1000,
          feeVariance: 0,
          exceptionCount: 1,
        },
      ],
    });

    const mcCmp = compareWithPriorBatch([multiPrev, multiCurr], multiCurr);
    assert.ok(mcCmp);
    assert.equal(mcCmp.sameCurrency, true);
    assert.equal(mcCmp.currencyDeltas.length, 2);
    assert.deepEqual(mcCmp.currencyDeltas, [
      { currency: 'USD', unmatchedDeltaDiff: -100, feeVarianceDiff: -5 },
      { currency: 'ETB', unmatchedDeltaDiff: -1000, feeVarianceDiff: 0 },
    ]);
  });

  it('syncs open/resolved counts, remaining variance, and effectiveMatchRatePct without mutating initial matchRatePct', () => {
    const initial = makeBatch({
      id: 'Q4-RES-1',
      ledgerRows: 10,
      matchedCount: 7,
      matchRatePct: 70,
      unmatchedDelta: 100,
      feeVariance: 1.5,
      currency: 'USD',
      ledgerExceptionsCount: 3,
      standaloneAnomaliesCount: 0,
      currencyBreakdowns: [
        {
          currency: 'USD',
          ledgerRows: 10,
          matchedCount: 7,
          totalProcessed: 1000,
          matchedVolume: 700,
          matchRatePct: 70,
          unmatchedDelta: 100,
          feeVariance: 1.5,
          exceptionCount: 3,
          ledgerExceptionsCount: 3,
          standaloneAnomaliesCount: 0,
        },
      ],
    });

    // Resolve fee mismatch (fee_written_off) and duplicate (matched); flag pending
    const updatedExceptions = initial.exceptions.map((e) => {
      if (e.category === 'fee_mismatch') return { ...e, status: 'fee_written_off' as const };
      if (e.category === 'duplicate') return { ...e, status: 'matched' as const };
      return { ...e, status: 'flagged' as const };
    });

    const synced = recomputeBatchResolutionMetrics(
      { ...initial, exceptions: updatedExceptions },
      initial
    );

    assert.equal(synced.matchRatePct, 70);
    assert.equal(synced.matchedCount, 7);
    assert.equal(synced.effectiveMatchRatePct, 90);
    assert.equal(synced.openExceptionsCount, 0);
    assert.equal(synced.resolvedExceptionsCount, 2);
    assert.equal(synced.unmatchedDelta, 0);
    assert.equal(synced.feeVariance, 0);
    assert.equal(synced.status, 'review'); // flagged item keeps batch in review
    assert.equal(synced.currencyBreakdowns?.[0]?.unmatchedDelta, 0);
    assert.equal(synced.currencyBreakdowns?.[0]?.feeVariance, 0);

    // Re-running on a flagged item alone preserves variance idempotently
    const rerunSync = recomputeBatchResolutionMetrics(synced, synced);
    assert.equal(rerunSync.unmatchedDelta, 0);
    assert.equal(rerunSync.feeVariance, 0);
    assert.equal(rerunSync.effectiveMatchRatePct, 90);
  });

  it('adjusts sample batch variance incrementally without wiping macro snapshot totals', () => {
    const sample = makeBatch({
      id: 'SAMPLE-1',
      isSample: true,
      unmatchedDelta: 3800,
      feeVariance: 360,
    });
    const updatedExceptions = sample.exceptions.map((e) =>
      e.category === 'duplicate' ? { ...e, status: 'matched' as const } : e
    );
    const next = recomputeBatchResolutionMetrics(
      { ...sample, exceptions: updatedExceptions },
      sample
    );
    assert.equal(next.unmatchedDelta, 3700);
    assert.equal(next.feeVariance, 360);
    assert.equal(next.resolvedExceptionsCount, 1);
    assert.equal(next.openExceptionsCount, 2);
  });

  it('preserves unsettled pending bank rows, checks lag days precisely, and warns when tightening tolerances', () => {
    const basePending = makeBatch().exceptions[2];
    assert.ok(basePending);
    const parent = makeBatch({
      id: 'Q4-LAG-1',
      exceptions: [
        {
          ...basePending,
          id: 'lag-only-exc',
          category: 'pending_bank_batch',
          aiNote: 'Bank lag detected: 4-day lag vs processor date.',
          bank: {
            present: true,
            amount: 50,
            secondaryLine: '2026-12-19 (4d lag)',
            statusLine: 'Status: Cleared',
            statusTone: 'info',
          },
        },
        {
          ...basePending,
          id: 'unsettled-exc',
          category: 'pending_bank_batch',
          aiNote: 'Bank record is marked "Pending".',
          bank: {
            present: true,
            amount: 75,
            secondaryLine: '2026-12-19 (3d lag)',
            statusLine: 'Status: Pending',
            statusTone: 'info',
          },
        },
      ],
    });

    // Widening from 2d -> 3d should NOT clear the 4d lag OR the unsettled Pending row
    const rerun3d = rerunBatchWithTolerances(
      parent,
      { ...parent.rules, dateWindowDays: 3 },
      { id: 'Q4-LAG-3D' },
      [parent]
    );
    assert.equal(rerun3d.exceptions.length, 2);

    // Widening to 5d clears the 4d Cleared lag row, preserves unsettled Pending row
    const rerun5d = rerunBatchWithTolerances(
      parent,
      { ...parent.rules, dateWindowDays: 5 },
      { id: 'Q4-LAG-5D' },
      [parent]
    );
    assert.equal(rerun5d.exceptions.length, 1);
    assert.equal(rerun5d.exceptions[0]?.bank.statusLine, 'Status: Pending');

    // Tightening amountTolerance appends caveat to narrative
    const tightened = rerunBatchWithTolerances(
      parent,
      { ...parent.rules, amountTolerance: 0.01 },
      { id: 'Q4-TIGHT' },
      [parent]
    );
    assert.ok(
      tightened.insights.narrative?.includes('tightening tolerances'),
      'should explain tightening limitation in narrative'
    );
  });
});
