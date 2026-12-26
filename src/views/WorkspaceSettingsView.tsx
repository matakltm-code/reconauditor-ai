import { useEffect, useState } from 'react';
import type {
  CurrencyCode,
  StorageMode,
  WorkspaceSettings,
} from '../types';
import { testGeminiConnection } from '../lib/geminiClient';
import { formatCurrencySymbol, maskApiKey } from '../lib/formatters';
import {
  clearApiKeyDraft,
  readApiKeyDraft,
  saveApiKeyDraft,
} from '../lib/storage';

interface WorkspaceSettingsViewProps {
  settings: WorkspaceSettings;
  apiKey: string;
  initialAboutOpen?: boolean;
  onAboutHandled?: () => void;
  onSaveKeyAndMode: (rawKey: string, mode: StorageMode, demoMode: boolean) => void;
  onClearKey: () => void;
  onUpdateSettings: (next: WorkspaceSettings) => void;
  onResetSampleData: () => void;
  onLogEvent: (
    eventType: string,
    details: string,
    severity: 'info' | 'warning' | 'security'
  ) => void;
  onNotify: (tone: 'success' | 'info' | 'warning' | 'danger', text: string) => void;
}

export function WorkspaceSettingsView({
  settings,
  apiKey,
  initialAboutOpen = false,
  onAboutHandled,
  onSaveKeyAndMode,
  onClearKey,
  onUpdateSettings,
  onResetSampleData,
  onLogEvent,
  onNotify,
}: WorkspaceSettingsViewProps) {
  const [keyInput, setKeyInput] = useState<string>(
    () => readApiKeyDraft() || apiKey
  );
  const [showKey, setShowKey] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clipboardStatus, setClipboardStatus] = useState<
    'unknown' | 'empty' | 'has_text' | 'denied'
  >('unknown');
  const [storageMode, setStorageMode] = useState<StorageMode>(
    settings.storageMode
  );
  const [demoMode, setDemoMode] = useState(settings.demoMode);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    text: string;
  }>(() => ({
    tone: settings.demoMode ? 'success' : apiKey ? 'success' : 'warning',
    text: settings.demoMode
      ? apiKey
        ? `Demo Mode active · Saved key (${maskApiKey(apiKey)}) paused until Demo Mode is disabled`
        : 'Connection ready · Demo Mode active (local)'
      : apiKey
      ? `Browser-local key active (${maskApiKey(apiKey)}) · Stored in ${
          settings.storageMode === 'session' ? 'sessionStorage' : 'localStorage'
        }`
      : 'No Gemini API key saved · Enable Demo Mode or enter a key above',
  }));
  const [confirmReset, setConfirmReset] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(initialAboutOpen);

  useEffect(() => {
    if (initialAboutOpen) {
      setAboutOpen(true);
      onAboutHandled?.();
    }
  }, [initialAboutOpen, onAboutHandled]);

  useEffect(() => {
    if (!aboutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAboutOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aboutOpen]);

  useEffect(() => {
    if (!confirmClearOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmClearOpen]);

  useEffect(() => {
    const draft = readApiKeyDraft();
    setKeyInput(draft || apiKey);
  }, [apiKey]);

  useEffect(() => {
    setStorageMode(settings.storageMode);
    setDemoMode(settings.demoMode);
  }, [settings.storageMode, settings.demoMode]);

  useEffect(() => {
    let active = true;

    const checkClipboard = async () => {
      if (!navigator.clipboard?.readText || !navigator.permissions?.query) {
        return;
      }
      try {
        const perm = await navigator.permissions.query({
          name: 'clipboard-read' as PermissionName,
        });
        if (!active) return;

        if (perm.state === 'denied') {
          setClipboardStatus('denied');
          return;
        }
        if (perm.state === 'granted') {
          const text = await navigator.clipboard.readText();
          if (!active) return;
          setClipboardStatus(text.trim().length > 0 ? 'has_text' : 'empty');
        } else {
          setClipboardStatus('unknown');
        }
      } catch {
        // Ignore browsers that do not support querying clipboard-read permission
      }
    };

    void checkClipboard();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkClipboard();
      }
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  const handleToggleDemo = (checked: boolean) => {
    setDemoMode(checked);
    const next = { ...settings, demoMode: checked };
    onUpdateSettings(next);
    onLogEvent(
      checked ? 'DEMO_MODE_ENABLED' : 'DEMO_MODE_DISABLED',
      checked
        ? 'Demo Mode enabled with pre-loaded Q4 settlement data.'
        : 'Switched workspace to live BYOK Gemini API mode.',
      'security'
    );
    setFeedback({
      tone: checked ? 'success' : keyInput.trim() ? 'info' : 'warning',
      text: checked
        ? 'Connection ready · Demo Mode active (local)'
        : keyInput.trim()
        ? `Demo Mode off · Click Test Connection or Save to Browser for ${maskApiKey(
            keyInput
          )}`
        : 'Demo Mode off · Enter a valid Gemini API key below.',
    });
  };

  const handleTest = async () => {
    setTesting(true);
    const res = await testGeminiConnection(keyInput, demoMode);
    setTesting(false);
    setFeedback({
      tone: res.ok ? 'success' : 'danger',
      text: res.message,
    });
    if (res.ok && res.mode === 'live') {
      onLogEvent(
        'BYOK_KEY_VERIFIED',
        `Browser-local Gemini key ${maskApiKey(keyInput)} tested (${
          res.latencyMs
        }ms). Never transmitted to backend.`,
        'security'
      );
    } else if (!res.ok) {
      onLogEvent(
        'BYOK_KEY_TEST_FAILED',
        `Connection test failed for ${maskApiKey(keyInput)}.`,
        'warning'
      );
    }
  };

  const hasUnsavedKeyChanges =
    keyInput.trim() !== apiKey.trim() || storageMode !== settings.storageMode;

  const handleKeyInputChange = (nextValue: string) => {
    setKeyInput(nextValue);
    saveApiKeyDraft(nextValue);
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        onNotify(
          'warning',
          'Clipboard paste is unavailable here — paste manually into the input field.'
        );
        return;
      }
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) {
        setClipboardStatus('empty');
        onNotify('info', 'Clipboard is empty.');
        return;
      }
      setClipboardStatus('has_text');
      setKeyInput(clipText);
      saveApiKeyDraft(clipText);
      setFeedback({
        tone: 'info',
        text: `Pasted key (${maskApiKey(clipText)}) into local storage draft — click Save to Browser to activate.`,
      });
      onNotify('success', 'API key pasted into input field.');
    } catch {
      setClipboardStatus('denied');
      onNotify(
        'warning',
        'Clipboard access was blocked by the browser — paste manually into the field.'
      );
    }
  };

  const handleSave = () => {
    const trimmed = keyInput.trim();
    const switchedLive = Boolean(trimmed) && demoMode;
    const effectiveDemoMode = trimmed ? false : demoMode;
    setDemoMode(effectiveDemoMode);
    setKeyInput(trimmed);
    clearApiKeyDraft();
    onSaveKeyAndMode(trimmed, storageMode, effectiveDemoMode);
    setFeedback({
      tone: trimmed ? 'success' : effectiveDemoMode ? 'success' : 'warning',
      text: trimmed
        ? `Saved locally in ${
            storageMode === 'session' ? 'sessionStorage' : 'localStorage'
          } (${maskApiKey(trimmed)}) · ${
            switchedLive ? 'Demo Mode disabled — BYOK Ready active' : 'BYOK Ready active'
          }`
        : effectiveDemoMode
        ? 'Preferences saved locally · Demo Mode active.'
        : 'Preferences saved · Enter a Gemini API key or enable Demo Mode.',
    });
    onNotify(
      trimmed ? 'success' : effectiveDemoMode ? 'info' : 'warning',
      switchedLive
        ? 'API key saved — switched to live BYOK Ready mode.'
        : 'Browser storage settings updated.'
    );
  };

  const handleConfirmClear = () => {
    setConfirmClearOpen(false);
    setKeyInput('');
    clearApiKeyDraft();
    onClearKey();
    setFeedback({
      tone: 'info',
      text: 'API key cleared from browser storage',
    });
    onNotify('info', 'Gemini API key cleared from session and local storage.');
  };

  const handleDefaultChange = (
    patch: Partial<
      Pick<
        WorkspaceSettings,
        'defaultAmountTolerance' | 'defaultDateWindowDays' | 'currency' | 'defaultFeeVariancePct'
      >
    >
  ) => {
    const next = { ...settings, ...patch };
    onUpdateSettings(next);
    if (
      patch.defaultAmountTolerance !== undefined ||
      patch.defaultDateWindowDays !== undefined ||
      patch.defaultFeeVariancePct !== undefined
    ) {
      onLogEvent(
        'RULE_TOLERANCE_UPDATED',
        `Default tolerances set to ±${formatCurrencySymbol(next.currency)}${next.defaultAmountTolerance.toFixed(
          2
        )}, ±${next.defaultDateWindowDays} days, and ${next.defaultFeeVariancePct.toFixed(2)}% fee variance.`,
        'info'
      );
    }
    if (patch.currency) {
      onLogEvent(
        'CURRENCY_FORMAT_UPDATED',
        `Display currency changed to ${patch.currency}.`,
        'info'
      );
    }
  };

  const feedbackColor =
    feedback.tone === 'success'
      ? 'text-status-success'
      : feedback.tone === 'danger'
      ? 'text-status-danger'
      : feedback.tone === 'warning'
      ? 'text-status-warning'
      : 'text-status-info';

  return (
    <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl pt-section pb-28 lg:pb-12 flex flex-col gap-gutter-xl">
      {/* Page Header */}
      <section className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg text-light-on-surface">
          Browser API Key &amp; Workspace Settings
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
          No account or login required. Configure your client-side Gemini API
          key, demo mode, and default reconciliation tolerances directly in this
          browser.
        </p>
      </section>

      {/* Card 1: Client-Side Gemini API Key (BYOK) */}
      <section
        id="gemini-byok-card"
        aria-label="Client-Side Gemini API Key"
        className="scroll-mt-24 scroll-mb-32 bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-lg"
      >
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Client-Side Gemini API Key (BYOK)
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Powers AI column normalization and anomaly explanations directly
              from your browser.
            </p>
          </div>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-status-success-container text-on-status-success-container border border-light-outline-variant max-w-full sm:shrink-0">
            <span
              className="material-symbols-outlined text-title-md shrink-0"
              aria-hidden="true"
            >
              lock
            </span>
            <span className="font-label text-label-sm">
              Stored locally in your browser only — never sent to our servers
            </span>
          </span>
        </header>

        {/* Sample Demo Mode Toggle */}
        <div className="p-gutter-lg rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-title text-title-md text-light-on-surface">
              Demo Mode (Pre-loaded Data)
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Test all 3-way reconciliation flows immediately without entering a
              Gemini API key.
            </span>
          </div>
          <label className="inline-flex items-center gap-gutter-sm cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={demoMode}
              onChange={(e) => handleToggleDemo(e.target.checked)}
              className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary w-5 h-5"
            />
            <span className="font-label text-label-md text-light-on-surface">
              {demoMode ? 'Enabled' : 'Disabled'}
            </span>
          </label>
        </div>

        {/* Masked Input + Show/Hide */}
        <div className="flex flex-col gap-gutter-sm">
          <label
            htmlFor="gemini-key-input"
            className="font-label text-label-md text-light-on-surface"
          >
            Gemini API Key
          </label>
          <div className="flex flex-col sm:flex-row gap-gutter-sm">
            <div className="relative flex-1 flex items-center">
              <input
                id="gemini-key-input"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={keyInput}
                onChange={(e) => handleKeyInputChange(e.target.value)}
                placeholder="Paste Gemini API key"
                className="scroll-mt-24 scroll-mb-32 w-full rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm pr-28 font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
              <div className="absolute right-1.5 flex items-center gap-0.5">
                {keyInput.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearOpen(true)}
                    className="px-gutter-sm py-gutter-xs rounded-sm text-status-danger hover:bg-status-danger-container font-label text-label-sm transition-colors duration-120 ease-out"
                  >
                    Clear
                  </button>
                ) : clipboardStatus !== 'empty' &&
                  clipboardStatus !== 'denied' ? (
                  <button
                    type="button"
                    onClick={() => void handlePasteFromClipboard()}
                    title={
                      clipboardStatus === 'has_text'
                        ? 'Copied content detected — tap to paste'
                        : 'Paste from clipboard'
                    }
                    className={`inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm transition-colors duration-120 ease-out ${
                      clipboardStatus === 'has_text'
                        ? 'bg-light-primary-container text-light-on-primary-container hover:opacity-90'
                        : 'text-light-primary hover:bg-light-surface-container-low'
                    }`}
                  >
                    {clipboardStatus === 'has_text' && (
                      <span
                        className="material-symbols-outlined text-[14px]"
                        aria-hidden="true"
                      >
                        content_paste
                      </span>
                    )}
                    <span>Paste</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  className="px-gutter-sm py-gutter-xs rounded-sm text-light-primary hover:bg-light-surface-container-low font-label text-label-sm transition-colors duration-120 ease-out"
                >
                  {showKey ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="scroll-mb-32 w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out shrink-0 disabled:opacity-60"
            >
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                {testing ? 'progress_activity' : 'bolt'}
              </span>
              <span className="font-label text-label-lg">
                {testing ? 'Testing...' : 'Test Connection'}
              </span>
            </button>
          </div>
          <p className={`font-body text-body-sm tabular-nums ${feedbackColor}`}>
            {feedback.text}
          </p>
        </div>

        {/* Storage Mode Selector */}
        <div className="flex flex-col gap-gutter-sm">
          <span className="font-label text-label-md text-light-on-surface">
            Browser Storage Mode
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            {[
              {
                id: 'local' as StorageMode,
                title: 'Local Browser Storage (localStorage)',
                desc: 'Persists across browser restarts on this device only.',
              },
              {
                id: 'session' as StorageMode,
                title: 'Session Only (sessionStorage)',
                desc: 'Automatically cleared when you close this browser tab.',
              },
            ].map((opt) => {
              const selected = storageMode === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`p-gutter-md rounded border flex items-center gap-gutter-sm cursor-pointer transition-colors duration-120 ease-out ${
                    selected
                      ? 'border-light-primary bg-light-primary-container'
                      : 'border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  <input
                    type="radio"
                    name="storage-mode"
                    value={opt.id}
                    checked={selected}
                    onChange={() => setStorageMode(opt.id)}
                    className="text-light-primary focus:ring-light-primary shrink-0"
                  />
                  <div className="flex flex-col">
                    <span
                      className={`font-title text-title-md ${
                        selected
                          ? 'text-light-on-primary-container'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {opt.title}
                    </span>
                    <span
                      className={`font-body text-body-sm ${
                        selected
                          ? 'text-light-on-primary-container'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <footer className="scroll-mb-32 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm sm:gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="scroll-mb-32 w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-error text-light-on-error border border-light-error hover:bg-light-on-error-container transition-colors duration-120 ease-out font-label text-label-lg"
          >
            Clear Key
          </button>
          <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm w-full sm:w-auto">
            {hasUnsavedKeyChanges && (
              <span className="font-label text-label-sm text-status-warning text-center sm:text-right">
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              className="scroll-mb-32 w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-xl py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container transition-colors duration-120 ease-out font-label text-label-lg"
            >
              Save to Browser
            </button>
          </div>
        </footer>
      </section>

      {/* Card 2: Default Reconciliation Tolerances & Currency */}
      <section
        aria-label="Default reconciliation settings"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-lg"
      >
        <div>
          <h2 className="font-title text-title-lg text-light-on-surface">
            Default Reconciliation Tolerances &amp; Formatting
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Applied automatically to new 3-way audit runs and currency readouts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">
              Default Amount Tolerance ({settings.currency})
            </span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={settings.defaultAmountTolerance}
              onChange={(e) =>
                handleDefaultChange({
                  defaultAmountTolerance: Math.max(
                    0,
                    Number.parseFloat(e.target.value) || 0
                  ),
                })
              }
              className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">
              Default Date Window (± Days)
            </span>
            <input
              type="number"
              min="0"
              max="14"
              value={settings.defaultDateWindowDays}
              onChange={(e) =>
                handleDefaultChange({
                  defaultDateWindowDays: Math.min(
                    14,
                    Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                  ),
                })
              }
              className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">
              Default Fee Variance (%)
            </span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="25"
              value={settings.defaultFeeVariancePct}
              onChange={(e) =>
                handleDefaultChange({
                  defaultFeeVariancePct: Math.min(
                    25,
                    Math.max(0, Number.parseFloat(e.target.value) || 0)
                  ),
                })
              }
              className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">
              Currency Display Format
            </span>
            <select
              value={settings.currency}
              onChange={(e) =>
                handleDefaultChange({
                  currency: e.target.value as CurrencyCode,
                })
              }
              className="rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            >
              <option value="USD">USD ($1,234.56)</option>
              <option value="ETB">ETB (Br 1,234.56)</option>
              <option value="EUR">EUR (€1,234.56)</option>
            </select>
          </label>
        </div>

        <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm sm:gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Resetting restores the default Q4 2026 batches and clears custom
            overrides.
          </span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out font-label text-label-lg shrink-0"
            >
              Reset Sample Dataset
            </button>
          ) : (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="w-full sm:w-auto px-gutter-md py-gutter-xs rounded-sm bg-light-surface text-light-on-surface-variant border border-light-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetSampleData();
                }}
                className="w-full sm:w-auto px-gutter-md py-gutter-xs rounded-sm bg-light-error text-light-on-error font-label text-label-md"
              >
                Confirm Reset
              </button>
            </div>
          )}
        </footer>
      </section>

      {/* Card 3: About ReconAuditor AI */}
      <section
        aria-label="About ReconAuditor AI"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-title text-title-lg text-light-on-surface">
            About ReconAuditor AI
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Version 1.0.0 · MIT License · Browser-only reconciliation tool &amp;
            maintainer contact details.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-primary border border-light-outline-variant hover:bg-light-primary-container/40 transition-colors duration-120 ease-out font-label text-label-lg shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            info
          </span>
          <span>About &amp; Contact</span>
        </button>
      </section>

      {/* About Modal / Drawer */}
      {aboutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="about-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-gutter-lg bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => setAboutOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-light-surface border border-light-outline-variant rounded-t-xl sm:rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-md">
              <div>
                <h2
                  id="about-modal-title"
                  className="font-headline text-title-lg text-light-on-surface"
                >
                  ReconAuditor AI
                </h2>
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  v1.0.0 · Open-source under MIT License
                </p>
              </div>
              <button
                type="button"
                aria-label="Close about dialog"
                onClick={() => setAboutOpen(false)}
                className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <div className="p-gutter-lg overflow-y-auto flex flex-col gap-gutter-md">
              <p className="font-body text-body-sm text-light-on-surface leading-relaxed">
                A deterministic 3-way payment reconciliation workbench comparing
                Internal Ledgers, Payment Processor reports, and Bank Statements.
                All file parsing, matching, and audit logs run locally in your
                browser. Optional Gemini BYOK API keys stay strictly in
                sessionStorage or localStorage.
              </p>

              <div className="rounded bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Maintainer
                </span>
                <span className="font-title text-title-md text-light-on-surface">
                  Micheal Ataklt
                </span>
                <div className="flex flex-col gap-1 font-body text-body-sm pt-1">
                  <a
                    href="mailto:matakltm.code@gmail.com"
                    className="inline-flex items-center gap-1.5 text-light-primary hover:underline"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      mail
                    </span>
                    matakltm.code@gmail.com
                  </a>
                  <a
                    href="tel:0913833334"
                    className="inline-flex items-center gap-1.5 text-light-on-surface-variant hover:text-light-primary hover:underline tabular-nums"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      call
                    </span>
                    0913833334
                  </a>
                  <a
                    href="https://github.com/matakltm-code/reconauditor-ai"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-light-primary hover:underline"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      code
                    </span>
                    github.com/matakltm-code/reconauditor-ai
                  </a>
                </div>
              </div>
            </div>

            <footer className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex justify-end">
              <button
                type="button"
                onClick={() => setAboutOpen(false)}
                className="px-gutter-lg py-gutter-xs rounded-sm bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}
      {/* Confirm Clear API Key Modal */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-key-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-light-surface border border-light-outline-variant rounded-lg shadow-xl p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-gutter-xs">
              <h2
                id="clear-key-modal-title"
                className="font-headline text-title-lg text-light-on-surface"
              >
                Clear Gemini API Key?
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                This will remove the key from your input field and browser
                storage, and switch back to Demo Mode.
              </p>
            </div>
            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-gutter-lg py-gutter-xs rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="px-gutter-lg py-gutter-xs rounded-sm bg-light-error text-light-on-error border border-light-error hover:bg-light-on-error-container font-label text-label-md"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
