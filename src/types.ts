export type RouteId =
  | 'dashboard'
  | 'reconcile'
  | 'results'
  | 'exceptions'
  | 'logs'
  | 'settings';

export type ReconciliationSource = 'ledger' | 'processor' | 'bank';

export type CanonicalField =
  | 'transaction_id'
  | 'batch_id'
  | 'gross_amount'
  | 'net_amount'
  | 'processor_fee'
  | 'settlement_date'
  | 'channel'
  | 'status'
  | 'ignore';

export const CANONICAL_FIELD_LABELS: Record<CanonicalField, string> = {
  transaction_id: 'Transaction ID',
  batch_id: 'Payout Batch ID',
  gross_amount: 'Gross Amount',
  net_amount: 'Net Settlement',
  processor_fee: 'Processor Fee',
  settlement_date: 'Settlement Date',
  channel: 'Payment Channel',
  status: 'Status',
  ignore: 'Ignore Column',
};

export type ParseStatus =
  | 'parsed_local'
  | 'ai_extracted'
  | 'needs_review'
  | 'error';

export type FileFormatCategory = 'spreadsheet' | 'document' | 'image';

export type ParserMode =
  | 'local_csv'
  | 'local_tsv'
  | 'local_xlsx'
  | 'local_docx'
  | 'local_pdf_text'
  | 'local_text'
  | 'local_rtf'
  | 'gemini_multimodal'
  | 'gemini_text'
  | 'sample';

export interface ParsedSourceMeta {
  format: string;
  category: FileFormatCategory;
  parserMode: ParserMode;
  status: ParseStatus;
  statusMessage: string;
  sheetNames?: string[];
  activeSheet?: string;
  pageCount?: number;
  usedAi?: boolean;
  requiresByok?: boolean;
  previewLines?: string[];
  /** Kept strictly in browser memory for multi-sheet switching; never persisted. */
  rawBuffer?: ArrayBuffer;
}

export interface CsvDataset {
  source: ReconciliationSource;
  fileName: string;
  sizeBytes: number;
  headers: string[];
  rows: Record<string, string>[];
  isSample?: boolean;
  meta?: ParsedSourceMeta;
}

export interface ColumnMapping {
  id: string;
  source: ReconciliationSource;
  rawHeader: string;
  sampleValue: string;
  canonicalField: CanonicalField;
  confidence: number;
  overridden?: boolean;
}

export type PrimaryKeyStrategy =
  | 'exact_id'
  | 'normalized_ref_amount'
  | 'payout_batch';

export interface MatchRules {
  primaryKeyStrategy: PrimaryKeyStrategy;
  amountTolerance: number;
  dateWindowDays: number;
  feeVariancePct: number;
}

export type ExceptionCategory =
  | 'unmatched_deposit'
  | 'fee_mismatch'
  | 'partial_refund'
  | 'duplicate'
  | 'pending_bank_batch';

export type ResolutionStatus =
  | 'open'
  | 'flagged'
  | 'fee_written_off'
  | 'matched';

export interface ThreeWayLeg {
  present: boolean;
  amount: number | null;
  secondaryLine: string;
  statusLine: string;
  statusTone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  date?: string;
  reference?: string;
  fee?: number;
}

export interface AuditException {
  id: string;
  batchId: string;
  referenceId: string;
  channel: string;
  dateLabel: string;
  isoDate: string;
  category: ExceptionCategory;
  delta: number;
  status: ResolutionStatus;
  aiNote: string;
  resolutionNote: string;
  resolvedAtUtc?: string;
  currency?: CurrencyCode;
  /** True when generated from post-loop unlinked processor/bank scans (not tied 1:1 to a ledger row). */
  isStandaloneAnomaly?: boolean;
  ledger: ThreeWayLeg;
  processor: ThreeWayLeg;
  bank: ThreeWayLeg;
}

export type BatchStatus = 'completed' | 'review' | 'progress';

export interface CurrencyBreakdown {
  currency: CurrencyCode;
  ledgerRows: number;
  matchedCount: number;
  totalProcessed: number;
  matchedVolume: number;
  matchRatePct: number;
  unmatchedDelta: number;
  feeVariance: number;
  exceptionCount: number;
  ledgerExceptionsCount?: number;
  standaloneAnomaliesCount?: number;
}

export interface BatchInsights {
  duplicateClusters: number;
  duplicateTotal: number;
  duplicateSummary: string;
  estimatedHoursSaved: number;
  hoursSavedSummary: string;
  modelLabel: string;
  narrative?: string;
}

export interface AuditBatch {
  id: string;
  title: string;
  periodLabel: string;
  dateLabel: string;
  isoDate: string;
  status: BatchStatus;
  runDurationSec: number;
  ledgerFileName: string;
  processorLabel: string;
  processorFileName: string;
  bankLabel: string;
  bankFileName: string;
  ledgerRows: number;
  processorRows: number;
  bankBatches: number;
  totalProcessed: number;
  matchedCount: number;
  matchedVolume: number;
  matchRatePct: number;
  unmatchedDelta: number;
  feeVariance: number;
  rules: MatchRules;
  exceptions: AuditException[];
  insights: BatchInsights;
  currency?: CurrencyCode;
  currencyBreakdowns?: CurrencyBreakdown[];
  ledgerExceptionsCount?: number;
  standaloneAnomaliesCount?: number;
  openExceptionsCount?: number;
  resolvedExceptionsCount?: number;
  /** Effective match rate including manually resolved ledger exceptions without mutating initial matchRatePct. */
  effectiveMatchRatePct?: number;
  auditNotes?: string;
  periodTag?: string;
  createdAtIso?: string;
  isSample?: boolean;
  parentBatchId?: string;
}

export type LogSeverity = 'info' | 'warning' | 'security';

export interface AuditLogEvent {
  id: string;
  timestampUtc: string;
  eventType: string;
  details: string;
  severity: LogSeverity;
}

export type CurrencyCode = 'USD' | 'ETB' | 'EUR';
export type StorageMode = 'session' | 'local';

export interface WorkspaceSettings {
  demoMode: boolean;
  storageMode: StorageMode;
  defaultAmountTolerance: number;
  defaultDateWindowDays: number;
  defaultFeeVariancePct: number;
  currency: CurrencyCode;
}
