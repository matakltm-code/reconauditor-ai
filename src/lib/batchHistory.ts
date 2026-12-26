import type { AuditBatch, AuditException, CurrencyCode, MatchRules } from '../types';

export interface CurrencyComparisonDelta {
  currency: CurrencyCode;
  unmatchedDeltaDiff: number;
  feeVarianceDiff: number;
}

export interface BatchComparison {
  priorBatch: AuditBatch;
  currency: CurrencyCode;
  priorCurrency: CurrencyCode;
  sameCurrency: boolean;
  currencyDeltas: CurrencyComparisonDelta[];
  matchRateDeltaPct: number;
  exceptionCountDelta: number;
  openExceptionDelta: number;
  unmatchedDeltaDiff: number;
  feeVarianceDiff: number;
}

function getBatchCurrencyTotals(
  batch: AuditBatch
): Map<CurrencyCode, { unmatchedDelta: number; feeVariance: number }> {
  const map = new Map<
    CurrencyCode,
    { unmatchedDelta: number; feeVariance: number }
  >();
  if (batch.currencyBreakdowns && batch.currencyBreakdowns.length > 0) {
    for (const cb of batch.currencyBreakdowns) {
      map.set(cb.currency, {
        unmatchedDelta: cb.unmatchedDelta,
        feeVariance: cb.feeVariance,
      });
    }
    return map;
  }
  const ccy = batch.currency ?? 'USD';
  map.set(ccy, {
    unmatchedDelta: batch.unmatchedDelta,
    feeVariance: batch.feeVariance,
  });
  return map;
}

/**
 * Sorts batches newest-first by isoDate, createdAtIso, then id.
 */
export function sortBatchesNewestFirst(batches: AuditBatch[]): AuditBatch[] {
  return [...batches].sort((a, b) => {
    const dateCmp = b.isoDate.localeCompare(a.isoDate);
    if (dateCmp !== 0) return dateCmp;
    const timeA = a.createdAtIso ?? '';
    const timeB = b.createdAtIso ?? '';
    if (timeA !== timeB) return timeB.localeCompare(timeA);
    return b.id.localeCompare(a.id);
  });
}

/**
 * Returns the immediately preceding historical batch relative to `targetBatchId`.
 */
export function findPriorBatch(
  batches: AuditBatch[],
  targetBatchId: string
): AuditBatch | null {
  const ordered = sortBatchesNewestFirst(batches);
  const idx = ordered.findIndex((b) => b.id === targetBatchId);
  if (idx < 0 || idx >= ordered.length - 1) return null;
  return ordered[idx + 1];
}

export function compareWithPriorBatch(
  batches: AuditBatch[],
  batch: AuditBatch
): BatchComparison | null {
  const prior = findPriorBatch(batches, batch.id);
  if (!prior) return null;

  const openNow = batch.exceptions.filter((e) => e.status === 'open').length;
  const openPrior = prior.exceptions.filter((e) => e.status === 'open').length;

  const batchCcy: CurrencyCode = batch.currency ?? 'USD';
  const priorCcy: CurrencyCode = prior.currency ?? 'USD';
  const nowMap = getBatchCurrencyTotals(batch);
  const priorMap = getBatchCurrencyTotals(prior);

  const currencyDeltas: CurrencyComparisonDelta[] = [];
  for (const [ccy, nowVals] of nowMap.entries()) {
    const priorVals = priorMap.get(ccy);
    if (!priorVals) continue;
    currencyDeltas.push({
      currency: ccy,
      unmatchedDeltaDiff: Number(
        (nowVals.unmatchedDelta - priorVals.unmatchedDelta).toFixed(2)
      ),
      feeVarianceDiff: Number(
        (nowVals.feeVariance - priorVals.feeVariance).toFixed(2)
      ),
    });
  }

  const primaryDelta =
    currencyDeltas.find((d) => d.currency === batchCcy) ?? currencyDeltas[0];

  return {
    priorBatch: prior,
    currency: batchCcy,
    priorCurrency: priorCcy,
    sameCurrency: batchCcy === priorCcy && currencyDeltas.length > 0,
    currencyDeltas,
    matchRateDeltaPct: Number((batch.matchRatePct - prior.matchRatePct).toFixed(1)),
    exceptionCountDelta: batch.exceptions.length - prior.exceptions.length,
    openExceptionDelta: openNow - openPrior,
    unmatchedDeltaDiff: primaryDelta ? primaryDelta.unmatchedDeltaDiff : 0,
    feeVarianceDiff: primaryDelta ? primaryDelta.feeVarianceDiff : 0,
  };
}

export function generateUniqueBatchId(
  baseId: string,
  suffix: string,
  existingIds: Set<string>
): string {
  const cleaned = baseId.replace(/-(COPY|RERUN)(-\d+)?$/i, '');
  let candidate = `${cleaned}-${suffix}`;
  let counter = 2;
  while (existingIds.has(candidate)) {
    candidate = `${cleaned}-${suffix}-${counter++}`;
  }
  return candidate;
}

export function formatShortDateLabel(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function duplicateAuditBatch(
  source: AuditBatch,
  existingBatches: AuditBatch[],
  fallbackCurrency: CurrencyCode
): AuditBatch {
  const existingIds = new Set(existingBatches.map((b) => b.id));
  const nextId = generateUniqueBatchId(source.id, 'COPY', existingIds);
  const nowIso = new Date().toISOString();

  const clonedExceptions: AuditException[] = source.exceptions.map((exc, idx) => ({
    ...exc,
    id: `${nextId.toLowerCase()}-exc-${idx + 1}`,
    batchId: nextId,
    ledger: { ...exc.ledger },
    processor: { ...exc.processor },
    bank: { ...exc.bank },
  }));

  return {
    ...source,
    id: nextId,
    title: `${source.title} (Copy)`,
    createdAtIso: nowIso,
    currency: source.currency ?? fallbackCurrency,
    parentBatchId: source.id,
    exceptions: clonedExceptions,
    rules: { ...source.rules },
    insights: { ...source.insights },
  };
}

/**
 * Re-evaluates a historical audit run with adjusted matching tolerances,
 * producing a new persisted audit batch without mutating the parent run.
 */
export function rerunBatchWithTolerances(
  source: AuditBatch,
  newRules: MatchRules,
  overrides: {
    id?: string;
    title?: string;
    periodLabel?: string;
    currency?: CurrencyCode;
  },
  existingBatches: AuditBatch[]
): AuditBatch {
  const existingIds = new Set(existingBatches.map((b) => b.id));
  const rawId = overrides.id?.trim();
  const nextId =
    rawId && !existingIds.has(rawId)
      ? rawId
      : generateUniqueBatchId(source.id, 'RERUN', existingIds);

  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  const remainingExceptions: AuditException[] = [];
  let autoClearedFee = 0;
  let autoClearedUnmatched = 0;

  source.exceptions.forEach((exc, idx) => {
    const absDelta = Math.abs(exc.delta);
    const withinAmountTolerance =
      exc.category !== 'duplicate' && absDelta <= newRules.amountTolerance;

    const ledgerAmt = exc.ledger.amount ?? 0;
    const feePct =
      ledgerAmt > 0 ? (absDelta / ledgerAmt) * 100 : Number.POSITIVE_INFINITY;
    const withinFeeTolerance =
      exc.category === 'fee_mismatch' && feePct <= newRules.feeVariancePct;

    const withinDateWindow =
      exc.category === 'pending_bank_batch' &&
      newRules.dateWindowDays > source.rules.dateWindowDays;

    if (withinAmountTolerance || withinFeeTolerance || withinDateWindow) {
      if (exc.category === 'fee_mismatch') {
        autoClearedFee += absDelta;
      } else {
        autoClearedUnmatched += absDelta;
      }
      return;
    }

    remainingExceptions.push({
      ...exc,
      id: `${nextId.toLowerCase()}-exc-${idx + 1}`,
      batchId: nextId,
      status: 'open',
      resolutionNote: '',
      resolvedAtUtc: undefined,
      ledger: { ...exc.ledger },
      processor: { ...exc.processor },
      bank: { ...exc.bank },
    });
  });

  const resolvedDeltaCount = Math.max(
    0,
    source.exceptions.length - remainingExceptions.length
  );
  const nextMatchedCount = Math.min(
    source.ledgerRows,
    source.matchedCount + resolvedDeltaCount
  );
  const nextMatchRate =
    source.ledgerRows > 0
      ? Number(((nextMatchedCount / source.ledgerRows) * 100).toFixed(1))
      : source.matchRatePct;

  const nextUnmatchedDelta = Number(
    Math.max(0, source.unmatchedDelta - autoClearedUnmatched).toFixed(2)
  );
  const nextFeeVariance = Number(
    Math.max(0, source.feeVariance - autoClearedFee).toFixed(2)
  );
  const nextStatus =
    remainingExceptions.length === 0
      ? 'completed'
      : remainingExceptions.some(
          (e) =>
            e.category === 'unmatched_deposit' ||
            e.category === 'duplicate' ||
            e.category === 'fee_mismatch'
        )
      ? 'review'
      : 'progress';

  return {
    ...source,
    id: nextId,
    title: overrides.title?.trim() || `${source.title} (Re-run)`,
    periodLabel: overrides.periodLabel?.trim() || source.periodLabel,
    dateLabel: formatShortDateLabel(todayIso),
    isoDate: todayIso,
    createdAtIso: nowIso,
    status: nextStatus,
    currency: overrides.currency ?? source.currency ?? 'USD',
    parentBatchId: source.id,
    rules: { ...newRules },
    matchedCount: nextMatchedCount,
    matchRatePct: nextMatchRate,
    unmatchedDelta: nextUnmatchedDelta,
    feeVariance: nextFeeVariance,
    exceptions: remainingExceptions,
    insights: {
      ...source.insights,
      narrative:
        resolvedDeltaCount > 0
          ? `Re-run from ${source.id} with updated tolerances auto-cleared ${resolvedDeltaCount} prior ${
              resolvedDeltaCount === 1 ? 'exception' : 'exceptions'
            } (${nextMatchRate.toFixed(1)}% match rate).`
          : `Re-run from ${source.id} with updated tolerances preserved all ${remainingExceptions.length} open ${
              remainingExceptions.length === 1 ? 'exception' : 'exceptions'
            }.`,
    },
  };
}
