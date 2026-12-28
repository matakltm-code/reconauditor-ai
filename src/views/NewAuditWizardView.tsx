import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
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
  ACCEPTED_EXTENSIONS,
  ACCEPTED_FILE_INPUT_TYPES,
  formatIngestionLogDetails,
  ingestSourceFile,
  switchSpreadsheetSheet,
} from '../lib/fileParsers';
import {
  generateWizardAutofill,
  suggestColumnMappings,
  type WizardAutofillField,
} from '../lib/geminiClient';
import { downloadCsv, formatFileSize, maskApiKey } from '../lib/formatters';
import { StatusPill } from '../components/StatusPill';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
} from '../components/ui';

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
  const defaultBatchTitle = 'Multi-Channel Q4 Settlement Audit';
  const [defaultBatchId] = useState(() => {
    const now = new Date();
    const utc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const isoWeek = Math.ceil(
      ((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
    );
    const quarter = Math.floor(now.getUTCMonth() / 3) + 1;
    const base = `Q${quarter}-${utc.getUTCFullYear()}-W${String(isoWeek).padStart(
      2,
      '0'
    )}`;
    return existingBatchCount > 0 ? `${base}-R${existingBatchCount + 1}` : base;
  });
  const [batchTitle, setBatchTitle] = useState(defaultBatchTitle);
  const [batchId, setBatchId] = useState(defaultBatchId);
  const [auditNotes, setAuditNotes] = useState('');
  const [autofillBusy, setAutofillBusy] = useState<WizardAutofillField | null>(null);
  const [autofillUndo, setAutofillUndo] = useState<
    Partial<Record<WizardAutofillField, string>>
  >({});
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [aiBusy, setAiBusy] = useState(false);
  const [mappingNotice, setMappingNotice] = useState<string>('');
  const runTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (runTimerRef.current !== null) {
        window.clearTimeout(runTimerRef.current);
      }
    };
  }, []);
  const [dragTarget, setDragTarget] = useState<ReconciliationSource | null>(null);
  const [running, setRunning] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<
    Record<ReconciliationSource, boolean>
  >({
    ledger: true,
    processor: false,
    bank: false,
  });
  const [collapsedSources, setCollapsedSources] = useState<
    Record<ReconciliationSource, boolean>
  >({
    ledger: false,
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
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmLoadSampleOpen, setConfirmLoadSampleOpen] = useState(false);

  const loadedList = (
    [datasets.ledger, datasets.processor, datasets.bank] as Array<CsvDataset | null>
  ).filter((d): d is CsvDataset => d !== null);

  const allLoaded = Boolean(datasets.ledger && datasets.processor && datasets.bank);
  const mappedCount = mappings.filter((m) => m.canonicalField !== 'ignore').length;
  const hasTransactionId = mappings.some((m) => m.canonicalField === 'transaction_id');
  const hasAmountField = mappings.some(
    (m) => m.canonicalField === 'gross_amount' || m.canonicalField === 'net_amount'
  );
  const hasDateField = mappings.some((m) => m.canonicalField === 'settlement_date');
  const hasCoreFields = hasTransactionId && hasAmountField && hasDateField;

  const missingSources = (
    ['ledger', 'processor', 'bank'] as ReconciliationSource[]
  )
    .filter((source) => !datasets[source])
    .map((source) => ({ source, label: SOURCE_LABELS[source] }));

  const missingCoreFields: string[] = [];
  if (!hasTransactionId) missingCoreFields.push('Transaction ID');
  if (!hasAmountField) missingCoreFields.push('Gross/Net Amount');
  if (!hasDateField) missingCoreFields.push('Settlement Date');

  const step1Complete = allLoaded;
  const step2Unlocked = step1Complete;
  const step2Complete = step1Complete && hasCoreFields;
  const step3Unlocked = step2Complete;

  const missingSourcesText = missingSources.map((s) => s.label).join(', ');
  const missingStep2Hint = !step2Unlocked
    ? `Upload ${missingSourcesText} to unlock mapping.`
    : '';
  const missingStep3Hint = !step1Complete
    ? `Upload ${missingSourcesText} first.`
    : !hasCoreFields
    ? `Map ${missingCoreFields.join(', ')} to unlock audit execution.`
    : '';

  const allGroupsExpanded = (
    ['ledger', 'processor', 'bank'] as ReconciliationSource[]
  ).every((k) => expandedGroups[k]);

  const handleToggleAllGroups = () => {
    const next = !allGroupsExpanded;
    setExpandedGroups({ ledger: next, processor: next, bank: next });
  };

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

  const hasCustomData =
    loadedList.some((d) => !d.isSample) ||
    mappings.some((m) => m.overridden) ||
    batchId.trim() !== defaultBatchId ||
    batchTitle.trim() !== defaultBatchTitle ||
    auditNotes.trim().length > 0;

  const performLoadSample = () => {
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
    setCollapsedSources({ ledger: true, processor: true, bank: true });
    setActiveStep(2);
    onLogEvent(
      'SAMPLE_DATASET_LOADED',
      'Loaded 3 sample CSV sources (16 ledger, 15 processor, 4 bank rows).',
      'info'
    );
    onNotify('success', 'Sample dataset ready for schema review and audit.');
  };

  const handleLoadSample = () => {
    if (hasCustomData) {
      setConfirmLoadSampleOpen(true);
      return;
    }
    performLoadSample();
  };

  const handleUseSampleForSlot = (source: ReconciliationSource) => {
    const sample = createSingleSampleDataset(source);
    const next = { ...datasets, [source]: sample };
    const nowAllLoaded = Boolean(next.ledger && next.processor && next.bank);
    setDatasets(next);
    setSlotFeedback((prev) => ({ ...prev, [source]: EMPTY_SLOT_FEEDBACK }));
    rebuildMappings(next);
    if (nowAllLoaded) {
      setCollapsedSources({ ledger: true, processor: true, bank: true });
      setActiveStep(2);
    } else {
      setCollapsedSources((prev) => ({ ...prev, [source]: true }));
      setActiveStep(1);
    }
    setMappingNotice(
      nowAllLoaded
        ? `Loaded sample CSV for ${SOURCE_LABELS[source]}. All 3 sources ready — review mapped headers below.`
        : `Loaded sample CSV for ${SOURCE_LABELS[source]}. Upload remaining sources to unlock mapping.`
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
    setCollapsedSources({ ledger: false, processor: false, bank: false });
    setMappingNotice(
      'All source files cleared. Upload 3 source files or click Load Sample Dataset.'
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
    const dotIdx = file.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    const isSupported = (ACCEPTED_EXTENSIONS as readonly string[]).includes(ext);

    if (!isSupported) {
      const message = `Unsupported file type (${ext || 'unknown'}). Please choose a spreadsheet, document, or statement image.`;
      setCollapsedSources((prev) => ({ ...prev, [source]: false }));
      setSlotFeedback((prev) => ({
        ...prev,
        [source]: {
          busy: false,
          status: 'error',
          fileName: file.name,
          format: ext ? ext.slice(1).toUpperCase() : 'FILE',
          message,
        },
      }));
      onNotify('danger', `${file.name}: ${message}`);
      return;
    }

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
      const nowAllLoaded = Boolean(next.ledger && next.processor && next.bank);
      const hasMultiSheets = (result.dataset.meta?.sheetNames?.length ?? 0) > 1;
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
      if (nowAllLoaded) {
        setCollapsedSources((prev) => ({
          ledger: prev.ledger || !((next.ledger?.meta?.sheetNames?.length ?? 0) > 1),
          processor:
            prev.processor || !((next.processor?.meta?.sheetNames?.length ?? 0) > 1),
          bank: prev.bank || !((next.bank?.meta?.sheetNames?.length ?? 0) > 1),
        }));
        setActiveStep(2);
      } else {
        if (!hasMultiSheets) {
          setCollapsedSources((prev) => ({ ...prev, [source]: true }));
        }
        setActiveStep(1);
      }
      setMappingNotice(
        `${
          result.usedAi ? 'AI-extracted' : 'Parsed locally'
        } ${result.dataset.rows.length.toLocaleString()} rows from ${file.name} (${
          result.format
        }${result.activeSheet ? ` · Sheet "${result.activeSheet}"` : ''}${
          result.pageCount
            ? ` · ${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}`
            : ''
        }). ${
          nowAllLoaded
            ? 'All 3 sources ready — review mapped columns below.'
            : 'Upload remaining sources to unlock mapping.'
        }`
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
    setCollapsedSources((prev) => ({ ...prev, [source]: false }));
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
    if (!step2Unlocked) {
      onNotify('warning', missingStep2Hint || 'Upload all 3 source files first.');
      return;
    }
    setAiBusy(true);
    setActiveStep(2);
    try {
      const result = await suggestColumnMappings(
        loadedList,
        apiKey,
        settings.demoMode
      );
      setMappings(result.mappings);
      setMappingNotice(result.notice);
      onLogEvent(
        result.usedAi ? 'AI_SCHEMA_MAPPED' : 'HEURISTIC_SCHEMA_MAPPED',
        result.notice,
        result.usedAi ? 'security' : 'info'
      );
      onNotify(result.usedAi ? 'success' : 'info', result.notice);
    } catch {
      onNotify(
        'danger',
        'Failed to normalize column mappings. Please try again.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleOverrideMapping = (
    mappingId: string,
    newField: CanonicalField
  ) => {
    if (!step2Unlocked) return;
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

  const getSanitizedWizardContext = () => {
    const channelSet = new Set<string>();
    const currencySet = new Set<CurrencyCode>();

    const checkCcy = (val: string) => {
      const upper = val.toUpperCase();
      if (/\bETB\b|\bBIRR\b|\bBR\b/.test(upper)) currencySet.add('ETB');
      if (/\bEUR\b|€/.test(upper)) currencySet.add('EUR');
      if (/\bUSD\b|\$/.test(upper)) currencySet.add('USD');
    };

    for (const ds of loadedList) {
      const channelHeaders = mappings
        .filter((m) => m.source === ds.source && m.canonicalField === 'channel')
        .map((m) => m.rawHeader);
      const explicitCcyHeaders = ds.headers.filter((h) =>
        /^(currency|ccy|curr|currency_code)$/i.test(h.trim())
      );
      const amountHeaders = mappings
        .filter(
          (m) =>
            m.source === ds.source &&
            (m.canonicalField === 'gross_amount' ||
              m.canonicalField === 'net_amount')
        )
        .map((m) => m.rawHeader);

      for (const row of ds.rows) {
        for (const ch of channelHeaders) {
          const v = (row[ch] ?? '').trim();
          if (v && v.length <= 32) channelSet.add(v);
        }
        for (const ccyH of explicitCcyHeaders) {
          checkCcy(row[ccyH] ?? '');
        }
        for (const amtH of amountHeaders) {
          checkCcy(row[amtH] ?? '');
        }
      }
    }

    if (currencySet.size === 0) {
      currencySet.add(currency);
    }

    return {
      fileNames: {
        ledger: datasets.ledger?.fileName ?? 'ledger',
        processor: datasets.processor?.fileName ?? 'processor',
        bank: datasets.bank?.fileName ?? 'bank',
      },
      rowCounts: {
        ledger: datasets.ledger?.rows.length ?? 0,
        processor: datasets.processor?.rows.length ?? 0,
        bank: datasets.bank?.rows.length ?? 0,
      },
      channels: Array.from(channelSet).slice(0, 6),
      currencies: Array.from(currencySet),
    };
  };

  const handleWizardAutofill = async (field: WizardAutofillField) => {
    if (!step3Unlocked || autofillBusy) return;

    if (!byokReady && !settings.demoMode) {
      onNotify(
        'warning',
        'Add a Gemini API key in Settings (or enable Demo Mode) to use autofill.'
      );
      return;
    }

    const previousValue =
      field === 'batchId'
        ? batchId
        : field === 'batchTitle'
        ? batchTitle
        : auditNotes;

    setAutofillBusy(field);
    try {
      const meta = getSanitizedWizardContext();
      const res = await generateWizardAutofill({
        field,
        ...meta,
        rules,
        existingBatchCount,
        apiKey,
        demoMode: settings.demoMode,
      });

      if (!res.ok || !res.value) {
        onNotify(res.requiresByok ? 'warning' : 'danger', res.notice);
        return;
      }

      setAutofillUndo((prev) => ({ ...prev, [field]: previousValue }));
      if (field === 'batchId') setBatchId(res.value);
      else if (field === 'batchTitle') setBatchTitle(res.value);
      else setAuditNotes(res.value);

      const keyTag =
        res.mode === 'gemini' ? ` · key=${maskApiKey(apiKey)}` : '';
      onLogEvent(
        'AI_AUTOFILL_USED',
        `Autofilled ${field} (mode=${res.mode}${keyTag}).`,
        res.mode === 'gemini' ? 'security' : 'info'
      );
      onNotify(res.mode === 'gemini' ? 'success' : 'info', res.notice);
    } catch {
      onNotify('danger', 'Failed to generate autofill suggestion. Please try again.');
    } finally {
      setAutofillBusy(null);
    }
  };

  const handleUndoAutofill = (field: WizardAutofillField) => {
    const prevVal = autofillUndo[field];
    if (prevVal === undefined) return;
    if (field === 'batchId') setBatchId(prevVal);
    else if (field === 'batchTitle') setBatchTitle(prevVal);
    else setAuditNotes(prevVal);
    setAutofillUndo((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
    onNotify('info', 'Reverted field to previous value.');
  };

  const handleRunAudit = () => {
    if (!step3Unlocked || !datasets.ledger || !datasets.processor || !datasets.bank) {
      onNotify(
        'warning',
        missingStep3Hint ||
          'Complete Steps 1 and 2 before executing the 3-way audit.'
      );
      return;
    }
    setRunning(true);
    setActiveStep(3);
    if (runTimerRef.current !== null) {
      window.clearTimeout(runTimerRef.current);
    }
    runTimerRef.current = window.setTimeout(() => {
      runTimerRef.current = null;
      try {
        const created = runThreeWayReconciliation({
          batchId: batchId.trim() || defaultBatchId,
          title: batchTitle.trim() || 'Custom 3-Way Audit Run',
          ledger: datasets.ledger!,
          processor: datasets.processor!,
          bank: datasets.bank!,
          mappings,
          rules,
          defaultCurrency: settings.currency,
        });
        const trimmedNotes = auditNotes.trim();
        const finalBatch: AuditBatch = trimmedNotes
          ? { ...created, auditNotes: trimmedNotes }
          : created;
        if (isZeroValueUncomputedBatch(finalBatch) || finalBatch.ledgerRows === 0) {
          onNotify(
            'warning',
            'No valid monetary transactions found. Check your column mappings and try again.'
          );
          onLogEvent(
            'AUDIT_RUN_EMPTY_GUARD',
            `Prevented saving uncomputed $0 batch ${finalBatch.id}; verify transaction ID and amount column mappings.`,
            'warning'
          );
          setActiveStep(2);
          return;
        }
        onBatchCreated(finalBatch);
      } catch (err) {
        console.error('Reconciliation run failed:', err);
        onNotify(
          'danger',
          'Reconciliation encountered an error. Verify your column mappings and try again.'
        );
      } finally {
        setRunning(false);
      }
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
    <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 lg:pb-10 flex flex-col gap-gutter-xl">
      {/* Header */}
      <PageHeader
        title="New 3-Way Audit & Column Mapping Wizard"
        description="Upload your three settlement sources, verify column mappings, and run deterministic 3-way matching locally in your browser."
        actions={
          <>
            {loadedList.length > 0 && (
              <Button
                variant="ghostDanger"
                icon="delete_sweep"
                onClick={() => setConfirmClearOpen(true)}
                className="flex-1 sm:flex-none"
              >
                Clear Sources
              </Button>
            )}
            <Button
              variant="secondary"
              icon="dataset"
              onClick={handleLoadSample}
              className="flex-1 sm:flex-none"
            >
              Load Sample Dataset
            </Button>
          </>
        }
      />

      {/* Concise Browser-Only Privacy Notice */}
      <aside
        role="alert"
        className="bg-status-warning-container border border-light-outline-variant rounded-lg px-gutter-lg py-gutter-md flex items-center gap-gutter-sm"
      >
        <span
          className="material-symbols-outlined text-[18px] text-on-status-warning-container shrink-0"
          aria-hidden="true"
        >
          shield
        </span>
        <p className="font-body text-body-sm text-on-status-warning-container">
          Use non-sensitive test files only. Processing runs locally in your
          browser; scanned images use Gemini directly only when a BYOK key is active.
        </p>
      </aside>

      {/* 3-Step Sequential Stepper + Inline Prerequisite Checklist */}
      <nav
        aria-label="Audit wizard steps"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md"
      >
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm sm:gap-gutter-md">
          {[
            {
              num: 1 as const,
              label: 'Upload 3 Sources',
              done: step1Complete,
              locked: false,
              meta: step1Complete
                ? '3 / 3 loaded'
                : `${loadedList.length} / 3 loaded`,
            },
            {
              num: 2 as const,
              label: 'Column & Schema Mapping',
              done: step2Complete,
              locked: !step2Unlocked,
              meta: !step2Unlocked
                ? 'Locked · needs 3 files'
                : hasCoreFields
                ? `${mappedCount} / ${mappings.length} mapped`
                : `Missing ${missingCoreFields.length} core`,
            },
            {
              num: 3 as const,
              label: 'Rules & Run Audit',
              done: false,
              locked: !step3Unlocked,
              meta: !step1Complete
                ? 'Locked · needs 3 files'
                : !hasCoreFields
                ? 'Locked · map core fields'
                : 'Ready to execute',
            },
          ].map((step) => {
            const isActive = activeStep === step.num && !step.locked;
            const isDone = step.done;
            return (
              <li key={step.num}>
                <button
                  type="button"
                  disabled={step.locked}
                  onClick={() => {
                    if (!step.locked) setActiveStep(step.num);
                  }}
                  aria-disabled={step.locked}
                  className={`w-full flex items-center gap-gutter-md p-gutter-sm rounded border transition-colors duration-120 ease-out text-left ${
                    step.locked
                      ? 'bg-light-surface-container-low/60 border-light-outline-variant/80 opacity-65 cursor-not-allowed'
                      : isActive
                      ? 'bg-light-primary-container border-light-primary/40'
                      : isDone
                      ? 'bg-status-success-container/60 border-status-success/30 hover:bg-status-success-container'
                      : 'bg-light-surface-container-low border-light-outline-variant hover:bg-light-surface-container'
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-label text-label-md shrink-0 ${
                      step.locked
                        ? 'bg-light-surface-container text-light-on-surface-variant'
                        : isDone
                        ? 'bg-status-success text-on-status-success'
                        : isActive
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-high text-light-on-surface-variant'
                    }`}
                  >
                    {step.locked ? (
                      <span
                        className="material-symbols-outlined text-[15px]"
                        aria-hidden="true"
                      >
                        lock
                      </span>
                    ) : isDone ? (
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
                        step.locked
                          ? 'text-light-on-surface-variant'
                          : isDone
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
                        step.locked
                          ? 'text-light-on-surface-variant'
                          : isActive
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

        {/* Inline Prerequisite Checklist */}
        <div
          aria-live="polite"
          className="pt-gutter-sm border-t border-light-outline-variant flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-gutter-sm sm:gap-gutter-lg text-[12px] font-body"
        >
          <span
            className={`inline-flex items-center gap-1.5 ${
              step1Complete
                ? 'text-on-status-success-container'
                : 'text-light-on-surface-variant'
            }`}
          >
            <span
              className="material-symbols-outlined text-[15px] shrink-0"
              aria-hidden="true"
            >
              {step1Complete ? 'check_circle' : 'radio_button_unchecked'}
            </span>
            <span>
              {step1Complete
                ? 'All 3 source files uploaded'
                : missingStep2Hint}
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 ${
              step2Complete
                ? 'text-on-status-success-container'
                : 'text-light-on-surface-variant'
            }`}
          >
            <span
              className="material-symbols-outlined text-[15px] shrink-0"
              aria-hidden="true"
            >
              {step2Complete
                ? 'check_circle'
                : step2Unlocked
                ? 'radio_button_unchecked'
                : 'lock'}
            </span>
            <span>
              {step2Complete
                ? 'Required columns mapped (ID, Amount, Date)'
                : step2Unlocked
                ? `Map ${missingCoreFields.join(', ')} to unlock run`
                : 'Core mapping unlocks after 3 files'}
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 ${
              step3Unlocked
                ? 'text-light-primary font-label'
                : 'text-light-on-surface-variant'
            }`}
          >
            <span
              className="material-symbols-outlined text-[15px] shrink-0"
              aria-hidden="true"
            >
              {step3Unlocked ? 'play_circle' : 'lock'}
            </span>
            <span>
              {step3Unlocked
                ? 'Ready to run 3-way audit'
                : 'Run button unlocks after Step 2'}
            </span>
          </span>
        </div>
      </nav>

      {/* Step 1: 3 Source Dropzones (completed cards collapse for shorter mobile scroll) */}
      <section
        aria-label="Upload 3 sources"
        className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md lg:gap-gutter-lg items-stretch"
      >
        {dropzoneConfig.map((cfg) => {
          const ds = datasets[cfg.source];
          const fb = slotFeedback[cfg.source];
          const isDrag = dragTarget === cfg.source;
          const sheetNames = ds?.meta?.sheetNames ?? [];
          const hasMultiSheets = sheetNames.length > 1;
          const formatTag = ds?.meta?.format ?? (ds ? 'CSV' : undefined);
          const pageCount = ds?.meta?.pageCount ?? fb.pageCount;
          const hasIssue = fb.status === 'needs_review' || fb.status === 'error';
          const isCompact =
            Boolean(ds) && !fb.busy && !hasIssue && collapsedSources[cfg.source];

          if (isCompact && ds) {
            return (
              <article
                key={cfg.source}
                className="bg-light-surface border border-status-success/35 rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm"
              >
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="min-w-0">
                    <span className="font-title text-title-md text-light-on-surface leading-snug block truncate">
                      {cfg.title}
                    </span>
                    <span className="font-mono text-[11px] text-light-on-surface-variant break-all block mt-0.5">
                      {ds.fileName}
                    </span>
                  </div>
                  {renderSlotStatusPill(ds, fb)}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-gutter-xs text-[12px] font-body text-light-on-surface-variant tabular-nums">
                  <span>
                    {ds.rows.length.toLocaleString()}{' '}
                    {ds.rows.length === 1 ? 'row' : 'rows'} ·{' '}
                    {formatFileSize(ds.sizeBytes)}
                    {formatTag ? ` · ${formatTag}` : ''}
                    {ds.meta?.activeSheet ? ` · ${ds.meta.activeSheet}` : ''}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/70">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSources((prev) => ({
                        ...prev,
                        [cfg.source]: false,
                      }))
                    }
                    className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
                  >
                    <span
                      className="material-symbols-outlined text-[15px]"
                      aria-hidden="true"
                    >
                      swap_horiz
                    </span>
                    <span>Change / Expand</span>
                  </button>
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
                    className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant hover:text-light-primary"
                  >
                    <span
                      className="material-symbols-outlined text-[15px]"
                      aria-hidden="true"
                    >
                      download
                    </span>
                    <span>CSV</span>
                  </button>
                </div>
              </article>
            );
          }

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
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    {renderSlotStatusPill(ds, fb)}
                    {ds && !fb.busy && !hasIssue && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedSources((prev) => ({
                            ...prev,
                            [cfg.source]: true,
                          }))
                        }
                        aria-label={`Collapse ${cfg.title}`}
                        className="inline-flex items-center justify-center w-6 h-6 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container"
                      >
                        <span
                          className="material-symbols-outlined text-[16px]"
                          aria-hidden="true"
                        >
                          unfold_less
                        </span>
                      </button>
                    )}
                  </div>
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
                        ds.rows.length === 1 ? 'row' : 'rows'
                      } · ${formatFileSize(ds.sizeBytes)}${
                        formatTag ? ` · ${formatTag}` : ''
                      }${
                        pageCount
                          ? ` · ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`
                          : ''
                      }`
                    : byokReady
                    ? 'Max 15 MB · AI OCR enabled'
                    : 'Max 15 MB · Local parsing'}
                </span>
                <input
                  type="file"
                  accept={ACCEPTED_FILE_INPUT_TYPES}
                  disabled={fb.busy}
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
              {hasIssue && fb.message && (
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
                onClick={handleToggleAllGroups}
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
              onClick={handleAiNormalize}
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
                  : settings.demoMode || !apiKey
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
                {mappedCount} / {mappings.length} Fields Mapped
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
                  onClick={() => {
                    setActiveStep(3);
                    document
                      .getElementById('step-3-rules')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  Continue to Match Rules
                </Button>
              )}
            </footer>
          </>
        )}
      </section>

      {/* Step 3: Match Rule Controls & Run CTA */}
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
                    onClick={() => handleUndoAutofill('batchId')}
                    className="inline-flex items-center gap-0.5 text-[11px] font-label text-light-primary hover:underline"
                    title="Revert Batch ID to previous value"
                  >
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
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
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-9 py-gutter-xs font-mono text-mono-sm text-light-on-surface disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={
                    !step3Unlocked ||
                    autofillBusy === 'batchId' ||
                    (!byokReady && !settings.demoMode)
                  }
                  onClick={() => void handleWizardAutofill('batchId')}
                  title={
                    byokReady
                      ? 'Autofill Batch ID with Gemini (sanitized metadata only)'
                      : settings.demoMode
                      ? 'Suggest Batch ID locally (Demo Mode)'
                      : 'Add a Gemini API key in Settings to autofill'
                  }
                  aria-label="Autofill Batch ID"
                  className={`absolute right-1.5 inline-flex items-center justify-center w-6 h-6 rounded-sm transition-colors duration-120 disabled:opacity-40 disabled:cursor-not-allowed ${
                    byokReady
                      ? 'text-light-primary hover:bg-light-primary-container'
                      : settings.demoMode
                      ? 'text-light-on-surface-variant hover:bg-light-surface-container'
                      : 'text-light-outline hover:bg-light-surface-container'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[16px] ${
                      autofillBusy === 'batchId' ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {autofillBusy === 'batchId'
                      ? 'progress_activity'
                      : byokReady
                      ? 'auto_awesome'
                      : 'auto_fix_high'}
                  </span>
                </button>
              </div>
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant flex items-center justify-between gap-2">
                <span>Batch Title</span>
                {autofillUndo.batchTitle !== undefined && (
                  <button
                    type="button"
                    onClick={() => handleUndoAutofill('batchTitle')}
                    className="inline-flex items-center gap-0.5 text-[11px] font-label text-light-primary hover:underline"
                    title="Revert Batch Title to previous value"
                  >
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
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
                  onChange={(e) => setBatchTitle(e.target.value)}
                  className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-9 py-gutter-xs font-body text-body-sm text-light-on-surface disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={
                    !step3Unlocked ||
                    autofillBusy === 'batchTitle' ||
                    (!byokReady && !settings.demoMode)
                  }
                  onClick={() => void handleWizardAutofill('batchTitle')}
                  title={
                    byokReady
                      ? 'Autofill Batch Title with Gemini (sanitized metadata only)'
                      : settings.demoMode
                      ? 'Suggest Batch Title locally (Demo Mode)'
                      : 'Add a Gemini API key in Settings to autofill'
                  }
                  aria-label="Autofill Batch Title"
                  className={`absolute right-1.5 inline-flex items-center justify-center w-6 h-6 rounded-sm transition-colors duration-120 disabled:opacity-40 disabled:cursor-not-allowed ${
                    byokReady
                      ? 'text-light-primary hover:bg-light-primary-container'
                      : settings.demoMode
                      ? 'text-light-on-surface-variant hover:bg-light-surface-container'
                      : 'text-light-outline hover:bg-light-surface-container'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[16px] ${
                      autofillBusy === 'batchTitle' ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {autofillBusy === 'batchTitle'
                      ? 'progress_activity'
                      : byokReady
                      ? 'auto_awesome'
                      : 'auto_fix_high'}
                  </span>
                </button>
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
                onClick={() => handleUndoAutofill('auditNotes')}
                className="inline-flex items-center gap-0.5 text-[11px] font-label text-light-primary hover:underline"
                title="Revert Audit Notes to previous value"
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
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
              onChange={(e) => setAuditNotes(e.target.value)}
              placeholder="e.g., Monthly multi-channel close scope or reviewer instructions..."
              className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-9 py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
            />
            <button
              type="button"
              disabled={
                !step3Unlocked ||
                autofillBusy === 'auditNotes' ||
                (!byokReady && !settings.demoMode)
              }
              onClick={() => void handleWizardAutofill('auditNotes')}
              title={
                byokReady
                  ? 'Generate Audit Notes with Gemini (sanitized metadata only)'
                  : settings.demoMode
                  ? 'Draft Audit Notes locally (Demo Mode)'
                  : 'Add a Gemini API key in Settings to autofill'
              }
              aria-label="Autofill Audit Notes"
              className={`absolute right-1.5 inline-flex items-center justify-center w-6 h-6 rounded-sm transition-colors duration-120 disabled:opacity-40 disabled:cursor-not-allowed ${
                byokReady
                  ? 'text-light-primary hover:bg-light-primary-container'
                  : settings.demoMode
                  ? 'text-light-on-surface-variant hover:bg-light-surface-container'
                  : 'text-light-outline hover:bg-light-surface-container'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[16px] ${
                  autofillBusy === 'auditNotes' ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              >
                {autofillBusy === 'auditNotes'
                  ? 'progress_activity'
                  : byokReady
                  ? 'auto_awesome'
                  : 'auto_fix_high'}
              </span>
            </button>
          </div>
          <span className="font-body text-[12px] leading-snug text-light-on-surface-variant">
            {byokReady
              ? 'Sparkle icon uses Gemini with sanitized metadata only (filenames, channels, currencies, counts, tolerances).'
              : settings.demoMode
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
                setRules((r) => ({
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
                  setRules((r) => ({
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
                  setRules((r) => ({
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
                  setRules((r) => ({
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
              ? `Ready to audit ${datasets.ledger!.rows.length.toLocaleString()} ledger rows against ${datasets.processor!.rows.length.toLocaleString()} processor rows & ${datasets.bank!.rows.length.toLocaleString()} bank rows.`
              : missingStep3Hint}
          </span>
          <Button
            variant="primary"
            size="lg"
            icon={step3Unlocked ? 'play_arrow' : 'lock'}
            loading={running}
            disabled={!step3Unlocked}
            onClick={handleRunAudit}
            className="w-full sm:w-auto"
          >
            {running ? 'Running Audit...' : 'Run 3-Way Audit'}
          </Button>
        </footer>
      </section>

      {/* Manual Extracted Text Preview Modal */}
      <Modal
        open={Boolean(previewModal)}
        onClose={() => setPreviewModal(null)}
        title={previewModal ? `${previewModal.fileName} (${previewModal.format})` : undefined}
        titleId="preview-modal-title"
        subtitle={
          previewModal && (
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {previewModal.message}
            </span>
          )
        }
        size="2xl"
        bodyClassName="bg-light-surface-container-low"
        footer={
          previewModal && (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
              <span className="font-body text-[12px] text-light-on-surface-variant">
                Preview snippet stays in browser memory only.
              </span>
              <div className="flex items-center gap-gutter-sm">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    handleUseSampleForSlot(previewModal.source);
                    setPreviewModal(null);
                  }}
                >
                  Use Sample Source
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPreviewModal(null)}
                >
                  Close
                </Button>
              </div>
            </div>
          )
        }
      >
        {previewModal && (
          <pre className="font-mono text-[12px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
            {previewModal.lines.join('\n')}
          </pre>
        )}
      </Modal>

      {/* Confirm Clear Loaded Sources */}
      <ConfirmDialog
        open={confirmClearOpen}
        tone="danger"
        icon="delete_sweep"
        title="Clear All Loaded Sources?"
        description={`This will remove ${loadedList.length} loaded source ${
          loadedList.length === 1 ? 'file' : 'files'
        } and reset any column mapping overrides in this wizard.`}
        details={
          hasCustomData
            ? 'You have uploaded custom files or manual column overrides that will be lost.'
            : undefined
        }
        confirmLabel="Clear Sources"
        cancelLabel="Cancel"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          handleClearSample();
        }}
      />

      {/* Confirm Replace Custom Uploads with Sample Dataset */}
      <ConfirmDialog
        open={confirmLoadSampleOpen}
        tone="warning"
        icon="dataset"
        title="Replace Current Files with Sample Dataset?"
        description="Loading the sample dataset will replace your currently uploaded source files and discard any manual column mapping overrides."
        confirmLabel="Replace Files"
        cancelLabel="Keep Mine"
        onCancel={() => setConfirmLoadSampleOpen(false)}
        onConfirm={() => {
          setConfirmLoadSampleOpen(false);
          performLoadSample();
        }}
      />
    </main>
  );
}
