import type {
  AuditBatch,
  AuditLogEvent,
  StorageMode,
  WorkspaceSettings,
} from '../types';
import { isNoiseException, isZeroValueUncomputedBatch } from './reconciliation';

const KEYS = {
  geminiKey: 'recon_gemini_key',
  geminiKeyDraft: 'recon_gemini_key_input',
  demoMode: 'recon_demo_mode',
  storageMode: 'recon_storage_mode',
  settings: 'recon_workspace_settings_v1',
  batches: 'recon_batches_v1',
  logs: 'recon_audit_logs_v1',
} as const;

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  demoMode: true,
  storageMode: 'local',
  defaultAmountTolerance: 0.05,
  defaultDateWindowDays: 2,
  defaultFeeVariancePct: 0.25,
  currency: 'USD',
};

export function readStoredApiKey(): {
  key: string;
  foundIn: StorageMode | null;
} {
  try {
    const sessionKey = window.sessionStorage.getItem(KEYS.geminiKey);
    if (sessionKey && sessionKey.trim()) {
      return { key: sessionKey.trim(), foundIn: 'session' };
    }
    const localKey = window.localStorage.getItem(KEYS.geminiKey);
    if (localKey && localKey.trim()) {
      return { key: localKey.trim(), foundIn: 'local' };
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return { key: '', foundIn: null };
}

export function readApiKeyDraft(): string {
  try {
    return window.localStorage.getItem(KEYS.geminiKeyDraft) ?? '';
  } catch {
    return '';
  }
}

export function saveApiKeyDraft(value: string): void {
  try {
    if (value) {
      window.localStorage.setItem(KEYS.geminiKeyDraft, value);
    } else {
      window.localStorage.removeItem(KEYS.geminiKeyDraft);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearApiKeyDraft(): void {
  try {
    window.localStorage.removeItem(KEYS.geminiKeyDraft);
  } catch {
    // Ignore storage errors
  }
}

export function saveApiKey(rawKey: string, mode: StorageMode): void {
  const trimmed = rawKey.trim();
  try {
    window.sessionStorage.removeItem(KEYS.geminiKey);
    window.localStorage.removeItem(KEYS.geminiKey);
    window.localStorage.removeItem(KEYS.geminiKeyDraft);
    if (trimmed) {
      if (mode === 'session') {
        window.sessionStorage.setItem(KEYS.geminiKey, trimmed);
      } else {
        window.localStorage.setItem(KEYS.geminiKey, trimmed);
      }
    }
    window.localStorage.setItem(KEYS.storageMode, mode);
  } catch {
    // Ignore storage errors
  }
}

export function clearApiKey(): void {
  try {
    window.sessionStorage.removeItem(KEYS.geminiKey);
    window.localStorage.removeItem(KEYS.geminiKey);
    window.localStorage.removeItem(KEYS.geminiKeyDraft);
  } catch {
    // Ignore storage errors
  }
}

export function readWorkspaceSettings(): WorkspaceSettings {
  try {
    const raw = window.localStorage.getItem(KEYS.settings);
    const demoOverride = window.localStorage.getItem(KEYS.demoMode);
    const migrated = window.localStorage.getItem('recon_storage_mode_v2');
    const hasSessionKey = Boolean(
      window.sessionStorage.getItem(KEYS.geminiKey)?.trim()
    );
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceSettings>;
      let storageMode: StorageMode =
        parsed.storageMode === 'session' || parsed.storageMode === 'local'
          ? parsed.storageMode
          : DEFAULT_SETTINGS.storageMode;
      if (!migrated) {
        if (!hasSessionKey) {
          storageMode = 'local';
        }
        window.localStorage.setItem('recon_storage_mode_v2', '1');
      }
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        storageMode,
        demoMode:
          typeof parsed.demoMode === 'boolean'
            ? parsed.demoMode
            : demoOverride !== 'false',
      };
    }
    if (!migrated) {
      window.localStorage.setItem('recon_storage_mode_v2', '1');
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveWorkspaceSettings(settings: WorkspaceSettings): void {
  try {
    window.localStorage.setItem(KEYS.settings, JSON.stringify(settings));
    window.localStorage.setItem(
      KEYS.demoMode,
      settings.demoMode ? 'true' : 'false'
    );
    window.localStorage.setItem(KEYS.storageMode, settings.storageMode);
  } catch {
    // Ignore storage errors
  }
}

export function readStoredBatches(): AuditBatch[] | null {
  try {
    const raw = window.localStorage.getItem(KEYS.batches);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuditBatch[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    const sanitized = parsed
      .map((batch) => {
        const cleanExceptions = Array.isArray(batch.exceptions)
          ? batch.exceptions.filter((exc) => !isNoiseException(exc))
          : [];
        return {
          ...batch,
          ledgerFileName: batch.ledgerFileName?.replace(/_synth(?=\.)/i, '') ?? batch.ledgerFileName,
          processorFileName:
            batch.processorFileName?.replace(/_synth(?=\.)/i, '') ?? batch.processorFileName,
          bankFileName: batch.bankFileName?.replace(/_synth(?=\.)/i, '') ?? batch.bankFileName,
          exceptions: cleanExceptions,
        };
      })
      .filter((batch) => !isZeroValueUncomputedBatch(batch));

    return sanitized.length > 0 ? sanitized : null;
  } catch {
    // Fallback to null
  }
  return null;
}

export function saveStoredBatches(batches: AuditBatch[]): void {
  try {
    window.localStorage.setItem(KEYS.batches, JSON.stringify(batches));
  } catch {
    // Ignore quota errors
  }
}

export function readStoredLogs(): AuditLogEvent[] | null {
  try {
    const raw = window.localStorage.getItem(KEYS.logs);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuditLogEvent[];
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (entry) => !(entry.id === 'log-3' && entry.details.includes('AIza'))
      );
    }
  } catch {
    // Fallback to null
  }
  return null;
}

export function saveStoredLogs(logs: AuditLogEvent[]): void {
  try {
    window.localStorage.setItem(KEYS.logs, JSON.stringify(logs));
  } catch {
    // Ignore quota errors
  }
}

export function resetWorkspaceData(): void {
  try {
    window.localStorage.removeItem(KEYS.batches);
    window.localStorage.removeItem(KEYS.logs);
  } catch {
    // Ignore storage errors
  }
}
