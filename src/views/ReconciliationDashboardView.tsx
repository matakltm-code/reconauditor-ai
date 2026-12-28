import { useMemo, useState } from 'react';
import type {
  AuditBatch,
  CurrencyCode,
  MatchRules,
  WorkspaceSettings,
} from '../types';
import { compareWithPriorBatch } from '../lib/batchHistory';
import {
  downloadCsv,
  formatMoney,
  formatRulesSummary,
} from '../lib/formatters';
import { generateBatchInsightNarrative } from '../lib/geminiClient';
import {
  BatchStatusPill,
  ExceptionCategoryPill,
  StatusPill,
} from '../components/StatusPill';
import { PreviousAuditsDrawer } from '../components/PreviousAuditsDrawer';
import { RerunToleranceModal } from '../components/RerunToleranceModal';
import {
  Button,
  EmptyState,
  PageHeader,
  SegmentedTabs,
} from '../components/ui';

interface ReconciliationDashboardViewProps {
  batches: AuditBatch[];
  activeBatch: AuditBatch;
  currency: CurrencyCode;
  settings: WorkspaceSettings;
  apiKey: string;
  onSelectBatch: (batchId: string) => void;
  onBackToHistory: () => void;
  onRerunAudit: () => void;
  onRerunWithTolerances: (
    sourceBatch: AuditBatch,
    newRules: MatchRules,
    overrides: {
      id: string;
      title: string;
      periodLabel: string;
      currency: CurrencyCode;
    }
  ) => void;
  onOpenQueue: (batchId: string, exceptionId?: string) => void;
  onUpdateNarrative: (batchId: string, narrative: string) => void;
  onLogEvent: (
    eventType: string,
    details: string,
    severity: 'info' | 'warning' | 'security'
  ) => void;
  onNotify: (tone: 'success' | 'info' | 'warning' | 'danger', text: string) => void;
}

type TableFilter = 'all' | 'unmatched' | 'fee' | 'pending';

export function ReconciliationDashboardView({
  batches,
  activeBatch,
  currency,
  settings,
  apiKey,
  onSelectBatch,
  onBackToHistory,
  onRerunAudit,
  onRerunWithTolerances,
  onOpenQueue,
  onUpdateNarrative,
  onLogEvent,
  onNotify,
}: ReconciliationDashboardViewProps) {
  const [filter, setFilter] = useState<TableFilter>('all');
  const [refreshingAi, setRefreshingAi] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rerunOpen, setRerunOpen] = useState(false);

  const batchCurrency = activeBatch.currency ?? currency;
  const currencyBreakdowns = activeBatch.currencyBreakdowns ?? [];
  const hasMultiCurrency = currencyBreakdowns.length > 1;
  const comparison = useMemo(
    () => compareWithPriorBatch(batches, activeBatch),
    [batches, activeBatch]
  );

  const counts = useMemo(() => {
    const all = activeBatch.exceptions.length;
    const unmatched = activeBatch.exceptions.filter(
      (e) =>
        e.category === 'unmatched_deposit' ||
        e.category === 'duplicate' ||
        e.category === 'partial_refund'
    ).length;
    const fee = activeBatch.exceptions.filter(
      (e) => e.category === 'fee_mismatch'
    ).length;
    const pending = activeBatch.exceptions.filter(
      (e) => e.category === 'pending_bank_batch'
    ).length;
    return { all, unmatched, fee, pending };
  }, [activeBatch.exceptions]);

  const filteredExceptions = useMemo(() => {
    return activeBatch.exceptions.filter((e) => {
      if (filter === 'all') return true;
      if (filter === 'unmatched')
        return (
          e.category === 'unmatched_deposit' ||
          e.category === 'duplicate' ||
          e.category === 'partial_refund'
        );
      if (filter === 'fee') return e.category === 'fee_mismatch';
      return e.category === 'pending_bank_batch';
    });
  }, [activeBatch.exceptions, filter]);

  const openExceptionsCount =
    activeBatch.openExceptionsCount ??
    activeBatch.exceptions.filter((e) => e.status === 'open').length;
  const resolvedExceptionsCount =
    activeBatch.resolvedExceptionsCount ??
    activeBatch.exceptions.filter(
      (e) => e.status === 'matched' || e.status === 'fee_written_off'
    ).length;
  const hasManualResolutions = resolvedExceptionsCount > 0;
  const effectiveMatchRatePct =
    activeBatch.effectiveMatchRatePct ?? activeBatch.matchRatePct;

  const ledgerExceptionsCount =
    activeBatch.ledgerExceptionsCount ??
    activeBatch.exceptions.filter((e) => !e.isStandaloneAnomaly).length;
  const standaloneAnomaliesCount =
    activeBatch.standaloneAnomaliesCount ??
    activeBatch.exceptions.filter((e) => e.isStandaloneAnomaly === true).length;
  const hasStandaloneField =
    activeBatch.standaloneAnomaliesCount !== undefined ||
    activeBatch.exceptions.some((e) => e.isStandaloneAnomaly === true);

  const ledgerFlaggedCount = hasStandaloneField
    ? ledgerExceptionsCount
    : Math.max(0, activeBatch.ledgerRows - activeBatch.matchedCount);
  const extraAnomalyCount = hasStandaloneField
    ? standaloneAnomaliesCount
    : Math.max(0, counts.all - ledgerFlaggedCount);

  const missingPriorCurrencies = useMemo(() => {
    if (!comparison) return [];
    const matched = new Set(comparison.currencyDeltas.map((cd) => cd.currency));
    return currencyBreakdowns
      .map((cb) => cb.currency)
      .filter((ccy) => !matched.has(ccy));
  }, [comparison, currencyBreakdowns]);

  const handleExportCsv = () => {
    downloadCsv(
      `${activeBatch.id}_reconciliation_report.csv`,
      [
        'Batch ID',
        'Reference ID',
        'Channel',
        'Date',
        'Currency',
        'Category',
        'Status',
        'Delta',
        'AI Audit Note',
        'Resolution Note',
      ],
      activeBatch.exceptions.map((e) => [
        activeBatch.id,
        e.referenceId,
        e.channel,
        e.isoDate,
        e.currency ?? batchCurrency,
        e.category,
        e.status,
        e.delta.toFixed(2),
        e.aiNote,
        e.resolutionNote,
      ])
    );
    onLogEvent(
      'REPORT_EXPORTED',
      `Exported reconciliation summary for ${activeBatch.id} (CSV).`,
      'info'
    );
    onNotify('success', `Exported ${activeBatch.id}_reconciliation_report.csv`);
  };

  const handlePrintPdf = () => {
    onLogEvent(
      'REPORT_EXPORTED',
      `Opened print-ready PDF audit report for ${activeBatch.id}.`,
      'info'
    );
    window.print();
  };

  const handleRefreshAi = async () => {
    setRefreshingAi(true);
    try {
      const res = await generateBatchInsightNarrative(
        activeBatch,
        apiKey,
        settings.demoMode
      );
      onUpdateNarrative(activeBatch.id, res.text);
      onNotify(
        res.usedAi ? 'success' : 'info',
        res.usedAi
          ? 'Updated AI Audit Insights via Gemini.'
          : 'Refreshed summary locally (enable BYOK key for live Gemini insights).'
      );
    } catch {
      onNotify('danger', 'Failed to refresh AI audit insights. Please try again.');
    } finally {
      setRefreshingAi(false);
    }
  };

  const dashFilled = Math.max(0, Math.min(100, activeBatch.matchRatePct));
  const dashRemaining = Math.max(0, 100 - dashFilled);
  const gaugeEffectiveLabel =
    hasManualResolutions && effectiveMatchRatePct !== activeBatch.matchRatePct
      ? `Effective ${effectiveMatchRatePct.toFixed(1)}%`
      : null;

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 sm:pb-28 lg:pb-10 mb-safe flex flex-col gap-gutter-xl">
      {/* Active Batch Header */}
      <PageHeader
        title="Reconciliation Dashboard & Audit Results"
        leading={
          <>
            <button
              type="button"
              onClick={onBackToHistory}
              className="no-print inline-flex items-center gap-gutter-xs text-light-primary hover:underline font-label text-label-md"
            >
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                arrow_back
              </span>
              <span>All Batches</span>
            </button>
            <span className="font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container text-light-on-surface">
              {activeBatch.id}
            </span>
            <span className="font-label text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant">
              {hasMultiCurrency ? `Primary: ${batchCurrency}` : batchCurrency}
            </span>
            <BatchStatusPill status={activeBatch.status} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm w-full lg:w-auto">
            <Button
              variant="secondary"
              icon="history"
              onClick={() => setDrawerOpen(true)}
              className="flex-1 sm:flex-none"
            >
              Previous Audits ({batches.length})
            </Button>

            <Button
              variant="secondary"
              icon="download"
              onClick={handleExportCsv}
              disabled={activeBatch.exceptions.length === 0}
              className="flex-1 sm:flex-none"
            >
              Export CSV
            </Button>

            <Button
              variant="secondary"
              icon="picture_as_pdf"
              onClick={handlePrintPdf}
              className="flex-1 sm:flex-none"
            >
              PDF Report
            </Button>

            <Button
              variant="secondary"
              icon="tune"
              onClick={() => setRerunOpen(true)}
              className="flex-1 sm:flex-none"
            >
              Adjust &amp; Re-run
            </Button>

            <Button
              variant="primary"
              icon="add"
              onClick={onRerunAudit}
              className="w-full sm:w-auto"
            >
              New Audit
            </Button>
          </div>
        }
      />

      {/* Time Comparison Strip vs Prior Audit Run */}
      {comparison && (
        <section
          aria-label="Comparison with prior audit run"
          className="bg-light-surface border border-light-outline-variant rounded-lg px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm"
        >
          <div className="flex items-center gap-gutter-xs text-light-on-surface-variant font-label text-label-sm">
            <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">
              compare_arrows
            </span>
            <span>
              Compared to prior run{' '}
              <span className="font-mono text-light-on-surface">
                {comparison.priorBatch.id}
              </span>{' '}
              ({comparison.priorBatch.dateLabel})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-sm tabular-nums">
            <span
              className={
                comparison.matchRateDeltaPct > 0
                  ? 'text-status-success'
                  : comparison.matchRateDeltaPct < 0
                  ? 'text-status-danger'
                  : 'text-light-on-surface-variant'
              }
            >
              Match: {comparison.matchRateDeltaPct > 0 ? '+' : ''}
              {comparison.matchRateDeltaPct.toFixed(1)}%
            </span>
            <span
              className={
                comparison.exceptionCountDelta < 0
                  ? 'text-status-success'
                  : comparison.exceptionCountDelta > 0
                  ? 'text-status-danger'
                  : 'text-light-on-surface-variant'
              }
            >
              Exceptions: {comparison.exceptionCountDelta > 0 ? '+' : ''}
              {comparison.exceptionCountDelta}
            </span>
            <span
              className={
                comparison.openExceptionDelta < 0
                  ? 'text-status-success'
                  : comparison.openExceptionDelta > 0
                  ? 'text-status-danger'
                  : 'text-light-on-surface-variant'
              }
            >
              Open Δ: {comparison.openExceptionDelta > 0 ? '+' : ''}
              {comparison.openExceptionDelta}
            </span>
            {comparison.currencyDeltas.length > 0 ? (
              <>
                {comparison.currencyDeltas.map((cd) => (
                  <span key={cd.currency} className="text-light-on-surface-variant">
                    {comparison.currencyDeltas.length > 1 || missingPriorCurrencies.length > 0
                      ? `${cd.currency} Variance Δ: `
                      : 'Variance Δ: '}
                    {formatMoney(cd.unmatchedDeltaDiff, cd.currency, {
                      signed: true,
                      showCode: true,
                    })}
                  </span>
                ))}
                {missingPriorCurrencies.map((ccy) => (
                  <span key={ccy} className="text-light-on-surface-variant">
                    {ccy} Variance Δ: N/A — different currency
                  </span>
                ))}
              </>
            ) : (
              <span className="text-light-on-surface-variant">
                Variance Δ: N/A — different currency ({comparison.priorCurrency} →{' '}
                {comparison.currency})
              </span>
            )}
          </div>
        </section>
      )}

      {/* 4 KPI Cards */}
      <section
        aria-label="Batch reconciliation KPIs"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch"
      >
        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Total Processed
          </span>
          <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {formatMoney(activeBatch.totalProcessed, batchCurrency)}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {activeBatch.ledgerRows.toLocaleString()} transactions
          </span>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            {hasManualResolutions ? 'Initial Match Rate' : 'Fully Reconciled'}
          </span>
          <p className="font-headline text-headline-lg text-status-success tabular-nums">
            {activeBatch.matchRatePct.toFixed(1)}%
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {activeBatch.matchedCount.toLocaleString()} / {activeBatch.ledgerRows.toLocaleString()} rows ·{' '}
            {formatMoney(activeBatch.matchedVolume, batchCurrency, { showCode: hasMultiCurrency })}
          </span>
          {hasManualResolutions && (
            <span className="font-label text-[11.5px] text-light-primary tabular-nums pt-0.5">
              Effective / Resolved: {effectiveMatchRatePct.toFixed(1)}% ({resolvedExceptionsCount} manually resolved)
            </span>
          )}
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            {hasManualResolutions ? 'Net Remaining Variance' : 'Unmatched / Discrepancies'}
          </span>
          <p className="font-headline text-headline-lg text-status-danger tabular-nums">
            {formatMoney(activeBatch.unmatchedDelta, batchCurrency)}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {extraAnomalyCount > 0
              ? `${ledgerFlaggedCount.toLocaleString()} ledger · ${extraAnomalyCount} standalone`
              : `${openExceptionsCount} open ${openExceptionsCount === 1 ? 'row' : 'rows'}`}
            {hasManualResolutions ? ` · ${resolvedExceptionsCount} resolved` : ''}
          </span>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Fee Discrepancies
          </span>
          <p className="font-headline text-headline-lg text-status-warning tabular-nums">
            {formatMoney(activeBatch.feeVariance, batchCurrency)}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {counts.fee} gateway {counts.fee === 1 ? 'overcharge' : 'overcharges'}
          </span>
        </article>
      </section>

      {/* Per-Currency Breakdown Strip (shown when mixed currencies are present) */}
      {hasMultiCurrency && (
        <section
          aria-label="Breakdown by currency"
          className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
            <div className="flex items-center gap-gutter-xs">
              <span
                className="material-symbols-outlined text-[18px] text-light-primary"
                aria-hidden="true"
              >
                currency_exchange
              </span>
              <h2 className="font-title text-title-md text-light-on-surface">
                Totals Grouped by Currency
              </h2>
            </div>
            <span className="font-body text-[12px] text-light-on-surface-variant">
              Currencies are reported separately — top-level KPIs reflect primary currency ({batchCurrency}).
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
            {currencyBreakdowns.map((cb) => (
              <article
                key={cb.currency}
                className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low/60 flex flex-col gap-gutter-xs tabular-nums"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-sm font-semibold text-light-on-surface">
                    {cb.currency}
                  </span>
                  <span className="font-label text-[11.5px] text-status-success">
                    {cb.matchRatePct.toFixed(1)}% matched
                  </span>
                </div>
                <p className="font-title text-title-lg text-light-on-surface">
                  {formatMoney(cb.totalProcessed, cb.currency)}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 font-body text-[12px] text-light-on-surface-variant">
                  <span>
                    {cb.matchedCount}/{cb.ledgerRows} rows
                    {(cb.standaloneAnomaliesCount ?? 0) > 0
                      ? ` · ${cb.standaloneAnomaliesCount} standalone`
                      : ''}
                  </span>
                  <span className={cb.unmatchedDelta > 0 ? 'text-status-danger' : ''}>
                    Unmatched: {formatMoney(cb.unmatchedDelta, cb.currency)}
                  </span>
                </div>
                {cb.feeVariance > 0 && (
                  <span className="font-body text-[12px] text-status-warning">
                    Fee variance: {formatMoney(cb.feeVariance, cb.currency)}
                  </span>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 3-Source Status Strip + Active Matching Rules */}
      <section
        aria-label="Source status and matching rules"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md"
      >
        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-status-success-container text-on-status-success-container">
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              check_circle
            </span>
            <span className="font-label text-label-md tabular-nums">
              Ledger: {activeBatch.ledgerRows.toLocaleString()} rows
            </span>
          </div>
          <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-status-success-container text-on-status-success-container">
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              check_circle
            </span>
            <span className="font-label text-label-md tabular-nums">
              Processor ({activeBatch.processorLabel}):{' '}
              {activeBatch.processorRows.toLocaleString()} rows
            </span>
          </div>
          <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-status-info-container text-on-status-info-container">
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              account_balance
            </span>
            <span className="font-label text-label-md tabular-nums">
              Bank ({activeBatch.bankLabel}):{' '}
              {activeBatch.bankBatches.toLocaleString()}{' '}
              {activeBatch.bankBatches === 1 ? 'row' : 'rows'}
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant max-w-full lg:shrink-0 tabular-nums">
          <span
            className="material-symbols-outlined text-title-md shrink-0"
            aria-hidden="true"
          >
            tune
          </span>
          <span className="font-label text-label-sm">
            {formatRulesSummary(activeBatch.rules, batchCurrency)}
          </span>
        </span>
      </section>

      {/* Main Split Layout: Exceptions Table + AI Audit Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-xl items-start">
        {/* Left 2/3: Filterable Exceptions & Anomalies Table */}
        <div className="lg:col-span-2 bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
          <header className="p-gutter-lg border-b border-light-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Exceptions &amp; Anomalies
            </h2>
            <SegmentedTabs
              ariaLabel="Exception category filter"
              size="sm"
              className="no-print"
              tabs={[
                { id: 'all', label: 'All', count: counts.all },
                { id: 'unmatched', label: 'Unmatched', count: counts.unmatched },
                { id: 'fee', label: 'Fee Anomalies', count: counts.fee },
                { id: 'pending', label: 'Pending Bank Batch', count: counts.pending },
              ]}
              value={filter}
              onChange={setFilter}
            />
          </header>

          <div className="overflow-x-auto">
            {filteredExceptions.length === 0 ? (
              <EmptyState
                icon="verified"
                iconTone="success"
                title="No exceptions in this filter category."
              />
            ) : (
              <table className="w-full min-w-[560px] text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Transaction ID
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Channel
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Issue Type
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Delta
                    </th>
                    <th
                      scope="col"
                      className="no-print px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredExceptions.map((exc) => {
                    const actionLabel =
                      exc.status === 'flagged'
                        ? 'Flagged'
                        : exc.status !== 'open'
                        ? 'Resolved'
                        : exc.category === 'fee_mismatch'
                        ? 'Review'
                        : exc.category === 'pending_bank_batch'
                        ? 'View Batch'
                        : 'Investigate';
                    return (
                      <tr
                        key={exc.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-120 ease-out"
                      >
                        <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                          {exc.referenceId}
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                          {exc.channel}
                        </td>
                        <td className="px-gutter-lg py-gutter-md">
                          <ExceptionCategoryPill category={exc.category} compact />
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right whitespace-nowrap">
                          <span
                            className={`font-mono text-mono-md tabular-nums ${
                              exc.category === 'fee_mismatch'
                                ? 'text-status-warning'
                                : exc.category === 'pending_bank_batch'
                                ? 'text-light-on-surface'
                                : 'text-status-danger'
                            }`}
                          >
                            {formatMoney(exc.delta, exc.currency ?? batchCurrency, {
                              showCode: true,
                            })}
                          </span>
                        </td>
                        <td className="no-print px-gutter-lg py-gutter-md text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenQueue(activeBatch.id, exc.id)}
                            className="font-label text-label-md text-light-primary hover:underline"
                          >
                            {actionLabel}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right 1/3: AI Audit Insights Panel */}
        <aside
          aria-label="AI Audit Insights"
          className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-lg"
        >
          <header className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <span
                className="material-symbols-outlined text-title-lg text-light-primary"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              <h2 className="font-title text-title-lg text-light-on-surface">
                AI Audit Insights
              </h2>
            </div>
            <StatusPill tone="info">{activeBatch.insights.modelLabel}</StatusPill>
          </header>

          {/* SVG Donut Breakdown */}
          <div className="flex items-center gap-gutter-lg p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant">
            <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
              <svg
                viewBox="0 0 36 36"
                className="w-20 h-20 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="15.9"
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="3.2"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15.9"
                  fill="none"
                  stroke={
                    activeBatch.matchRatePct >= 97
                      ? '#047857'
                      : activeBatch.matchRatePct >= 90
                      ? '#1D4ED8'
                      : '#B45309'
                  }
                  strokeWidth="3.2"
                  strokeDasharray={`${dashFilled} ${dashRemaining}`}
                />
              </svg>
              <span className="absolute font-label text-label-md text-light-on-surface tabular-nums">
                {activeBatch.matchRatePct.toFixed(1)}%
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-title text-title-md text-light-on-surface">
                3-Way Settlement Health
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {activeBatch.matchedCount.toLocaleString()} matched ·{' '}
                {ledgerFlaggedCount.toLocaleString()} ledger{' '}
                {ledgerFlaggedCount === 1 ? 'exception' : 'exceptions'}
                {extraAnomalyCount > 0
                  ? ` · ${extraAnomalyCount.toLocaleString()} standalone ${
                      extraAnomalyCount === 1 ? 'anomaly' : 'anomalies'
                    }`
                  : ''}
              </span>
              <span className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                {activeBatch.ledgerRows.toLocaleString()} ledger rows ·{' '}
                {activeBatch.bankBatches.toLocaleString()} bank{' '}
                {activeBatch.bankBatches === 1 ? 'row' : 'rows'}
                {gaugeEffectiveLabel ? ` · ${gaugeEffectiveLabel}` : ''}
              </span>
            </div>
          </div>

          {activeBatch.auditNotes && (
            <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Audit Scope Note
              </span>
              <p className="font-body text-body-sm text-light-on-surface text-pretty">
                {activeBatch.auditNotes}
              </p>
            </div>
          )}

          {activeBatch.insights.narrative && (
            <div className="p-gutter-md rounded bg-status-info-container border border-light-outline-variant">
              <p className="font-body text-body-sm text-on-status-info-container text-pretty">
                {activeBatch.insights.narrative}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-gutter-md">
            <div className="p-gutter-md rounded border border-light-outline-variant flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-title text-title-md text-light-on-surface">
                  Duplicate Clusters Detected
                </span>
                <StatusPill
                  tone={
                    activeBatch.insights.duplicateClusters > 0
                      ? 'danger'
                      : 'success'
                  }
                >
                  <span className="tabular-nums">
                    {activeBatch.insights.duplicateClusters}{' '}
                    {activeBatch.insights.duplicateClusters === 1
                      ? 'cluster'
                      : 'clusters'}
                  </span>
                </StatusPill>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {activeBatch.insights.duplicateSummary}
              </p>
            </div>

            <div className="p-gutter-md rounded border border-light-outline-variant flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-title text-title-md text-light-on-surface">
                  Estimated Hours Saved
                </span>
                <span className="font-title text-title-md text-status-success tabular-nums">
                  {activeBatch.insights.estimatedHoursSaved.toFixed(1)} hrs
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {activeBatch.insights.hoursSavedSummary}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-col gap-gutter-sm">
            <Button
              variant="secondary"
              size="sm"
              icon="auto_awesome"
              loading={refreshingAi}
              fullWidth
              onClick={handleRefreshAi}
              className="text-light-primary hover:bg-light-primary-container"
            >
              {refreshingAi ? 'Generating Summary...' : 'Generate AI Summary'}
            </Button>

            <Button
              variant="primary"
              fullWidth
              onClick={() => onOpenQueue(activeBatch.id)}
            >
              Open Resolution Queue ({openExceptionsCount})
            </Button>
          </div>
        </aside>
      </section>

      <PreviousAuditsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        batches={batches}
        activeBatchId={activeBatch.id}
        defaultCurrency={currency}
        onSelectBatch={(id) => {
          setFilter('all');
          onSelectBatch(id);
        }}
        onStartNewAudit={onRerunAudit}
      />

      <RerunToleranceModal
        batch={rerunOpen ? activeBatch : null}
        existingBatches={batches}
        defaultCurrency={currency}
        onClose={() => setRerunOpen(false)}
        onConfirm={(src, rules, overrides) => {
          setRerunOpen(false);
          onRerunWithTolerances(src, rules, overrides);
        }}
      />
    </main>
  );
}
