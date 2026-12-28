import {
  CANONICAL_FIELD_LABELS,
  type CanonicalField,
  type ColumnMapping,
  type ReconciliationSource,
} from '../../types';
import { StatusPill } from '../StatusPill';
import { Button, EmptyState } from '../ui';
import { CANONICAL_OPTIONS, SOURCE_LABELS } from './wizardHelpers';

interface SchemaMappingTableProps {
  step2Unlocked: boolean;
  step2Complete: boolean;
  missingStep2Hint: string;
  missingCoreFields: string[];
  mappingNotice: string;
  displayedMappings: ColumnMapping[];
  totalMappings: number;
  mappedCount: number;
  aiBusy: boolean;
  demoMode: boolean;
  hasApiKey: boolean;
  expandedGroups: Record<ReconciliationSource, boolean>;
  allGroupsExpanded: boolean;
  onToggleGroup: (source: ReconciliationSource) => void;
  onToggleAllGroups: () => void;
  onAiNormalize: () => void;
  onOverrideMapping: (mappingId: string, newField: CanonicalField) => void;
  onContinueToRules: () => void;
}

export function SchemaMappingTable({
  step2Unlocked,
  step2Complete,
  missingStep2Hint,
  missingCoreFields,
  mappingNotice,
  displayedMappings,
  totalMappings,
  mappedCount,
  aiBusy,
  demoMode,
  hasApiKey,
  expandedGroups,
  allGroupsExpanded,
  onToggleGroup,
  onToggleAllGroups,
  onAiNormalize,
  onOverrideMapping,
  onContinueToRules,
}: SchemaMappingTableProps) {
  return (
    <section
      aria-label="Schema mapping preview"
      className={`bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden ${
        !step2Unlocked ? 'opacity-90' : ''
      }`}
    >
      <header className="px-gutter-lg sm:px-gutter-xl py-gutter-lg border-b border-light-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
        <div>
          <div className="flex items-center gap-gutter-sm">
            <h2 className="font-title text-title-lg text-light-on-surface">
              AI Column &amp; Schema Normalization
            </h2>
            {!step2Unlocked && (
              <StatusPill tone="neutral">
                <span
                  className="material-symbols-outlined text-[13px]"
                  aria-hidden="true"
                >
                  lock
                </span>
                <span>Step 2 Locked</span>
              </StatusPill>
            )}
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {!step2Unlocked
              ? missingStep2Hint
              : mappingNotice ||
                'Detected headers from uploaded spreadsheets, documents, and images mapped to canonical reconciliation fields. Override any mapping below.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          {step2Unlocked && displayedMappings.length > 0 && (
            <button
              type="button"
              onClick={onToggleAllGroups}
              className="sm:hidden inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-sm"
            >
              <span
                className="material-symbols-outlined text-[15px]"
                aria-hidden="true"
              >
                {allGroupsExpanded ? 'unfold_less' : 'unfold_more'}
              </span>
              <span>{allGroupsExpanded ? 'Collapse All' : 'Expand All'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={aiBusy || !step2Unlocked}
            onClick={onAiNormalize}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface text-light-primary border border-light-outline-variant hover:bg-light-primary-container transition-colors duration-120 ease-out font-label text-label-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              {aiBusy ? 'progress_activity' : 'auto_awesome'}
            </span>
            <span>
              {aiBusy
                ? 'Normalizing...'
                : demoMode || !hasApiKey
                ? 'Re-run Heuristic Map'
                : 'Normalize with Gemini'}
            </span>
          </button>
          <StatusPill tone={step2Unlocked ? 'info' : 'neutral'} bordered>
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              auto_awesome
            </span>
            <span className="tabular-nums">
              {mappedCount} / {totalMappings} Fields Mapped
            </span>
          </StatusPill>
        </div>
      </header>

      {!step2Unlocked ? (
        <EmptyState
          icon="lock"
          title="Step 2 locked until all 3 sources are uploaded"
          description={missingStep2Hint}
        />
      ) : displayedMappings.length === 0 ? (
        <EmptyState
          icon="table_rows"
          title="No source headers loaded yet"
          description="Upload spreadsheets, documents, or statement images above, or click Load Sample Dataset."
        />
      ) : (
        <>
          {/* Compact collapsible groups by source on mobile (<640px) */}
          <div className="sm:hidden divide-y divide-light-outline-variant">
            {(['ledger', 'processor', 'bank'] as ReconciliationSource[]).map(
              (sourceKey) => {
                const groupRows = displayedMappings.filter(
                  (m) => m.source === sourceKey
                );
                if (groupRows.length === 0) return null;
                const isOpen = expandedGroups[sourceKey];
                const groupMapped = groupRows.filter(
                  (m) => m.canonicalField !== 'ignore'
                ).length;
                const lowConfCount = groupRows.filter(
                  (m) =>
                    !m.overridden &&
                    m.canonicalField !== 'ignore' &&
                    m.confidence < 90
                ).length;

                return (
                  <div key={sourceKey} className="bg-light-surface">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => onToggleGroup(sourceKey)}
                      className="w-full px-gutter-md py-gutter-md flex items-center justify-between gap-gutter-sm bg-light-surface-container-low hover:bg-light-surface-container transition-colors duration-120 ease-out text-left"
                    >
                      <div className="flex items-center gap-gutter-xs min-w-0">
                        <span
                          className="material-symbols-outlined text-[18px] text-light-primary shrink-0"
                          aria-hidden="true"
                        >
                          {sourceKey === 'ledger'
                            ? 'receipt_long'
                            : sourceKey === 'processor'
                            ? 'credit_card'
                            : 'account_balance'}
                        </span>
                        <span className="font-title text-title-md text-light-on-surface truncate">
                          {SOURCE_LABELS[sourceKey]}
                        </span>
                      </div>
                      <div className="flex items-center gap-gutter-xs shrink-0">
                        {lowConfCount > 0 && (
                          <StatusPill tone="warning">
                            <span className="tabular-nums">
                              {lowConfCount} check
                            </span>
                          </StatusPill>
                        )}
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface border border-light-outline-variant text-light-on-surface-variant tabular-nums">
                          {groupMapped}/{groupRows.length}
                        </span>
                        <span
                          className={`material-symbols-outlined text-[18px] text-light-on-surface-variant transition-transform duration-150 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        >
                          expand_more
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="divide-y divide-light-outline-variant border-t border-light-outline-variant">
                        {groupRows.map((m) => (
                          <div
                            key={m.id}
                            className="px-gutter-md py-gutter-sm flex flex-col gap-1.5"
                          >
                            <div className="flex items-center justify-between gap-gutter-xs min-w-0">
                              <div className="flex items-center gap-1 min-w-0 flex-wrap">
                                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface-container text-light-on-surface break-all">
                                  {m.rawHeader}
                                </span>
                                <span
                                  className="text-light-on-surface-variant text-[11px] shrink-0"
                                  aria-hidden="true"
                                >
                                  →
                                </span>
                                <span
                                  className={`font-label text-[11px] px-1.5 py-0.5 rounded-sm border ${
                                    m.canonicalField === 'ignore'
                                      ? 'bg-light-surface text-light-on-surface-variant border-light-outline-variant'
                                      : 'bg-light-primary-container/60 text-light-on-primary-container border-light-primary/25'
                                  }`}
                                >
                                  {CANONICAL_FIELD_LABELS[m.canonicalField]}
                                </span>
                              </div>
                              <StatusPill
                                tone={
                                  m.overridden
                                    ? 'info'
                                    : m.confidence >= 90
                                    ? 'success'
                                    : 'warning'
                                }
                              >
                                <span className="tabular-nums text-[10.5px]">
                                  {m.overridden ? 'Manual' : `${m.confidence}%`}
                                </span>
                              </StatusPill>
                            </div>
                            <div className="flex items-center gap-gutter-sm">
                              <span className="font-mono text-[11px] text-light-on-surface-variant truncate flex-1 min-w-0">
                                {m.sampleValue || ''}
                              </span>
                              <select
                                aria-label={`Canonical field for ${m.rawHeader}`}
                                value={m.canonicalField}
                                onChange={(e) =>
                                  onOverrideMapping(
                                    m.id,
                                    e.target.value as CanonicalField
                                  )
                                }
                                className="shrink-0 max-w-[56%] rounded-sm border border-light-outline-variant bg-light-surface px-gutter-sm py-1 font-body text-[12px] text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                              >
                                {CANONICAL_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {CANONICAL_FIELD_LABELS[opt]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>

          {/* Tablet/Desktop horizontal scroll table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full min-w-[600px] text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                  >
                    Source File
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                  >
                    Detected Header
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                  >
                    Sample Value
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                  >
                    Canonical Field
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap"
                  >
                    Confidence
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {displayedMappings.map((m) => (
                  <tr
                    key={m.id}
                    className="hover:bg-light-surface-container-low transition-colors duration-120 ease-out"
                  >
                    <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-light-on-surface whitespace-nowrap">
                      {SOURCE_LABELS[m.source]}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                      {m.rawHeader}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {m.sampleValue || '—'}
                    </td>
                    <td className="px-gutter-lg py-gutter-md">
                      <select
                        aria-label={`Canonical field for ${m.rawHeader}`}
                        value={m.canonicalField}
                        onChange={(e) =>
                          onOverrideMapping(
                            m.id,
                            e.target.value as CanonicalField
                          )
                        }
                        className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                      >
                        {CANONICAL_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {CANONICAL_FIELD_LABELS[opt]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right">
                      <StatusPill
                        tone={
                          m.overridden
                            ? 'info'
                            : m.confidence >= 90
                            ? 'success'
                            : 'warning'
                        }
                      >
                        <span className="tabular-nums">
                          {m.overridden ? 'Manual' : `${m.confidence}%`}
                        </span>
                      </StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="px-gutter-lg sm:px-gutter-xl py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
            <span className="font-body text-[12px] text-light-on-surface-variant">
              {step2Complete
                ? 'Core columns mapped (Transaction ID, Amount, Date). Ready for match rules.'
                : `Missing required mapping: ${missingCoreFields.join(', ')}.`}
            </span>
            {step2Complete && (
              <Button
                variant="secondary"
                size="sm"
                icon="arrow_downward"
                onClick={onContinueToRules}
              >
                Continue to Match Rules
              </Button>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
