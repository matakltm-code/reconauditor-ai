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

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isResolvedStatus(status: AuditException['status']): boolean {
  return status === 'matched' || status === 'fee_written_off';
}

function computeExceptionVarianceByCurrency(
  exceptions: AuditException[],
  fallbackCurrency: CurrencyCode,
  onlyActive: boolean
): Map<CurrencyCode, { unmatchedDelta: number; feeVariance: number }> {
  const map = new Map<
    CurrencyCode,
    { unmatchedDelta: number; feeVariance: number }
  >();
  for (const exc of exceptions) {
    if (onlyActive && isResolvedStatus(exc.status)) continue;
    const ccy = exc.currency ?? fallbackCurrency;
    const entry = map.get(ccy) ?? { unmatchedDelta: 0, feeVariance: 0 };
    const absDelta = Math.abs(exc.delta);
    if (exc.category === 'fee_mismatch') {
      entry.feeVariance = round2(entry.feeVariance + absDelta);
    } else if (exc.category !== 'pending_bank_batch') {
      entry.unmatchedDelta = round2(entry.unmatchedDelta + absDelta);
    }
    map.set(ccy, entry);
  }
  return map;
}

/**
 * Recomputes resolution-synced counts, net remaining variance (per currency),
 * batch status, and effectiveMatchRatePct WITHOUT mutating the deterministic
 * initial matchedCount or matchRatePct.
 */
export function recomputeBatchResolutionMetrics(
  batch: AuditBatch,
  previousBatch?: AuditBatch
): AuditBatch {
  const primaryCurrency: CurrencyCode = batch.currency ?? 'USD';
  const exceptions = batch.exceptions;

  const openExceptionsCount = exceptions.filter((e) => e.status === 'open').length;
  const resolvedExceptionsCount = exceptions.filter((e) =>
    isResolvedStatus(e.status)
  ).length;

  const ledgerExceptionsCount =
    batch.ledgerExceptionsCount ??
    exceptions.filter((e) => !e.isStandaloneAnomaly).length;
  const standaloneAnomaliesCount =
    batch.standaloneAnomaliesCount ??
    exceptions.filter((e) => e.isStandaloneAnomaly === true).length;

  const manuallyResolvedLedgerCount = exceptions.filter(
    (e) => !e.isStandaloneAnomaly && isResolvedStatus(e.status)
  ).length;
  const effectiveMatchedCount = Math.min(
    batch.ledgerRows,
    batch.matchedCount + manuallyResolvedLedgerCount
  );
  const effectiveMatchRatePct =
    batch.ledgerRows > 0
      ? round2(Math.min(100, (effectiveMatchedCount / batch.ledgerRows) * 100))
      : batch.matchRatePct;

  const activeByCcy = computeExceptionVarianceByCurrency(
    exceptions,
    primaryCurrency,
    true
  );

  let nextUnmatchedDelta = batch.unmatchedDelta;
  let nextFeeVariance = batch.feeVariance;
  let nextBreakdowns = batch.currencyBreakdowns;

  if (batch.isSample && previousBatch) {
    // Sample batches hold illustrative macro variance greater than their preview rows,
    // so apply only the incremental delta change from the toggled exception(s).
    const prevActiveByCcy = computeExceptionVarianceByCurrency(
      previousBatch.exceptions,
      primaryCurrency,
      true
    );
    const prevPrimary = prevActiveByCcy.get(primaryCurrency) ?? {
      unmatchedDelta: 0,
      feeVariance: 0,
    };
    const nextPrimary = activeByCcy.get(primaryCurrency) ?? {
      unmatchedDelta: 0,
      feeVariance: 0,
    };
    nextUnmatchedDelta = round2(
      Math.max(
        0,
        previousBatch.unmatchedDelta +
          (nextPrimary.unmatchedDelta - prevPrimary.unmatchedDelta)
      )
    );
    nextFeeVariance = round2(
      Math.max(
        0,
        previousBatch.feeVariance +
          (nextPrimary.feeVariance - prevPrimary.feeVariance)
      )
    );
    if (previousBatch.currencyBreakdowns && previousBatch.currencyBreakdowns.length > 0) {
      nextBreakdowns = previousBatch.currencyBreakdowns.map((cb) => {
        const p = prevActiveByCcy.get(cb.currency) ?? {
          unmatchedDelta: 0,
          feeVariance: 0,
        };
        const n = activeByCcy.get(cb.currency) ?? {
          unmatchedDelta: 0,
          feeVariance: 0,
        };
        return {
          ...cb,
          unmatchedDelta: round2(
            Math.max(0, cb.unmatchedDelta + (n.unmatchedDelta - p.unmatchedDelta))
          ),
          feeVariance: round2(
            Math.max(0, cb.feeVariance + (n.feeVariance - p.feeVariance))
          ),
        };
      });
    }
  } else {
    // Deterministic runs derive exact, drift-free remaining variance directly from active exceptions.
    const primaryActive = activeByCcy.get(primaryCurrency) ?? {
      unmatchedDelta: 0,
      feeVariance: 0,
    };
    nextUnmatchedDelta = primaryActive.unmatchedDelta;
    nextFeeVariance = primaryActive.feeVariance;

    if (batch.currencyBreakdowns && batch.currencyBreakdowns.length > 0) {
      nextBreakdowns = batch.currencyBreakdowns.map((cb) => {
        const active = activeByCcy.get(cb.currency) ?? {
          unmatchedDelta: 0,
          feeVariance: 0,
        };
        return {
          ...cb,
          unmatchedDelta: active.unmatchedDelta,
          feeVariance: active.feeVariance,
        };
      });
    }
  }

  const nextStatus =
    openExceptionsCount === 0 && !exceptions.some((e) => e.status === 'flagged')
      ? 'completed'
      : exceptions.some(
          (e) =>
            e.status === 'flagged' ||
            (e.status === 'open' &&
              (e.category === 'unmatched_deposit' ||
                e.category === 'duplicate' ||
                e.category === 'fee_mismatch'))
        )
      ? 'review'
      : 'progress';

  return {
    ...batch,
    status: nextStatus,
    unmatchedDelta: nextUnmatchedDelta,
    feeVariance: nextFeeVariance,
    ...(nextBreakdowns ? { currencyBreakdowns: nextBreakdowns } : {}),
    ledgerExceptionsCount,
    standaloneAnomaliesCount,
    openExceptionsCount,
    resolvedExceptionsCount,
    effectiveMatchRatePct,
  };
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
  return ordered[idx + 1] ?? null;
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

  const clonedBreakdowns = source.currencyBreakdowns?.map((cb) => ({ ...cb }));
  return {
    ...source,
    id: nextId,
    title: `${source.title} (Copy)`,
    createdAtIso: nowIso,
    currency: source.currency ?? fallbackCurrency,
    parentBatchId: source.id,
    exceptions: clonedExceptions,
    ...(clonedBreakdowns ? { currencyBreakdowns: clonedBreakdowns } : {}),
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

    const bankStatusLower = exc.bank.statusLine.toLowerCase();
    const isUnsettledPending = bankStatusLower.includes('pending');
    const lagMatch =
      exc.bank.secondaryLine.match(/(\d+)d\s+lag/i) ??
      exc.aiNote.match(/(\d+)-day\s+lag/i);
    const parsedLagDays = lagMatch?.[1] ? Number.parseInt(lagMatch[1], 10) : null;
    const withinDateWindow =
      exc.category === 'pending_bank_batch' &&
      !isUnsettledPending &&
      parsedLagDays !== null &&
      parsedLagDays <= newRules.dateWindowDays;

    if (withinAmountTolerance || withinFeeTolerance || withinDateWindow) {
      if (exc.category === 'fee_mismatch') {
        autoClearedFee += absDelta;
      } else {
        autoClearedUnmatched += absDelta;
      }
      return;
    }

    const { resolvedAtUtc: _discardedResolvedAt, ...restExc } = exc;
    remainingExceptions.push({
      ...restExc,
      id: `${nextId.toLowerCase()}-exc-${idx + 1}`,
      batchId: nextId,
      status: 'open',
      resolutionNote: '',
      ledger: { ...exc.ledger },
      processor: { ...exc.processor },
      bank: { ...exc.bank },
    });
  });

  const resolvedDeltaCount = Math.max(
    0,
    source.exceptions.length - remainingExceptions.length
  );
  const resolvedLedgerDeltaCount = Math.max(
    0,
    source.exceptions.filter((e) => !e.isStandaloneAnomaly).length -
      remainingExceptions.filter((e) => !e.isStandaloneAnomaly).length
  );
  const nextLedgerExceptionsCount = remainingExceptions.filter(
    (e) => !e.isStandaloneAnomaly
  ).length;
  const nextStandaloneAnomaliesCount = remainingExceptions.filter(
    (e) => e.isStandaloneAnomaly === true
  ).length;
  const nextMatchedCount = Math.min(
    source.ledgerRows,
    source.matchedCount + resolvedLedgerDeltaCount
  );
  const nextMatchRate =
    source.ledgerRows > 0
      ? Number(((nextMatchedCount / source.ledgerRows) * 100).toFixed(1))
      : source.matchRatePct;

  const nextCurrency: CurrencyCode = overrides.currency ?? source.currency ?? 'USD';
  const remainingByCcy = computeExceptionVarianceByCurrency(
    remainingExceptions,
    nextCurrency,
    true
  );

  let nextUnmatchedDelta = Number(
    Math.max(0, source.unmatchedDelta - autoClearedUnmatched).toFixed(2)
  );
  let nextFeeVariance = Number(
    Math.max(0, source.feeVariance - autoClearedFee).toFixed(2)
  );
  let nextBreakdowns = source.currencyBreakdowns?.map((cb) => ({ ...cb }));

  if (!source.isSample) {
    const primaryRemaining = remainingByCcy.get(nextCurrency) ?? {
      unmatchedDelta: 0,
      feeVariance: 0,
    };
    nextUnmatchedDelta = primaryRemaining.unmatchedDelta;
    nextFeeVariance = primaryRemaining.feeVariance;
    if (nextBreakdowns && nextBreakdowns.length > 0) {
      nextBreakdowns = nextBreakdowns.map((cb) => {
        const ccyExc = remainingExceptions.filter(
          (e) => (e.currency ?? nextCurrency) === cb.currency
        );
        const rem = remainingByCcy.get(cb.currency) ?? {
          unmatchedDelta: 0,
          feeVariance: 0,
        };
        const ccyLedgerExc = ccyExc.filter((e) => !e.isStandaloneAnomaly).length;
        const ccyStandalone = ccyExc.filter((e) => e.isStandaloneAnomaly === true).length;
        const clearedForCcy = Math.max(
          0,
          (cb.ledgerExceptionsCount ??
            source.exceptions.filter(
              (e) => (e.currency ?? nextCurrency) === cb.currency && !e.isStandaloneAnomaly
            ).length) - ccyLedgerExc
        );
        const cbMatched = Math.min(cb.ledgerRows, cb.matchedCount + clearedForCcy);
        return {
          ...cb,
          matchedCount: cbMatched,
          matchRatePct:
            cb.ledgerRows > 0
              ? round2(Math.min(100, (cbMatched / cb.ledgerRows) * 100))
              : cb.matchRatePct,
          unmatchedDelta: rem.unmatchedDelta,
          feeVariance: rem.feeVariance,
          exceptionCount: ccyExc.length,
          ledgerExceptionsCount: ccyLedgerExc,
          standaloneAnomaliesCount: ccyStandalone,
        };
      });
    }
  }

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

  const tightenedAny =
    newRules.amountTolerance < source.rules.amountTolerance ||
    newRules.dateWindowDays < source.rules.dateWindowDays ||
    newRules.feeVariancePct < source.rules.feeVariancePct;
  const tightenSuffix = tightenedAny
    ? ' Note: tightening tolerances cannot detect newly broken matches without re-uploading source files.'
    : '';

  return {
    ...source,
    id: nextId,
    title: overrides.title?.trim() || `${source.title} (Re-run)`,
    periodLabel: overrides.periodLabel?.trim() || source.periodLabel,
    dateLabel: formatShortDateLabel(todayIso),
    isoDate: todayIso,
    createdAtIso: nowIso,
    status: nextStatus,
    currency: nextCurrency,
    ...(nextBreakdowns ? { currencyBreakdowns: nextBreakdowns } : {}),
    parentBatchId: source.id,
    rules: { ...newRules },
    matchedCount: nextMatchedCount,
    matchRatePct: nextMatchRate,
    effectiveMatchRatePct: nextMatchRate,
    ledgerExceptionsCount: nextLedgerExceptionsCount,
    standaloneAnomaliesCount: nextStandaloneAnomaliesCount,
    openExceptionsCount: remainingExceptions.length,
    resolvedExceptionsCount: 0,
    unmatchedDelta: nextUnmatchedDelta,
    feeVariance: nextFeeVariance,
    exceptions: remainingExceptions,
    insights: {
      ...source.insights,
      narrative:
        resolvedDeltaCount > 0
          ? `Re-run from ${source.id} with loosened tolerances auto-cleared ${resolvedDeltaCount} prior ${
              resolvedDeltaCount === 1 ? 'exception' : 'exceptions'
            } (${nextMatchRate.toFixed(1)}% match rate).${tightenSuffix}`
          : `Re-run from ${source.id} with adjusted tolerances preserved all ${remainingExceptions.length} open ${
              remainingExceptions.length === 1 ? 'exception' : 'exceptions'
            }.${tightenSuffix}`,
    },
  };
}
