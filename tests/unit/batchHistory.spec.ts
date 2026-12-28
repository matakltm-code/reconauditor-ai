import { describe, expect, it } from 'vitest';
import {
  compareWithPriorBatch,
  duplicateAuditBatch,
  findPriorBatch,
  formatShortDateLabel,
  generateUniqueBatchId,
  recomputeBatchResolutionMetrics,
  rerunBatchWithTolerances,
  sortBatchesNewestFirst,
} from '../../src/lib/batchHistory';
import type { AuditBatch, AuditException } from '../../src/types';

type ExcOverrides = Omit<Partial<AuditException>, 'currency'> & {
  currency?: AuditException['currency'] | undefined;
};

type BatchOverrides = Omit<Partial<AuditBatch>, 'currency'> & {
  currency?: AuditBatch['currency'] | undefined;
};

function makeExc(overrides: ExcOverrides = {}): AuditException {
  const base: AuditException = {
    id: 'exc-1',
    batchId: 'B-1',
    referenceId: 'TXN-100',
    channel: 'Stripe',
    dateLabel: 'Dec 15',
    isoDate: '2026-12-15',
    category: 'fee_mismatch',
    status: 'open',
    delta: -5,
    aiNote: 'Fee variance detected.',
    resolutionNote: '',
    ledger: {
      present: true,
      amount: 100,
      secondaryLine: 'Gross',
      statusLine: 'Captured',
      statusTone: 'success',
    },
    processor: {
      present: true,
      amount: 95,
      secondaryLine: 'Fee 5',
      statusLine: 'Settled',
      statusTone: 'warning',
    },
    bank: {
      present: true,
      amount: 95,
      secondaryLine: '2026-12-16 (1d lag)',
      statusLine: 'Status: Cleared',
      statusTone: 'success',
    },
  };
  const { currency, ...rest } = overrides;
  const result: AuditException = { ...base, ...rest };
  if ('currency' in overrides) {
    if (currency === undefined) {
      delete result.currency;
    } else {
      result.currency = currency;
    }
  }
  return result;
}

function makeBatch(overrides: BatchOverrides = {}): AuditBatch {
  const id = overrides.id ?? 'B-1';
  const base: AuditBatch = {
    id,
    title: 'Weekly Settlement Audit',
    periodLabel: 'Dec 10 – Dec 16',
    dateLabel: 'Dec 16, 2026',
    isoDate: '2026-12-16',
    status: 'review',
    runDurationSec: 0.4,
    ledgerFileName: 'ledger.csv',
    processorLabel: 'Stripe',
    processorFileName: 'stripe.csv',
    bankLabel: 'Chase',
    bankFileName: 'chase.csv',
    ledgerRows: 10,
    processorRows: 10,
    bankBatches: 2,
    totalProcessed: 1000,
    matchedCount: 7,
    matchedVolume: 700,
    matchRatePct: 70,
    unmatchedDelta: 100,
    feeVariance: 5,
    currency: 'USD',
    rules: {
      primaryKeyStrategy: 'exact_id',
      amountTolerance: 0.05,
      dateWindowDays: 2,
      feeVariancePct: 0.25,
    },
    insights: {
      duplicateClusters: 0,
      duplicateTotal: 0,
      duplicateSummary: 'None',
      estimatedHoursSaved: 1,
      hoursSavedSummary: '1h',
      modelLabel: 'Local',
    },
    exceptions: [
      makeExc({ id: `${id}-1`, batchId: id, category: 'fee_mismatch', delta: -5 }),
      makeExc({ id: `${id}-2`, batchId: id, category: 'unmatched_deposit', delta: -100 }),
      makeExc({
        id: `${id}-3`,
        batchId: id,
        category: 'pending_bank_batch',
        delta: 50,
        bank: {
          present: true,
          amount: 50,
          secondaryLine: '2026-12-19 (3d lag)',
          statusLine: 'Status: Cleared',
          statusTone: 'info',
        },
      }),
    ],
  };
  const { currency, ...rest } = overrides;
  const result: AuditBatch = { ...base, ...rest };
  if ('currency' in overrides) {
    if (currency === undefined) {
      delete result.currency;
    } else {
      result.currency = currency;
    }
  }
  return result;
}

describe('batchHistory', () => {
  it('sorts batches by isoDate, createdAtIso, and id tie-breakers', () => {
    const a = makeBatch({ id: 'A', isoDate: '2026-12-10', createdAtIso: '2026-12-10T10:00:00Z' });
    const b = makeBatch({ id: 'B', isoDate: '2026-12-10', createdAtIso: '2026-12-10T12:00:00Z' });
    const c = makeBatch({ id: 'C', isoDate: '2026-12-10', createdAtIso: '2026-12-10T12:00:00Z' });
    const d = makeBatch({ id: 'D', isoDate: '2026-12-12' });
    const e = makeBatch({ id: 'E', isoDate: '2026-12-10' });

    const sorted = sortBatchesNewestFirst([e, a, b, c, d]);
    expect(sorted.map((x) => x.id)).toEqual(['D', 'C', 'B', 'A', 'E']);

    expect(findPriorBatch(sorted, 'D')?.id).toBe('C');
    expect(findPriorBatch(sorted, 'E')).toBeNull();
    expect(findPriorBatch(sorted, 'MISSING')).toBeNull();
  });

  it('generates unique batch IDs and formats short date labels with fallback', () => {
    expect(generateUniqueBatchId('Q4-2026-W50-COPY', 'COPY', new Set(['Q4-2026-W50-COPY']))).toBe(
      'Q4-2026-W50-COPY-2'
    );
    expect(
      generateUniqueBatchId(
        'Q4-2026-W50-RERUN-2',
        'RERUN',
        new Set(['Q4-2026-W50-RERUN', 'Q4-2026-W50-RERUN-2'])
      )
    ).toBe('Q4-2026-W50-RERUN-3');

    expect(formatShortDateLabel('2026-12-15')).toBe('Dec 15, 2026');
    expect(formatShortDateLabel('invalid-date')).toBe('invalid-date');
  });

  it('compares prior batches across same, mixed, and non-overlapping currencies', () => {
    const older = makeBatch({
      id: 'OLD',
      isoDate: '2026-12-01',
      currency: undefined,
      matchRatePct: 60,
      unmatchedDelta: 200,
      feeVariance: 10,
    });
    const newer = makeBatch({
      id: 'NEW',
      isoDate: '2026-12-08',
      currency: undefined,
      matchRatePct: 70,
      unmatchedDelta: 100,
      feeVariance: 5,
      exceptions: older.exceptions.slice(0, 1),
    });

    const cmp = compareWithPriorBatch([older, newer], newer);
    expect(cmp?.sameCurrency).toBe(true);
    expect(cmp?.unmatchedDeltaDiff).toBe(-100);
    expect(cmp?.feeVarianceDiff).toBe(-5);
    expect(cmp?.matchRateDeltaPct).toBe(10);
    expect(cmp?.exceptionCountDelta).toBe(-2);
    expect(compareWithPriorBatch([older, newer], older)).toBeNull();

    // Multi-currency breakdown where current primary currency is absent in prior -> fallback to first matching delta
    const priorMc = makeBatch({
      id: 'MC-OLD',
      isoDate: '2026-12-01',
      currency: 'EUR',
      currencyBreakdowns: [
        {
          currency: 'ETB',
          ledgerRows: 5,
          matchedCount: 4,
          totalProcessed: 500,
          matchedVolume: 400,
          matchRatePct: 80,
          unmatchedDelta: 100,
          feeVariance: 2,
          exceptionCount: 1,
        },
      ],
    });
    const currMc = makeBatch({
      id: 'MC-NEW',
      isoDate: '2026-12-08',
      currency: 'EUR',
      currencyBreakdowns: [
        {
          currency: 'EUR',
          ledgerRows: 3,
          matchedCount: 2,
          totalProcessed: 300,
          matchedVolume: 200,
          matchRatePct: 66.7,
          unmatchedDelta: 100,
          feeVariance: 0,
          exceptionCount: 1,
        },
        {
          currency: 'ETB',
          ledgerRows: 5,
          matchedCount: 5,
          totalProcessed: 500,
          matchedVolume: 500,
          matchRatePct: 100,
          unmatchedDelta: 0,
          feeVariance: 0,
          exceptionCount: 0,
        },
      ],
    });
    const mcCmp = compareWithPriorBatch([priorMc, currMc], currMc);
    expect(mcCmp?.sameCurrency).toBe(true);
    expect(mcCmp?.currencyDeltas).toEqual([
      { currency: 'ETB', unmatchedDeltaDiff: -100, feeVarianceDiff: -2 },
    ]);
    expect(mcCmp?.unmatchedDeltaDiff).toBe(-100);

    // Zero overlapping currencies
    const diffCcy = compareWithPriorBatch(
      [makeBatch({ id: 'USD-1', isoDate: '2026-12-01', currency: 'USD' }), makeBatch({ id: 'ETB-1', isoDate: '2026-12-08', currency: 'ETB' })],
      makeBatch({ id: 'ETB-1', isoDate: '2026-12-08', currency: 'ETB' })
    );
    expect(diffCcy?.sameCurrency).toBe(false);
    expect(diffCcy?.unmatchedDeltaDiff).toBe(0);
    expect(diffCcy?.feeVarianceDiff).toBe(0);
  });

  it('recomputes resolution metrics for deterministic and sample batches (all statuses & currencies)', () => {
    // Deterministic with undefined currency, zero ledgerRows, completed/progress/review statuses
    const zeroRows = makeBatch({
      ledgerRows: 0,
      currency: undefined,
      exceptions: [],
    });
    const zeroSynced = recomputeBatchResolutionMetrics(zeroRows);
    expect(zeroSynced.status).toBe('completed');
    expect(zeroSynced.effectiveMatchRatePct).toBe(zeroRows.matchRatePct);
    expect(zeroSynced.unmatchedDelta).toBe(0);
    expect(zeroSynced.feeVariance).toBe(0);

    // Progress status when only open pending_bank_batch exists
    const progressBatch = makeBatch({
      currency: 'USD',
      currencyBreakdowns: [
        {
          currency: 'USD',
          ledgerRows: 10,
          matchedCount: 9,
          totalProcessed: 1000,
          matchedVolume: 900,
          matchRatePct: 90,
          unmatchedDelta: 0,
          feeVariance: 0,
          exceptionCount: 1,
        },
        {
          currency: 'EUR',
          ledgerRows: 1,
          matchedCount: 1,
          totalProcessed: 100,
          matchedVolume: 100,
          matchRatePct: 100,
          unmatchedDelta: 0,
          feeVariance: 0,
          exceptionCount: 0,
        },
      ],
      exceptions: [
        makeExc({ category: 'pending_bank_batch', status: 'open', currency: undefined, delta: 50 }),
        makeExc({ category: 'fee_mismatch', status: 'fee_written_off', currency: 'USD', delta: -3 }),
      ],
    });
    const progressSynced = recomputeBatchResolutionMetrics(progressBatch);
    expect(progressSynced.status).toBe('progress');
    expect(progressSynced.resolvedExceptionsCount).toBe(1);
    expect(progressSynced.currencyBreakdowns?.[1]?.unmatchedDelta).toBe(0);

    // Review status via flagged exception
    const flagged = recomputeBatchResolutionMetrics({
      ...progressBatch,
      exceptions: [makeExc({ category: 'pending_bank_batch', status: 'flagged', delta: 20 })],
    });
    expect(flagged.status).toBe('review');

    // Sample batch incremental variance updates (with currencyBreakdowns, missing currency keys)
    const samplePrev = makeBatch({
      isSample: true,
      currency: 'USD',
      unmatchedDelta: 500,
      feeVariance: 50,
      currencyBreakdowns: [
        {
          currency: 'USD',
          ledgerRows: 5,
          matchedCount: 4,
          totalProcessed: 500,
          matchedVolume: 400,
          matchRatePct: 80,
          unmatchedDelta: 500,
          feeVariance: 50,
          exceptionCount: 2,
        },
        {
          currency: 'EUR',
          ledgerRows: 2,
          matchedCount: 2,
          totalProcessed: 200,
          matchedVolume: 200,
          matchRatePct: 100,
          unmatchedDelta: 10,
          feeVariance: 2,
          exceptionCount: 0,
        },
      ],
      exceptions: [
        makeExc({ id: 's1', category: 'duplicate', currency: 'USD', delta: -100, status: 'open' }),
        makeExc({ id: 's2', category: 'fee_mismatch', currency: 'USD', delta: -5, status: 'open' }),
      ],
    });
    const sampleNext = recomputeBatchResolutionMetrics(
      {
        ...samplePrev,
        exceptions: [
          makeExc({ id: 's1', category: 'duplicate', currency: 'USD', delta: -100, status: 'matched' }),
          makeExc({ id: 's2', category: 'fee_mismatch', currency: 'USD', delta: -5, status: 'fee_written_off' }),
        ],
      },
      samplePrev
    );
    expect(sampleNext.unmatchedDelta).toBe(400);
    expect(sampleNext.feeVariance).toBe(45);
    expect(sampleNext.status).toBe('completed');

    // Sample batch with no active primary currency rows in either prev or next
    const sampleEmpty = makeBatch({
      isSample: true,
      currency: 'ETB',
      unmatchedDelta: 100,
      feeVariance: 10,
      exceptions: [],
    });
    const sampleEmptyNext = recomputeBatchResolutionMetrics(sampleEmpty, sampleEmpty);
    expect(sampleEmptyNext.unmatchedDelta).toBe(100);
    expect(sampleEmptyNext.feeVariance).toBe(10);
  });

  it('duplicates batches with and without currencyBreakdowns and fallback currency', () => {
    const src = makeBatch({
      currency: undefined,
      currencyBreakdowns: [
        {
          currency: 'ETB',
          ledgerRows: 2,
          matchedCount: 2,
          totalProcessed: 200,
          matchedVolume: 200,
          matchRatePct: 100,
          unmatchedDelta: 0,
          feeVariance: 0,
          exceptionCount: 0,
        },
      ],
    });
    const copy = duplicateAuditBatch(src, [src], 'ETB');
    expect(copy.currency).toBe('ETB');
    expect(copy.currencyBreakdowns).toHaveLength(1);
    expect(copy.id).toBe('B-1-COPY');

    const plainCopy = duplicateAuditBatch(
      makeBatch({ currency: 'EUR' }),
      [],
      'USD'
    );
    expect(plainCopy.currency).toBe('EUR');
    expect(plainCopy.currencyBreakdowns).toBeUndefined();
  });

  it('reruns batches across sample/non-sample, auto-clear, zero ledger amount, aiNote lag, and all statuses', () => {
    // Auto-clear all exceptions -> completed status + singular narrative
    const singleExc = makeBatch({
      currency: undefined,
      exceptions: [
        makeExc({
          category: 'fee_mismatch',
          delta: -1,
          ledger: {
            present: true,
            amount: null,
            secondaryLine: '',
            statusLine: '',
            statusTone: 'neutral',
          },
        }),
      ],
    });
    const cleared = rerunBatchWithTolerances(
      singleExc,
      { primaryKeyStrategy: 'exact_id', amountTolerance: 2, dateWindowDays: 2, feeVariancePct: 1 },
      { title: '   ', periodLabel: '   ' },
      [singleExc]
    );
    expect(cleared.status).toBe('completed');
    expect(cleared.insights.narrative).toContain('1 prior exception');
    expect(cleared.id).toBe('B-1-RERUN');

    // Multiple cleared exceptions on sample batch + tightened narrative + pending lag from aiNote
    const sampleBatch = makeBatch({
      isSample: true,
      ledgerRows: 0,
      matchRatePct: 80,
      exceptions: [
        makeExc({
          id: 'e1',
          category: 'fee_mismatch',
          delta: -1,
          ledger: { present: true, amount: 100, secondaryLine: '', statusLine: '', statusTone: 'neutral' },
        }),
        makeExc({
          id: 'e2',
          category: 'unmatched_deposit',
          delta: -1,
        }),
        makeExc({
          id: 'e3',
          category: 'pending_bank_batch',
          delta: 50,
          aiNote: 'Delayed 4-day lag observed.',
          bank: {
            present: true,
            amount: 50,
            secondaryLine: 'no tag here',
            statusLine: 'Status: Cleared',
            statusTone: 'info',
          },
        }),
        makeExc({
          id: 'e4',
          category: 'pending_bank_batch',
          delta: 50,
          aiNote: 'No lag mentioned',
          bank: {
            present: true,
            amount: 50,
            secondaryLine: 'no lag either',
            statusLine: 'Status: Cleared',
            statusTone: 'info',
          },
        }),
      ],
    });
    const sampleRerun = rerunBatchWithTolerances(
      sampleBatch,
      { primaryKeyStrategy: 'exact_id', amountTolerance: 1.5, dateWindowDays: 5, feeVariancePct: 0.1 },
      { id: 'EXPLICIT-ID', title: 'Custom Title', periodLabel: 'Custom Period', currency: 'USD' },
      [sampleBatch]
    );
    expect(sampleRerun.id).toBe('EXPLICIT-ID');
    expect(sampleRerun.status).toBe('progress');
    expect(sampleRerun.matchRatePct).toBe(80);
    expect(sampleRerun.insights.narrative).toContain('3 prior exceptions');
    expect(sampleRerun.insights.narrative).toContain('tightening tolerances');

    // Non-sample rerun with multi-currency breakdowns (including ledgerRows: 0 and explicit/implicit counts)
    const mcBatch = makeBatch({
      currency: 'USD',
      currencyBreakdowns: [
        {
          currency: 'USD',
          ledgerRows: 5,
          matchedCount: 3,
          totalProcessed: 500,
          matchedVolume: 300,
          matchRatePct: 60,
          unmatchedDelta: 100,
          feeVariance: 5,
          exceptionCount: 2,
          ledgerExceptionsCount: 1,
          standaloneAnomaliesCount: 1,
        },
        {
          currency: 'EUR',
          ledgerRows: 0,
          matchedCount: 0,
          totalProcessed: 0,
          matchedVolume: 0,
          matchRatePct: 0,
          unmatchedDelta: 20,
          feeVariance: 0,
          exceptionCount: 1,
        },
      ],
      exceptions: [
        makeExc({ id: 'u1', category: 'unmatched_deposit', currency: undefined, delta: -100, isStandaloneAnomaly: false }),
        makeExc({ id: 'u2', category: 'duplicate', currency: 'USD', delta: -50, isStandaloneAnomaly: true }),
      ],
    });
    const mcRerun = rerunBatchWithTolerances(
      mcBatch,
      { primaryKeyStrategy: 'exact_id', amountTolerance: 0.05, dateWindowDays: 2, feeVariancePct: 0.25 },
      {},
      [mcBatch]
    );
    expect(mcRerun.status).toBe('review');
    expect(mcRerun.insights.narrative).toContain('preserved all 2 open exceptions');
    expect(mcRerun.currencyBreakdowns?.[1]?.matchRatePct).toBe(0);

    // Preserved single exception narrative branch
    const singlePreserved = rerunBatchWithTolerances(
      makeBatch({
        exceptions: [makeExc({ category: 'duplicate', delta: -20 })],
      }),
      { primaryKeyStrategy: 'exact_id', amountTolerance: 0.05, dateWindowDays: 2, feeVariancePct: 0.25 },
      {},
      []
    );
    expect(singlePreserved.insights.narrative).toContain('1 open exception.');
  });
});
