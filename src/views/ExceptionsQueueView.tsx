import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuditBatch,
  AuditException,
  CurrencyCode,
  ExceptionCategory,
  ResolutionStatus,
  ThreeWayLeg,
  WorkspaceSettings,
} from '../types';
import { compareWithPriorBatch } from '../lib/batchHistory';
import {
  downloadCsv,
  formatCurrencySymbol,
  formatMoney,
} from '../lib/formatters';
import { explainExceptionWithGemini } from '../lib/geminiClient';
import { isNoiseException } from '../lib/reconciliation';
import {
  ExceptionCategoryPill,
  ResolutionStatusPill,
} from '../components/StatusPill';
import { PreviousAuditsDrawer } from '../components/PreviousAuditsDrawer';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  SegmentedTabs,
} from '../components/ui';

interface ExceptionsQueueViewProps {
  batches: AuditBatch[];
  initialBatchFilter: string | 'all';
  initialExceptionId: string | null;
  currency: CurrencyCode;
  settings: WorkspaceSettings;
  apiKey: string;
  onResolveException: (
    batchId: string,
    exceptionId: string,
    status: ResolutionStatus,
    note: string
  ) => void;
  onUpdateExceptionNote: (
    batchId: string,
    exceptionId: string,
    note: string
  ) => void;
  onUpdateExceptionAiNote: (
    batchId: string,
    exceptionId: string,
    aiNote: string
  ) => void;
  onStartNewAudit?: () => void;
  onLogEvent: (
    eventType: string,
    details: string,
    severity: 'info' | 'warning' | 'security'
  ) => void;
  onNotify: (tone: 'success' | 'info' | 'warning' | 'danger', text: string) => void;
}

type QueueTab = 'all_open' | ExceptionCategory | 'flagged' | 'resolved';

function legToneClasses(leg: ThreeWayLeg): {
  card: string;
  title: string;
  amount: string;
  secondary: string;
  status: string;
} {
  if (!leg.present && leg.statusTone === 'danger') {
    return {
      card: 'bg-status-danger-container border-light-outline-variant',
      title: 'text-on-status-danger-container',
      amount: 'text-on-status-danger-container',
      secondary: 'text-on-status-danger-container',
      status: 'text-on-status-danger-container',
    };
  }
  const statusColor =
    leg.statusTone === 'success'
      ? 'text-status-success'
      : leg.statusTone === 'warning'
      ? 'text-status-warning'
      : leg.statusTone === 'danger'
      ? 'text-status-danger'
      : leg.statusTone === 'info'
      ? 'text-status-info'
      : 'text-light-on-surface-variant';
  return {
    card: 'bg-light-surface-container-low border-light-outline-variant',
    title: 'text-light-primary',
    amount: 'text-light-on-surface',
    secondary: 'text-light-on-surface-variant',
    status: statusColor,
  };
}

export function ExceptionsQueueView({
  batches,
  initialBatchFilter,
  initialExceptionId,
  currency,
  settings,
  apiKey,
  onResolveException,
  onUpdateExceptionNote,
  onUpdateExceptionAiNote,
  onStartNewAudit,
  onLogEvent,
  onNotify,
}: ExceptionsQueueViewProps) {
  const [tab, setTab] = useState<QueueTab>('all_open');
  const [batchFilter, setBatchFilter] = useState<string>(initialBatchFilter);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialExceptionId
  );
  const [draftNote, setDraftNote] = useState('');
  const [explaining, setExplaining] = useState(false);
  const [hideNoise, setHideNoise] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const noteFlushTimerRef = useRef<number | null>(null);
  const pendingNoteRef = useRef<{
    batchId: string;
    exceptionId: string;
    note: string;
  } | null>(null);

  const onUpdateNoteRef = useRef(onUpdateExceptionNote);
  onUpdateNoteRef.current = onUpdateExceptionNote;
  const prevExceptionIdRef = useRef<string | null>(null);

  const flushPendingNote = useCallback(() => {
    if (noteFlushTimerRef.current !== null) {
      window.clearTimeout(noteFlushTimerRef.current);
      noteFlushTimerRef.current = null;
    }
    if (pendingNoteRef.current) {
      const pending = pendingNoteRef.current;
      pendingNoteRef.current = null;
      onUpdateNoteRef.current(pending.batchId, pending.exceptionId, pending.note);
    }
  }, []);

  useEffect(() => {
    return () => {
      flushPendingNote();
    };
  }, [flushPendingNote]);

  useEffect(() => {
    setBatchFilter(initialBatchFilter);
    setSelectedId(initialExceptionId);
  }, [initialBatchFilter, initialExceptionId]);
  const [pendingAction, setPendingAction] = useState<{
    status: 'fee_written_off' | 'flagged';
    batchId: string;
    exceptionId: string;
    referenceId: string;
    delta: number;
    currency: CurrencyCode;
    note: string;
  } | null>(null);

  const rawExceptions = useMemo<AuditException[]>(() => {
    const src =
      batchFilter === 'all'
        ? batches
        : batches.filter((b) => b.id === batchFilter);
    return src.flatMap((b) => b.exceptions);
  }, [batches, batchFilter]);

  const hiddenNoiseCount = useMemo(
    () => rawExceptions.filter((e) => isNoiseException(e)).length,
    [rawExceptions]
  );

  const allExceptions = useMemo<AuditException[]>(
    () => (hideNoise ? rawExceptions.filter((e) => !isNoiseException(e)) : rawExceptions),
    [rawExceptions, hideNoise]
  );

  const counts = useMemo(() => {
    const open = allExceptions.filter((e) => e.status === 'open');
    return {
      all_open: open.length,
      unmatched_deposit: open.filter((e) => e.category === 'unmatched_deposit')
        .length,
      fee_mismatch: open.filter((e) => e.category === 'fee_mismatch').length,
      partial_refund: open.filter((e) => e.category === 'partial_refund').length,
      duplicate: open.filter((e) => e.category === 'duplicate').length,
      pending_bank_batch: open.filter(
        (e) => e.category === 'pending_bank_batch'
      ).length,
      flagged: allExceptions.filter((e) => e.status === 'flagged').length,
      resolved: allExceptions.filter(
        (e) => e.status === 'matched' || e.status === 'fee_written_off'
      ).length,
    };
  }, [allExceptions]);

  const filteredList = useMemo(() => {
    if (tab === 'flagged') {
      return allExceptions.filter((e) => e.status === 'flagged');
    }
    if (tab === 'resolved') {
      return allExceptions.filter(
        (e) => e.status === 'matched' || e.status === 'fee_written_off'
      );
    }
    const open = allExceptions.filter((e) => e.status === 'open');
    if (tab === 'all_open') return open;
    return open.filter((e) => e.category === tab);
  }, [allExceptions, tab]);

  const selectedException = useMemo(() => {
    const fromFiltered = filteredList.find((e) => e.id === selectedId);
    if (fromFiltered) return fromFiltered;
    return filteredList[0] ?? null;
  }, [filteredList, selectedId]);

  useEffect(() => {
    const nextId = selectedException?.id ?? null;
    if (prevExceptionIdRef.current !== nextId) {
      flushPendingNote();
      prevExceptionIdRef.current = nextId;
    }
    setDraftNote(selectedException?.resolutionNote ?? '');
  }, [flushPendingNote, selectedException?.id, selectedException?.resolutionNote]);

  const selectedBatch = useMemo(() => {
    if (!selectedException) return null;
    return batches.find((b) => b.id === selectedException.batchId) ?? null;
  }, [batches, selectedException]);

  const activeFilterBatch = useMemo(() => {
    if (batchFilter === 'all') return null;
    return batches.find((b) => b.id === batchFilter) ?? null;
  }, [batches, batchFilter]);

  const activeFilterComparison = useMemo(() => {
    if (!activeFilterBatch) return null;
    return compareWithPriorBatch(batches, activeFilterBatch);
  }, [batches, activeFilterBatch]);

  const inspectorCurrency =
    selectedException?.currency ??
    selectedBatch?.currency ??
    activeFilterBatch?.currency ??
    currency;

  const selectedIndex = useMemo(() => {
    if (!selectedException) return -1;
    return filteredList.findIndex((e) => e.id === selectedException.id);
  }, [filteredList, selectedException]);

  const jumpRelative = (offset: number) => {
    if (filteredList.length === 0) return;
    const baseIdx = selectedIndex >= 0 ? selectedIndex : 0;
    const nextIdx = (baseIdx + offset + filteredList.length) % filteredList.length;
    const target = filteredList[nextIdx];
    if (target) setSelectedId(target.id);
  };

  const executeResolve = (
    batchId: string,
    currentId: string,
    status: ResolutionStatus,
    note: string
  ) => {
    const currentIdx = filteredList.findIndex((e) => e.id === currentId);
    const nextCandidate =
      autoAdvance && filteredList.length > 1
        ? filteredList[currentIdx + 1] ?? filteredList[0]
        : null;

    onResolveException(batchId, currentId, status, note);

    if (nextCandidate && nextCandidate.id !== currentId) {
      setSelectedId(nextCandidate.id);
    }
  };

  const handleAction = (status: ResolutionStatus) => {
    if (!selectedException || selectedException.status === status) return;
    flushPendingNote();
    if (status === 'fee_written_off' || status === 'flagged') {
      setPendingAction({
        status,
        batchId: selectedException.batchId,
        exceptionId: selectedException.id,
        referenceId: selectedException.referenceId,
        delta: selectedException.delta,
        currency: selectedException.currency ?? inspectorCurrency,
        note: draftNote,
      });
      return;
    }
    executeResolve(
      selectedException.batchId,
      selectedException.id,
      status,
      draftNote
    );
  };

  const handleExportCsv = () => {
    downloadCsv(
      'reconauditor_exceptions_queue.csv',
      [
        'Batch ID',
        'Reference ID',
        'Channel',
        'Date',
        'Currency',
        'Category',
        'Resolution Status',
        'Delta',
        'AI Audit Note',
        'Resolution Note',
      ],
      filteredList.map((e) => [
        e.batchId,
        e.referenceId,
        e.channel,
        e.isoDate,
        e.currency ?? batches.find((b) => b.id === e.batchId)?.currency ?? currency,
        e.category,
        e.status,
        e.delta.toFixed(2),
        e.aiNote,
        e.resolutionNote,
      ])
    );
    onLogEvent(
      'REPORT_EXPORTED',
      `Exported ${filteredList.length} exceptions from Resolution Queue (CSV).`,
      'info'
    );
    onNotify('success', `Exported ${filteredList.length} exception rows to CSV.`);
  };

  const handleExplainWithAi = async () => {
    if (!selectedException) return;
    setExplaining(true);
    try {
      const res = await explainExceptionWithGemini(
        selectedException,
        apiKey,
        settings.demoMode
      );
      onUpdateExceptionAiNote(
        selectedException.batchId,
        selectedException.id,
        res.note
      );
      onNotify(
        res.usedAi ? 'success' : 'info',
        res.usedAi
          ? `Updated AI note for ${selectedException.referenceId} via Gemini.`
          : settings.demoMode
          ? 'Demo Mode active — showing pre-computed audit explanation.'
          : 'No Gemini API key configured — add a key in Settings for live explanations.'
      );
    } catch {
      onNotify('danger', 'Failed to refresh AI explanation. Please try again.');
    } finally {
      setExplaining(false);
    }
  };

  const tabs: Array<{ id: QueueTab; label: string; count: number }> = [
    { id: 'all_open', label: 'All Open', count: counts.all_open },
    {
      id: 'unmatched_deposit',
      label: 'Unmatched Deposits',
      count: counts.unmatched_deposit,
    },
    { id: 'fee_mismatch', label: 'Fee Mismatches', count: counts.fee_mismatch },
    {
      id: 'partial_refund',
      label: 'Partial Refunds',
      count: counts.partial_refund,
    },
    { id: 'duplicate', label: 'Potential Duplicates', count: counts.duplicate },
    {
      id: 'pending_bank_batch',
      label: 'Pending Bank',
      count: counts.pending_bank_batch,
    },
    { id: 'flagged', label: 'Flagged', count: counts.flagged },
    { id: 'resolved', label: 'Resolved', count: counts.resolved },
  ];

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 lg:pb-10 flex flex-col gap-gutter-xl">
      {/* Header */}
      <PageHeader
        title="Exceptions & Resolution Queue"
        description="Triage unmatched deposits, fee mismatches, partial refunds, and potential duplicates with 3-way row inspection."
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm w-full md:w-auto">
            {batches.length > 0 && (
              <Button
                variant="secondary"
                icon="history"
                onClick={() => setDrawerOpen(true)}
                className="flex-1 sm:flex-none"
              >
                Previous Audits ({batches.length})
              </Button>
            )}
            <select
              aria-label="Filter by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="w-full sm:w-auto rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            >
              <option value="all">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              icon="download"
              onClick={handleExportCsv}
              disabled={filteredList.length === 0}
              className="w-full sm:w-auto"
            >
              Export Exceptions CSV
            </Button>
          </div>
        }
      />

      {/* Scoped Run Breadcrumb & Period Delta Strip */}
      {activeFilterBatch && (
        <section
          aria-label="Scoped audit run comparison"
          className="bg-light-surface border border-light-outline-variant rounded-lg px-gutter-md sm:px-gutter-lg py-gutter-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-xs"
        >
          <div className="flex flex-wrap items-center gap-gutter-xs text-[12px] font-body">
            <button
              type="button"
              onClick={() => {
                setBatchFilter('all');
                setSelectedId(null);
              }}
              className="text-light-primary hover:underline font-label"
            >
              All Audits
            </button>
            <span className="text-light-outline" aria-hidden="true">
              /
            </span>
            <span className="font-mono text-light-on-surface">
              {activeFilterBatch.id}
            </span>
            <span className="font-label text-[10.5px] px-1.5 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant">
              {activeFilterBatch.currency ?? currency}
            </span>
          </div>
          {activeFilterComparison && (
            <div className="flex flex-wrap items-center gap-gutter-md font-label text-[12px] tabular-nums">
              <span className="text-light-on-surface-variant">
                vs {activeFilterComparison.priorBatch.id}:
              </span>
              <span
                className={
                  activeFilterComparison.matchRateDeltaPct > 0
                    ? 'text-status-success'
                    : activeFilterComparison.matchRateDeltaPct < 0
                    ? 'text-status-danger'
                    : 'text-light-on-surface-variant'
                }
              >
                Match {activeFilterComparison.matchRateDeltaPct > 0 ? '+' : ''}
                {activeFilterComparison.matchRateDeltaPct.toFixed(1)}%
              </span>
              <span
                className={
                  activeFilterComparison.openExceptionDelta < 0
                    ? 'text-status-success'
                    : activeFilterComparison.openExceptionDelta > 0
                    ? 'text-status-danger'
                    : 'text-light-on-surface-variant'
                }
              >
                Open {activeFilterComparison.openExceptionDelta > 0 ? '+' : ''}
                {activeFilterComparison.openExceptionDelta}
              </span>
            </div>
          )}
        </section>
      )}

      {/* Category Tabs + Noise Filter Toggle */}
      <section
        aria-label="Exception categories"
        className="flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-sm min-w-0"
      >
        <div className="min-w-0 flex-1">
          <SegmentedTabs
            ariaLabel="Exception queue filter"
            tabs={tabs}
            value={tab}
            onChange={setTab}
          />
        </div>

        <label className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-surface border border-light-outline-variant cursor-pointer select-none shrink-0 self-start md:self-auto">
          <input
            type="checkbox"
            checked={hideNoise}
            onChange={(e) => setHideNoise(e.target.checked)}
            className="w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
          />
          <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
            Hide {formatCurrencySymbol(inspectorCurrency)}0 entries
          </span>
          {hiddenNoiseCount > 0 && hideNoise && (
            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant tabular-nums">
              {hiddenNoiseCount} hidden
            </span>
          )}
        </label>
      </section>

      {/* Split Triage Workspace: Queue List + Side-by-Side 3-Way Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left 5/12: Queue Table */}
        <div className="lg:col-span-5 bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
          {filteredList.length === 0 ? (
            <EmptyState
              icon="task_alt"
              iconTone="success"
              title="No exceptions in this queue."
              description="Switch tabs or batches to review other records."
            />
          ) : (
            <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
              <table className="w-full min-w-[360px] text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant sticky top-0">
                  <tr>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Reference
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Category
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Delta
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredList.map((exc) => {
                    const isSelected = selectedException?.id === exc.id;
                    return (
                      <tr
                        key={exc.id}
                        tabIndex={0}
                        aria-selected={isSelected}
                        onClick={() => setSelectedId(exc.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(exc.id);
                          }
                        }}
                        className={`cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-light-primary transition-colors duration-120 ease-out ${
                          isSelected
                            ? 'bg-light-primary-container'
                            : 'hover:bg-light-surface-container-low'
                        }`}
                      >
                        <td className="px-gutter-md py-gutter-md">
                          <span
                            className={`font-mono text-mono-sm block ${
                              isSelected
                                ? 'text-light-on-primary-container'
                                : 'text-light-on-surface'
                            }`}
                          >
                            {exc.referenceId}
                          </span>
                          <span
                            className={`font-body text-body-sm ${
                              isSelected
                                ? 'text-light-on-primary-container'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {exc.channel} · {exc.dateLabel}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-md">
                          {exc.status !== 'open' ? (
                            <ResolutionStatusPill status={exc.status} />
                          ) : (
                            <ExceptionCategoryPill category={exc.category} />
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right whitespace-nowrap">
                          <span
                            className={`font-mono text-mono-md tabular-nums ${
                              exc.category === 'fee_mismatch'
                                ? 'text-status-warning'
                                : exc.category === 'partial_refund' ||
                                  exc.category === 'pending_bank_batch'
                                ? 'text-light-on-surface'
                                : 'text-status-danger'
                            }`}
                          >
                            {formatMoney(
                              exc.delta,
                              exc.currency ??
                                batches.find((b) => b.id === exc.batchId)?.currency ??
                                currency,
                              { showCode: true }
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Mobile Summary Strip above Inspector */}
        {selectedException && (
          <div className="lg:hidden flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-lg bg-light-surface border border-light-outline-variant shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                {selectedIndex + 1} of {filteredList.length} · {counts.all_open} open
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums truncate">
                Net Variance:{' '}
                {formatMoney(selectedException.delta, inspectorCurrency, {
                  showCode: true,
                })}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => jumpRelative(-1)}
                disabled={filteredList.length <= 1}
                aria-label="Previous exception"
                className="inline-flex items-center gap-0.5 px-gutter-sm py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  chevron_left
                </span>
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => jumpRelative(1)}
                disabled={filteredList.length <= 1}
                aria-label="Next exception"
                className="inline-flex items-center gap-0.5 px-gutter-sm py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface disabled:opacity-40"
              >
                <span>Next</span>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  chevron_right
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Right 7/12: Side-by-Side Comparison Inspector */}
        <aside
          id="exception-inspector"
          aria-label="3-Way Comparison Inspector"
          className="scroll-mt-20 lg:col-span-7 bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-lg"
        >
          {!selectedException ? (
            <div className="py-section text-center flex flex-col items-center gap-gutter-sm">
              <span
                className="material-symbols-outlined text-display-md text-light-outline"
                aria-hidden="true"
              >
                compare_arrows
              </span>
              <p className="font-title text-title-lg text-light-on-surface">
                Select an exception to inspect
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant max-w-sm">
                Compare Internal Ledger, Payment Processor, and Bank Statement
                legs side-by-side before flagging, writing off, or matching.
              </p>
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-start justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
                <div>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <span className="font-mono text-mono-md text-light-on-surface">
                      {selectedException.referenceId}
                    </span>
                    <ExceptionCategoryPill category={selectedException.category} />
                    <ResolutionStatusPill status={selectedException.status} />
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-gutter-xs">
                    Batch {selectedException.batchId} ·{' '}
                    {selectedException.channel} vs.{' '}
                    {selectedBatch?.bankLabel ?? 'Bank Settlement'}
                  </p>
                </div>
                <div className="sm:text-right">
                  <span className="font-label text-label-sm text-light-on-surface-variant block">
                    Net Variance
                  </span>
                  <span
                    className={`font-headline text-headline-md tabular-nums ${
                      selectedException.delta < 0
                        ? selectedException.category === 'fee_mismatch'
                          ? 'text-status-warning'
                          : 'text-status-danger'
                        : 'text-light-on-surface'
                    }`}
                  >
                    {formatMoney(selectedException.delta, inspectorCurrency, {
                      showCode: true,
                    })}
                  </span>
                </div>
              </header>

              {/* 3-Way Row Comparison Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                {[
                  {
                    label: '1. Internal Ledger',
                    leg: selectedException.ledger,
                    labelAccent: 'text-light-primary',
                  },
                  {
                    label: '2. Payment Processor',
                    leg: selectedException.processor,
                    labelAccent: 'text-light-secondary',
                  },
                  {
                    label: '3. Bank Statement',
                    leg: selectedException.bank,
                    labelAccent:
                      !selectedException.bank.present &&
                      selectedException.bank.statusTone === 'danger'
                        ? 'text-on-status-danger-container'
                        : 'text-light-on-surface-variant',
                  },
                ].map(({ label, leg, labelAccent }) => {
                  const cls = legToneClasses(leg);
                  return (
                    <div
                      key={label}
                      className={`p-gutter-md rounded border flex flex-col gap-gutter-xs ${cls.card}`}
                    >
                      <span className={`font-label text-label-sm ${labelAccent}`}>
                        {label}
                      </span>
                      <span
                        className={`font-title text-title-lg tabular-nums ${cls.amount}`}
                      >
                        {leg.amount !== null
                          ? formatMoney(leg.amount, inspectorCurrency, {
                              showCode: true,
                            })
                          : '—'}
                        {label.startsWith('2.') && leg.present ? ' net' : ''}
                      </span>
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${cls.secondary}`}
                      >
                        {leg.secondaryLine}
                      </span>
                      <span className={`font-body text-body-sm ${cls.status}`}>
                        {leg.statusLine}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* AI Reason & Analyst Notes */}
              <div className="p-gutter-md rounded bg-status-info-container border border-light-outline-variant flex items-start justify-between gap-gutter-sm">
                <div className="flex items-start gap-gutter-sm">
                  <span
                    className="material-symbols-outlined text-title-lg text-on-status-info-container shrink-0"
                    aria-hidden="true"
                  >
                    auto_awesome
                  </span>
                  <p className="font-body text-body-sm text-on-status-info-container text-pretty">
                    AI Audit Note: {selectedException.aiNote}
                  </p>
                </div>
                {!settings.demoMode && apiKey && (
                  <button
                    type="button"
                    disabled={explaining}
                    onClick={handleExplainWithAi}
                    className="font-label text-label-sm text-light-primary hover:underline shrink-0 disabled:opacity-60"
                  >
                    {explaining ? 'Analyzing...' : 'Refresh'}
                  </button>
                )}
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">
                  Resolution &amp; Reason Notes
                </span>
                <textarea
                  rows={2}
                  value={draftNote}
                  onChange={(e) => {
                    const nextNote = e.target.value;
                    setDraftNote(nextNote);
                    pendingNoteRef.current = {
                      batchId: selectedException.batchId,
                      exceptionId: selectedException.id,
                      note: nextNote,
                    };
                    if (noteFlushTimerRef.current !== null) {
                      window.clearTimeout(noteFlushTimerRef.current);
                    }
                    noteFlushTimerRef.current = window.setTimeout(() => {
                      flushPendingNote();
                    }, 300);
                  }}
                  placeholder="Add finance controller notes for audit trail..."
                  className="w-full rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>

              {/* Resolution Actions */}
              <footer className="flex flex-col gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <label className="inline-flex items-center gap-gutter-xs cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoAdvance}
                      onChange={(e) => setAutoAdvance(e.target.checked)}
                      className="w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                    />
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Auto-advance to next exception after resolving
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => jumpRelative(1)}
                    disabled={filteredList.length <= 1}
                    className="inline-flex items-center gap-0.5 font-label text-label-sm text-light-primary hover:underline disabled:opacity-40"
                  >
                    <span>Next Exception</span>
                    <span
                      className="material-symbols-outlined text-[16px]"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </button>
                </div>
                <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-gutter-sm">
                  <Button
                    variant="ghostDanger"
                    icon="flag"
                    disabled={selectedException.status === 'flagged'}
                    onClick={() => handleAction('flagged')}
                    className="w-full sm:w-auto"
                  >
                    {selectedException.status === 'flagged'
                      ? 'Flagged for Finance'
                      : 'Flag for Finance'}
                  </Button>
                  <Button
                    variant="secondary"
                    icon="receipt_long"
                    disabled={selectedException.status === 'fee_written_off'}
                    onClick={() => handleAction('fee_written_off')}
                    className="w-full sm:w-auto"
                  >
                    {selectedException.status === 'fee_written_off'
                      ? 'Fee Written Off'
                      : 'Write Off Fee'}
                  </Button>
                  <Button
                    variant="primary"
                    icon="check"
                    disabled={selectedException.status === 'matched'}
                    onClick={() => handleAction('matched')}
                    className="w-full sm:w-auto"
                  >
                    {selectedException.status === 'matched'
                      ? 'Marked Matched'
                      : 'Mark Matched'}
                  </Button>
                </div>
              </footer>
            </>
          )}
        </aside>
      </section>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        tone={pendingAction?.status === 'flagged' ? 'danger' : 'warning'}
        icon={pendingAction?.status === 'flagged' ? 'flag' : 'receipt_long'}
        title={
          pendingAction?.status === 'flagged'
            ? 'Flag Exception for Finance?'
            : 'Write Off Fee Variance?'
        }
        description={
          pendingAction?.status === 'flagged'
            ? 'This will escalate the record for finance controller review and record an audit log entry.'
            : 'This will resolve the variance as a written-off gateway fee and record an audit log entry.'
        }
        details={
          pendingAction && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Reference
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {pendingAction.referenceId} ({pendingAction.batchId})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Net Variance
                </span>
                <span className="font-mono text-mono-sm font-semibold tabular-nums text-light-on-surface">
                  {formatMoney(pendingAction.delta, pendingAction.currency, {
                    showCode: true,
                  })}
                </span>
              </div>
              {pendingAction.note.trim() && (
                <p className="font-body text-[12px] text-light-on-surface-variant pt-1 border-t border-light-outline-variant">
                  Note: &ldquo;{pendingAction.note.trim()}&rdquo;
                </p>
              )}
            </div>
          )
        }
        confirmLabel={
          pendingAction?.status === 'flagged'
            ? 'Confirm Flag'
            : 'Confirm Write-Off'
        }
        cancelLabel="Cancel"
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          if (!pendingAction) return;
          const target = pendingAction;
          setPendingAction(null);
          executeResolve(
            target.batchId,
            target.exceptionId,
            target.status,
            target.note
          );
        }}
      />
      <PreviousAuditsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        batches={batches}
        activeBatchId={batchFilter === 'all' ? '' : batchFilter}
        defaultCurrency={currency}
        title="Filter by Previous Audit"
        onSelectBatch={(id) => {
          setBatchFilter(id);
          setSelectedId(null);
        }}
        {...(onStartNewAudit ? { onStartNewAudit } : {})}
      />
    </main>
  );
}
