import {
  CANONICAL_FIELD_LABELS,
  type CanonicalField,
  type CsvDataset,
  type ParseStatus,
  type ReconciliationSource,
} from '../../types';
import {
  SAMPLE_BANK_CSV,
  SAMPLE_LEDGER_CSV,
  SAMPLE_PROCESSOR_CSV,
} from '../../lib/sampleData';
import { parseCsvText } from '../../lib/reconciliation';
import { StatusPill } from '../StatusPill';

export interface SlotFeedback {
  busy: boolean;
  status?: ParseStatus;
  fileName?: string;
  format?: string;
  message?: string;
  requiresByok?: boolean;
  previewLines?: string[];
  pageCount?: number;
}

export const EMPTY_SLOT_FEEDBACK: SlotFeedback = { busy: false };

export const CANONICAL_OPTIONS = Object.keys(
  CANONICAL_FIELD_LABELS
) as CanonicalField[];

export const SOURCE_LABELS: Record<ReconciliationSource, string> = {
  ledger: 'Internal Ledger',
  processor: 'Processor Report',
  bank: 'Bank Statement',
};

export function createSingleSampleDataset(source: ReconciliationSource): CsvDataset {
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

export function createSampleDatasets(): Record<ReconciliationSource, CsvDataset> {
  return {
    ledger: createSingleSampleDataset('ledger'),
    processor: createSingleSampleDataset('processor'),
    bank: createSingleSampleDataset('bank'),
  };
}

export function renderSlotStatusPill(ds: CsvDataset | null, fb: SlotFeedback) {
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
