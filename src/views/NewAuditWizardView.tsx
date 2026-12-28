import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CANONICAL_FIELD_LABELS,
  type AuditBatch,
  type CanonicalField,
  type ColumnMapping,
  type CsvDataset,
  type CurrencyCode,
  type MatchRules,
  type ReconciliationSource,
  type WorkspaceSettings,
} from '../types';
import {
  inferCanonicalMappings,
  isZeroValueUncomputedBatch,
  runThreeWayReconciliation,
} from '../lib/reconciliation';
import {
  ACCEPTED_EXTENSIONS,
  formatIngestionLogDetails,
  ingestSourceFile,
  switchSpreadsheetSheet,
} from '../lib/fileParsers';
import {
  generateWizardAutofill,
  suggestColumnMappings,
  type WizardAutofillField,
} from '../lib/geminiClient';
import { maskApiKey } from '../lib/formatters';
import {
  EMPTY_SLOT_FEEDBACK,
  SOURCE_LABELS,
  createSampleDatasets,
  createSingleSampleDataset,
  type SlotFeedback,
} from '../components/wizard/wizardHelpers';
import { WizardStepper } from '../components/wizard/WizardStepper';
import { SourceDropzoneCard } from '../components/wizard/SourceDropzoneCard';
import { SchemaMappingTable } from '../components/wizard/SchemaMappingTable';
import { MatchRulesForm } from '../components/wizard/MatchRulesForm';
import { TextPreviewModal } from '../components/wizard/TextPreviewModal';
import { Button, ConfirmDialog, PageHeader } from '../components/ui';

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
          ...(result.activeSheet ? { sheetName: result.activeSheet } : {}),
          ...(result.pageCount !== undefined ? { pageCount: result.pageCount } : {}),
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

      {/* Step 3-Step Sequential Stepper + Inline Prerequisite Checklist */}
      <WizardStepper
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        loadedCount={loadedList.length}
        mappedCount={mappedCount}
        totalMappings={mappings.length}
        step1Complete={step1Complete}
        step2Unlocked={step2Unlocked}
        step2Complete={step2Complete}
        step3Unlocked={step3Unlocked}
        hasCoreFields={hasCoreFields}
        missingCoreFields={missingCoreFields}
        missingStep2Hint={missingStep2Hint}
      />

      {/* Step 1: 3 Source Dropzones (completed cards collapse for shorter mobile scroll) */}
      <section
        aria-label="Upload 3 sources"
        className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md lg:gap-gutter-lg items-stretch"
      >
        {dropzoneConfig.map((cfg) => (
          <SourceDropzoneCard
            key={cfg.source}
            config={cfg}
            dataset={datasets[cfg.source]}
            feedback={slotFeedback[cfg.source]}
            isDragActive={dragTarget === cfg.source}
            isCollapsed={collapsedSources[cfg.source]}
            byokReady={byokReady}
            onSetCollapsed={(collapsed) =>
              setCollapsedSources((prev) => ({
                ...prev,
                [cfg.source]: collapsed,
              }))
            }
            onDragEnter={() => setDragTarget(cfg.source)}
            onDragLeave={() => setDragTarget(null)}
            onDrop={(e) => handleDrop(cfg.source, e)}
            onFileChange={(e) => handleFileChange(cfg.source, e)}
            onSheetChange={(sheetName) => void handleSheetChange(cfg.source, sheetName)}
            onUseSample={() => handleUseSampleForSlot(cfg.source)}
            onOpenPreview={(payload) => setPreviewModal(payload)}
            onDismissFeedback={() =>
              setSlotFeedback((prev) => ({
                ...prev,
                [cfg.source]: EMPTY_SLOT_FEEDBACK,
              }))
            }
            onNotify={onNotify}
          />
        ))}
      </section>

      {/* Step 2: AI Column & Schema Normalization Table */}
      <SchemaMappingTable
        step2Unlocked={step2Unlocked}
        step2Complete={step2Complete}
        missingStep2Hint={missingStep2Hint}
        missingCoreFields={missingCoreFields}
        mappingNotice={mappingNotice}
        displayedMappings={displayedMappings}
        totalMappings={mappings.length}
        mappedCount={mappedCount}
        aiBusy={aiBusy}
        demoMode={settings.demoMode}
        hasApiKey={Boolean(apiKey)}
        expandedGroups={expandedGroups}
        allGroupsExpanded={allGroupsExpanded}
        onToggleGroup={(sourceKey) =>
          setExpandedGroups((prev) => ({
            ...prev,
            [sourceKey]: !prev[sourceKey],
          }))
        }
        onToggleAllGroups={handleToggleAllGroups}
        onAiNormalize={handleAiNormalize}
        onOverrideMapping={handleOverrideMapping}
        onContinueToRules={() => {
          setActiveStep(3);
          document
            .getElementById('step-3-rules')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />

      {/* Step 3: Match Rule Controls & Run CTA */}
      <MatchRulesForm
        step3Unlocked={step3Unlocked}
        missingStep3Hint={missingStep3Hint}
        currency={currency}
        byokReady={byokReady}
        demoMode={settings.demoMode}
        batchId={batchId}
        batchTitle={batchTitle}
        auditNotes={auditNotes}
        rules={rules}
        autofillBusy={autofillBusy}
        autofillUndo={autofillUndo}
        running={running}
        ledgerRowCount={datasets.ledger?.rows.length ?? 0}
        processorRowCount={datasets.processor?.rows.length ?? 0}
        bankRowCount={datasets.bank?.rows.length ?? 0}
        onChangeBatchId={setBatchId}
        onChangeBatchTitle={setBatchTitle}
        onChangeAuditNotes={setAuditNotes}
        onChangeRules={setRules}
        onAutofill={(field) => void handleWizardAutofill(field)}
        onUndoAutofill={handleUndoAutofill}
        onRunAudit={handleRunAudit}
      />

      {/* Manual Extracted Text Preview Modal */}
      <TextPreviewModal
        preview={previewModal}
        onClose={() => setPreviewModal(null)}
        onUseSampleForSlot={handleUseSampleForSlot}
      />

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
