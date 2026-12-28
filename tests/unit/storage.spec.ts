import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  clearApiKey,
  clearApiKeyDraft,
  readApiKeyDraft,
  readStoredApiKey,
  readStoredBatches,
  readStoredLogs,
  readWorkspaceSettings,
  resetWorkspaceData,
  saveApiKey,
  saveApiKeyDraft,
  saveStoredBatches,
  saveStoredLogs,
  saveWorkspaceSettings,
} from '../../src/lib/storage';
import type { AuditBatch, AuditLogEvent } from '../../src/types';

function makeBatch(overrides: Partial<AuditBatch> = {}): AuditBatch {
  return {
    id: 'RUN-001',
    title: 'Test Reconciliation',
    periodLabel: 'Dec 01 – Dec 10',
    dateLabel: 'Dec 10, 2026',
    isoDate: '2026-12-10',
    status: 'completed',
    runDurationSec: 0.4,
    ledgerFileName: 'ledger_synth.csv',
    processorLabel: 'Stripe',
    processorFileName: 'processor_synth.csv',
    bankLabel: 'Chase',
    bankFileName: 'bank_synth.csv',
    ledgerRows: 10,
    processorRows: 10,
    bankBatches: 10,
    totalProcessed: 500,
    matchedCount: 10,
    matchedVolume: 500,
    matchRatePct: 100,
    unmatchedDelta: 0,
    feeVariance: 0,
    rules: {
      primaryKeyStrategy: 'exact_id',
      amountTolerance: 0.05,
      dateWindowDays: 2,
      feeVariancePct: 0.25,
    },
    exceptions: [],
    insights: {
      duplicateClusters: 0,
      duplicateTotal: 0,
      duplicateSummary: 'None',
      estimatedHoursSaved: 1,
      hoursSavedSummary: '1h saved',
      modelLabel: 'Deterministic',
    },
    currency: 'USD',
    ...overrides,
  };
}

describe('storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('prefers sessionStorage key over localStorage, handles blank/clear, and ignores storage errors', () => {
    expect(readStoredApiKey()).toEqual({ key: '', foundIn: null });

    window.sessionStorage.setItem('recon_gemini_key', '   ');
    window.localStorage.setItem('recon_gemini_key', '   ');
    expect(readStoredApiKey()).toEqual({ key: '', foundIn: null });

    saveApiKey('AIzaLocalKey123456', 'local');
    expect(readStoredApiKey()).toEqual({
      key: 'AIzaLocalKey123456',
      foundIn: 'local',
    });

    window.sessionStorage.setItem('recon_gemini_key', '  AIzaSessionKey999  ');
    expect(readStoredApiKey()).toEqual({
      key: 'AIzaSessionKey999',
      foundIn: 'session',
    });

    saveApiKey('AIzaSessionOnly123', 'session');
    expect(window.localStorage.getItem('recon_gemini_key')).toBeNull();
    expect(readStoredApiKey()).toEqual({
      key: 'AIzaSessionOnly123',
      foundIn: 'session',
    });

    saveApiKey('   ', 'local');
    expect(readStoredApiKey()).toEqual({ key: '', foundIn: null });

    clearApiKey();
    expect(readStoredApiKey()).toEqual({ key: '', foundIn: null });

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readStoredApiKey()).toEqual({ key: '', foundIn: null });
    expect(() => saveApiKey('AIzaKey', 'local')).not.toThrow();
    expect(() => clearApiKey()).not.toThrow();
  });

  it('manages API key drafts across local and session storage including error fallbacks', () => {
    expect(readApiKeyDraft()).toBe('');

    saveApiKeyDraft('draft-default');
    expect(readApiKeyDraft()).toBe('draft-default');

    saveApiKeyDraft('draft-session', 'session');
    expect(window.localStorage.getItem('recon_gemini_key_input')).toBeNull();
    expect(readApiKeyDraft()).toBe('draft-session');

    saveApiKeyDraft('', 'local');
    expect(readApiKeyDraft()).toBe('');

    saveApiKeyDraft('temp-draft', 'local');
    clearApiKeyDraft();
    expect(readApiKeyDraft()).toBe('');

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readApiKeyDraft()).toBe('');
    expect(() => saveApiKeyDraft('x', 'local')).not.toThrow();
    expect(() => clearApiKeyDraft()).not.toThrow();
  });

  it('reads defaults, migrates legacy flags (with/without session key and batches), and recovers from errors', () => {
    const initial = readWorkspaceSettings();
    expect(initial).toEqual(DEFAULT_SETTINGS);
    expect(window.localStorage.getItem('recon_storage_mode_v2')).toBe('1');
    expect(window.localStorage.getItem('recon_empty_default_v1')).toBe('1');

    // Legacy migration with no session key and no batches resets session->local and demo->false
    window.localStorage.clear();
    window.localStorage.setItem(
      'recon_workspace_settings_v1',
      JSON.stringify({ demoMode: true, storageMode: 'session', currency: 'ETB' })
    );
    const migrated = readWorkspaceSettings();
    expect(migrated.storageMode).toBe('local');
    expect(migrated.demoMode).toBe(false);
    expect(migrated.currency).toBe('ETB');

    // Legacy migration with active session key + stored batches preserves session & demoMode
    window.localStorage.clear();
    window.sessionStorage.setItem('recon_gemini_key', 'AIzaSessionActive123');
    window.localStorage.setItem('recon_batches_v1', JSON.stringify([makeBatch()]));
    window.localStorage.setItem('recon_demo_mode', 'true');
    window.localStorage.setItem(
      'recon_workspace_settings_v1',
      JSON.stringify({ storageMode: 'invalid' })
    );
    const preserved = readWorkspaceSettings();
    expect(preserved.storageMode).toBe('local');
    expect(preserved.demoMode).toBe(true);

    // Explicitly migrate with valid session storageMode and active session key
    window.localStorage.clear();
    window.sessionStorage.setItem('recon_gemini_key', 'AIzaSessionActive123');
    window.localStorage.setItem(
      'recon_workspace_settings_v1',
      JSON.stringify({ storageMode: 'session', demoMode: false })
    );
    expect(readWorkspaceSettings().storageMode).toBe('session');

    // Already migrated flags branch
    window.localStorage.setItem('recon_storage_mode_v2', '1');
    window.localStorage.setItem('recon_empty_default_v1', '1');
    window.localStorage.removeItem('recon_workspace_settings_v1');
    expect(readWorkspaceSettings()).toEqual(DEFAULT_SETTINGS);

    const savedSettings = {
      ...DEFAULT_SETTINGS,
      demoMode: true,
      storageMode: 'session' as const,
    };
    saveWorkspaceSettings(savedSettings);
    expect(readWorkspaceSettings().demoMode).toBe(true);
    expect(readWorkspaceSettings().storageMode).toBe('session');

    saveWorkspaceSettings({ ...DEFAULT_SETTINGS, demoMode: false });
    expect(window.localStorage.getItem('recon_demo_mode')).toBe('false');

    window.localStorage.setItem('recon_workspace_settings_v1', '{invalid-json');
    expect(readWorkspaceSettings()).toEqual(DEFAULT_SETTINGS);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => saveWorkspaceSettings(DEFAULT_SETTINGS)).not.toThrow();
  });

  it('strips _synth suffixes, removes noise/uncomputed batches, handles missing optional fields, and catches quota errors', () => {
    expect(readStoredBatches()).toEqual([]);

    window.localStorage.setItem('recon_batches_v1', JSON.stringify([]));
    expect(readStoredBatches()).toEqual([]);

    window.localStorage.setItem('recon_batches_v1', JSON.stringify({ not: 'array' }));
    expect(readStoredBatches()).toEqual([]);

    const missingFieldsBatch = makeBatch({
      id: 'RUN-MIN',
      ledgerFileName: undefined as unknown as string,
      processorFileName: undefined as unknown as string,
      bankFileName: undefined as unknown as string,
      exceptions: 'not-array' as unknown as AuditBatch['exceptions'],
    });
    saveStoredBatches([missingFieldsBatch]);
    const minLoaded = readStoredBatches();
    expect(minLoaded).toHaveLength(1);
    expect(minLoaded[0]?.exceptions).toEqual([]);

    const goodBatch = makeBatch({
      exceptions: [
        {
          id: 'exc-noise',
          batchId: 'RUN-001',
          referenceId: 'ROW-1-1',
          channel: 'Stripe',
          dateLabel: 'Dec 01',
          isoDate: '2026-12-01',
          category: 'unmatched_deposit',
          delta: 0,
          status: 'open',
          aiNote: '',
          resolutionNote: '',
          currency: 'USD',
          ledger: {
            present: false,
            amount: 0,
            secondaryLine: '',
            statusLine: 'Missing',
            statusTone: 'neutral',
          },
          processor: {
            present: false,
            amount: 0,
            secondaryLine: '',
            statusLine: 'Missing',
            statusTone: 'neutral',
          },
          bank: {
            present: false,
            amount: 0,
            secondaryLine: '',
            statusLine: 'Missing',
            statusTone: 'neutral',
          },
        },
        {
          id: 'exc-real',
          batchId: 'RUN-001',
          referenceId: 'TXN-1001',
          channel: 'Stripe',
          dateLabel: 'Dec 01',
          isoDate: '2026-12-01',
          category: 'fee_mismatch',
          delta: -5,
          status: 'open',
          aiNote: 'Fee mismatch detected.',
          resolutionNote: '',
          currency: 'USD',
          ledger: {
            present: true,
            amount: 100,
            secondaryLine: 'Posted',
            statusLine: 'Posted',
            statusTone: 'info',
          },
          processor: {
            present: true,
            amount: 95,
            secondaryLine: 'Fee $5',
            statusLine: 'Settled',
            statusTone: 'warning',
          },
          bank: {
            present: true,
            amount: 95,
            secondaryLine: 'Cleared',
            statusLine: 'Cleared',
            statusTone: 'success',
          },
        },
      ],
    });
    const uncomputed = makeBatch({
      id: 'RUN-EMPTY',
      ledgerRows: 0,
      processorRows: 0,
      bankBatches: 0,
      totalProcessed: 0,
      matchedCount: 0,
      matchedVolume: 0,
      feeVariance: 0,
      unmatchedDelta: 0,
      exceptions: [],
    });

    expect(saveStoredBatches([goodBatch, uncomputed])).toEqual({ ok: true });
    const loaded = readStoredBatches();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.ledgerFileName).toBe('ledger.csv');
    expect(loaded[0]?.processorFileName).toBe('processor.csv');
    expect(loaded[0]?.bankFileName).toBe('bank.csv');
    expect(loaded[0]?.exceptions).toHaveLength(1);
    expect(loaded[0]?.exceptions[0]?.referenceId).toBe('TXN-1001');

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const quotaResult = saveStoredBatches([goodBatch]);
    expect(quotaResult.ok).toBe(false);
    expect(quotaResult.error).toContain('quota exceeded');

    vi.restoreAllMocks();
    window.localStorage.setItem('recon_batches_v1', '{bad');
    expect(readStoredBatches()).toEqual([]);
  });

  it('redacts leaked API keys in stored logs, handles non-array/errors, and resets workspace data cleanly', () => {
    expect(readStoredLogs()).toEqual([]);

    window.localStorage.setItem('recon_audit_logs_v1', JSON.stringify({ nope: true }));
    expect(readStoredLogs()).toEqual([]);

    const logs: AuditLogEvent[] = [
      {
        id: 'log-3',
        timestampUtc: '2026-12-26 10:00:00',
        eventType: 'KEY_SAVED',
        details: 'Saved AIzaSySecretKey1234567890',
        severity: 'security',
      },
      {
        id: 'log-4',
        timestampUtc: '2026-12-26 10:05:00',
        eventType: 'API_ERROR',
        details: 'Request failed with AIzaSyAnotherLeak9876543210',
        severity: 'warning',
      },
      {
        id: 'log-5',
        timestampUtc: '2026-12-26 10:06:00',
        eventType: 'INFO',
        details: undefined as unknown as string,
        severity: 'info',
      },
    ];
    saveStoredLogs(logs);

    const loadedLogs = readStoredLogs();
    expect(loadedLogs).toHaveLength(2);
    expect(loadedLogs[0]?.id).toBe('log-4');
    expect(loadedLogs[0]?.details).toContain('[redacted-key]');
    expect(loadedLogs[0]?.details).not.toContain('AIzaSyAnotherLeak');
    expect(loadedLogs[1]?.details).toBe('');

    saveStoredBatches([makeBatch()]);
    resetWorkspaceData();
    expect(readStoredBatches()).toEqual([]);
    expect(readStoredLogs()).toEqual([]);

    window.localStorage.setItem('recon_audit_logs_v1', 'not-json');
    expect(readStoredLogs()).toEqual([]);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => saveStoredLogs(logs)).not.toThrow();
    expect(() => resetWorkspaceData()).not.toThrow();
  });
});
