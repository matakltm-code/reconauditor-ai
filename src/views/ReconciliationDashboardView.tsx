import { useMemo, useState } from 'react';
import type {
  AuditBatch,
  CurrencyCode,
  WorkspaceSettings,
} from '../types';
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

interface ReconciliationDashboardViewProps {
  batches: AuditBatch[];
  activeBatch: AuditBatch;
  currency: CurrencyCode;
  settings: WorkspaceSettings;
  apiKey: string;
  onSelectBatch: (batchId: string) => void;
  onBackToHistory: () => void;
  onRerunAudit: () => void;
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
  onOpenQueue,
  onUpdateNarrative,
  onLogEvent,
  onNotify,
}: ReconciliationDashboardViewProps) {
  const [filter, setFilter] = useState<TableFilter>('all');
  const [refreshingAi, setRefreshingAi] = useState(false);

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

  const openExceptionsCount = activeBatch.exceptions.filter(
    (e) => e.status === 'open'
  ).length;

  const handleExportCsv = () => {
    downloadCsv(
      `${activeBatch.id}_reconciliation_report.csv`,
      [
        'Batch ID',
        'Reference ID',
        'Channel',
        'Date',
        'Category',
        'Status',
        `Delta (${currency})`,
        'AI Audit Note',
        'Resolution Note',
      ],
      activeBatch.exceptions.map((e) => [
        activeBatch.id,
        e.referenceId,
        e.channel,
        e.isoDate,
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
    const res = await generateBatchInsightNarrative(
      activeBatch,
      apiKey,
      settings.demoMode
    );
    onUpdateNarrative(activeBatch.id, res.text);
    setRefreshingAi(false);
    onNotify(
      res.usedAi ? 'success' : 'info',
      res.usedAi
        ? 'Updated AI Audit Insights via Gemini.'
        : 'Refreshed summary locally (enable BYOK key for live Gemini insights).'
    );
  };

  const dashFilled = Math.max(0, Math.min(100, activeBatch.matchRatePct));
  const dashRemaining = Math.max(0, 100 - dashFilled);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-section flex flex-col gap-gutter-xl">
      {/* Active Batch Header */}
      <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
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
            <BatchStatusPill status={activeBatch.status} />
          </div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Reconciliation Dashboard &amp; Audit Results
          </h1>
        </div>

        <div className="no-print flex flex-wrap items-center gap-gutter-sm w-full lg:w-auto shrink-0">
          <select
            aria-label="Select audit period"
            value={activeBatch.id}
            onChange={(e) => {
              setFilter('all');
              onSelectBatch(e.target.value);
            }}
            className="w-full sm:w-auto rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id} ({b.periodLabel})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              download
            </span>
            <span className="font-label text-label-lg">Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              picture_as_pdf
            </span>
            <span className="font-label text-label-lg">PDF Report</span>
          </button>

          <button
            type="button"
            onClick={onRerunAudit}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              refresh
            </span>
            <span className="font-label text-label-lg">Re-run Audit</span>
          </button>
        </div>
      </section>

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
            {formatMoney(activeBatch.totalProcessed, currency)}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {activeBatch.ledgerRows.toLocaleString()} transactions
          </span>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Fully Reconciled
          </span>
          <p className="font-headline text-headline-lg text-status-success tabular-nums">
            {activeBatch.matchRatePct.toFixed(1)}%
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {formatMoney(activeBatch.matchedVolume, currency)} matched 3-way
          </span>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Unmatched / Discrepancies
          </span>
          <p className="font-headline text-headline-lg text-status-danger tabular-nums">
            {formatMoney(activeBatch.unmatchedDelta, currency)}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {counts.all} flagged {counts.all === 1 ? 'row' : 'rows'}
          </span>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Fee Discrepancies
          </span>
          <p className="font-headline text-headline-lg text-status-warning tabular-nums">
            {formatMoney(activeBatch.feeVariance, currency)}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {counts.fee} gateway {counts.fee === 1 ? 'overcharge' : 'overcharges'}
          </span>
        </article>
      </section>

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
              {activeBatch.bankBatches.toLocaleString()} batches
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
            {formatRulesSummary(activeBatch.rules, currency)}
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
            <div
              role="tablist"
              aria-label="Exception category filter"
              className="no-print flex flex-nowrap overflow-x-auto no-scrollbar max-w-full items-center gap-gutter-xs p-gutter-xs bg-light-surface-container rounded border border-light-outline-variant"
            >
              {[
                { id: 'all' as const, label: `All (${counts.all})` },
                { id: 'unmatched' as const, label: `Unmatched (${counts.unmatched})` },
                { id: 'fee' as const, label: `Fee Anomalies (${counts.fee})` },
                {
                  id: 'pending' as const,
                  label: `Pending Bank Batch (${counts.pending})`,
                },
              ].map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-120 ease-out ${
                      active
                        ? 'bg-light-surface text-light-on-surface shadow-xs'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </header>

          <div className="overflow-x-auto">
            {filteredExceptions.length === 0 ? (
              <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <span
                  className="material-symbols-outlined text-headline-lg text-status-success"
                  aria-hidden="true"
                >
                  verified
                </span>
                <p className="font-title text-title-md text-light-on-surface">
                  No exceptions in this filter category.
                </p>
              </div>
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
                      exc.status !== 'open'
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
                            {formatMoney(exc.delta, currency)}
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
                {counts.all} exceptions ·{' '}
                {activeBatch.bankBatches.toLocaleString()} bank batches
              </span>
            </div>
          </div>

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
            <button
              type="button"
              disabled={refreshingAi}
              onClick={handleRefreshAi}
              className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface text-light-primary border border-light-outline-variant hover:bg-light-primary-container transition-colors duration-120 ease-out font-label text-label-md disabled:opacity-60"
            >
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                {refreshingAi ? 'progress_activity' : 'auto_awesome'}
              </span>
              <span>
                {refreshingAi ? 'Generating Summary...' : 'Generate AI Summary'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenQueue(activeBatch.id)}
              className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container transition-colors duration-120 ease-out font-label text-label-lg"
            >
              Open Resolution Queue ({openExceptionsCount})
            </button>
          </div>
        </aside>
      </section>
    </main>
  );
}
