import { useMemo, useState } from 'react';
import type { AuditBatch, BatchStatus, CurrencyCode } from '../types';
import { formatMoney, formatRulesSummary } from '../lib/formatters';
import { BatchStatusPill, StatusPill } from '../components/StatusPill';

interface AuditRunsHistoryViewProps {
  batches: AuditBatch[];
  currency: CurrencyCode;
  onViewBatch: (batchId: string) => void;
  onStartNewAudit: () => void;
}

type StatusFilter = 'all' | BatchStatus;
type SortMode = 'newest' | 'match-low' | 'volume-high';

export function AuditRunsHistoryView({
  batches,
  currency,
  onViewBatch,
  onStartNewAudit,
}: AuditRunsHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  const kpis = useMemo(() => {
    const baseCompleted = 45; // Q4 historical archive prior to visible batches
    const completedCount = baseCompleted + batches.length;
    const totalRows =
      570120 + batches.reduce((acc, b) => acc + b.ledgerRows, 0);
    const avgMatch =
      batches.length > 0
        ? batches.reduce((acc, b) => acc + b.matchRatePct, 0) / batches.length
        : 98.4;
    const openExceptions = batches.reduce(
      (acc, b) => acc + b.exceptions.filter((e) => e.status === 'open').length,
      0
    );
    const totalVariance = batches.reduce(
      (acc, b) =>
        acc +
        b.unmatchedDelta +
        b.feeVariance,
      0
    );
    const batchesWithOpen = batches.filter((b) =>
      b.exceptions.some((e) => e.status === 'open')
    ).length;

    return {
      completedCount,
      totalRows,
      avgMatch,
      openExceptions,
      totalVariance,
      batchesWithOpen,
    };
  }, [batches]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = batches.filter((b) => {
      const matchesStatus =
        statusFilter === 'all' || b.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      const haystack = [
        b.id,
        b.title,
        b.dateLabel,
        b.processorLabel,
        b.bankLabel,
        b.ledgerFileName,
        b.processorFileName,
        b.bankFileName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'match-low') return a.matchRatePct - b.matchRatePct;
      if (sortMode === 'volume-high') return b.totalProcessed - a.totalProcessed;
      return b.isoDate.localeCompare(a.isoDate) || b.id.localeCompare(a.id);
    });
  }, [batches, search, statusFilter, sortMode]);

  const tabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: 'All Audits' },
    { id: 'completed', label: 'Completed' },
    { id: 'review', label: 'Review Required' },
    { id: 'progress', label: 'In Progress' },
  ];

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-section flex flex-col gap-gutter-xl">
      {/* Page Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
            Audit Runs &amp; Reconciliation History
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Client-side 3-way settlement verification across Internal Ledger,
            Payment Processors, and Bank Statements.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-gutter-sm sm:gap-gutter-md w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={onStartNewAudit}
            className="min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-gutter-sm px-gutter-sm sm:px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-[18px] sm:text-title-md shrink-0"
              aria-hidden="true"
            >
              upload_file
            </span>
            <span className="font-label text-[13px] sm:text-label-lg truncate">
              <span className="sm:hidden">Upload Files</span>
              <span className="hidden sm:inline">Upload Source Files</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onStartNewAudit}
            className="min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-gutter-sm px-gutter-sm sm:px-gutter-lg py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-[18px] sm:text-title-md shrink-0"
              aria-hidden="true"
            >
              add
            </span>
            <span className="font-label text-[13px] sm:text-label-lg truncate">
              <span className="sm:hidden">New Audit</span>
              <span className="hidden sm:inline">New 3-Way Audit</span>
            </span>
          </button>
        </div>
      </section>

      {/* 3 KPI Cards */}
      <section
        aria-label="Reconciliation summary metrics"
        className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch"
      >
        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-md text-light-on-surface-variant">
              Total Audits Completed
            </h2>
            <span
              className="material-symbols-outlined text-title-lg text-light-primary"
              aria-hidden="true"
            >
              inventory_2
            </span>
          </header>
          <p className="font-headline text-display-md text-light-on-surface tabular-nums">
            {kpis.completedCount}
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Q4 2026 · {kpis.totalRows.toLocaleString()} rows verified
          </p>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-md text-light-on-surface-variant">
              Historical Match Rate
            </h2>
            <span
              className="material-symbols-outlined text-title-lg text-status-success"
              aria-hidden="true"
            >
              verified
            </span>
          </header>
          <p className="font-headline text-display-md text-light-on-surface tabular-nums">
            {kpis.avgMatch.toFixed(1)}%
          </p>
          <p className="font-body text-body-sm text-status-success">
            +1.2% vs Q3 2026 baseline
          </p>
        </article>

        <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-md text-light-on-surface-variant">
              Unresolved Anomalies
            </h2>
            <span
              className="material-symbols-outlined text-title-lg text-status-warning"
              aria-hidden="true"
            >
              flag
            </span>
          </header>
          <p className="font-headline text-display-md text-light-on-surface tabular-nums">
            {kpis.openExceptions}
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {formatMoney(kpis.totalVariance, currency)} total variance across{' '}
            {kpis.batchesWithOpen}{' '}
            {kpis.batchesWithOpen === 1 ? 'batch' : 'batches'}
          </p>
        </article>
      </section>

      {/* Filter & Search Bar */}
      <section
        aria-label="Filter audit runs"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-md flex-1">
          <label className="relative flex items-center flex-1 max-w-md">
            <span
              className="material-symbols-outlined text-title-lg text-light-on-surface-variant absolute left-3 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by batch ID, date, or processor..."
              className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </label>

          <div
            role="tablist"
            aria-label="Audit status filter"
            className="flex flex-nowrap items-center gap-gutter-xs p-gutter-xs bg-light-surface-container rounded border border-light-outline-variant overflow-x-auto no-scrollbar max-w-full"
          >
            {tabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-md transition-colors duration-120 ease-out whitespace-nowrap shrink-0 ${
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
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <label
            htmlFor="sort-batches"
            className="font-label text-label-md text-light-on-surface-variant"
          >
            Sort:
          </label>
          <select
            id="sort-batches"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          >
            <option value="newest">Newest First</option>
            <option value="match-low">Lowest Match %</option>
            <option value="volume-high">Highest Volume</option>
          </select>
        </div>
      </section>

      {/* Audit Run Cards List */}
      <section aria-label="Audit run batches" className="flex flex-col gap-gutter-lg">
        {filteredBatches.length === 0 ? (
          <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <span
              className="material-symbols-outlined text-headline-lg text-light-outline"
              aria-hidden="true"
            >
              search_off
            </span>
            <p className="font-title text-title-md text-light-on-surface">
              No audit batches match your current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="font-label text-label-md text-light-primary hover:underline"
            >
              Reset filters
            </button>
          </div>
        ) : (
          filteredBatches.map((batch) => {
            const openCount = batch.exceptions.filter(
              (e) => e.status === 'open'
            ).length;
            const isPrimaryCta = batch.status === 'review';
            const procIcon =
              batch.processorLabel.toLowerCase().includes('telebirr') ||
              batch.processorLabel.toLowerCase().includes('cbe')
                ? 'smartphone'
                : 'credit_card';

            return (
              <article
                key={batch.id}
                className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-md sm:gap-gutter-lg"
              >
                <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <span className="font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container text-light-on-surface">
                        {batch.id}
                      </span>
                      <h2 className="font-title text-title-lg text-light-on-surface">
                        {batch.title}
                      </h2>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {batch.dateLabel} · {batch.ledgerRows.toLocaleString()}{' '}
                      transactions · Run duration {batch.runDurationSec.toFixed(1)}s
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
                    <BatchStatusPill status={batch.status} />
                    {openCount > 0 && (
                      <StatusPill
                        tone={batch.status === 'review' ? 'danger' : 'warning'}
                        bordered
                      >
                        <span className="tabular-nums">
                          {openCount}{' '}
                          {batch.status === 'review' ? 'Exceptions' : 'Pending'}
                        </span>
                      </StatusPill>
                    )}
                  </div>
                </header>

                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-gutter-xs sm:gap-gutter-sm">
                  <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant w-full sm:w-auto">
                    <span
                      className="material-symbols-outlined text-title-md text-light-primary shrink-0"
                      aria-hidden="true"
                    >
                      description
                    </span>
                    <span className="font-label text-label-md truncate">
                      Internal Ledger CSV
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant w-full sm:w-auto">
                    <span
                      className="material-symbols-outlined text-title-md text-light-secondary shrink-0"
                      aria-hidden="true"
                    >
                      {procIcon}
                    </span>
                    <span className="font-label text-label-md truncate">
                      {batch.processorLabel}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant w-full sm:w-auto">
                    <span
                      className="material-symbols-outlined text-title-md text-light-on-surface-variant shrink-0"
                      aria-hidden="true"
                    >
                      account_balance
                    </span>
                    <span className="font-label text-label-md truncate">
                      {batch.bankLabel}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <div>
                    <span className="font-label text-label-md text-light-on-surface-variant block">
                      Total Processed
                    </span>
                    <span className="font-title text-title-lg text-light-on-surface tabular-nums">
                      {formatMoney(batch.totalProcessed, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="font-label text-label-md text-light-on-surface-variant block">
                      3-Way Match Rate
                    </span>
                    <span
                      className={`font-title text-title-lg tabular-nums ${
                        batch.matchRatePct >= 97
                          ? 'text-status-success'
                          : 'text-status-info'
                      }`}
                    >
                      {batch.matchRatePct.toFixed(1)}%
                    </span>
                  </div>
                  <div>
                    <span className="font-label text-label-md text-light-on-surface-variant block">
                      Unmatched Delta
                    </span>
                    <span
                      className={`font-title text-title-lg tabular-nums ${
                        batch.unmatchedDelta > 0
                          ? batch.status === 'review'
                            ? 'text-status-danger'
                            : 'text-status-warning'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {formatMoney(batch.unmatchedDelta, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="font-label text-label-md text-light-on-surface-variant block">
                      Fee Variance
                    </span>
                    <span
                      className={`font-title text-title-lg tabular-nums ${
                        batch.feeVariance > 50
                          ? 'text-status-warning'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {formatMoney(batch.feeVariance, currency)}
                    </span>
                  </div>
                </div>

                <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {formatRulesSummary(batch.rules, currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onViewBatch(batch.id)}
                    className={`w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm border transition-colors duration-120 ease-out font-label text-label-lg ${
                      isPrimaryCta
                        ? 'bg-light-primary text-light-on-primary border-light-primary hover:bg-light-on-primary-container'
                        : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    View Audit Results
                  </button>
                </footer>
              </article>
            );
          })
        )}
      </section>
    </main>
  );
}
