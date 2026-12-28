import { useEffect, useState } from 'react';
import type {
  AuditBatch,
  CurrencyCode,
  MatchRules,
  PrimaryKeyStrategy,
} from '../types';
import { generateUniqueBatchId } from '../lib/batchHistory';
import { Button, Modal } from './ui';

interface RerunToleranceModalProps {
  batch: AuditBatch | null;
  existingBatches: AuditBatch[];
  defaultCurrency: CurrencyCode;
  onClose: () => void;
  onConfirm: (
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

export function RerunToleranceModal({
  batch,
  existingBatches,
  defaultCurrency,
  onClose,
  onConfirm,
}: RerunToleranceModalProps) {
  const [rules, setRules] = useState<MatchRules>({
    primaryKeyStrategy: 'exact_id',
    amountTolerance: 0.05,
    dateWindowDays: 2,
    feeVariancePct: 0.25,
  });
  const [nextId, setNextId] = useState('');
  const [nextTitle, setNextTitle] = useState('');
  const [nextPeriod, setNextPeriod] = useState('');
  const [nextCurrency, setNextCurrency] = useState<CurrencyCode>(defaultCurrency);

  useEffect(() => {
    if (!batch) return;
    const existingIds = new Set(existingBatches.map((b) => b.id));
    setRules({ ...batch.rules });
    setNextId(generateUniqueBatchId(batch.id, 'RERUN', existingIds));
    setNextTitle(`${batch.title.replace(/\s*\(Re-run\)$/i, '')} (Re-run)`);
    setNextPeriod(batch.periodTag || batch.periodLabel);
    setNextCurrency(batch.currency ?? defaultCurrency);
  }, [batch, existingBatches, defaultCurrency]);

  const trimmedId = nextId.trim();
  const isDuplicateId =
    trimmedId.length > 0 &&
    existingBatches.some(
      (b) => b.id.trim().toLowerCase() === trimmedId.toLowerCase()
    );
  const idError =
    trimmedId.length === 0
      ? 'Batch ID is required.'
      : isDuplicateId
      ? 'A batch with this ID already exists. Choose a unique ID.'
      : null;

  return (
    <Modal
      open={Boolean(batch)}
      onClose={onClose}
      title="Re-run with Adjusted Tolerances"
      subtitle={
        batch && (
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Creates a new historical run from{' '}
            <span className="font-mono text-light-on-surface">{batch.id}</span>{' '}
            without altering the original.
          </span>
        )
      }
      size="lg"
      placement="sheet"
      bodyClassName="flex flex-col gap-gutter-md"
      footer={
        batch && (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-gutter-sm">
            <Button variant="secondary" size="sm" onClick={onClose} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="play_arrow"
              disabled={Boolean(idError)}
              onClick={() => {
                if (idError) return;
                onConfirm(batch, rules, {
                  id: trimmedId,
                  title: nextTitle.trim() || `${batch.title} (Re-run)`,
                  periodLabel: nextPeriod.trim() || batch.periodLabel,
                  currency: nextCurrency,
                });
              }}
              className="w-full sm:w-auto"
            >
              Execute Re-run
            </Button>
          </div>
        )
      }
    >
      {batch && (() => {
        const isTightening =
          rules.amountTolerance < batch.rules.amountTolerance ||
          rules.dateWindowDays < batch.rules.dateWindowDays ||
          rules.feeVariancePct < batch.rules.feeVariancePct;
        return (
        <>
          <div className="p-gutter-sm rounded border border-light-outline-variant bg-status-info-container/60 text-on-status-info-container flex items-start gap-gutter-xs">
            <span
              className="material-symbols-outlined text-[16px] shrink-0 mt-0.5"
              aria-hidden="true"
            >
              info
            </span>
            <p className="font-body text-[12px] leading-snug">
              Tolerance re-runs re-evaluate surviving exceptions locally against{' '}
              <strong>loosened</strong> rules (wider amount, fee, or date window).
              Tightening tolerances to detect newly broken matches requires
              re-uploading the original source files in a new audit.
            </p>
          </div>
          {isTightening && (
            <div className="p-gutter-sm rounded border border-status-warning/40 bg-status-warning-container/70 text-on-status-warning-container flex items-start gap-gutter-xs">
              <span
                className="material-symbols-outlined text-[16px] shrink-0 mt-0.5"
                aria-hidden="true"
              >
                warning
              </span>
              <p className="font-body text-[12px] leading-snug">
                One or more values are tighter than{' '}
                <span className="font-mono">{batch.id}</span>. Previously matched
                rows will not be re-flagged without re-uploading the source files.
              </p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                New Batch ID
              </span>
              <input
                type="text"
                value={nextId}
                onChange={(e) => setNextId(e.target.value)}
                aria-invalid={Boolean(idError)}
                className={`rounded-sm border bg-light-surface px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-1 ${
                  idError
                    ? 'border-status-danger focus:border-status-danger focus:ring-status-danger'
                    : 'border-light-outline-variant focus:border-light-primary focus:ring-light-primary'
                }`}
              />
              {idError && (
                <span
                  role="alert"
                  className="font-body text-[11px] text-status-danger"
                >
                  {idError}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                Date / Period Tag
              </span>
              <input
                type="text"
                value={nextPeriod}
                onChange={(e) => setNextPeriod(e.target.value)}
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface">
                Run Title
              </span>
              <input
                type="text"
                value={nextTitle}
                onChange={(e) => setNextTitle(e.target.value)}
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                Primary Key Strategy
              </span>
              <select
                value={rules.primaryKeyStrategy}
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    primaryKeyStrategy: e.target.value as PrimaryKeyStrategy,
                  }))
                }
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              >
                <option value="exact_id">Exact Transaction ID</option>
                <option value="normalized_ref_amount">
                  Normalized Reference + Amount
                </option>
                <option value="payout_batch">Payout Batch Grouping</option>
              </select>
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                Currency
              </span>
              <select
                value={nextCurrency}
                onChange={(e) => setNextCurrency(e.target.value as CurrencyCode)}
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              >
                <option value="USD">USD</option>
                <option value="ETB">ETB</option>
                <option value="EUR">EUR</option>
              </select>
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                Amount Tolerance ({nextCurrency})
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={rules.amountTolerance}
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    amountTolerance: Math.max(
                      0,
                      Number.parseFloat(e.target.value) || 0
                    ),
                  }))
                }
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                Settlement Date Window (± days)
              </span>
              <input
                type="number"
                min="0"
                max="14"
                value={rules.dateWindowDays}
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    dateWindowDays: Math.min(
                      14,
                      Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                    ),
                  }))
                }
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface">
                Fee Variance Threshold (%)
              </span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="25"
                value={rules.feeVariancePct}
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    feeVariancePct: Math.min(
                      25,
                      Math.max(0, Number.parseFloat(e.target.value) || 0)
                    ),
                  }))
                }
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
            </label>
          </div>
        </>
        );
      })()}
    </Modal>
  );
}
