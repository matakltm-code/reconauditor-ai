import { useEffect, useState } from 'react';
import type {
  CurrencyCode,
  StorageMode,
  WorkspaceSettings,
} from '../types';
import { testGeminiConnection } from '../lib/geminiClient';
import { formatCurrencySymbol, maskApiKey } from '../lib/formatters';

interface WorkspaceSettingsViewProps {
  settings: WorkspaceSettings;
  apiKey: string;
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
  onSaveKeyAndMode,
  onClearKey,
  onUpdateSettings,
  onResetSampleData,
  onLogEvent,
  onNotify,
}: WorkspaceSettingsViewProps) {
  const [keyInput, setKeyInput] = useState(apiKey);
  const [showKey, setShowKey] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>(
    settings.storageMode
  );
  const [demoMode, setDemoMode] = useState(settings.demoMode);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    text: string;
  }>(() => ({
    tone: settings.demoMode ? 'success' : apiKey ? 'success' : 'info',
    text: settings.demoMode
      ? 'Connection ready · Synthetic Demo Mode active (0ms local)'
      : apiKey
      ? `Browser-local key active (${maskApiKey(apiKey)}) · Stored in ${
          settings.storageMode === 'session' ? 'sessionStorage' : 'localStorage'
        }`
      : 'No Gemini API key saved · Enable Demo Mode or enter a key above',
  }));
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setKeyInput(apiKey);
  }, [apiKey]);

  useEffect(() => {
    setStorageMode(settings.storageMode);
    setDemoMode(settings.demoMode);
  }, [settings.storageMode, settings.demoMode]);

  const handleToggleDemo = (checked: boolean) => {
    setDemoMode(checked);
    const next = { ...settings, demoMode: checked };
    onUpdateSettings(next);
    onLogEvent(
      checked ? 'DEMO_MODE_ENABLED' : 'DEMO_MODE_DISABLED',
      checked
        ? 'Pre-loaded synthetic dataset activated for client-side evaluation.'
        : 'Switched workspace to live BYOK Gemini API mode.',
      'security'
    );
    setFeedback({
      tone: checked ? 'success' : keyInput.trim() ? 'info' : 'warning',
      text: checked
        ? 'Connection ready · Synthetic Demo Mode active (0ms local)'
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

  const handleSave = () => {
    onSaveKeyAndMode(keyInput, storageMode, demoMode);
    setFeedback({
      tone: 'success',
      text: keyInput.trim()
        ? `Saved locally in ${
            storageMode === 'session' ? 'sessionStorage' : 'localStorage'
          } (${maskApiKey(keyInput)}) · Never sent to ReconAuditor servers`
        : 'Preferences saved locally in browser storage.',
    });
    onNotify('success', 'Browser storage settings updated.');
  };

  const handleClear = () => {
    setKeyInput('');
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
    if (patch.defaultAmountTolerance !== undefined || patch.defaultDateWindowDays !== undefined) {
      onLogEvent(
        'RULE_TOLERANCE_UPDATED',
        `Default tolerances set to ±${formatCurrencySymbol(next.currency)}${next.defaultAmountTolerance.toFixed(
          2
        )} and ±${next.defaultDateWindowDays} days.`,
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
    <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-section flex flex-col gap-gutter-xl">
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
        aria-label="Client-Side Gemini API Key"
        className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-lg"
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
              Sample Demo Mode (Pre-loaded Synthetic Data)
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
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="AIza..."
                className="w-full rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm pr-16 font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-2 px-gutter-sm py-gutter-xs rounded-sm text-light-primary hover:bg-light-surface-container-low font-label text-label-sm"
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-120 ease-out shrink-0 disabled:opacity-60"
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
                id: 'session' as StorageMode,
                title: 'Session Only (sessionStorage)',
                desc: 'Automatically cleared when you close this browser tab.',
              },
              {
                id: 'local' as StorageMode,
                title: 'Local Browser Storage (localStorage)',
                desc: 'Persists across browser restarts on this device only.',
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

        <footer className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm sm:gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
          <button
            type="button"
            onClick={handleClear}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-sm bg-light-error text-light-on-error border border-light-error hover:bg-light-on-error-container transition-colors duration-120 ease-out font-label text-label-lg"
          >
            Clear Key
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-xl py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container transition-colors duration-120 ease-out font-label text-label-lg"
          >
            Save to Browser
          </button>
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg">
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
            Resetting restores Q4 2026 synthetic batches and clears custom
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
    </main>
  );
}
