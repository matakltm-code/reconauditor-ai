import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CANONICAL_FIELD_LABELS,
  type AuditBatch,
  type CanonicalField,
  type ColumnMapping,
  type CsvDataset,
  type CurrencyCode,
  type MatchRules,
  type ParseStatus,
  type PrimaryKeyStrategy,
  type ReconciliationSource,
  type WorkspaceSettings,
} from '../types';
import {
  SAMPLE_BANK_CSV,
  SAMPLE_LEDGER_CSV,
  SAMPLE_PROCESSOR_CSV,
} from '../lib/sampleData';
import {
  inferCanonicalMappings,
  isZeroValueUncomputedBatch,
  parseCsvText,
  runThreeWayReconciliation,
} from '../lib/reconciliation';
import {
  ACCEPTED_FILE_INPUT_TYPES,
  formatIngestionLogDetails,
  ingestSourceFile,
  switchSpreadsheetSheet,
} from '../lib/fileParsers';
import { suggestColumnMappings } from '../lib/geminiClient';
import { downloadCsv, formatFileSize } from '../lib/formatters';
import { StatusPill } from '../components/StatusPill';

interface NewAuditWizardViewProps {
  settings: WorkspaceSettings;
  apiKey: string;
  currency: CurrencyCode;
  existingBatchCount: number;
  onBatchCreated: (batch: AuditBatch) => void;
  onLogEvent: (
    eventType: string,
    details: string,
    severity: 'info' | 'warning' | 'security'
  ) => void;
  onNotify: (tone: 'success' | 'info' | 'warning' | 'danger', text: string) => void;
}

interface SlotFeedback {
  busy: boolean;
  status?: ParseStatus;
  fileName?: string;
  format?: string;
  message?: string;
  requiresByok?: boolean;
  previewLines?: string[];
  pageCount?: number;
}

const EMPTY_SLOT_FEEDBACK: SlotFeedback = { busy: false };

const CANONICAL_OPTIONS = Object.keys(
  CANONICAL_FIELD_LABELS
) as CanonicalField[];

const SOURCE_LABELS: Record<ReconciliationSource, string> = {
  ledger: 'Internal Ledger',
  processor: 'Processor Report',
  bank: 'Bank Statement',
};

function createSingleSampleDataset(source: ReconciliationSource): CsvDataset {
  const map: Record<ReconciliationSource, { csv: string; name: string }> = {
    ledger: { csv: SAMPLE_LEDGER_CSV, name: 'ledger_q4_w51.csv' },
    processor: { csv: SAMPLE_PROCESSOR_CSV, name: 'stripe_chapa_w51.csv' },
    bank: { csv: SAMPLE_BANK_CSV, name: 'chase_settlement_w51.csv' },
  };
  const cfg = map[source];
  const parsed = parseCsvText(
    cfg.csv,
    source,
    cfg.name,
    new Blob([cfg.csv]).size,
    true
  );
  return {
    ...parsed,
    meta: {
      format: 'CSV',
      category: 'spreadsheet',
      parserMode: 'sample',
      status: 'parsed_local',
      statusMessage: 'Sample CSV loaded locally.',
      usedAi: false,
    },
  };
}

function createSampleDatasets(): Record<ReconciliationSource, CsvDataset> {
  return {
    ledger: createSingleSampleDataset('ledger'),
    processor: createSingleSampleDataset('processor'),
    bank: createSingleSampleDataset('bank'),
  };
}

function renderSlotStatusPill(ds: CsvDataset | null, fb: SlotFeedback) {
  if (fb.busy) {
    return (
      <StatusPill tone="info">
        <span
          className="material-symbols-outlined text-[14px] animate-spin"
          aria-hidden="true"
        >
          progress_activity
        </span>
        <span>Parsing…</span>
      </StatusPill>
    );
  }
  if (fb.status === 'error') {
    return (
      <StatusPill tone="danger">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
          error
        </span>
        <span>Error</span>
      </StatusPill>
    );
  }
  if (fb.status === 'needs_review') {
    return (
      <StatusPill tone="warning">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
          warning
        </span>
        <span>Needs review</span>
      </StatusPill>
    );
  }
  if (ds) {
    if (ds.meta?.status === 'ai_extracted') {
      return (
        <StatusPill tone="info">
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
            auto_awesome
          </span>
          <span>AI-extracted</span>
        </StatusPill>
      );
    }
    return (
      <StatusPill tone="success">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
          check_circle
        </span>
        <span>{ds.isSample ? 'Sample Loaded' : 'Parsed locally'}</span>
      </StatusPill>
    );
  }
  return <StatusPill tone="neutral">Waiting</StatusPill>;
}

export function NewAuditWizardView({
  settings,
  apiKey,
  currency,
  existingBatchCount,
  onBatchCreated,
  onLogEvent,
  onNotify,
}: NewAuditWizardViewProps) {
  const [initialDatasets] = useState<Record<ReconciliationSource, CsvDataset | null>>(
    () =>
      settings.demoMode
        ? createSampleDatasets()
        : { ledger: null, processor: null, bank: null }
  );
  const [datasets, setDatasets] =
    useState<Record<ReconciliationSource, CsvDataset | null>>(initialDatasets);
  const [slotFeedback, setSlotFeedback] = useState<
    Record<ReconciliationSource, SlotFeedback>
  >({
    ledger: EMPTY_SLOT_FEEDBACK,
    processor: EMPTY_SLOT_FEEDBACK,
    bank: EMPTY_SLOT_FEEDBACK,
  });
  const [mappings, setMappings] = useState<ColumnMapping[]>(() =>
    initialDatasets.ledger && initialDatasets.processor && initialDatasets.bank
      ? inferCanonicalMappings([
          initialDatasets.ledger,
          initialDatasets.processor,
          initialDatasets.bank,
        ])
      : []
  );
  const [rules, setRules] = useState<MatchRules>({
    primaryKeyStrategy: 'exact_id',
    amountTolerance: settings.defaultAmountTolerance,
    dateWindowDays: settings.defaultDateWindowDays,
    feeVariancePct: settings.defaultFeeVariancePct,
  });
  const [batchTitle, setBatchTitle] = useState(
    'Multi-Channel Q4 Settlement Audit'
  );
  const [batchId, setBatchId] = useState(
    `Q4-2026-W${53 + existingBatchCount}`
  );
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [aiBusy, setAiBusy] = useState(false);
  const [schemaNormalized, setSchemaNormalized] = useState(false);
  const [mappingNotice, setMappingNotice] = useState<string>('');
  const [dragTarget, setDragTarget] = useState<ReconciliationSource | null>(null);
  const [running, setRunning] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<
    Record<ReconciliationSource, boolean>
  >({
    ledger: true,
    processor: false,
    bank: false,
  });
  const [previewModal, setPreviewModal] = useState<{
    source: ReconciliationSource;
    fileName: string;
    format: string;
    message: string;
    lines: string[];
  } | null>(null);

  useEffect(() => {
    if (!previewModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewModal]);

  const loadedList = (
    [datasets.ledger, datasets.processor, datasets.bank] as Array<CsvDataset | null>
  ).filter((d): d is CsvDataset => d !== null);

  const allLoaded = Boolean(datasets.ledger && datasets.processor && datasets.bank);
  const mappedCount = mappings.filter((m) => m.canonicalField !== 'ignore').length;
  const hasCoreFields =
    mappings.some((m) => m.canonicalField === 'transaction_id') &&
    mappings.some(
      (m) => m.canonicalField === 'gross_amount' || m.canonicalField === 'net_amount'
    ) &&
    mappings.some((m) => m.canonicalField === 'settlement_date');

  const rebuildMappings = (
    nextDatasets: Record<ReconciliationSource, CsvDataset | null>
  ) => {
    const present = (
      [nextDatasets.ledger, nextDatasets.processor, nextDatasets.bank] as Array<
        CsvDataset | null
      >
    ).filter((d): d is CsvDataset => d !== null);
    setMappings(inferCanonicalMappings(present));
  };

  const handleLoadSample = () => {
    const samples = createSampleDatasets();
    setDatasets(samples);
    setSlotFeedback({
      ledger: EMPTY_SLOT_FEEDBACK,
      processor: EMPTY_SLOT_FEEDBACK,
      bank: EMPTY_SLOT_FEEDBACK,
    });
    setMappings(
      inferCanonicalMappings([samples.ledger, samples.processor, samples.bank])
    );
    setMappingNotice(
      'Loaded Q4 sample dataset (Ledger, Stripe/Chapa/Telebirr/CBEBirr, and Chase).'
    );
    setSchemaNormalized(false);
    setActiveStep(2);
    onLogEvent(
      'SAMPLE_DATASET_LOADED',
      'Loaded 3 sample CSV sources (16 ledger, 15 processor, 4 bank batches).',
      'info'
    );
    onNotify('success', 'Sample dataset ready for schema review and audit.');
  };

  const handleUseSampleForSlot = (source: ReconciliationSource) => {
    const sample = createSingleSampleDataset(source);
    const next = { ...datasets, [source]: sample };
    setDatasets(next);
    setSlotFeedback((prev) => ({ ...prev, [source]: EMPTY_SLOT_FEEDBACK }));
    rebuildMappings(next);
    setSchemaNormalized(false);
    setActiveStep(2);
    setMappingNotice(
      `Loaded sample CSV for ${SOURCE_LABELS[source]}. Review mapped headers below.`
    );
    onLogEvent(
      'SAMPLE_SOURCE_FALLBACK',
      `Loaded sample ${sample.fileName} into ${SOURCE_LABELS[source]} (${sample.rows.length} rows).`,
      'info'
    );
    onNotify('info', `Loaded sample CSV for ${SOURCE_LABELS[source]}.`);
  };

  const handleClearSample = () => {
    setDatasets({ ledger: null, processor: null, bank: null });
    setSlotFeedback({
      ledger: EMPTY_SLOT_FEEDBACK,
      processor: EMPTY_SLOT_FEEDBACK,
      bank: EMPTY_SLOT_FEEDBACK,
    });
    setMappings([]);
    setSchemaNormalized(false);
    setMappingNotice(
      'All source files cleared. Upload 3 files (CSV, TSV, XLSX, PDF, DOCX, TXT, RTF, or scanned image) or click Load Sample Dataset.'
    );
    setActiveStep(1);
    onLogEvent(
      'DATASETS_CLEARED',
      'Cleared uploaded and sample sources from the 3-way audit wizard.',
      'info'
    );
    onNotify('info', 'Cleared all source files. Ready for fresh uploads.');
  };

  const processFile = async (source: ReconciliationSource, file: File) => {
    setSlotFeedback((prev) => ({
      ...prev,
      [source]: { busy: true, fileName: file.name },
    }));

    const result = await ingestSourceFile({
      file,
      source,
      apiKey,
      demoMode: settings.demoMode,
    });

    if (result.ok && result.dataset) {
      const next = { ...datasets, [source]: result.dataset };
      setDatasets(next);
      setSlotFeedback((prev) => ({
        ...prev,
        [source]: {
          busy: false,
          status: result.status,
          fileName: file.name,
          format: result.format,
          message: result.statusMessage,
          previewLines: result.previewLines,
          pageCount: result.pageCount,
        },
      }));
      rebuildMappings(next);
      setSchemaNormalized(false);
      setActiveStep(2);
      setMappingNotice(
        `${
          result.usedAi ? 'AI-extracted' : 'Parsed locally'
        } ${result.dataset.rows.length.toLocaleString()} rows from ${file.name} (${
          result.format
        }${result.activeSheet ? ` · Sheet "${result.activeSheet}"` : ''}${
          result.pageCount
            ? ` · ${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}`
            : ''
        }). Review mapped columns below.`
      );
      onLogEvent(
        result.usedAi ? 'AI_SOURCE_EXTRACTED' : 'SOURCE_FILE_INGESTED',
        formatIngestionLogDetails({
          fileName: file.name,
          format: result.format,
          sourceLabel: SOURCE_LABELS[source],
          rowCount: result.dataset.rows.length,
          parserMode: result.parserMode,
          sheetName: result.activeSheet,
          pageCount: result.pageCount,
        }),
        result.usedAi ? 'security' : 'info'
      );
      onNotify(
        'success',
        `${result.usedAi ? 'AI-extracted' : 'Parsed'} ${result.dataset.rows.length.toLocaleString()} rows from ${file.name}.`
      );
      return;
    }

    // Non-blocking fallback for needs_review or error
    setSlotFeedback((prev) => ({
      ...prev,
      [source]: {
        busy: false,
        status: result.status,
        fileName: file.name,
        format: result.format,
        message: result.statusMessage,
        requiresByok: result.requiresByok,
        previewLines: result.previewLines,
        pageCount: result.pageCount,
      },
    }));
    onLogEvent(
      result.status === 'error' ? 'SOURCE_PARSE_ERROR' : 'SOURCE_NEEDS_REVIEW',
      `Source ${file.name} [${result.format}] · status=${result.status} · mode=${result.parserMode} · slot=${SOURCE_LABELS[source]}.`,
      'warning'
    );
    onNotify(
      result.status === 'error' ? 'danger' : 'warning',
      `${file.name}: ${result.statusMessage}`
    );
  };

  const handleSheetChange = async (
    source: ReconciliationSource,
    sheetName: string
  ) => {
    const current = datasets[source];
    if (!current) return;

    setSlotFeedback((prev) => ({
      ...prev,
      [source]: { ...prev[source], busy: true, fileName: current.fileName },
    }));

    const result = await switchSpreadsheetSheet(current, sheetName);
    if (result.ok && result.dataset) {
      const next = { ...datasets, [source]: result.dataset };
      setDatasets(next);
      setSlotFeedback((prev) => ({
        ...prev,
        [source]: {
          busy: false,
          status: result.status,
          fileName: current.fileName,
          format: result.format,
          message: result.statusMessage,
        },
      }));
      rebuildMappings(next);
      setSchemaNormalized(false);
      setMappingNotice(
        `Switched ${current.fileName} to sheet "${sheetName}" (${result.dataset.rows.length.toLocaleString()} rows).`
      );
      onLogEvent(
        'WORKSHEET_SWITCHED',
        formatIngestionLogDetails({
          fileName: current.fileName,
          format: result.format,
          sourceLabel: SOURCE_LABELS[source],
          rowCount: result.dataset.rows.length,
          parserMode: result.parserMode,
          sheetName,
        }),
        'info'
      );
      onNotify(
        'info',
        `Loaded sheet "${sheetName}" (${result.dataset.rows.length.toLocaleString()} rows).`
      );
      return;
    }

    setSlotFeedback((prev) => ({
      ...prev,
      [source]: {
        busy: false,
        status: result.status,
        fileName: current.fileName,
        format: result.format,
        message: result.statusMessage,
        previewLines: result.previewLines,
      },
    }));
    onNotify('warning', result.statusMessage);
  };

  const handleFileChange = (
    source: ReconciliationSource,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (file) void processFile(source, file);
    e.target.value = '';
  };

  const handleDrop = (
    source: ReconciliationSource,
    e: DragEvent<HTMLLabelElement>
  ) => {
    e.preventDefault();
    setDragTarget(null);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(source, file);
  };

  const handleAiNormalize = async () => {
    if (loadedList.length === 0) {
      onNotify('warning', 'Load source files first before running mapping.');
      return;
    }
    setAiBusy(true);
    setActiveStep(2);
    const result = await suggestColumnMappings(
      loadedList,
      apiKey,
      settings.demoMode
    );
    setMappings(result.mappings);
    setMappingNotice(result.notice);
    setSchemaNormalized(true);
    setAiBusy(false);
    onLogEvent(
      result.usedAi ? 'AI_SCHEMA_MAPPED' : 'HEURISTIC_SCHEMA_MAPPED',
      result.notice,
      result.usedAi ? 'security' : 'info'
    );
    onNotify(result.usedAi ? 'success' : 'info', result.notice);
  };

  const handleOverrideMapping = (
    mappingId: string,
    newField: CanonicalField
  ) => {
    setMappings((prev) =>
      prev.map((m) => {
        if (m.id !== mappingId) return m;
        onLogEvent(
          'SCHEMA_OVERRIDE',
          `Mapped ${m.rawHeader} → ${CANONICAL_FIELD_LABELS[newField]} (${m.confidence}% AI confidence).`,
          'warning'
        );
        return { ...m, canonicalField: newField, overridden: true };
      })
    );
  };

  const handleRunAudit = () => {
    if (!datasets.ledger || !datasets.processor || !datasets.bank) {
      onNotify(
        'warning',
        'Please load all 3 sources (Internal Ledger, Processor Report, and Bank Statement).'
      );
      return;
    }
    setRunning(true);
    setActiveStep(3);
    window.setTimeout(() => {
      const created = runThreeWayReconciliation({
        batchId: batchId.trim() || `Q4-2026-R${existingBatchCount + 1}`,
        title: batchTitle.trim() || 'Custom 3-Way Audit Run',
        ledger: datasets.ledger!,
        processor: datasets.processor!,
        bank: datasets.bank!,
        mappings,
        rules,
      });
      setRunning(false);
      if (isZeroValueUncomputedBatch(created) || created.ledgerRows === 0) {
        onNotify(
          'warning',
          'No valid monetary transactions found. Check your column mappings and try again.'
        );
        onLogEvent(
          'AUDIT_RUN_EMPTY_GUARD',
          `Prevented saving uncomputed $0 batch ${created.id}; verify transaction ID and amount column mappings.`,
          'warning'
        );
        setActiveStep(2);
        return;
      }
      onBatchCreated(created);
    }, 180);
  };

  const dropzoneConfig: Array<{
    source: ReconciliationSource;
    title: string;
    subtitle: string;
    icon: string;
    iconColor: string;
  }> = [
    {
      source: 'ledger',
      title: '1. Internal Ledger',
      subtitle: 'ERP order & payout ledger exports.',
      icon: 'upload_file',
      iconColor: 'text-light-primary',
    },
    {
      source: 'processor',
      title: '2. Payment Processor Report',
      subtitle: 'Stripe, Chapa, Telebirr, or CBEBirr.',
      icon: 'credit_card',
      iconColor: 'text-light-secondary',
    },
    {
      source: 'bank',
      title: '3. Batched Bank Statement',
      subtitle: 'Chase / Commercial Bank settlement feed.',
      icon: 'account_balance',
      iconColor: 'text-light-on-surface-variant',
    },
  ];

  // Prioritize key canonical rows first so table stays super crisp
  const displayedMappings = [...mappings].sort((a, b) => {
    const aIgnored = a.canonicalField === 'ignore' ? 1 : 0;
    const bIgnored = b.canonicalField === 'ignore' ? 1 : 0;
    if (aIgnored !== bIgnored) return aIgnored - bIgnored;
    return b.confidence - a.confidence;
  });

  const byokReady = !settings.demoMode && apiKey.trim().length > 0;

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-section flex flex-col gap-gutter-xl">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
            New 3-Way Audit &amp; Column Mapping Wizard
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Upload spreadsheets, PDFs, Word docs, text files, or scanned statement
            images, normalize columns, and run deterministic 3-way matching.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          {loadedList.length > 0 && (
            <button
              type="button"
              onClick={handleClearSample}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-sm bg-light-surface text-status-danger border border-light-outline-variant hover:bg-status-danger-container transition-colors duration-120 ease-out"
            >
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                delete_sweep
              </span>
              <span className="font-label text-label-lg whitespace-nowrap">
                Reset / Clear Sample
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLoadSample}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              dataset
            </span>
            <span className="font-label text-label-lg whitespace-nowrap">
              Load Sample Dataset
            </span>
          </button>
        </div>
      </section>

      {/* Browser-Only Privacy Notice */}
      <aside
        role="alert"
        className="bg-status-warning-container border border-light-outline-variant rounded-lg p-gutter-lg flex items-start gap-gutter-md"
      >
        <span
          className="material-symbols-outlined text-title-lg text-on-status-warning-container shrink-0"
          aria-hidden="true"
        >
          shield
        </span>
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-title text-title-md text-on-status-warning-container">
            Data Privacy &amp; Browser-Only Processing
          </h2>
          <p className="font-body text-body-sm text-on-status-warning-container text-pretty">
            Use non-sensitive test files — never upload real bank statements,
            PII, or credentials. CSV, TSV, Excel, DOCX, TXT, RTF, and text-layer
            PDFs parse locally in your browser. Scanned PDFs and images
            (PNG/JPG/WEBP) are sent directly from your browser to Gemini only
            when BYOK Ready mode is active — never to an application backend.
          </p>
        </div>
      </aside>

      {/* 3-Step Stepper */}
      <nav
        aria-label="Audit wizard steps"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg"
      >
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm sm:gap-gutter-md">
          {[
            {
              num: 1 as const,
              label: 'Upload 3 Sources',
              done: allLoaded,
              meta: allLoaded ? '3 / 3 loaded' : `${loadedList.length} / 3 loaded`,
            },
            {
              num: 2 as const,
              label: 'AI Column & Schema Normalization',
              done:
                allLoaded &&
                hasCoreFields &&
                (schemaNormalized || activeStep === 3),
              meta:
                mappings.length > 0
                  ? `${mappedCount} / ${mappings.length} mapped`
                  : 'Waiting for files',
            },
            {
              num: 3 as const,
              label: 'Match Rules & Run',
              done: false,
              meta: allLoaded ? 'Ready to execute' : 'Load sources first',
            },
          ].map((step) => {
            const isActive = activeStep === step.num;
            const isDone = step.done;
            return (
              <li key={step.num}>
                <button
                  type="button"
                  onClick={() => setActiveStep(step.num)}
                  className={`w-full flex items-center gap-gutter-md p-gutter-sm rounded border transition-colors duration-120 ease-out text-left ${
                    isActive
                      ? 'bg-light-primary-container border-light-primary/40'
                      : isDone
                      ? 'bg-status-success-container/60 border-status-success/30 hover:bg-status-success-container'
                      : 'bg-light-surface-container-low border-light-outline-variant hover:bg-light-surface-container'
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-label text-label-md shrink-0 ${
                      isDone
                        ? 'bg-status-success text-on-status-success'
                        : isActive
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-high text-light-on-surface-variant'
                    }`}
                  >
                    {isDone ? (
                      <span
                        className="material-symbols-outlined text-[16px]"
                        aria-hidden="true"
                      >
                        check
                      </span>
                    ) : (
                      step.num
                    )}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span
                      className={`font-label text-label-sm tabular-nums ${
                        isDone
                          ? 'text-on-status-success-container'
                          : isActive
                          ? 'text-light-on-primary-container'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      Step {step.num} · {step.meta}
                    </span>
                    <span
                      className={`font-title text-title-md truncate ${
                        isActive
                          ? 'text-light-on-primary-container'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Supported Formats Summary Strip */}
      <section
        aria-label="Supported upload formats"
        className="flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-lg bg-light-surface border border-light-outline-variant"
      >
        <div className="flex flex-wrap items-center gap-gutter-sm text-body-sm font-body text-light-on-surface-variant">
          <span className="font-label text-label-sm text-light-on-surface">
            Supported:
          </span>
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface-container text-light-on-surface border border-light-outline-variant">
            .csv .tsv .xlsx .xls
          </span>
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-light-surface-container text-light-on-surface border border-light-outline-variant">
            .pdf .docx .doc .txt .rtf
          </span>
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-status-info-container text-on-status-info-container border border-light-outline-variant">
            .png .jpg .jpeg .webp
          </span>
        </div>
        <span className="font-body text-[12px] text-light-on-surface-variant">
          {byokReady
            ? 'BYOK Ready: scanned PDFs & images use Gemini multimodal extraction'
            : settings.demoMode
            ? 'Demo Mode: spreadsheets & text docs parse locally; images/scans need BYOK key'
            : 'No API key saved: spreadsheets & text docs parse locally; add a key in Settings for scans/images'}
        </span>
      </section>

      {/* Step 1: 3 Source Dropzones */}
      <section
        aria-label="Upload 3 sources"
        className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch"
      >
        {dropzoneConfig.map((cfg) => {
          const ds = datasets[cfg.source];
          const fb = slotFeedback[cfg.source];
          const isDrag = dragTarget === cfg.source;
          const sheetNames = ds?.meta?.sheetNames ?? [];
          const hasMultiSheets = sheetNames.length > 1;
          const formatTag = ds?.meta?.format ?? (ds ? 'CSV' : undefined);
          const pageCount = ds?.meta?.pageCount ?? fb.pageCount;

          return (
            <article
              key={cfg.source}
              className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl flex flex-col justify-between gap-gutter-md"
            >
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-start justify-between gap-gutter-sm">
                  <span className="font-title text-title-md text-light-on-surface leading-snug">
                    {cfg.title}
                  </span>
                  {renderSlotStatusPill(ds, fb)}
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {cfg.subtitle}
                </p>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget(cfg.source);
                }}
                onDragLeave={() => setDragTarget(null)}
                onDrop={(e) => handleDrop(cfg.source, e)}
                className={`border border-dashed rounded p-gutter-lg flex flex-col items-center justify-center text-center gap-gutter-xs cursor-pointer transition-colors duration-120 ease-out ${
                  isDrag
                    ? 'border-light-primary bg-light-primary-container'
                    : fb.busy
                    ? 'border-light-primary/60 bg-light-primary-container/30'
                    : 'border-light-outline-variant bg-light-surface-container-low hover:border-light-primary'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-headline-md ${
                    fb.busy ? 'text-light-primary animate-pulse' : cfg.iconColor
                  }`}
                  aria-hidden="true"
                >
                  {fb.busy ? 'hourglass_top' : cfg.icon}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface break-all">
                  {fb.busy
                    ? `Reading ${fb.fileName ?? 'file'}…`
                    : ds
                    ? ds.fileName
                    : 'Drop file or click to browse'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {ds
                    ? `${ds.rows.length.toLocaleString()} ${
                        cfg.source === 'bank' ? 'batch deposits' : 'rows'
                      } · ${formatFileSize(ds.sizeBytes)}${
                        formatTag ? ` · ${formatTag}` : ''
                      }${
                        pageCount
                          ? ` · ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`
                          : ''
                      }`
                    : 'Spreadsheets, PDF, DOCX, TXT, RTF, or Images (max 15 MB)'}
                </span>
                {!ds && (
                  <span className="font-mono text-[10px] text-light-on-surface-variant/80 tracking-tight">
                    CSV · TSV · XLSX · XLS · PDF · DOCX · DOC · PNG · JPG · WEBP
                  </span>
                )}
                <input
                  type="file"
                  accept={ACCEPTED_FILE_INPUT_TYPES}
                  onChange={(e) => handleFileChange(cfg.source, e)}
                  className="sr-only"
                />
              </label>

              {/* Multi-Sheet Picker for Excel Workbooks */}
              {hasMultiSheets && ds && (
                <label className="flex flex-col gap-gutter-xs p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-label-sm text-light-on-surface flex items-center gap-1">
                    <span
                      className="material-symbols-outlined text-[15px] text-light-primary"
                      aria-hidden="true"
                    >
                      table_chart
                    </span>
                    <span>
                      Worksheet ({sheetNames.length} sheets detected)
                    </span>
                  </span>
                  <select
                    aria-label={`Select worksheet for ${SOURCE_LABELS[cfg.source]}`}
                    value={ds.meta?.activeSheet ?? sheetNames[0]}
                    onChange={(e) =>
                      void handleSheetChange(cfg.source, e.target.value)
                    }
                    className="w-full rounded-sm border border-light-outline-variant bg-light-surface px-gutter-sm py-1 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Non-blocking Notice for needs_review or error */}
              {(fb.status === 'needs_review' || fb.status === 'error') &&
                fb.message && (
                  <div
                    role="status"
                    className={`rounded p-gutter-sm border flex flex-col gap-gutter-xs text-[12px] leading-snug ${
                      fb.status === 'error'
                        ? 'bg-status-danger-container border-light-outline-variant text-on-status-danger-container'
                        : 'bg-status-warning-container border-light-outline-variant text-on-status-warning-container'
                    }`}
                  >
                    <p className="font-body text-pretty">
                      {fb.fileName ? `${fb.fileName}: ` : ''}
                      {fb.message}
                    </p>
                    <div className="flex flex-wrap items-center gap-gutter-sm pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleUseSampleForSlot(cfg.source)}
                        className="font-label text-label-sm underline hover:opacity-80"
                      >
                        Use Sample Source
                      </button>
                      {fb.previewLines && fb.previewLines.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewModal({
                              source: cfg.source,
                              fileName: fb.fileName ?? 'Document',
                              format: fb.format ?? 'FILE',
                              message: fb.message ?? '',
                              lines: fb.previewLines ?? [],
                            })
                          }
                          className="font-label text-label-sm underline hover:opacity-80"
                        >
                          Preview Text
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setSlotFeedback((prev) => ({
                            ...prev,
                            [cfg.source]: EMPTY_SLOT_FEEDBACK,
                          }))
                        }
                        className="font-label text-label-sm opacity-80 hover:opacity-100 ml-auto"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

              {/* Footer metadata / Download normalized CSV */}
              <div className="flex items-center justify-between gap-gutter-sm min-h-[20px]">
                {ds?.meta?.activeSheet && !hasMultiSheets ? (
                  <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
                    Sheet: {ds.meta.activeSheet}
                  </span>
                ) : ds?.meta?.parserMode === 'gemini_multimodal' ||
                  ds?.meta?.parserMode === 'gemini_text' ? (
                  <span className="font-mono text-[11px] text-light-primary truncate">
                    Extracted via BYOK Gemini
                  </span>
                ) : (
                  <span />
                )}
                {ds && (
                  <button
                    type="button"
                    onClick={() => {
                      const csvName = ds.fileName.replace(/\.[^.]+$/, '') + '.csv';
                      downloadCsv(
                        csvName,
                        ds.headers,
                        ds.rows.map((r) => ds.headers.map((h) => r[h] ?? ''))
                      );
                      onNotify('info', `Downloaded normalized ${csvName}`);
                    }}
                    className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-light-primary hover:underline shrink-0"
                  >
                    <span
                      className="material-symbols-outlined text-title-md"
                      aria-hidden="true"
                    >
                      download
                    </span>
                    <span>Export CSV</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Step 2: AI Column & Schema Normalization Table */}
      <section
        aria-label="Schema mapping preview"
        className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden"
      >
        <header className="px-gutter-lg sm:px-gutter-xl py-gutter-lg border-b border-light-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              AI Column &amp; Schema Normalization
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {mappingNotice ||
                'Detected headers from uploaded spreadsheets, documents, and images mapped to canonical reconciliation fields. Override any mapping below.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              disabled={aiBusy}
              onClick={handleAiNormalize}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm bg-light-surface text-light-primary border border-light-outline-variant hover:bg-light-primary-container transition-colors duration-120 ease-out font-label text-label-md disabled:opacity-60"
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
                  : settings.demoMode || !apiKey
                  ? 'Re-run Heuristic Map'
                  : 'Normalize with Gemini'}
              </span>
            </button>
            <StatusPill tone="info" bordered>
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              <span className="tabular-nums">
                {mappedCount} / {mappings.length} Fields Mapped
              </span>
            </StatusPill>
          </div>
        </header>

        {displayedMappings.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <span
              className="material-symbols-outlined text-headline-lg text-light-outline"
              aria-hidden="true"
            >
              table_rows
            </span>
            <p className="font-title text-title-md text-light-on-surface">
              No source headers loaded yet
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Upload spreadsheets, documents, or statement images above, or click
              Load Sample Dataset.
            </p>
          </div>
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
                        onClick={() =>
                          setExpandedGroups((prev) => ({
                            ...prev,
                            [sourceKey]: !prev[sourceKey],
                          }))
                        }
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
                                    handleOverrideMapping(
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
                            handleOverrideMapping(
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
          </>
        )}
      </section>

      {/* Step 3: Match Rule Controls & Run CTA */}
      <section
        aria-label="Matching rules configuration"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              Match Rules &amp; Tolerances
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Configure deterministic matching thresholds before executing the
              3-way audit.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm sm:w-auto w-full">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Batch ID
              </span>
              <input
                type="text"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Batch Title
              </span>
              <input
                type="text"
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">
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
              className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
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
                className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-14 py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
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
                className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-16 py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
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
                value={rules.feeVariancePct}
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    feeVariancePct: Math.max(
                      0,
                      Number.parseFloat(e.target.value) || 0
                    ),
                  }))
                }
                className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-10 py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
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
            {allLoaded
              ? `Ready to audit ${datasets.ledger!.rows.length.toLocaleString()} ledger rows against ${datasets.processor!.rows.length.toLocaleString()} processor rows & ${datasets.bank!.rows.length.toLocaleString()} bank batches.`
              : 'Upload all 3 sources or click Load Sample Dataset to run.'}
          </span>
          <button
            type="button"
            disabled={!allLoaded || running}
            onClick={handleRunAudit}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container transition-colors duration-120 ease-out disabled:opacity-50"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              {running ? 'progress_activity' : 'play_arrow'}
            </span>
            <span className="font-label text-label-lg">
              {running ? 'Running Audit...' : 'Run 3-Way Audit'}
            </span>
          </button>
        </footer>
      </section>

      {/* Manual Extracted Text Preview Modal */}
      {previewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => setPreviewModal(null)}
        >
          <div
            className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-md">
              <div className="min-w-0">
                <h2
                  id="preview-modal-title"
                  className="font-title text-title-lg text-light-on-surface truncate"
                >
                  {previewModal.fileName} ({previewModal.format})
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {previewModal.message}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewModal(null)}
                className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>
            <div className="p-gutter-lg overflow-y-auto bg-light-surface-container-low flex-1">
              <pre className="font-mono text-[12px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
                {previewModal.lines.join('\n')}
              </pre>
            </div>
            <footer className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
              <span className="font-body text-[12px] text-light-on-surface-variant">
                Preview snippet stays in browser memory only.
              </span>
              <div className="flex items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => {
                    handleUseSampleForSlot(previewModal.source);
                    setPreviewModal(null);
                  }}
                  className="px-gutter-md py-gutter-xs rounded-sm bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Use Sample Source
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="px-gutter-md py-gutter-xs rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant font-label text-label-md"
                >
                  Close
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </main>
  );
}
