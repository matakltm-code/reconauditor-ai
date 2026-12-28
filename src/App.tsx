import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuditBatch,
  AuditLogEvent,
  CurrencyCode,
  LogSeverity,
  MatchRules,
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
import {
  duplicateAuditBatch,
  recomputeBatchResolutionMetrics,
  rerunBatchWithTolerances,
} from './lib/batchHistory';
import { createInitialBatches, createInitialLogs } from './lib/sampleData';
import { maskApiKey, nowUtcTimestamp, redactApiKeysInText } from './lib/formatters';
import { MobileBottomNav, TopNav } from './components/TopNav';
import { Footer } from './components/Footer';
import { ToastBanner, type ToastMessage, type ToastTone } from './components/Toast';
import { Button, Card, EmptyState } from './components/ui';
const AuditRunsHistoryView = lazy(() =>
  import('./views/AuditRunsHistoryView').then((m) => ({
    default: m.AuditRunsHistoryView,
  }))
);
const NewAuditWizardView = lazy(() =>
  import('./views/NewAuditWizardView').then((m) => ({
    default: m.NewAuditWizardView,
  }))
);
const ReconciliationDashboardView = lazy(() =>
  import('./views/ReconciliationDashboardView').then((m) => ({
    default: m.ReconciliationDashboardView,
  }))
);
const ExceptionsQueueView = lazy(() =>
  import('./views/ExceptionsQueueView').then((m) => ({
    default: m.ExceptionsQueueView,
  }))
);
const AuditLogsView = lazy(() =>
  import('./views/AuditLogsView').then((m) => ({
    default: m.AuditLogsView,
  }))
);
const WorkspaceSettingsView = lazy(() =>
  import('./views/WorkspaceSettingsView').then((m) => ({
    default: m.WorkspaceSettingsView,
  }))
);

const ROUTE_LABELS: Record<RouteId, string> = {
  dashboard: 'Dashboard',
  reconcile: 'Reconcile',
  results: 'Results',
  exceptions: 'Exceptions',
  logs: 'Audit Logs',
  settings: 'Settings',
};

function RouteLoadingFallback({ route }: { route: RouteId }) {
  const pageName = ROUTE_LABELS[route];
  return (
    <main
      className="flex-1 w-full flex items-center justify-center px-gutter-lg sm:px-gutter-xl pt-16 pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-16"
      aria-busy="true"
    >
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center justify-center gap-3 text-center text-light-on-surface-variant"
      >
        <span
          className="w-7 h-7 rounded-full border-2 border-light-outline-variant border-t-light-primary animate-spin"
          aria-hidden="true"
        />
        <span className="font-body text-body-sm">Loading {pageName}...</span>
      </div>
    </main>
  );
}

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
  const hash = (window.location.hash.replace(/^#\/?/, '').split('?')[0] ?? '').toLowerCase();
  return HASH_TO_ROUTE[hash] ?? 'dashboard';
}

export default function App() {
  const [route, setRoute] = useState<RouteId>(() => readInitialRoute());
  const [batches, setBatches] = useState<AuditBatch[]>(() => readStoredBatches());
  const [logs, setLogs] = useState<AuditLogEvent[]>(() => readStoredLogs());
  const [settings, setSettings] = useState<WorkspaceSettings>(() =>
    readWorkspaceSettings()
  );
  const [apiKey, setApiKey] = useState<string>(() => readStoredApiKey().key);
  const [activeBatchId, setActiveBatchId] = useState<string>(
    () => readStoredBatches()[0]?.id ?? ''
  );
  const [queueBatchFilter, setQueueBatchFilter] = useState<string | 'all'>('all');
  const [queueExceptionId, setQueueExceptionId] = useState<string | null>(null);
  const [openAboutModal, setOpenAboutModal] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(1);
  const toastTimer = useRef<number | null>(null);
  const quotaWarned = useRef(false);

  // Persist batches, logs, and settings locally in the browser
  useEffect(() => {
    const res = saveStoredBatches(batches);
    if (!res.ok && res.error && !quotaWarned.current) {
      quotaWarned.current = true;
      const id = toastCounter.current++;
      setToast({ id, tone: 'danger', text: res.error, title: 'Storage Limit' });
    } else if (res.ok) {
      quotaWarned.current = false;
    }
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
      setToast({ id, tone, text, ...(title !== undefined ? { title } : {}) });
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
        details: redactApiKeysInText(details, apiKey),
        severity,
      };
      setLogs((prev) => [entry, ...prev]);
    },
    [apiKey]
  );

  const byokReady = Boolean(apiKey.trim()) && !settings.demoMode;

  const activeBatch = useMemo(() => {
    return batches.find((b) => b.id === activeBatchId) ?? batches[0];
  }, [batches, activeBatchId]);

  const handleBatchCreated = (newBatch: AuditBatch) => {
    const enriched: AuditBatch = {
      ...newBatch,
      currency: newBatch.currency ?? settings.currency,
      periodTag: newBatch.periodTag ?? newBatch.periodLabel,
      createdAtIso: newBatch.createdAtIso ?? new Date().toISOString(),
    };
    setBatches((prev) => [
      enriched,
      ...prev.filter((b) => b.id !== enriched.id),
    ]);
    setActiveBatchId(enriched.id);
    appendLog(
      'AUDIT_RUN_COMPLETED',
      `Batch ${enriched.id} reconciled ${enriched.ledgerRows.toLocaleString()} rows (${enriched.matchRatePct.toFixed(
        1
      )}% match rate, ${enriched.exceptions.length} exceptions).`,
      'info'
    );
    notify(
      'success',
      `Completed 3-way audit for ${enriched.id} (${enriched.matchRatePct.toFixed(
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
        return recomputeBatchResolutionMetrics(
          {
            ...batch,
            exceptions: updatedExceptions,
          },
          batch
        );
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

  const handleLoadDemoData = () => {
    const sampleBatches = createInitialBatches().map((b) => ({
      ...b,
      currency: b.currency ?? 'USD',
      periodTag: b.periodTag ?? b.periodLabel,
      createdAtIso: b.createdAtIso ?? new Date().toISOString(),
      isSample: true,
    }));
    const freshLogs = createInitialLogs();
    setBatches((prev) => {
      const sampleIds = new Set(sampleBatches.map((s) => s.id));
      const kept = prev.filter((b) => !sampleIds.has(b.id));
      return [...sampleBatches, ...kept];
    });
    setActiveBatchId(sampleBatches[0]?.id ?? '');
    setSettings((prev) => ({ ...prev, demoMode: true }));
    setLogs((prev) => [
      {
        id: `log-demo-${Date.now()}`,
        timestampUtc: nowUtcTimestamp(),
        eventType: 'DEMO_DATA_LOADED',
        details: `Loaded ${sampleBatches.length} opt-in sample audit batches and enabled Demo Mode.`,
        severity: 'info',
      },
      ...prev,
      ...freshLogs.filter((fl) => !prev.some((p) => p.id === fl.id)),
    ]);
    notify(
      'success',
      `Loaded ${sampleBatches.length} sample audit runs and enabled Demo Mode.`,
      'Sample Demo Loaded'
    );
  };

  const handleDuplicateBatch = (batchId: string) => {
    const source = batches.find((b) => b.id === batchId);
    if (!source) return;
    const copy = duplicateAuditBatch(source, batches, settings.currency);
    setBatches((prev) => [copy, ...prev]);
    setActiveBatchId(copy.id);
    appendLog(
      'AUDIT_RUN_DUPLICATED',
      `Duplicated ${source.id} as ${copy.id}.`,
      'info'
    );
    notify('info', `Created copy ${copy.id} from ${source.id}.`);
  };

  const handleDeleteBatch = (batchId: string) => {
    const remaining = batches.filter((b) => b.id !== batchId);
    setBatches(remaining);
    if (activeBatchId === batchId) {
      setActiveBatchId(remaining[0]?.id ?? '');
    }
    if (queueBatchFilter === batchId) {
      setQueueBatchFilter('all');
    }
    appendLog(
      'AUDIT_RUN_DELETED',
      `Deleted audit batch ${batchId} from browser storage.`,
      'warning'
    );
    notify('info', `Deleted audit batch ${batchId}.`);
  };

  const handleRerunWithTolerances = (
    sourceBatch: AuditBatch,
    newRules: MatchRules,
    overrides: {
      id: string;
      title: string;
      periodLabel: string;
      currency: CurrencyCode;
    }
  ) => {
    const rerun = rerunBatchWithTolerances(
      sourceBatch,
      newRules,
      overrides,
      batches
    );
    setBatches((prev) => [rerun, ...prev]);
    setActiveBatchId(rerun.id);
    appendLog(
      'AUDIT_RERUN_TOLERANCES',
      `Re-ran ${sourceBatch.id} as ${rerun.id} (${rerun.matchRatePct.toFixed(
        1
      )}% match rate, ${rerun.exceptions.length} exceptions).`,
      'info'
    );
    notify(
      'success',
      `Created ${rerun.id} (${rerun.matchRatePct.toFixed(1)}% match rate, ${
        rerun.exceptions.length
      } exceptions).`,
      'Tolerance Re-run Complete'
    );
    navigate('results');
  };

  const handleResetSampleData = () => {
    resetWorkspaceData();
    const freshBatches = createInitialBatches().map((b) => ({
      ...b,
      currency: b.currency ?? 'USD',
      periodTag: b.periodTag ?? b.periodLabel,
      createdAtIso: b.createdAtIso ?? new Date().toISOString(),
      isSample: true,
    }));
    const freshLogs = createInitialLogs();
    setBatches(freshBatches);
    setActiveBatchId(freshBatches[0]?.id ?? '');
    setSettings((prev) => ({ ...prev, demoMode: true }));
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

  const handleDeleteAllLocalData = () => {
    resetWorkspaceData();
    setBatches([]);
    setLogs([]);
    setActiveBatchId('');
    setQueueBatchFilter('all');
    setQueueExceptionId(null);
    setSettings((prev) => ({ ...prev, demoMode: false }));
    notify(
      'info',
      'Deleted all saved audits and activity logs. Returned to empty workspace.',
      'Local Data Cleared'
    );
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

      <Suspense fallback={<RouteLoadingFallback route={route} />}>
      {route === 'dashboard' && (
        <AuditRunsHistoryView
          batches={batches}
          currency={settings.currency}
          onViewBatch={(batchId) => {
            setActiveBatchId(batchId);
            navigate('results');
          }}
          onStartNewAudit={() => navigate('reconcile')}
          onLoadDemoData={handleLoadDemoData}
          onDuplicateBatch={handleDuplicateBatch}
          onDeleteBatch={handleDeleteBatch}
          onRerunBatch={handleRerunWithTolerances}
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

      {route === 'results' &&
        (activeBatch ? (
          <ReconciliationDashboardView
            batches={batches}
            activeBatch={activeBatch}
            currency={settings.currency}
            settings={settings}
            apiKey={apiKey}
            onSelectBatch={(id) => setActiveBatchId(id)}
            onBackToHistory={() => navigate('dashboard')}
            onRerunAudit={() => navigate('reconcile')}
            onRerunWithTolerances={handleRerunWithTolerances}
            onOpenQueue={(batchId, exceptionId) => {
              setQueueBatchFilter(batchId);
              setQueueExceptionId(exceptionId ?? null);
              navigate('exceptions');
            }}
            onUpdateNarrative={handleUpdateBatchNarrative}
            onLogEvent={appendLog}
            onNotify={notify}
          />
        ) : (
          <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 lg:pb-10 flex flex-col justify-center">
            <Card>
              <EmptyState
                icon="inventory_2"
                title="No audit results yet"
                description="Run your first 3-way reconciliation or load sample demo data to inspect audit results."
                action={
                  <div className="flex flex-col sm:flex-row items-center gap-gutter-sm">
                    <Button variant="primary" icon="add" onClick={() => navigate('reconcile')}>
                      Start Your First 3-Way Audit
                    </Button>
                    <Button variant="secondary" icon="dataset" onClick={handleLoadDemoData}>
                      Load Sample Demo Data
                    </Button>
                  </div>
                }
              />
            </Card>
          </main>
        ))}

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
          onStartNewAudit={() => navigate('reconcile')}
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
          onDeleteAllLocalData={handleDeleteAllLocalData}
          onLogEvent={appendLog}
          onNotify={notify}
        />
      )}
      </Suspense>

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
