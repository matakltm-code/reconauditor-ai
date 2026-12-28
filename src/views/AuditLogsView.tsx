import { useMemo, useState } from 'react';
import type { AuditLogEvent, LogSeverity } from '../types';
import { downloadCsv } from '../lib/formatters';
import { LogSeverityPill } from '../components/StatusPill';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  SegmentedTabs,
} from '../components/ui';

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
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 lg:pb-10 flex flex-col gap-gutter-xl">
      {/* Header */}
      <PageHeader
        title="Audit Logs & Activity Trail"
        description="Immutable browser-local log of reconciliation runs, schema mappings, rule changes, exports, and masked BYOK API key events."
        actions={
          <Button
            variant="secondary"
            icon="download"
            onClick={handleExport}
            disabled={filteredLogs.length === 0}
            className="w-full sm:w-auto"
          >
            Export Logs CSV
          </Button>
        }
      />

      {/* Filter Bar */}
      <Card
        padding="md"
        aria-label="Filter audit logs"
        className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm sm:gap-gutter-md flex-1 min-w-0">
          <SegmentedTabs
            ariaLabel="Log severity filter"
            layout="grid"
            tabs={tabs}
            value={filter}
            onChange={setFilter}
          />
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
      </Card>

      {/* Activity Feed: Compact cards on mobile, wrapped table on sm+ */}
      <Card padding="none" className="overflow-hidden">
        {filteredLogs.length === 0 ? (
          <EmptyState
            icon="search_off"
            title="No audit log entries match your filter."
            action={
              (filter !== 'all' || search.trim()) && (
                <Button
                  variant="link"
                  onClick={() => {
                    setFilter('all');
                    setSearch('');
                  }}
                >
                  Reset filters
                </Button>
              )
            }
          />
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
                      tabIndex={0}
                      onClick={() => setSelectedLog(entry)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedLog(entry);
                        }
                      }}
                      className="cursor-pointer hover:bg-light-surface-container-low focus:outline-none focus-visible:bg-light-primary-container/30 transition-colors duration-120 ease-out"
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
      </Card>

      {/* Tap-to-Expand Log Detail Drawer / Bottom Sheet */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        {...(selectedLog ? { title: selectedLog.eventType } : {})}
        titleId="log-detail-title"
        size="xl"
        placement="sheet"
        bodyClassName="flex flex-col gap-gutter-md"
        subtitle={
          selectedLog && (
            <>
              <LogSeverityPill severity={selectedLog.severity} />
              <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                {selectedLog.timestampUtc}
              </span>
            </>
          )
        }
        footer={
          selectedLog && (
            <div className="flex items-center justify-between gap-gutter-sm">
              <Button
                variant="secondary"
                size="sm"
                icon="content_copy"
                onClick={() => void handleCopyDetail(selectedLog)}
                className="text-light-primary hover:bg-light-primary-container/40"
              >
                Copy
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedLog(null)}
              >
                Close
              </Button>
            </div>
          )
        }
      >
        {selectedLog && (
          <>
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
          </>
        )}
      </Modal>
    </main>
  );
}
