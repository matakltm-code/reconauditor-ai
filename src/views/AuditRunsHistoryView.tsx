import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuditBatch,
  BatchStatus,
  CurrencyCode,
  MatchRules,
} from '../types';
import {
  compareWithPriorBatch,
  sortBatchesNewestFirst,
} from '../lib/batchHistory';
import { formatMoney, formatRulesSummary } from '../lib/formatters';
import { BatchStatusPill, StatusPill } from '../components/StatusPill';
import { RerunToleranceModal } from '../components/RerunToleranceModal';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
} from '../components/ui';

interface AuditRunsHistoryViewProps {
  batches: AuditBatch[];
  currency: CurrencyCode;
  onViewBatch: (batchId: string) => void;
  onStartNewAudit: () => void;
  onLoadDemoData: () => void;
  onDuplicateBatch: (batchId: string) => void;
  onDeleteBatch: (batchId: string) => void;
  onRerunBatch: (
    sourceBatch: AuditBatch,
    newRules: MatchRules,
    overrides: {
      id: string;
      title: string;
      periodLabel: string;
      currency: CurrencyCode;
    }
  ) => void;
}

type StatusFilter = 'all' | BatchStatus;
type SortMode = 'newest' | 'match-low' | 'volume-high';
type StatTooltipId = 'audits' | 'match' | 'anomalies' | null;

export function AuditRunsHistoryView({
  batches,
  currency,
  onViewBatch,
  onStartNewAudit,
  onLoadDemoData,
  onDuplicateBatch,
  onDeleteBatch,
  onRerunBatch,
}: AuditRunsHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [filterOpen, setFilterOpen] = useState(false);
  const [activeTooltip, setActiveTooltip] = useState<StatTooltipId>(null);
  const [pendingDelete, setPendingDelete] = useState<AuditBatch | null>(null);
  const [rerunTarget, setRerunTarget] = useState<AuditBatch | null>(null);

  const statsRef = useRef<HTMLElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeTooltip && !filterOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (activeTooltip && statsRef.current && !statsRef.current.contains(target)) {
        setActiveTooltip(null);
      }
      if (filterOpen && filterRef.current && !filterRef.current.contains(target)) {
        setFilterOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveTooltip(null);
        setFilterOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeTooltip, filterOpen]);

  const kpis = useMemo(() => {
    const completedCount = batches.length;
    const totalRows = batches.reduce((acc, b) => acc + b.ledgerRows, 0);
    const avgMatch =
      batches.length > 0
        ? batches.reduce((acc, b) => acc + b.matchRatePct, 0) / batches.length
        : null;
    const openExceptions = batches.reduce(
      (acc, b) => acc + b.exceptions.filter((e) => e.status === 'open').length,
      0
    );
    const batchesWithOpen = batches.filter((b) =>
      b.exceptions.some((e) => e.status === 'open')
    ).length;

    const hoursReclaimed = batches.reduce(
      (acc, b) => acc + (b.insights?.estimatedHoursSaved ?? 0),
      0
    );
    const totalExceptions = batches.reduce(
      (acc, b) => acc + b.exceptions.length,
      0
    );
    const exceptionRatePct =
      totalRows > 0 ? (totalExceptions / totalRows) * 100 : 0;
    const hasSampleData = batches.some((b) => b.isSample);

    const ordered = sortBatchesNewestFirst(batches);
    const latestDelta =
      ordered.length >= 2
        ? Number((ordered[0].matchRatePct - ordered[1].matchRatePct).toFixed(1))
        : null;

    const varianceByCurrency = new Map<CurrencyCode, number>();
    const addVariance = (ccy: CurrencyCode, amt: number) => {
      if (amt <= 0) return;
      varianceByCurrency.set(ccy, (varianceByCurrency.get(ccy) ?? 0) + amt);
    };
    for (const b of batches) {
      if (b.currencyBreakdowns && b.currencyBreakdowns.length > 0) {
        for (const cb of b.currencyBreakdowns) {
          addVariance(cb.currency, cb.unmatchedDelta + cb.feeVariance);
        }
      } else {
        addVariance(b.currency ?? currency, b.unmatchedDelta + b.feeVariance);
      }
    }
    const varianceTotals = Array.from(varianceByCurrency.entries()).map(
      ([ccy, amount]) => ({ currency: ccy, amount })
    );
    const totalVariance =
      varianceByCurrency.get(currency) ?? varianceTotals[0]?.amount ?? 0;

    return {
      completedCount,
      totalRows,
      avgMatch,
      openExceptions,
      totalVariance,
      varianceTotals,
      batchesWithOpen,
      hoursReclaimed,
      exceptionRatePct,
      hasSampleData,
      latestDelta,
    };
  }, [batches, currency]);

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
        b.periodTag ?? '',
        b.periodLabel,
        b.currency ?? currency,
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

    if (sortMode === 'match-low') {
      return [...list].sort((a, b) => a.matchRatePct - b.matchRatePct);
    }
    if (sortMode === 'volume-high') {
      return [...list].sort((a, b) => b.totalProcessed - a.totalProcessed);
    }
    return sortBatchesNewestFirst(list);
  }, [batches, search, statusFilter, sortMode, currency]);

  const statusCounts = useMemo(() => {
    return {
      all: batches.length,
      completed: batches.filter((b) => b.status === 'completed').length,
      review: batches.filter((b) => b.status === 'review').length,
      progress: batches.filter((b) => b.status === 'progress').length,
    };
  }, [batches]);

  const statusOptions: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: 'All Audits' },
    { id: 'completed', label: 'Completed' },
    { id: 'review', label: 'Review Required' },
    { id: 'progress', label: 'In Progress' },
  ];

  const sortOptions: Array<{ id: SortMode; label: string }> = [
    { id: 'newest', label: 'Newest First' },
    { id: 'match-low', label: 'Lowest Match %' },
    { id: 'volume-high', label: 'Highest Volume' },
  ];

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) + (sortMode !== 'newest' ? 1 : 0);

  const auditsDetail =
    kpis.completedCount === 0
      ? 'No audit runs saved yet'
      : `${kpis.totalRows.toLocaleString()} rows verified across saved runs`;

  const matchDetail =
    kpis.latestDelta === null
      ? 'Run 2+ audits to track match-rate delta'
      : `${kpis.latestDelta > 0 ? '+' : ''}${kpis.latestDelta.toFixed(
          1
        )}% latest vs prior run`;

  const varianceText =
    kpis.varianceTotals.length > 1
      ? kpis.varianceTotals
          .map((v) => formatMoney(v.amount, v.currency, { showCode: true }))
          .join(' · ')
      : kpis.varianceTotals.length === 1
      ? formatMoney(kpis.varianceTotals[0].amount, kpis.varianceTotals[0].currency, {
          showCode: true,
        })
      : formatMoney(0, currency, { showCode: true });

  const anomaliesDetail = `${varianceText} total variance${
    kpis.batchesWithOpen > 0
      ? ` across ${kpis.batchesWithOpen} ${
          kpis.batchesWithOpen === 1 ? 'batch' : 'batches'
        }`
      : ''
  }`;

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 lg:pb-10 flex flex-col gap-gutter-xl">
      {/* Page Header */}
      <PageHeader
        title="Audit Runs & Reconciliation History"
        description="Client-side 3-way settlement verification across Internal Ledger, Payment Processors, and Bank Statements."
        actions={
          <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-gutter-sm sm:gap-gutter-md w-full md:w-auto shrink-0">
            <Button
              variant="secondary"
              icon="upload_file"
              onClick={onStartNewAudit}
              className="min-w-0 px-gutter-sm sm:px-gutter-lg"
            >
              <span className="sm:hidden">Upload Files</span>
              <span className="hidden sm:inline">Upload Source Files</span>
            </Button>
            <Button
              variant="primary"
              icon="add"
              onClick={onStartNewAudit}
              className="min-w-0 px-gutter-sm sm:px-gutter-lg"
            >
              <span className="sm:hidden">New Audit</span>
              <span className="hidden sm:inline">New 3-Way Audit</span>
            </Button>
          </div>
        }
      />

      {/* 3 Inline KPI Cards with clickable icon tooltips */}
      <section
        ref={statsRef}
        aria-label="Reconciliation summary metrics"
        className="grid grid-cols-3 gap-gutter-sm sm:gap-gutter-lg items-stretch"
      >
        <article className="relative h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg md:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-gutter-xs sm:gap-gutter-sm min-w-0">
          <header className="flex items-start justify-between gap-1 sm:gap-gutter-sm">
            <h2 className="font-label text-[11px] sm:text-label-md text-light-on-surface-variant leading-tight truncate">
              <span className="md:hidden">Audits</span>
              <span className="hidden md:inline">Total Audits Completed</span>
            </h2>
            <button
              type="button"
              onClick={() =>
                setActiveTooltip((prev) => (prev === 'audits' ? null : 'audits'))
              }
              aria-label="View Total Audits details"
              aria-expanded={activeTooltip === 'audits'}
              title={auditsDetail}
              className={`inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                activeTooltip === 'audits'
                  ? 'bg-light-primary-container text-light-primary'
                  : 'text-light-primary hover:bg-light-surface-container'
              }`}
            >
              <span
                className="material-symbols-outlined text-[18px] sm:text-title-lg"
                aria-hidden="true"
              >
                inventory_2
              </span>
            </button>
          </header>
          <p className="font-headline text-[22px] sm:text-display-md leading-none text-light-on-surface tabular-nums">
            {kpis.completedCount}
          </p>
          <p className="hidden md:block font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {auditsDetail}
          </p>
          {activeTooltip === 'audits' && (
            <div
              role="tooltip"
              className="absolute left-0 top-[calc(100%+6px)] z-30 w-56 sm:w-64 rounded-lg bg-light-on-surface text-light-surface p-gutter-md shadow-lg text-[12px] leading-snug"
            >
              <div className="font-label text-[11px] opacity-75 mb-0.5">
                Total Audits Completed
              </div>
              <p className="font-body tabular-nums">{auditsDetail}</p>
            </div>
          )}
        </article>

        <article className="relative h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg md:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-gutter-xs sm:gap-gutter-sm min-w-0">
          <header className="flex items-start justify-between gap-1 sm:gap-gutter-sm">
            <h2 className="font-label text-[11px] sm:text-label-md text-light-on-surface-variant leading-tight truncate">
              <span className="md:hidden">Match Rate</span>
              <span className="hidden md:inline">Historical Match Rate</span>
            </h2>
            <button
              type="button"
              onClick={() =>
                setActiveTooltip((prev) => (prev === 'match' ? null : 'match'))
              }
              aria-label="View Historical Match Rate details"
              aria-expanded={activeTooltip === 'match'}
              title={matchDetail}
              className={`inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-success ${
                activeTooltip === 'match'
                  ? 'bg-status-success-container text-status-success'
                  : 'text-status-success hover:bg-light-surface-container'
              }`}
            >
              <span
                className="material-symbols-outlined text-[18px] sm:text-title-lg"
                aria-hidden="true"
              >
                verified
              </span>
            </button>
          </header>
          <p className="font-headline text-[22px] sm:text-display-md leading-none text-light-on-surface tabular-nums">
            {kpis.avgMatch !== null ? `${kpis.avgMatch.toFixed(1)}%` : '—'}
          </p>
          <p
            className={`hidden md:block font-body text-body-sm tabular-nums ${
              kpis.latestDelta === null
                ? 'text-light-on-surface-variant'
                : kpis.latestDelta > 0
                ? 'text-status-success'
                : kpis.latestDelta < 0
                ? 'text-status-danger'
                : 'text-light-on-surface-variant'
            }`}
          >
            {matchDetail}
          </p>
          {activeTooltip === 'match' && (
            <div
              role="tooltip"
              className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+6px)] z-30 w-56 sm:w-64 rounded-lg bg-light-on-surface text-light-surface p-gutter-md shadow-lg text-[12px] leading-snug"
            >
              <div className="font-label text-[11px] opacity-75 mb-0.5">
                Historical Match Rate
              </div>
              <p
                className={`font-body tabular-nums ${
                  kpis.latestDelta === null
                    ? ''
                    : kpis.latestDelta > 0
                    ? 'text-emerald-300'
                    : kpis.latestDelta < 0
                    ? 'text-rose-300'
                    : ''
                }`}
              >
                {matchDetail}
              </p>
            </div>
          )}
        </article>

        <article className="relative h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg md:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-gutter-xs sm:gap-gutter-sm min-w-0">
          <header className="flex items-start justify-between gap-1 sm:gap-gutter-sm">
            <h2 className="font-label text-[11px] sm:text-label-md text-light-on-surface-variant leading-tight truncate">
              <span className="md:hidden">Anomalies</span>
              <span className="hidden md:inline">Unresolved Anomalies</span>
            </h2>
            <button
              type="button"
              onClick={() =>
                setActiveTooltip((prev) =>
                  prev === 'anomalies' ? null : 'anomalies'
                )
              }
              aria-label="View Unresolved Anomalies details"
              aria-expanded={activeTooltip === 'anomalies'}
              title={anomaliesDetail}
              className={`inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-warning ${
                activeTooltip === 'anomalies'
                  ? 'bg-status-warning-container text-status-warning'
                  : 'text-status-warning hover:bg-light-surface-container'
              }`}
            >
              <span
                className="material-symbols-outlined text-[18px] sm:text-title-lg"
                aria-hidden="true"
              >
                flag
              </span>
            </button>
          </header>
          <p className="font-headline text-[22px] sm:text-display-md leading-none text-light-on-surface tabular-nums">
            {kpis.openExceptions}
          </p>
          <p className="hidden md:block font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {anomaliesDetail}
          </p>
          {activeTooltip === 'anomalies' && (
            <div
              role="tooltip"
              className="absolute right-0 top-[calc(100%+6px)] z-30 w-56 sm:w-64 rounded-lg bg-light-on-surface text-light-surface p-gutter-md shadow-lg text-[12px] leading-snug"
            >
              <div className="font-label text-[11px] opacity-75 mb-0.5">
                Unresolved Anomalies
              </div>
              <p className="font-body tabular-nums">{anomaliesDetail}</p>
            </div>
          )}
        </article>
      </section>

      {batches.length === 0 ? (
        <Card padding="lg" className="py-section">
          <EmptyState
            icon="fact_check"
            title="No 3-Way Audits Yet"
            description="Upload an Internal Ledger, Payment Processor report, and Bank Statement to run your first deterministic reconciliation locally in this browser — or load sample demo data to explore."
            action={
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-gutter-sm w-full sm:w-auto pt-gutter-sm">
                <Button
                  variant="primary"
                  size="lg"
                  icon="add"
                  onClick={onStartNewAudit}
                  className="w-full sm:w-auto"
                >
                  Start New Audit
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  icon="dataset"
                  onClick={onLoadDemoData}
                  className="w-full sm:w-auto"
                >
                  Load Sample Demo Data
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          {/* Concise Executive ROI Callout */}
          <section
            aria-label="Executive audit impact summary"
            className="bg-light-primary-container/45 border border-light-primary/20 rounded-lg px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-gutter-xs min-w-0">
              <span
                className="material-symbols-outlined text-[18px] text-light-primary shrink-0"
                aria-hidden="true"
              >
                trending_up
              </span>
              <span className="font-label text-label-md text-light-on-primary-container truncate">
                Executive Impact
              </span>
              {kpis.hasSampleData && (
                <StatusPill tone="info">Demo Showcase</StatusPill>
              )}
            </div>
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-gutter-sm sm:gap-gutter-lg text-[12px] sm:text-body-sm tabular-nums">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1 min-w-0">
                <span className="font-label text-[10.5px] sm:text-[12px] text-light-on-surface-variant truncate">
                  Hours Reclaimed
                </span>
                <span className="font-title text-[14px] sm:text-title-md text-status-success">
                  {kpis.hoursReclaimed.toFixed(1)}h
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1 min-w-0">
                <span className="font-label text-[10.5px] sm:text-[12px] text-light-on-surface-variant truncate">
                  Exception Rate
                </span>
                <span className="font-title text-[14px] sm:text-title-md text-light-on-surface">
                  {kpis.exceptionRatePct.toFixed(2)}%
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1 min-w-0">
                <span className="font-label text-[10.5px] sm:text-[12px] text-light-on-surface-variant truncate">
                  Variance Caught
                </span>
                <span className="font-title text-[14px] sm:text-title-md text-light-primary truncate">
                  {formatMoney(kpis.totalVariance, currency)}
                </span>
              </div>
            </div>
          </section>

      {/* Search Bar & Filter Icon Dropdown */}
      <section
        aria-label="Filter audit runs"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-sm"
      >
        <div className="flex items-center gap-gutter-sm">
          <label className="relative flex items-center flex-1 min-w-0">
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

          <div ref={filterRef} className="relative shrink-0">
            <button
              type="button"
              aria-label="Filter and sort audit runs"
              aria-haspopup="menu"
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((prev) => !prev)}
              className={`relative inline-flex items-center justify-center h-[42px] px-gutter-md gap-gutter-xs rounded-sm border transition-colors duration-120 ease-out font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                filterOpen || activeFilterCount > 0
                  ? 'bg-light-primary-container border-light-primary/40 text-light-on-primary-container'
                  : 'bg-light-surface border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
              }`}
            >
              <span
                className="material-symbols-outlined text-[20px]"
                aria-hidden="true"
              >
                tune
              </span>
              <span className="hidden sm:inline">Filter</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-light-primary text-light-on-primary font-label text-[10px] tabular-nums leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {filterOpen && (
              <div
                role="menu"
                aria-label="Filter and sort options"
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 rounded-lg bg-light-surface border border-light-outline-variant shadow-lg overflow-hidden"
              >
                <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wide">
                    Status
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('all');
                        setSortMode('newest');
                      }}
                      className="font-label text-label-sm text-light-primary hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <div className="py-1 border-b border-light-outline-variant">
                  {statusOptions.map((opt) => {
                    const active = statusFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          setStatusFilter(opt.id);
                          setFilterOpen(false);
                        }}
                        className={`w-full px-gutter-md py-2 flex items-center justify-between text-left font-body text-body-sm transition-colors duration-120 ease-out ${
                          active
                            ? 'bg-light-primary-container/60 text-light-on-primary-container font-medium'
                            : 'text-light-on-surface hover:bg-light-surface-container-low'
                        }`}
                      >
                        <span className="inline-flex items-center gap-gutter-xs">
                          <span
                            className={`material-symbols-outlined text-[16px] ${
                              active ? 'text-light-primary' : 'opacity-0'
                            }`}
                            aria-hidden="true"
                          >
                            check
                          </span>
                          <span>{opt.label}</span>
                        </span>
                        <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                          {statusCounts[opt.id]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wide">
                    Sort By
                  </span>
                </div>
                <div className="py-1">
                  {sortOptions.map((opt) => {
                    const active = sortMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          setSortMode(opt.id);
                          setFilterOpen(false);
                        }}
                        className={`w-full px-gutter-md py-2 flex items-center gap-gutter-xs text-left font-body text-body-sm transition-colors duration-120 ease-out ${
                          active
                            ? 'bg-light-primary-container/60 text-light-on-primary-container font-medium'
                            : 'text-light-on-surface hover:bg-light-surface-container-low'
                        }`}
                      >
                        <span
                          className={`material-symbols-outlined text-[16px] ${
                            active ? 'text-light-primary' : 'opacity-0'
                          }`}
                          aria-hidden="true"
                        >
                          check
                        </span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {(statusFilter !== 'all' || sortMode !== 'newest') && (
          <div className="flex flex-wrap items-center gap-gutter-xs">
            {statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-label text-[11px] text-light-on-surface">
                <span>
                  Status:{' '}
                  {statusOptions.find((o) => o.id === statusFilter)?.label}
                </span>
                <button
                  type="button"
                  aria-label="Clear status filter"
                  onClick={() => setStatusFilter('all')}
                  className="text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <span
                    className="material-symbols-outlined text-[13px] align-middle"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </button>
              </span>
            )}
            {sortMode !== 'newest' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-label text-[11px] text-light-on-surface">
                <span>
                  Sort: {sortOptions.find((o) => o.id === sortMode)?.label}
                </span>
                <button
                  type="button"
                  aria-label="Reset sort order"
                  onClick={() => setSortMode('newest')}
                  className="text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <span
                    className="material-symbols-outlined text-[13px] align-middle"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </button>
              </span>
            )}
          </div>
        )}
      </section>

      {/* Audit Run Cards List */}
      <section aria-label="Audit run batches" className="flex flex-col gap-gutter-lg">
        {filteredBatches.length === 0 ? (
          <Card>
            <EmptyState
              icon="search_off"
              title="No audit batches match your current filter."
              action={
                <Button
                  variant="link"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          </Card>
        ) : (
          filteredBatches.map((batch) => {
            const openCount = batch.exceptions.filter(
              (e) => e.status === 'open'
            ).length;
            const isPrimaryCta = batch.status === 'review';
            const batchCurrency = batch.currency ?? currency;
            const comparison = compareWithPriorBatch(batches, batch);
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
                    <div className="flex flex-wrap items-center gap-gutter-xs sm:gap-gutter-sm">
                      <span className="font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container text-light-on-surface">
                        {batch.id}
                      </span>
                      <span className="font-label text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant">
                        {batchCurrency}
                      </span>
                      {batch.isSample && (
                        <StatusPill tone="info">Sample</StatusPill>
                      )}
                      {batch.parentBatchId && !batch.isSample && (
                        <StatusPill tone="neutral">Re-run</StatusPill>
                      )}
                      <h2 className="font-title text-title-lg text-light-on-surface">
                        {batch.title}
                      </h2>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {batch.periodTag || batch.periodLabel} · {batch.dateLabel} ·{' '}
                      {batch.ledgerRows.toLocaleString()} transactions · Run duration{' '}
                      {batch.runDurationSec.toFixed(1)}s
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
                      {batch.ledgerFileName}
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
                      {formatMoney(batch.totalProcessed, batchCurrency)}
                    </span>
                  </div>
                  <div>
                    <span className="font-label text-label-md text-light-on-surface-variant block">
                      3-Way Match Rate
                    </span>
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span
                        className={`font-title text-title-lg tabular-nums ${
                          batch.matchRatePct >= 97
                            ? 'text-status-success'
                            : 'text-status-info'
                        }`}
                      >
                        {batch.matchRatePct.toFixed(1)}%
                      </span>
                      {comparison && comparison.matchRateDeltaPct !== 0 && (
                        <span
                          className={`font-label text-[11px] tabular-nums ${
                            comparison.matchRateDeltaPct > 0
                              ? 'text-status-success'
                              : 'text-status-danger'
                          }`}
                        >
                          {comparison.matchRateDeltaPct > 0 ? '+' : ''}
                          {comparison.matchRateDeltaPct.toFixed(1)}%
                        </span>
                      )}
                    </div>
                    {(batch.resolvedExceptionsCount ?? 0) > 0 &&
                      batch.effectiveMatchRatePct !== undefined &&
                      batch.effectiveMatchRatePct !== batch.matchRatePct && (
                        <span className="font-label text-[11px] text-light-primary tabular-nums block">
                          Effective {batch.effectiveMatchRatePct.toFixed(1)}%
                        </span>
                      )}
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
                      {formatMoney(batch.unmatchedDelta, batchCurrency)}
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
                      {formatMoney(batch.feeVariance, batchCurrency)}
                    </span>
                  </div>
                </div>

                <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {formatRulesSummary(batch.rules, batchCurrency)}
                  </span>
                  <div className="flex flex-wrap items-center gap-gutter-xs sm:gap-gutter-sm w-full sm:w-auto">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="tune"
                      onClick={() => setRerunTarget(batch)}
                      title="Re-run with adjusted tolerances"
                    >
                      Re-run
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="content_copy"
                      onClick={() => onDuplicateBatch(batch.id)}
                      title="Duplicate audit run"
                    >
                      Duplicate
                    </Button>
                    <Button
                      variant="ghostDanger"
                      size="sm"
                      icon="delete"
                      onClick={() => setPendingDelete(batch)}
                      title="Delete audit run"
                    >
                      Delete
                    </Button>
                    <Button
                      variant={isPrimaryCta ? 'primary' : 'secondary'}
                      onClick={() => onViewBatch(batch.id)}
                      className="w-full sm:w-auto"
                    >
                      View Audit Results
                    </Button>
                  </div>
                </footer>
              </article>
            );
          })
        )}
      </section>
      </>
      )}

      <RerunToleranceModal
        batch={rerunTarget}
        existingBatches={batches}
        defaultCurrency={currency}
        onClose={() => setRerunTarget(null)}
        onConfirm={(src, rules, overrides) => {
          setRerunTarget(null);
          onRerunBatch(src, rules, overrides);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        tone="danger"
        icon="delete"
        title="Delete Audit Run?"
        description={
          pendingDelete
            ? `This will permanently remove ${pendingDelete.id} (${pendingDelete.title}) and its exceptions from browser storage.`
            : ''
        }
        confirmLabel="Delete Run"
        cancelLabel="Cancel"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          onDeleteBatch(id);
        }}
      />
    </main>
  );
}
