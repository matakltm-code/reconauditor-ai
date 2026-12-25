import { useMemo, useState } from 'react';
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

  const tabs: Array<{ id: SevFilter; label: string }> = [
    { id: 'all', label: 'All Events' },
    { id: 'info', label: 'Info' },
    { id: 'warning', label: 'Warning' },
    { id: 'security', label: 'BYOK Key Events' },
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
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-md flex-1 min-w-0">
          <div
            role="tablist"
            aria-label="Log severity filter"
            className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full items-center gap-gutter-xs p-gutter-xs bg-light-surface-container rounded border border-light-outline-variant"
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
                  className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-md whitespace-nowrap shrink-0 transition-colors duration-120 ease-out ${
                    active
                      ? 'bg-light-surface text-light-on-surface shadow-xs'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <label className="relative flex items-center flex-1 w-full sm:max-w-xs">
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
          Showing {filteredLogs.length} of {logs.length} events · Browser
          session
        </span>
      </section>

      {/* Chronological Activity Table */}
      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left border-collapse">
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
                  className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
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
              {filteredLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-gutter-lg py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No audit log entries match your filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-light-surface-container-low transition-colors duration-120 ease-out"
                  >
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {entry.timestampUtc}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-title text-title-md text-light-on-surface whitespace-nowrap">
                      {entry.eventType}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-light-on-surface-variant">
                      {entry.details}
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right whitespace-nowrap">
                      <LogSeverityPill severity={entry.severity} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
