import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuditBatch,
  AuditLogEvent,
  LogSeverity,
  ResolutionStatus,
  RouteId,
  StorageMode,
  WorkspaceSettings,
} from './types';
import {
  clearApiKey,
  readStoredApiKey,
  readStoredBatches,
  readStoredLogs,
  readWorkspaceSettings,
  resetWorkspaceData,
  saveApiKey,
  saveStoredBatches,
  saveStoredLogs,
  saveWorkspaceSettings,
} from './lib/storage';
import { createInitialBatches, createInitialLogs } from './lib/sampleData';
import { maskApiKey, nowUtcTimestamp } from './lib/formatters';
import { MobileBottomNav, TopNav } from './components/TopNav';
import { Footer } from './components/Footer';
import { ToastBanner, type ToastMessage, type ToastTone } from './components/Toast';
import { AuditRunsHistoryView } from './views/AuditRunsHistoryView';
import { NewAuditWizardView } from './views/NewAuditWizardView';
import { ReconciliationDashboardView } from './views/ReconciliationDashboardView';
import { ExceptionsQueueView } from './views/ExceptionsQueueView';
import { AuditLogsView } from './views/AuditLogsView';
import { WorkspaceSettingsView } from './views/WorkspaceSettingsView';

const HASH_TO_ROUTE: Record<string, RouteId> = {
  '': 'dashboard',
  dashboard: 'dashboard',
  reconcile: 'reconcile',
  results: 'results',
  exceptions: 'exceptions',
  logs: 'logs',
  settings: 'settings',
};

function readInitialRoute(): RouteId {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  return HASH_TO_ROUTE[hash] ?? 'dashboard';
}

export default function App() {
  const [route, setRoute] = useState<RouteId>(() => readInitialRoute());
  const [batches, setBatches] = useState<AuditBatch[]>(
    () => readStoredBatches() ?? createInitialBatches()
  );
  const [logs, setLogs] = useState<AuditLogEvent[]>(
    () => readStoredLogs() ?? createInitialLogs()
  );
  const [settings, setSettings] = useState<WorkspaceSettings>(() =>
    readWorkspaceSettings()
  );
  const [apiKey, setApiKey] = useState<string>(() => readStoredApiKey().key);
  const [activeBatchId, setActiveBatchId] = useState<string>(
    () => (readStoredBatches() ?? createInitialBatches())[0]?.id ?? 'Q4-2026-W51'
  );
  const [queueBatchFilter, setQueueBatchFilter] = useState<string | 'all'>('all');
  const [queueExceptionId, setQueueExceptionId] = useState<string | null>(null);
  const [openAboutModal, setOpenAboutModal] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(1);
  const toastTimer = useRef<number | null>(null);

  // Persist batches, logs, and settings locally in the browser
  useEffect(() => {
    saveStoredBatches(batches);
  }, [batches]);

  useEffect(() => {
    saveStoredLogs(logs);
  }, [logs]);

  useEffect(() => {
    saveWorkspaceSettings(settings);
  }, [settings]);

  // Keep hash navigation synchronized
  useEffect(() => {
    const onHashChange = () => {
      setRoute(readInitialRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: RouteId) => {
    setRoute(next);
    window.location.hash = next === 'dashboard' ? '' : `#/${next}`;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const notify = useCallback(
    (tone: ToastTone, text: string, title?: string) => {
      const id = toastCounter.current++;
      setToast({ id, tone, text, title });
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 4200);
    },
    []
  );

  const appendLog = useCallback(
    (eventType: string, details: string, severity: LogSeverity) => {
      const entry: AuditLogEvent = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampUtc: nowUtcTimestamp(),
        eventType,
        details,
        severity,
      };
      setLogs((prev) => [entry, ...prev]);
    },
    []
  );

  const byokReady = Boolean(apiKey.trim()) && !settings.demoMode;

  const activeBatch = useMemo(() => {
    return batches.find((b) => b.id === activeBatchId) ?? batches[0];
  }, [batches, activeBatchId]);

  const handleBatchCreated = (newBatch: AuditBatch) => {
    setBatches((prev) => [
      newBatch,
      ...prev.filter((b) => b.id !== newBatch.id),
    ]);
    setActiveBatchId(newBatch.id);
    appendLog(
      'AUDIT_RUN_COMPLETED',
      `Batch ${newBatch.id} reconciled ${newBatch.ledgerRows.toLocaleString()} rows (${newBatch.matchRatePct.toFixed(
        1
      )}% match rate, ${newBatch.exceptions.length} exceptions).`,
      'info'
    );
    notify(
      'success',
      `Completed 3-way audit for ${newBatch.id} (${newBatch.matchRatePct.toFixed(
        1
      )}% match rate).`
    );
    navigate('results');
  };

  const handleResolveException = (
    batchId: string,
    exceptionId: string,
    status: ResolutionStatus,
    note: string
  ) => {
    let refLabel = exceptionId;
    setBatches((prev) =>
      prev.map((batch) => {
        if (batch.id !== batchId) return batch;
        const updatedExceptions = batch.exceptions.map((exc) => {
          if (exc.id !== exceptionId) return exc;
          refLabel = exc.referenceId;
          return {
            ...exc,
            status,
            resolutionNote: note,
            resolvedAtUtc: nowUtcTimestamp(),
          };
        });
        const openCount = updatedExceptions.filter(
          (e) => e.status === 'open'
        ).length;
        const nextStatus =
          openCount === 0
            ? 'completed'
            : updatedExceptions.some(
                (e) =>
                  e.status === 'flagged' ||
                  (e.status === 'open' &&
                    (e.category === 'unmatched_deposit' ||
                      e.category === 'duplicate' ||
                      e.category === 'fee_mismatch'))
              )
            ? 'review'
            : 'progress';
        return {
          ...batch,
          status: nextStatus,
          exceptions: updatedExceptions,
        };
      })
    );

    const actionVerb =
      status === 'matched'
        ? 'EXCEPTION_MARKED_MATCHED'
        : status === 'fee_written_off'
        ? 'EXCEPTION_FEE_WRITTEN_OFF'
        : 'EXCEPTION_FLAGGED_FINANCE';
    const sev: LogSeverity = status === 'flagged' ? 'warning' : 'info';
    appendLog(
      actionVerb,
      `${refLabel} (${batchId}) updated to ${status.replace(/_/g, ' ')}${
        note.trim() ? ` — "${note.trim().slice(0, 80)}"` : '.'
      }`,
      sev
    );
    notify(
      status === 'flagged' ? 'warning' : 'success',
      status === 'matched'
        ? `${refLabel} marked as matched.`
        : status === 'fee_written_off'
        ? `${refLabel} fee variance written off.`
        : `${refLabel} flagged for finance controller review.`
    );
  };

  const handleUpdateExceptionNote = (
    batchId: string,
    exceptionId: string,
    note: string
  ) => {
    setBatches((prev) =>
      prev.map((b) =>
        b.id !== batchId
          ? b
          : {
              ...b,
              exceptions: b.exceptions.map((e) =>
                e.id === exceptionId ? { ...e, resolutionNote: note } : e
              ),
            }
      )
    );
  };

  const handleUpdateExceptionAiNote = (
    batchId: string,
    exceptionId: string,
    aiNote: string
  ) => {
    setBatches((prev) =>
      prev.map((b) =>
        b.id !== batchId
          ? b
          : {
              ...b,
              exceptions: b.exceptions.map((e) =>
                e.id === exceptionId ? { ...e, aiNote } : e
              ),
            }
      )
    );
  };

  const handleUpdateBatchNarrative = (batchId: string, narrative: string) => {
    setBatches((prev) =>
      prev.map((b) =>
        b.id !== batchId
          ? b
          : { ...b, insights: { ...b.insights, narrative } }
      )
    );
  };

  const handleSaveKeyAndMode = (
    rawKey: string,
    mode: StorageMode,
    demoMode: boolean
  ) => {
    const trimmed = rawKey.trim();
    saveApiKey(trimmed, mode);
    setApiKey(trimmed);
    setSettings((prev) => ({
      ...prev,
      storageMode: mode,
      demoMode,
    }));
    appendLog(
      'BYOK_KEY_SAVED',
      trimmed
        ? `Saved masked Gemini key ${maskApiKey(trimmed)} in ${
            mode === 'session' ? 'sessionStorage' : 'localStorage'
          }. Raw key never logged.`
        : `Updated browser storage mode to ${
            mode === 'session' ? 'sessionStorage' : 'localStorage'
          }.`,
      'security'
    );
  };

  const handleClearKey = () => {
    const previous = apiKey;
    clearApiKey();
    setApiKey('');
    setSettings((prev) => ({ ...prev, demoMode: true }));
    appendLog(
      'BYOK_KEY_CLEARED',
      previous
        ? `Cleared Gemini key ${maskApiKey(previous)} from browser storage and restored Demo Mode.`
        : 'Cleared Gemini key slots from browser storage.',
      'security'
    );
  };

  const handleResetSampleData = () => {
    resetWorkspaceData();
    const freshBatches = createInitialBatches();
    const freshLogs = createInitialLogs();
    setBatches(freshBatches);
    setActiveBatchId(freshBatches[0].id);
    setLogs([
      {
        id: `log-reset-${Date.now()}`,
        timestampUtc: nowUtcTimestamp(),
        eventType: 'SAMPLE_DATASET_RESET',
        details: 'Restored default Q4 2026 batches and cleared custom overrides.',
        severity: 'info',
      },
      ...freshLogs,
    ]);
    notify('info', 'Restored default Q4 2026 dataset.');
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background text-light-on-background">
      <TopNav
        activeRoute={route}
        onNavigate={(r) => {
          if (r === 'exceptions') {
            setQueueBatchFilter('all');
            setQueueExceptionId(null);
          }
          navigate(r);
        }}
        byokReady={byokReady}
        demoMode={settings.demoMode}
      />

      {route === 'dashboard' && (
        <AuditRunsHistoryView
          batches={batches}
          currency={settings.currency}
          onViewBatch={(batchId) => {
            setActiveBatchId(batchId);
            navigate('results');
          }}
          onStartNewAudit={() => navigate('reconcile')}
        />
      )}

      {route === 'reconcile' && (
        <NewAuditWizardView
          settings={settings}
          apiKey={apiKey}
          currency={settings.currency}
          existingBatchCount={batches.length}
          onBatchCreated={handleBatchCreated}
          onLogEvent={appendLog}
          onNotify={notify}
        />
      )}

      {route === 'results' && activeBatch && (
        <ReconciliationDashboardView
          batches={batches}
          activeBatch={activeBatch}
          currency={settings.currency}
          settings={settings}
          apiKey={apiKey}
          onSelectBatch={(id) => setActiveBatchId(id)}
          onBackToHistory={() => navigate('dashboard')}
          onRerunAudit={() => navigate('reconcile')}
          onOpenQueue={(batchId, exceptionId) => {
            setQueueBatchFilter(batchId);
            setQueueExceptionId(exceptionId ?? null);
            navigate('exceptions');
          }}
          onUpdateNarrative={handleUpdateBatchNarrative}
          onLogEvent={appendLog}
          onNotify={notify}
        />
      )}

      {route === 'exceptions' && (
        <ExceptionsQueueView
          batches={batches}
          initialBatchFilter={queueBatchFilter}
          initialExceptionId={queueExceptionId}
          currency={settings.currency}
          settings={settings}
          apiKey={apiKey}
          onResolveException={handleResolveException}
          onUpdateExceptionNote={handleUpdateExceptionNote}
          onUpdateExceptionAiNote={handleUpdateExceptionAiNote}
          onLogEvent={appendLog}
          onNotify={notify}
        />
      )}

      {route === 'logs' && (
        <AuditLogsView
          logs={logs}
          onLogEvent={appendLog}
          onNotify={notify}
        />
      )}

      {route === 'settings' && (
        <WorkspaceSettingsView
          settings={settings}
          apiKey={apiKey}
          initialAboutOpen={openAboutModal}
          onAboutHandled={() => setOpenAboutModal(false)}
          onSaveKeyAndMode={handleSaveKeyAndMode}
          onClearKey={handleClearKey}
          onUpdateSettings={(next) => setSettings(next)}
          onResetSampleData={handleResetSampleData}
          onLogEvent={appendLog}
          onNotify={notify}
        />
      )}

      <Footer
        onOpenAbout={() => {
          setOpenAboutModal(true);
          navigate('settings');
        }}
      />

      <MobileBottomNav
        activeRoute={route}
        onNavigate={(r) => {
          if (r === 'exceptions') {
            setQueueBatchFilter('all');
            setQueueExceptionId(null);
          }
          navigate(r);
        }}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
