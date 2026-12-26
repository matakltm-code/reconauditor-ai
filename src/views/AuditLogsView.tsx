import { useEffect, useMemo, useState } from 'react';
import type { AuditLogEvent, LogSeverity } from '../types';
import { downloadCsv } from '../lib/formatters';
import { LogSeverityPill } from '../components/StatusPill';

interface AuditLogsViewProps {
  logs: AuditLogEvent[];
  onLogEvent: (
    eventType: string,
    details: string,
    severity: LogSeverity
  ) => void;
  onNotify: (tone: 'success' | 'info' | 'warning' | 'danger', text: string) => void;
}

type SevFilter = 'all' | LogSeverity;

export function AuditLogsView({
  logs,
  onLogEvent,
  onNotify,
}: AuditLogsViewProps) {
  const [filter, setFilter] = useState<SevFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogEvent | null>(null);

  useEffect(() => {
    if (!selectedLog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedLog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLog]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      const sevOk = filter === 'all' || entry.severity === filter;
      if (!sevOk) return false;
      if (!q) return true;
      return (
        entry.eventType.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q) ||
        entry.timestampUtc.toLowerCase().includes(q)
      );
    });
  }, [logs, filter, search]);

  const handleExport = () => {
    downloadCsv(
      'reconauditor_audit_logs.csv',
      ['Timestamp (UTC)', 'Event Type', 'Details', 'Severity'],
      filteredLogs.map((l) => [
        l.timestampUtc,
        l.eventType,
        l.details,
        l.severity.toUpperCase(),
      ])
    );
    onLogEvent(
      'REPORT_EXPORTED',
      `Exported ${filteredLogs.length} audit log events (CSV).`,
      'info'
    );
    onNotify('success', `Exported ${filteredLogs.length} audit log entries.`);
  };

  const handleCopyDetail = async (entry: AuditLogEvent) => {
    const text = `[${entry.timestampUtc}] ${entry.eventType} (${entry.severity.toUpperCase()})\n${entry.details}`;
    try {
      await navigator.clipboard.writeText(text);
      onNotify('info', 'Copied log event details to clipboard.');
    } catch {
      onNotify('warning', 'Clipboard unavailable in this browser context.');
    }
  };

  const tabs: Array<{ id: SevFilter; label: string; shortLabel: string }> = [
    { id: 'all', label: 'All Events', shortLabel: 'All' },
    { id: 'info', label: 'Info', shortLabel: 'Info' },
    { id: 'warning', label: 'Warning', shortLabel: 'Warning' },
    { id: 'security', label: 'BYOK Key Events', shortLabel: 'BYOK' },
  ];

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-section flex flex-col gap-gutter-xl">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Audit Logs &amp; Activity Trail
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Immutable browser-local log of reconciliation runs, schema mappings,
            rule changes, exports, and masked BYOK API key events.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              download
            </span>
            <span className="font-label text-label-lg">Export Logs CSV</span>
          </button>
        </div>
      </section>

      {/* Filter Bar */}
      <section
        aria-label="Filter audit logs"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm sm:gap-gutter-md flex-1 min-w-0">
          <div
            role="tablist"
            aria-label="Log severity filter"
            className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 bg-light-surface-container rounded border border-light-outline-variant w-full sm:w-auto"
          >
            {tabs.map((t) => {
              const active = filter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(t.id)}
                  className={`min-w-0 px-1.5 sm:px-gutter-md py-gutter-xs rounded-sm font-label text-[12px] sm:text-label-md whitespace-nowrap transition-colors duration-120 ease-out ${
                    active
                      ? 'bg-light-surface text-light-on-surface shadow-xs'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="sm:hidden">{t.shortLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
          <label className="relative flex items-center flex-1 w-full sm:max-w-xs min-w-0">
            <span
              className="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter event details..."
              className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-9 pr-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </label>
        </div>
        <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums shrink-0">
          Showing {filteredLogs.length} of {logs.length} · Tap any event for details
        </span>
      </section>

      {/* Activity Feed: Compact cards on mobile, wrapped table on sm+ */}
      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="px-gutter-lg py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            No audit log entries match your filter.
          </div>
        ) : (
          <>
            {/* Mobile compact tappable cards */}
            <div className="sm:hidden divide-y divide-light-outline-variant">
              {filteredLogs.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedLog(entry)}
                  className="w-full px-gutter-md py-gutter-md flex flex-col gap-1.5 text-left hover:bg-light-surface-container-low active:bg-light-primary-container/30 transition-colors duration-120 ease-out"
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <span className="font-title text-[14px] leading-snug text-light-on-surface break-words min-w-0">
                      {entry.eventType}
                    </span>
                    <div className="shrink-0">
                      <LogSeverityPill severity={entry.severity} />
                    </div>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 break-words">
                    {entry.details}
                  </p>
                  <div className="flex items-center justify-between gap-gutter-sm pt-0.5">
                    <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums truncate">
                      {entry.timestampUtc}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-label text-[11px] text-light-primary shrink-0">
                      Details
                      <span
                        className="material-symbols-outlined text-[14px]"
                        aria-hidden="true"
                      >
                        chevron_right
                      </span>
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Tablet/Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Timestamp (UTC)
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                    >
                      Event Type
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant"
                    >
                      Details
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Severity
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredLogs.map((entry) => (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedLog(entry)}
                      className="cursor-pointer hover:bg-light-surface-container-low transition-colors duration-120 ease-out"
                    >
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap align-top">
                        {entry.timestampUtc}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-title text-title-md text-light-on-surface break-words align-top max-w-[240px]">
                        {entry.eventType}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-light-on-surface-variant break-words align-top">
                        {entry.details}
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-right whitespace-nowrap align-top">
                        <LogSeverityPill severity={entry.severity} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Tap-to-Expand Log Detail Drawer / Bottom Sheet */}
      {selectedLog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-detail-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-gutter-lg bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="w-full sm:max-w-xl bg-light-surface border border-light-outline-variant rounded-t-xl sm:rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-md">
              <div className="min-w-0 flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <LogSeverityPill severity={selectedLog.severity} />
                  <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                    {selectedLog.timestampUtc}
                  </span>
                </div>
                <h2
                  id="log-detail-title"
                  className="font-title text-title-lg text-light-on-surface break-words"
                >
                  {selectedLog.eventType}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close log details"
                onClick={() => setSelectedLog(null)}
                className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <div className="p-gutter-lg overflow-y-auto flex flex-col gap-gutter-md">
              <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block mb-1">
                  Event Details
                </span>
                <p className="font-body text-body-md text-light-on-surface whitespace-pre-wrap break-words leading-relaxed">
                  {selectedLog.details}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm text-body-sm">
                <div className="p-gutter-sm rounded border border-light-outline-variant">
                  <span className="font-label text-[11px] text-light-on-surface-variant block">
                    Event ID
                  </span>
                  <span className="font-mono text-[12px] text-light-on-surface break-all">
                    {selectedLog.id}
                  </span>
                </div>
                <div className="p-gutter-sm rounded border border-light-outline-variant">
                  <span className="font-label text-[11px] text-light-on-surface-variant block">
                    Scope
                  </span>
                  <span className="font-body text-[12px] text-light-on-surface">
                    Browser-local session
                  </span>
                </div>
              </div>
            </div>

            <footer className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
              <button
                type="button"
                onClick={() => void handleCopyDetail(selectedLog)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface text-light-primary border border-light-outline-variant hover:bg-light-primary-container/40 font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  content_copy
                </span>
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-gutter-lg py-gutter-xs rounded-sm bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}
    </main>
  );
}
