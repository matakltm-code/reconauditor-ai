import { describe, expect, it } from 'vitest';
import {
  SAMPLE_BANK_CSV,
  SAMPLE_LEDGER_CSV,
  SAMPLE_PROCESSOR_CSV,
  createInitialBatches,
  createInitialLogs,
} from '../../src/lib/sampleData';

describe('sampleData', () => {
  it('exports non-empty synthetic CSV strings with expected headers', () => {
    expect(SAMPLE_LEDGER_CSV.startsWith('order_txn_ref,')).toBe(true);
    expect(SAMPLE_PROCESSOR_CSV.startsWith('transaction_id,')).toBe(true);
    expect(SAMPLE_BANK_CSV.startsWith('batch_id,')).toBe(true);
  });

  it('returns fresh initial batch and audit log snapshots with no leaked keys', () => {
    const batches = createInitialBatches();
    expect(batches.length).toBeGreaterThanOrEqual(3);
    expect(batches.map((b) => b.id)).toContain('Q4-2026-W51');

    const logs = createInitialLogs();
    expect(logs.length).toBeGreaterThanOrEqual(5);
    expect(logs.every((l) => !l.details.includes('AIza'))).toBe(true);
  });
});
