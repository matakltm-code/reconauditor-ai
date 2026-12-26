import { useMemo } from 'react';
import type { AuditBatch, CurrencyCode } from '../types';
import { compareWithPriorBatch, sortBatchesNewestFirst } from '../lib/batchHistory';
import { formatMoney } from '../lib/formatters';
import { BatchStatusPill, StatusPill } from './StatusPill';
import { Button, Modal } from './ui';

interface PreviousAuditsDrawerProps {
  open: boolean;
  onClose: () => void;
  batches: AuditBatch[];
  activeBatchId: string;
  defaultCurrency: CurrencyCode;
  title?: string;
  onSelectBatch: (batchId: string) => void;
  onStartNewAudit?: () => void;
}

export function PreviousAuditsDrawer({
  open,
  onClose,
  batches,
  activeBatchId,
  defaultCurrency,
  title = 'Previous Audits',
  onSelectBatch,
  onStartNewAudit,
}: PreviousAuditsDrawerProps) {
  const ordered = useMemo(() => sortBatchesNewestFirst(batches), [batches]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={
        <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
          {ordered.length} saved {ordered.length === 1 ? 'run' : 'runs'} in browser storage
        </span>
      }
      size="lg"
      placement="sheet"
      bodyClassName="p-0"
      footer={
        <div className="flex items-center justify-between gap-gutter-sm">
          {onStartNewAudit ? (
            <Button
              variant="secondary"
              size="sm"
              icon="add"
              onClick={() => {
                onClose();
                onStartNewAudit();
              }}
            >
              New Audit
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      {ordered.length === 0 ? (
        <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
          No historical audit runs saved yet.
        </div>
      ) : (
        <ul className="divide-y divide-light-outline-variant">
          {ordered.map((batch) => {
            const isActive = batch.id === activeBatchId;
            const comparison = compareWithPriorBatch(batches, batch);
            const batchCurrency = batch.currency ?? defaultCurrency;
            const openCount = batch.exceptions.filter((e) => e.status === 'open').length;

            return (
              <li key={batch.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectBatch(batch.id);
                    onClose();
                  }}
                  className={`w-full text-left px-gutter-lg py-gutter-md flex flex-col gap-gutter-xs transition-colors duration-120 ease-out ${
                    isActive
                      ? 'bg-light-primary-container/70'
                      : 'hover:bg-light-surface-container-low'
                  }`}
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-wrap items-center gap-gutter-xs min-w-0">
                      <span className="font-mono text-mono-sm px-1.5 py-0.5 rounded-sm bg-light-surface border border-light-outline-variant text-light-on-surface">
                        {batch.id}
                      </span>
                      <span className="font-label text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface-container text-light-on-surface-variant">
                        {batchCurrency}
                      </span>
                      {batch.isSample && (
                        <StatusPill tone="info">Sample</StatusPill>
                      )}
                      {batch.parentBatchId && !batch.isSample && (
                        <StatusPill tone="neutral">Re-run</StatusPill>
                      )}
                      {isActive && (
                        <span className="font-label text-[11px] text-light-primary font-semibold">
                          Viewing
                        </span>
                      )}
                    </div>
                    <BatchStatusPill status={batch.status} />
                  </div>

                  <span className="font-title text-title-md text-light-on-surface truncate">
                    {batch.title}
                  </span>

                  <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 font-body text-[12px] text-light-on-surface-variant tabular-nums">
                    <span>{batch.periodTag || batch.periodLabel} · {batch.dateLabel}</span>
                    <span>{batch.processorLabel}</span>
                    <span>{formatMoney(batch.totalProcessed, batchCurrency)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-md pt-0.5 text-[12px] font-label tabular-nums">
                    <span className={batch.matchRatePct >= 97 ? 'text-status-success' : 'text-status-info'}>
                      {batch.matchRatePct.toFixed(1)}% match
                    </span>
                    {comparison && (
                      <span
                        className={
                          comparison.matchRateDeltaPct > 0
                            ? 'text-status-success'
                            : comparison.matchRateDeltaPct < 0
                            ? 'text-status-danger'
                            : 'text-light-on-surface-variant'
                        }
                      >
                        {comparison.matchRateDeltaPct > 0 ? '▲ +' : comparison.matchRateDeltaPct < 0 ? '▼ ' : ''}
                        {comparison.matchRateDeltaPct.toFixed(1)}% vs prior
                      </span>
                    )}
                    <span className={openCount > 0 ? 'text-status-warning' : 'text-light-on-surface-variant'}>
                      {openCount} open {openCount === 1 ? 'exception' : 'exceptions'}
                    </span>
                    {comparison && comparison.exceptionCountDelta !== 0 && (
                      <span
                        className={
                          comparison.exceptionCountDelta < 0
                            ? 'text-status-success'
                            : 'text-status-danger'
                        }
                      >
                        {comparison.exceptionCountDelta > 0
                          ? `+${comparison.exceptionCountDelta}`
                          : comparison.exceptionCountDelta}{' '}
                        vs prior
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
