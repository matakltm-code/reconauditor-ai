import type {
  CurrencyCode,
  MatchRules,
  PrimaryKeyStrategy,
} from '../../types';
import type { WizardAutofillField } from '../../lib/geminiClient';
import { StatusPill } from '../StatusPill';
import { Button } from '../ui';

interface MatchRulesFormProps {
  step3Unlocked: boolean;
  missingStep3Hint: string;
  currency: CurrencyCode;
  byokReady: boolean;
  demoMode: boolean;
  batchId: string;
  batchTitle: string;
  auditNotes: string;
  rules: MatchRules;
  autofillBusy: WizardAutofillField | null;
  autofillUndo: Partial<Record<WizardAutofillField, string>>;
  running: boolean;
  ledgerRowCount: number;
  processorRowCount: number;
  bankRowCount: number;
  onChangeBatchId: (value: string) => void;
  onChangeBatchTitle: (value: string) => void;
  onChangeAuditNotes: (value: string) => void;
  onChangeRules: (updater: (prev: MatchRules) => MatchRules) => void;
  onAutofill: (field: WizardAutofillField) => void;
  onUndoAutofill: (field: WizardAutofillField) => void;
  onRunAudit: () => void;
}

export function MatchRulesForm({
  step3Unlocked,
  missingStep3Hint,
  currency,
  byokReady,
  demoMode,
  batchId,
  batchTitle,
  auditNotes,
  rules,
  autofillBusy,
  autofillUndo,
  running,
  ledgerRowCount,
  processorRowCount,
  bankRowCount,
  onChangeBatchId,
  onChangeBatchTitle,
  onChangeAuditNotes,
  onChangeRules,
  onAutofill,
  onUndoAutofill,
  onRunAudit,
}: MatchRulesFormProps) {
  const renderAutofillButton = (
    field: WizardAutofillField,
    label: string,
    aiTitle: string,
    demoTitle: string
  ) => (
    <button
      type="button"
      disabled={
        !step3Unlocked || autofillBusy === field || (!byokReady && !demoMode)
      }
      onClick={() => onAutofill(field)}
      title={
        byokReady
          ? aiTitle
          : demoMode
          ? demoTitle
          : 'Add a Gemini API key in Settings to autofill'
      }
      aria-label={label}
      className={`absolute right-1.5 inline-flex items-center justify-center w-6 h-6 rounded-sm transition-colors duration-120 disabled:opacity-40 disabled:cursor-not-allowed ${
        byokReady
          ? 'text-light-primary hover:bg-light-primary-container'
          : demoMode
          ? 'text-light-on-surface-variant hover:bg-light-surface-container'
          : 'text-light-outline hover:bg-light-surface-container'
      }`}
    >
      <span
        className={`material-symbols-outlined text-[16px] ${
          autofillBusy === field ? 'animate-spin' : ''
        }`}
        aria-hidden="true"
      >
        {autofillBusy === field
          ? 'progress_activity'
          : byokReady
          ? 'auto_awesome'
          : 'auto_fix_high'}
      </span>
    </button>
  );

  return (
    <section
      id="step-3-rules"
      aria-label="Matching rules configuration"
      className={`scroll-mt-20 bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg ${
        !step3Unlocked ? 'opacity-90' : ''
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
        <div>
          <div className="flex items-center gap-gutter-sm">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Match Rules &amp; Tolerances
            </h2>
            {!step3Unlocked && (
              <StatusPill tone="neutral">
                <span
                  className="material-symbols-outlined text-[13px]"
                  aria-hidden="true"
                >
                  lock
                </span>
                <span>Step 3 Locked</span>
              </StatusPill>
            )}
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {!step3Unlocked
              ? missingStep3Hint
              : 'Configure deterministic matching thresholds before executing the 3-way audit.'}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm sm:w-auto w-full">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant flex items-center justify-between gap-2">
              <span>Batch ID</span>
              {autofillUndo.batchId !== undefined && (
                <button
                  type="button"
                  onClick={() => onUndoAutofill('batchId')}
                  className="inline-flex items-center gap-0.5 text-[11px] font-label text-light-primary hover:underline"
                  title="Revert Batch ID to previous value"
                >
                  <span
                    className="material-symbols-outlined text-[13px]"
                    aria-hidden="true"
                  >
                    undo
                  </span>
                  <span>Undo</span>
                </button>
              )}
            </span>
            <div className="relative flex items-center">
              <input
                type="text"
                disabled={!step3Unlocked}
                value={batchId}
                onChange={(e) => onChangeBatchId(e.target.value)}
                className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-9 py-gutter-xs font-mono text-mono-sm text-light-on-surface disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
              />
              {renderAutofillButton(
                'batchId',
                'Autofill Batch ID',
                'Autofill Batch ID with Gemini (sanitized metadata only)',
                'Suggest Batch ID locally (Demo Mode)'
              )}
            </div>
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant flex items-center justify-between gap-2">
              <span>Batch Title</span>
              {autofillUndo.batchTitle !== undefined && (
                <button
                  type="button"
                  onClick={() => onUndoAutofill('batchTitle')}
                  className="inline-flex items-center gap-0.5 text-[11px] font-label text-light-primary hover:underline"
                  title="Revert Batch Title to previous value"
                >
                  <span
                    className="material-symbols-outlined text-[13px]"
                    aria-hidden="true"
                  >
                    undo
                  </span>
                  <span>Undo</span>
                </button>
              )}
            </span>
            <div className="relative flex items-center">
              <input
                type="text"
                disabled={!step3Unlocked}
                value={batchTitle}
                onChange={(e) => onChangeBatchTitle(e.target.value)}
                className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-9 py-gutter-xs font-body text-body-sm text-light-on-surface disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
              />
              {renderAutofillButton(
                'batchTitle',
                'Autofill Batch Title',
                'Autofill Batch Title with Gemini (sanitized metadata only)',
                'Suggest Batch Title locally (Demo Mode)'
              )}
            </div>
          </label>
        </div>
      </div>

      {/* Optional Audit Notes with Context-Aware Autofill */}
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md text-light-on-surface flex items-center justify-between gap-2">
          <span>
            Audit Notes{' '}
            <span className="font-body text-body-sm text-light-on-surface-variant">
              (optional)
            </span>
          </span>
          {autofillUndo.auditNotes !== undefined && (
            <button
              type="button"
              onClick={() => onUndoAutofill('auditNotes')}
              className="inline-flex items-center gap-0.5 text-[11px] font-label text-light-primary hover:underline"
              title="Revert Audit Notes to previous value"
            >
              <span
                className="material-symbols-outlined text-[13px]"
                aria-hidden="true"
              >
                undo
              </span>
              <span>Undo</span>
            </button>
          )}
        </span>
        <div className="relative flex items-center">
          <input
            type="text"
            disabled={!step3Unlocked}
            value={auditNotes}
            onChange={(e) => onChangeAuditNotes(e.target.value)}
            placeholder="e.g., Monthly multi-channel close scope or reviewer instructions..."
            className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-9 py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
          />
          {renderAutofillButton(
            'auditNotes',
            'Autofill Audit Notes',
            'Generate Audit Notes with Gemini (sanitized metadata only)',
            'Draft Audit Notes locally (Demo Mode)'
          )}
        </div>
        <span className="font-body text-[12px] leading-snug text-light-on-surface-variant">
          {byokReady
            ? 'Sparkle icon uses Gemini with sanitized metadata only (filenames, channels, currencies, counts, tolerances).'
            : demoMode
            ? 'Demo Mode active — suggestion icon drafts locally without calling Gemini.'
            : 'Configure a BYOK Gemini API key in Settings to enable AI autofill.'}
        </span>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface">
            Primary Key Strategy
          </span>
          <select
            disabled={!step3Unlocked}
            value={rules.primaryKeyStrategy}
            onChange={(e) =>
              onChangeRules((r) => ({
                ...r,
                primaryKeyStrategy: e.target.value as PrimaryKeyStrategy,
              }))
            }
            className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
          >
            <option value="exact_id">Exact Transaction ID</option>
            <option value="normalized_ref_amount">
              Normalized Reference + Amount
            </option>
            <option value="payout_batch">Payout Batch Grouping</option>
          </select>
          <span className="font-body text-[12px] leading-snug text-light-on-surface-variant">
            How ledger rows pair with processor records.
          </span>
        </label>

        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface">
            Amount Tolerance
          </span>
          <div className="relative flex items-center">
            <input
              type="number"
              step="0.01"
              min="0"
              disabled={!step3Unlocked}
              value={rules.amountTolerance}
              onChange={(e) =>
                onChangeRules((r) => ({
                  ...r,
                  amountTolerance: Math.max(
                    0,
                    Number.parseFloat(e.target.value) || 0
                  ),
                }))
              }
              className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-14 py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
            />
            <span className="absolute right-3 font-mono text-mono-sm text-light-on-surface-variant pointer-events-none">
              {currency}
            </span>
          </div>
          <span className="font-body text-[12px] leading-snug text-light-on-surface-variant">
            Allows small rounding differences ({currency}).
          </span>
        </label>

        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface">
            Settlement Date Window
          </span>
          <div className="relative flex items-center">
            <input
              type="number"
              min="0"
              max="14"
              disabled={!step3Unlocked}
              value={rules.dateWindowDays}
              onChange={(e) =>
                onChangeRules((r) => ({
                  ...r,
                  dateWindowDays: Math.min(
                    14,
                    Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                  ),
                }))
              }
              className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-16 py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
            />
            <span className="absolute right-3 font-mono text-mono-sm text-light-on-surface-variant pointer-events-none">
              ± days
            </span>
          </div>
          <span className="font-body text-[12px] leading-snug text-light-on-surface-variant">
            Max clearing lag between processor and bank (0–14).
          </span>
        </label>

        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface">
            Fee Variance Threshold
          </span>
          <div className="relative flex items-center">
            <input
              type="number"
              step="0.05"
              min="0"
              max="25"
              disabled={!step3Unlocked}
              value={rules.feeVariancePct}
              onChange={(e) =>
                onChangeRules((r) => ({
                  ...r,
                  feeVariancePct: Math.min(
                    25,
                    Math.max(0, Number.parseFloat(e.target.value) || 0)
                  ),
                }))
              }
              className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-10 py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
            />
            <span className="absolute right-3 font-mono text-mono-sm text-light-on-surface-variant pointer-events-none">
              %
            </span>
          </div>
          <span className="font-body text-[12px] leading-snug text-light-on-surface-variant">
            Flags gateway fee overcharges above contracted rate.
          </span>
        </label>
      </div>

      <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md pt-gutter-lg border-t border-light-outline-variant">
        <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
          {step3Unlocked
            ? `Ready to audit ${ledgerRowCount.toLocaleString()} ledger rows against ${processorRowCount.toLocaleString()} processor rows & ${bankRowCount.toLocaleString()} bank rows.`
            : missingStep3Hint}
        </span>
        <Button
          variant="primary"
          size="lg"
          icon={step3Unlocked ? 'play_arrow' : 'lock'}
          loading={running}
          disabled={!step3Unlocked}
          onClick={onRunAudit}
          className="w-full sm:w-auto"
        >
          {running ? 'Running Audit...' : 'Run 3-Way Audit'}
        </Button>
      </footer>
    </section>
  );
}
