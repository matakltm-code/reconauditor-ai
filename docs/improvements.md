# ReconAuditor AI — Comprehensive Audit & Public Open-Source Improvement Plan

**Audit Date:** December 26, 2026  
**Repository:** `reconauditor-ai` (`v1.0.0`, MIT License)  
**Target:** Public GitHub open-source launch + LinkedIn flagship portfolio showcase + 100% test coverage + maximum TypeScript strictness.

---

## 1. Executive Readiness Scorecard

| Dimension | Current State | Target Before Public Launch | Priority |
| :--- | :--- | :--- | :--- |
| **Core Features & Buttons** | Almost all actions work end-to-end; 15 concrete UX/edge-case button bugs identified below | Zero duplicate/broken/misleading controls; clean keyboard & empty states | **P1** |
| **Privacy & Secret Hygiene** | API key masking/redaction is strong; **personal phone number (`0913833334`)** & **2.2 MB of raw phone screenshots** are committed in repo | Remove all personal phone numbers & `public/assets/aistudio/` screenshots | **P0** |
| **Dependency Health** | 4 unused packages (`express`, `@types/express`, `dotenv`, `autoprefixer`); `xlsx@0.18.5` has **2 high-severity advisories** | Remove unused deps; replace/upgrade `xlsx` | **P0** |
| **Documentation Accuracy** | `README.md` is stale vs. actual app (claims `TypeScript Strict`, `sessionStorage` default, demo-first launch, CSV-only, template downloads) | Sync `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, add screenshots/GIF & `og:image` | **P0** |
| **LinkedIn Social Preview** | `index.html` sets `twitter:card="summary_large_image"` with **no `og:image` or `twitter:image`** | Add branded `1200×630` preview image so LinkedIn renders a crisp card | **P1** |
| **TypeScript Strictness** | `tsconfig.json` lacks `"strict": true` (0 errors under `--strict`, **232 errors** under max strictness) | Enable full strict compiler flags + ESLint/Biome & pass with 0 errors | **P1** |
| **Test Coverage** | 34/34 unit tests pass, **73.78% lines / 76.69% branches** across 6 lib files only; **0% on `storage.ts`, `App.tsx`, views, and components** | **100% lines / branches / functions** on `src/lib/*`, component tests + Playwright E2E for every button | **P2** |
| **Accessibility (a11y)** | Good ARIA basics, but `Modal` lacks focus trap & proper `aria-labelledby` wiring; table rows lack keyboard activation | Full keyboard support, focus management, WCAG AA contrast verification | **P2** |
| **Performance & Maintainability** | `NewAuditWizardView.tsx` is **2,238 lines**; production bundle chunks exceed 500 kB; `vite.config.ts` uses `__dirname` | Split giant files, lazy-load heavy parsers (`pdfjs-dist`, `mammoth`, `xlsx`), fix Vite warning | **P2** |

---

## 2. Complete Button & Interactive Control Audit

Every interactive button, link, tab, toggle, and modal action across the entire application was inspected directly in source.

### Status Legend
- **OK** — Wired end-to-end with proper handler and state update.
- **Needs Fix** — Functional, but has a UX bug, missing guard, misleading label, duplicate action, or missing keyboard/loading safety.
- **Missing** — Referenced in docs/expectations or needed for completeness, but not implemented.

### 2.1 Global Shell (`src/components/TopNav.tsx`, `Footer.tsx`, `ErrorBoundary.tsx`, `Toast.tsx`)
| Control | Location | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| Brand logo (`ReconAuditor AI`) | `TopNav.tsx:35` | OK | Navigates to `dashboard`. |
| Desktop nav (`Dashboard`, `Reconcile`, `Exceptions`, `Audit Logs`, `Settings`) | `TopNav.tsx:60` | OK | Navigates properly; resets queue filters on `exceptions`. |
| Mobile bottom nav (5 items) | `TopNav.tsx:150` | OK | Fixed bottom bar with safe-area padding; views use `pb-28`. |
| Status pill (`BYOK Ready` / `Demo Mode` / `No API Key`) | `TopNav.tsx:79` | OK | Navigates to `settings` with contextual tooltip. |
| Gear icon (`Workspace settings`) | `TopNav.tsx:113` | OK | Navigates to `settings`. |
| Footer `About` button | `Footer.tsx:22` | OK | Opens Settings and auto-triggers the About modal. |
| Toast `Dismiss` (`×`) | `Toast.tsx:89` | OK | Dismisses notification immediately. |
| ErrorBoundary `Reset Local Data` | `ErrorBoundary.tsx:69` | Needs Fix | Clears batches/logs without a confirmation prompt (acceptable in crash recovery, but copy should note it removes custom audits). |
| ErrorBoundary `Reload App` | `ErrorBoundary.tsx:76` | OK | Reloads window. |
| Modal `Close` (`×`) & backdrop click | `Modal.tsx:71,97` | Needs Fix | Missing focus trap, focus restoration on close, and `aria-labelledby` is `undefined` whenever `titleId` isn't explicitly passed (`PreviousAuditsDrawer`, `RerunToleranceModal`, `ConfirmDialog`). |

### 2.2 Dashboard / Audit Runs History (`src/views/AuditRunsHistoryView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| Header `Upload Source Files` & `New 3-Way Audit` | `262–279` | Needs Fix | **Duplicate CTA**: both buttons call the exact same `onStartNewAudit()`. Merge into a single clear primary CTA (or make `Upload Source Files` trigger a quick-upload / template action). |
| 3 KPI icon tooltip buttons (`Audits`, `Match Rate`, `Anomalies`) | `296, 343, 412` | OK | Toggle accessible tooltips; close on outside click or `Escape`. |
| Empty-state `Start New Audit` / `Load Sample Demo Data` | `464, 473` | OK | Routes to wizard or loads sample showcase batches with Demo Mode. |
| Filter icon dropdown (`tune`) | `558` | OK | Opens status + sort menu with active count badge. |
| Dropdown `Reset` | `595` | OK | Resets both `statusFilter` and `sortMode`. |
| Dropdown status radio items & sort radio items | `611, 654` | OK | Updates filter/sort and closes dropdown. |
| Active filter chips `×` clear buttons | `695, 715` | OK | Clears individual status or sort override. |
| Empty-filter `Reset filters` link | `742` | Needs Fix | Clears `search` and `statusFilter`, **but forgets to reset `sortMode`** to `'newest'`. |
| Card `Re-run` | `931` | OK | Opens `RerunToleranceModal`. |
| Card `Duplicate` | `940` | OK | Creates an isolated copy with unique batch ID. |
| Card `Delete` | `949` | OK | Opens `ConfirmDialog` before deleting. |
| Card `View Audit Results` | `958` | OK | Selects batch and opens Results view. |
| `Executive Impact` variance readout | `529` | Needs Fix | Shows only primary currency total without currency code when mixed currencies exist (`USD` + `ETB`). |

### 2.3 New 3-Way Audit Wizard (`src/views/NewAuditWizardView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| Header `Reset / Clear Sample` | `873` | Needs Fix | Opens `ConfirmDialog` correctly, **but label still says "Clear Sample"** even when custom user files are loaded. Rename to `Clear Sources`. |
| Header `Load Sample Dataset` | `882` | Needs Fix | Only prompts confirmation if custom files or mapping overrides exist; silently overwrites edited `batchId`, `batchTitle`, or `auditNotes`. |
| Stepper buttons (`Step 1 / 2 / 3`) | `954` | OK | Sequentially locked until prerequisites are met. |
| Dropzone file input & drag/drop | `1234, 1279` | Needs Fix | `<input type="file">` is **not disabled while `fb.busy` is true**, allowing overlapping parses on the same slot. |
| Downloadable sample CSV template links | — | Missing | `README.md` promises template downloads inside the wizard, but no template download button exists before loading a sample. |
| Compact card `Change / Expand` & `CSV` | `1151, 1169` | OK | Expands slot or exports normalized CSV (deduplicate shared CSV download helper). |
| Expanded card `Collapse` (`unfold_less`) & `Export CSV` | `1208, 1388` | OK | Collapses completed slot or exports normalized CSV. |
| Issue banner `Use Sample Source`, `Preview Text`, `Dismiss` | `1333, 1341, 1357` | OK | Helpful non-blocking recovery controls. |
| Mobile `Collapse All` / `Expand All` & group accordions | `1450, 1533` | OK | Toggles mobile schema mapping groups cleanly. |
| `Normalize with Gemini` / `Re-run Heuristic Map` | `1464` | Needs Fix | Lacks `try/finally` around `await suggestColumnMappings(...)` to guarantee `aiBusy` resets on unexpected rejection. |
| `Continue to Match Rules` | `1753` | OK | Sets step 3 active and smooth-scrolls to rules section. |
| Autofill sparkle buttons (`Batch ID`, `Batch Title`, `Audit Notes`) | `1830, 1891, 1962` | Needs Fix | Uses `aria-disabled` instead of `disabled` when neither BYOK nor Demo Mode is active (toast-only block); add `try/finally` around `setAutofillBusy(null)`. |
| Autofill `Undo` buttons | `1809, 1870, 1940` | OK | Restores previous field value cleanly. |
| `Fee Variance Threshold` numeric input | `2100` | Needs Fix | Missing `max="25"` cap (unlike `WorkspaceSettingsView` and `RerunToleranceModal`). |
| `Run 3-Way Audit` | `2133` | Needs Fix | `setTimeout(..., 180)` timer is not cleared on unmount, and `runThreeWayReconciliation()` has no `try/catch` to reset `running` if an unexpected error occurs. |
| Preview modal `Use Sample Source` / `Close` | `2169, 2179` | OK | Applies sample source or closes modal. |
| Default `Batch ID` | `220` | Needs Fix | Generates `Q4-2026-W53` (invalid ISO week 53). Compute current ISO week dynamically. |
| Unused state `schemaNormalized` | `229` | Needs Fix | Set in multiple places, never read (`TS6133`). Display a subtle status pill or remove it. |

### 2.4 Reconciliation Results Dashboard (`src/views/ReconciliationDashboardView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `All Batches` back link | `232` | OK | Returns to Dashboard. |
| `Previous Audits (N)` | `256` | OK | Opens `PreviousAuditsDrawer`. |
| `Export CSV` | `265` | Needs Fix | Always enabled even if `activeBatch.exceptions.length === 0`. Disable or clarify empty report export. |
| `PDF Report` | `274` | OK | Logs export and triggers `window.print()`. |
| `Adjust & Re-run` | `283` | OK | Opens `RerunToleranceModal`. |
| `New Audit` | `292` | OK | Navigates to wizard. |
| Category `SegmentedTabs` (`All`, `Unmatched`, `Fee Anomalies`, `Pending Bank Batch`) | `576` | OK | Filters table accurately. |
| Row action link (`Investigate` / `Review` / `View Batch` / `Resolved`) | `674` | Needs Fix | Displays `"Resolved"` even when `exc.status === 'flagged'` (escalated items are **not** resolved). Show `"Flagged"` for flagged rows. |
| `Generate AI Summary` | `831` | Needs Fix | Wrap `await generateBatchInsightNarrative(...)` in `try/finally` so `refreshingAi` always resets. |
| `Open Resolution Queue (N)` | `843` | OK | Opens Exceptions Queue scoped to active batch. |

### 2.5 Exceptions & Resolution Queue (`src/views/ExceptionsQueueView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `Previous Audits (N)` | `363` | OK | Opens batch picker drawer. |
| `Batch Filter` dropdown & `All Audits` breadcrumb | `372, 404` | OK | Scopes queue and resets selection cleanly. |
| `Export Exceptions CSV` | `385` | Needs Fix | Enabled even when `filteredList.length === 0` (downloads header-only CSV). |
| Queue category `SegmentedTabs` (8 tabs incl. `Pending Bank`, `Flagged`, `Resolved`) | `464` | OK | Correctly separates `Flagged` from `Resolved`. |
| `Hide $0 entries` checkbox | `472` | Needs Fix | Hardcodes `$` even when workspace currency is `ETB` or `EUR`. Use `formatCurrencySymbol(currency)`. |
| Queue table rows (`<tr>`) | `530` | Needs Fix | Mouse-only `onClick`; add keyboard focus/activation (`tabIndex`, `onKeyDown` Enter/Space). |
| Mobile `Prev` / `Next` & desktop `Next Exception` | `611, 623, 812` | OK | Cycles through filtered exceptions cleanly. |
| AI Note `Refresh` | `767` | Needs Fix | Lacks `try/finally` around `explainExceptionWithGemini(...)`. |
| `Resolution & Reason Notes` textarea | `782` | Needs Fix | Writes directly to `localStorage` on every keystroke; debounce persistence to avoid thrashing on large batches. |
| `Auto-advance` checkbox | `801` | OK | Advances cleanly after action. |
| `Flag for Finance` | `828` | Needs Fix | Remains clickable even when item is already `flagged` (re-logs duplicate events). Disable when already in that state. |
| `Write Off Fee` | `836` | Needs Fix | Remains clickable even when already `fee_written_off`. Disable when already in that state. |
| `Mark Matched` | `844` | Needs Fix | Displays `"Marked Matched"` when already matched, **yet stays clickable** and re-logs duplicate `EXCEPTION_MARKED_MATCHED` events. Disable when already `matched`. |

### 2.6 Audit Logs & Activity Trail (`src/views/AuditLogsView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `Export Logs CSV` | `92` | Needs Fix | Enabled even when `filteredLogs.length === 0`. |
| Severity `SegmentedTabs` | `110` | OK | Filters `all`, `info`, `warning`, `security`. |
| Empty-state `Reset filters` | `146` | OK | Clears severity and search filters. |
| Mobile log cards (`<button>`) | `163` | OK | Keyboard-accessible and opens detail bottom sheet. |
| Desktop log table rows (`<tr>`) | `231` | Needs Fix | Mouse-only `onClick`; add keyboard focus & Enter/Space handler. |
| Detail modal `Copy` & `Close` | `279, 288` | OK | Copies formatted entry with clipboard error fallback. |

### 2.7 Workspace Settings (`src/views/WorkspaceSettingsView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `Demo Mode` toggle | `365` | OK | Switches between Demo Mode and BYOK mode and updates status copy. |
| Inline `Clear` button (inside key input) | `399` | Needs Fix | Triggers full saved-key confirmation modal even when the user only typed an unsaved draft. Clarify or offer instant draft discard. |
| Inline `Paste` button | `408` | OK | Reads clipboard with permission handling & graceful fallback. |
| Inline `Show` / `Hide` button | `433` | OK | Toggles password masking cleanly. |
| `Test Connection` | `442` | Needs Fix | Wrap in `try/finally`; consider disabling or showing clear inline cue when key input is empty and Demo Mode is off. |
| `Browser Storage Mode` radios (`localStorage` / `sessionStorage`) | `485` | OK | Defaults to `localStorage`; moves active draft immediately on toggle. |
| Footer `Clear Key` | `523` | Needs Fix | **Always enabled** even when no key is saved and the input is empty. Disable when `!apiKey && !keyInput.trim()`. |
| Footer `Save to Browser` | `537` | OK | Green `success` button; saves key + mode and clears draft from both storages. |
| `Reset Sample Dataset` | `651` | OK | Confirmation modal restores default Q4 2026 sample batches. |
| **Delete All Local Data (Clean Empty State)** | — | Missing | No UI button lets users wipe all audits/logs back to the clean empty launch state without using DevTools. |
| `About & Contact` button & modal links | `676, 724–752` | **P0 Privacy** | **Contains personal phone number `0913833334` (`tel:` link).** Remove before open-sourcing publicly. |

### 2.8 Shared Drawers & Modals (`PreviousAuditsDrawer.tsx`, `RerunToleranceModal.tsx`)
| Control | File & Line | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `New Audit` / `Done` / batch list items | `PreviousAuditsDrawer.tsx:47,61,81` | OK | Selects batch, closes drawer, or routes to wizard. |
| `Cancel` / `Execute Re-run` | `RerunToleranceModal.tsx:76,79` | Needs Fix | Should validate/prevent duplicate or empty `Batch ID` inline (currently silently falls back to `batch.id` if emptied). |

---

## 3. Must-Fix Before Public Open-Source Release (P0 Blockers)

### 3.1 Remove Personal Information & Stray Assets
1. **Remove personal phone number (`0913833334`)** from all public files:
   - `README.md` (line 241)
   - `SECURITY.md` (line 18)
   - `CONTRIBUTING.md` (line 36)
   - `src/views/WorkspaceSettingsView.tsx` (lines 734–741)
   - Replace with GitHub Issues / GitHub Discussions / LinkedIn profile URL (and optionally keep maintainer email only if intentionally public).
2. **Delete `public/assets/aistudio/`** (5 raw phone screenshots totaling **2.2 MB** — `Screenshot_20261226-*.jpg`). Because they sit inside `public/`, Vite bundles and deploys them publicly on every build!
3. **Commit a clean `package-lock.json` OR remove `bun.lock`** (choose one primary package manager so `.github/workflows/ci.yml` runs deterministic `npm ci` or `bun install --frozen-lockfile`). Note `ci.yml` checks for `package-lock.json`, which does not exist yet.

### 3.2 Resolve Dependency & Supply-Chain Issues
Running `bun audit` and import scanning found:
- **`xlsx@0.18.5` (direct dependency)** has **2 high-severity advisories** (`<0.19.3` prototype pollution and `<0.20.2` regular expression DoS). The npm registry copy is permanently frozen at `0.18.5`.
  - **Recommended fix:** Migrate Excel parsing to **`exceljs`** (actively maintained on npm) or SheetJS's official `>=0.20.3` distribution, and add a file/row-count guard to limit memory usage on malformed workbooks.
- **Remove 4 unused packages from `package.json`** (zero imports anywhere in `src/`, `tests/`, or `vite.config.ts`):
  - `express`
  - `@types/express`
  - `dotenv`
  - `autoprefixer` (Tailwind v4 uses `@tailwindcss/vite` directly)
- **Check `metadata.json`**: Contains `"majorCapabilities": ["MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"]` even though the app is 100% browser-side BYOK. Keep only if required by your hosting platform; clarify in a note if publishing to GitHub.

### 3.3 Fix Repo Hygiene & Open-Source Governance Files
- Add **`.github/ISSUE_TEMPLATE/`** (`bug_report.yml`, `feature_request.yml`) and **`.github/PULL_REQUEST_TEMPLATE.md`**.
- Add **`CODE_OF_CONDUCT.md`** (Contributor Covenant v2.1) for standard open-source trust.
- Add **`.github/dependabot.yml`** for automated dependency security updates.
- Add **`docs/ARCHITECTURE.md`** (short data-flow diagram explaining deterministic engine vs. optional BYOK AI boundary).
- Sync **`README.md`**, **`CONTRIBUTING.md`**, and **`CHANGELOG.md`** with reality:
  - Fix stale `README.md` claims: default storage is **`localStorage`** (not `sessionStorage`); launch is **Empty-First** with opt-in Demo Mode; app supports **CSV, XLSX, XLS, PDF, DOCX, and statement images** (not CSV-only); mention `npm test` and `npm run check` in `CONTRIBUTING.md`.
  - Update the `TypeScript Strict` badge only *after* enabling strict mode in `tsconfig.json`.
  - Remove or implement the wizard CSV template download promise.
  - Fix `CHANGELOG.md` to include all v1.0.x improvements (multi-currency isolation, tolerance re-runs, storage mode draft hygiene, redaction, formula-safe CSV exports).

### 3.4 Verify Git History Before Making Repo Public
Before flipping the GitHub repo from Private → Public, run:
```bash
git log --all -p | grep -iE 'AIza[0-9A-Za-z_-]{10,}|0913833334|sk-'
```
If any personal key or screenshot was committed in an earlier commit, squash/clean history before publishing.

---

## 4. LinkedIn Showcase & Portfolio Polish (Make It Stand Out)

When recruiters, CTOs, CFOs, and engineers click your LinkedIn post, they judge within **10 seconds**. High-ROI upgrades:

1. **Add a Branded Social Share Image (`public/og-preview.png`, `1200×630`)**
   - `index.html` already sets `og:title`, `og:description`, and `twitter:card="summary_large_image"`, **but omits `og:image`, `og:url`, and `twitter:image`**. Without them, LinkedIn displays a plain text link instead of a crisp visual card.
2. **Hero Visuals Inside `README.md`**
   - Add a clean **30-second GIF/WebM walkthrough** (Empty state → Load Sample Demo → 3-Way Wizard → Multi-Currency Results → Exception Triage).
   - Add 3–4 cropped desktop + mobile screenshots under `docs/images/` (using synthetic demo data only!).
3. **Live Demo Link + One-Click Badges at Top of `README.md`**
   - Put the live production URL right under the title with **CI status**, **Coverage %**, **TypeScript Strict**, and **MIT License** badges.
4. **Add a Real-World "Engineering Decisions" Section to `README.md`**
   - Senior reviewers love *why*, not just *what*:
     - Why deterministic matching math is strictly separated from optional LLM helpers.
     - Why mixed currencies (`USD` / `ETB` / `EUR`) are never summed under a single symbol.
     - Why manual resolutions track **Initial Match Rate** vs. **Effective Match Rate** separately.
     - How browser-only privacy works (zero backend, key redaction across errors/logs, formula-safe CSV exports).
5. **Quick LinkedIn Post Angle (Ready to Adapt)**
   - Lead with the real problem: *multi-rail payment reconciliation across Stripe, Chapa, Telebirr, CBEBirr, and bank statements breaks in spreadsheets once fees, partial refunds, T+3 cutoffs, and duplicate retries hit.*
   - Highlight the engineering proof: *100% browser-side deterministic TypeScript engine, optional BYOK Gemini schema helper, multi-currency isolation, strict typing, automated test coverage, MIT open source.*
   - Include: 30s screen recording, live demo link, GitHub repo link, and invite feedback/contributions.
6. **Clean Up Production Bundle & Warnings**
   - Fix `vite.config.ts:19,20,21,34` (`__dirname` → `import.meta.dirname`).
   - Lazy-load `pdfjs-dist`, `mammoth`, and the Excel parser via dynamic `import()` inside `src/lib/fileParsers.ts` so the initial landing bundle stays well under 500 kB and loads instantaneously on mobile.

---

## 5. Reaching 100% Hardcore TypeScript Strictness

### Current State (Measured)
- `tsconfig.json` currently has **none** of TypeScript's strict flags enabled.
- Running `tsc --noEmit --strict`: **0 errors** (already passes!).
- Running **maximum strictness** flags produces **232 errors**:

| Error Code | Count | Cause |
| :--- | ---: | :--- |
| `TS18048` | 135 | `possibly 'undefined'` (`noUncheckedIndexedAccess`) |
| `TS2532` | 45 | `Object is possibly 'undefined'` (`noUncheckedIndexedAccess`) |
| `TS2375` | 17 | `exactOptionalPropertyTypes` property mismatch |
| `TS4111` | 10 | `noPropertyAccessFromIndexSignature` (`process.env.DISABLE_HMR`, etc.) |
| `TS2538` | 7 | `undefined` used as index key |
| `TS2345` | 6 | Argument mismatch under strictness |
| `TS2322` | 5 | Assignment mismatch under strictness |
| `TS4114` | 3 | Missing `override` keyword (`ErrorBoundary.tsx`) |
| `TS2379` | 3 | Optional argument mismatch (`exactOptionalPropertyTypes`) |
| `TS6133` | 1 | Unused state `schemaNormalized` (`NewAuditWizardView.tsx:229`) |
| **Total** | **232** | Concentrated mainly in `src/lib/reconciliation.ts` (**161**) |

### Target `tsconfig.json` Compiler Options
```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noPropertyAccessFromIndexSignature": true,
    "useUnknownInCatchVariables": true,
    "verbatimModuleSyntax": true,
    "noImplicitOverride": true,
    "allowUnreachableCode": false,
    "allowUnusedLabels": false,
    "forceConsistentCasingInFileNames": true
  }
}
```

### Error Distribution by File (Fix Order)
1. `src/components/ErrorBoundary.tsx` (3) — add `override` to lifecycle methods.
2. `src/views/AuditLogsView.tsx` (1), `ExceptionsQueueView.tsx` (2), `NewAuditWizardView.tsx` (3), `AuditRunsHistoryView.tsx` (4), `App.tsx` (4), `vite.config.ts` (2) — remove `schemaNormalized`, narrow array indexing, use `process.env['DISABLE_HMR']`, omit explicit `undefined` optional props.
3. `src/lib/geminiClient.ts` (3), `src/lib/batchHistory.ts` (6), `src/lib/fileParsers.ts` (18) — guard optional properties and array indices cleanly.
4. `src/lib/reconciliation.ts` (161) — refactor loop variables (`const raw = rows[i]; if (!raw) continue;`) and type helper maps cleanly. (Fixing these 161 lines eliminates ~70% of all diagnostics!)
5. `tests/*.test.ts` (25) — add strict test assertions/narrowing instead of non-null `!`.

### Add Real Linting & Formatting (Currently Missing)
Right now `"lint": "tsc --noEmit"` only runs the compiler. Add:
- **ESLint** (flat config `eslint.config.js`) with `@typescript-eslint/strict-type-checked`, `eslint-plugin-react-hooks`, and `eslint-plugin-jsx-a11y` (OR **Biome** for fast all-in-one lint + format).
- **Zero-`any` rule** and **no-floating-promises** to catch unawaited async button handlers automatically.
- Update CI (`.github/workflows/ci.yml`) to run `typecheck`, `lint`, `test:coverage`, and `build`.

---

## 6. Reaching 100% Test Coverage (Unit + Component + E2E)

### Current Measured Coverage (`node --test --experimental-test-coverage`)
All 34 unit tests pass across 15 suites, but coverage is incomplete and **zero UI files are tested**:

| File | Line % | Branch % | Func % | Uncovered Areas |
| :--- | ---: | ---: | ---: | :--- |
| `src/lib/reconciliation.ts` | 94.55% | 76.09% | 94.03% | Edge-case date/amount fallbacks, `payout_batch`, malformed rows, credit notes |
| `src/lib/batchHistory.ts` | 90.51% | 75.20% | 89.74% | Multi-currency comparisons, edge-case sorting, missing prior run deltas |
| `src/lib/formatters.ts` | 72.14% | 81.48% | 58.33% | `downloadCsv`, `formatFileSize`, `formatRulesSummary`, currency symbols |
| `src/lib/fileParsers.ts` | 58.12% | 68.57% | 78.38% | XLSX multi-sheet switching, DOCX table extraction, PDF text layer, image fallback, oversized file guard |
| `src/lib/geminiClient.ts` | 43.82% | 50.00% | 20.00% | Retry/timeout logic, `429`/`5xx` handling, malformed JSON recovery, multimodal extraction, insight narrative |
| `src/lib/sampleData.ts` | 41.89% | 100.00% | 33.33% | Sample factory helpers (`createInitialBatches`, `createInitialLogs`) |
| `src/lib/storage.ts` | **0%** | **0%** | **0%** | Quota exceeded, migration flags, session/local draft switching, corrupted JSON recovery, log redaction on read |
| `src/App.tsx`, `src/views/*`, `src/components/*` | **0%** | **0%** | **0%** | No DOM/component/E2E tests exist yet |

*(Note: The runner's `73.78%` headline summary includes test files and an environment preload script, so real `src/` coverage is lower.)*

### Recommended 3-Layer Testing Architecture
1. **Unit Tests — Vitest + `@vitest/coverage-v8` (Target: 100% on `src/lib/*`)**
   - Mock `fetch` (for `geminiClient.ts` retries, timeouts, `429`/`500`, malformed JSON, API key error redaction).
   - Mock `window.localStorage` / `window.sessionStorage` (including `QuotaExceededError` and migration flags) for `storage.ts`.
   - Test every branch in `reconciliation.ts`, `batchHistory.ts`, `fileParsers.ts`, `formatters.ts`, and `sampleData.ts` with synthetic CSV, XLSX, DOCX, PDF, and image fixtures.
   - Add hard thresholds in `vitest.config.ts`:
     ```ts
     coverage: {
       provider: 'v8',
       include: ['src/**/*.{ts,tsx}'],
       exclude: ['src/main.tsx', 'src/types.ts'],
       thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
     }
     ```
2. **Component Tests — React Testing Library + `user-event` (Target: 100% of views & UI primitives)**
   - Verify every button, modal, confirmation dialog, disabled/locked state, tooltip, dropdown, tab switch, and keyboard handler (`Enter`, `Space`, `Escape`).
   - Specifically cover all 15 button fixes from Section 2 (e.g., disabled `Clear Key` when empty, disabled `Mark Matched` when already matched, `Reset filters` resetting sort order, `Modal` focus trap).
3. **End-to-End Smoke Tests — Playwright (Desktop + Mobile Viewports)**
   - Test the full user journey against `dist/`:
     1. Empty-first launch → KPIs (`0`, `—`, `$0`).
     2. Load Sample Demo Data → verify Dashboard cards & filter dropdown.
     3. Run Wizard end-to-end (step locking, upload 3 CSVs, override mapping, autofill in Demo Mode, run audit).
     4. Results view → switch batch, open Previous Audits drawer, adjust & re-run tolerances, export CSV.
     5. Exceptions Queue → inspect 3-way legs, resolve item, verify Dashboard KPI updates & Audit Logs entry.
     6. Settings → toggle `localStorage`/`sessionStorage`, save/clear key with confirmation, reset dataset.
     7. Verify zero mobile horizontal overflow and zero overlap with bottom nav at `390×844`.

---

## 7. Domain Engine & Architecture Improvements

1. **Implement real `payout_batch` aggregation branch** in `src/lib/reconciliation.ts` (currently shown as a UI strategy option, but falls back to row-level matching).
2. **Optional raw source retention (or IndexedDB)** so `rerunBatchWithTolerances()` can re-evaluate *tightened* tolerances against the full original dataset instead of only surviving exceptions.
3. **Multi-table DOCX extraction** in `src/lib/fileParsers.ts` (currently selects only the single largest HTML table) and **per-page PDF table extraction** (currently concatenates up to 25 pages into one plain stream).
4. **Currency-safe sorting & weighted match rate** in `src/views/AuditRunsHistoryView.tsx`:
   - `avgMatch` currently uses an unweighted mean across runs regardless of row volume; consider weighted match rate (`sum(matched) / sum(ledgerRows)`).
   - `volume-high` sorts raw numeric totals across mixed currencies; group or disable cross-currency ranking with a clear label.
5. **Remove hardcoded fallback dates** (`'2026-12-18'` / `'2026-12-25'`) in `normalizeDate()` / empty `latestIso` handling; return an explicit missing-date marker or current UTC date when appropriate.
6. **Decompose `src/views/NewAuditWizardView.tsx` (2,238 lines)** into focused subcomponents (`SourceDropzoneCard`, `WizardStepper`, `SchemaMappingTable`, `MatchRulesForm`, `TextPreviewModal`) so contributors can read and test each piece independently.
7. **Cap or paginate `AuditLogEvent[]`** in `src/lib/storage.ts` (e.g., max 500 entries with FIFO archival notice) to avoid silently hitting `localStorage` quota over time.
8. **Code-split heavy file-parsing libraries** via dynamic `import()` inside `src/lib/fileParsers.ts` (`xlsx` / `exceljs`, `pdfjs-dist`, `mammoth`).
9. **Add a clean `Delete All Local Data` action** in Settings for returning to the empty-first launch state.

---

## 8. Phased Execution Checklist

### Phase 0 — Open-Source Safety & Cleanup (Do First)
- [ ] Remove `0913833334` from `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, and `WorkspaceSettingsView.tsx`.
- [ ] Delete `public/assets/aistudio/` (2.2 MB raw phone screenshots).
- [ ] Verify git history has no leaked secrets or personal images.
- [ ] Remove unused deps (`express`, `@types/express`, `dotenv`, `autoprefixer`).
- [ ] Replace `xlsx@0.18.5` with a maintained package free of high-severity advisories.
- [ ] Standardize on one lockfile (`package-lock.json` or `bun.lock`) and sync `.github/workflows/ci.yml`.

### Phase 1 — Button & UX Fixes + LinkedIn Readiness
- [ ] Fix every **Needs Fix** / **Missing** item from Section 2 (duplicate header button, `Reset filters` sort reset, `Clear Key` disabled guard, `Mark Matched`/`Write Off`/`Flag` disabled guards, `Fee Variance` `max="25"`, dynamic currency symbol in `Hide $0 entries`, `"Flagged"` label on Results table, `"Clear Sources"` label in wizard, `try/finally` on all async buttons, debounced exception note saving, keyboard table rows, dynamic ISO week batch ID, template downloads, remove unused `schemaNormalized`, `Delete All Local Data` button).
- [ ] Fix `Modal.tsx` `aria-labelledby`, focus trap, and focus restoration; fix `SegmentedTabs.tsx` hardcoded `grid-cols-4`.
- [ ] Add `public/og-preview.png` (`1200×630`) and wire `og:image`, `og:url`, and `twitter:image` in `index.html`.
- [ ] Update `README.md`, `CONTRIBUTING.md`, and `CHANGELOG.md` to match the real codebase; add screenshots, 30s demo GIF, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`, and `.github/dependabot.yml`.

### Phase 2 — Max-Strict TypeScript & Linting
- [ ] Enable all strict flags from Section 5 in `tsconfig.json`.
- [ ] Fix all **232** diagnostics (starting with `ErrorBoundary.tsx`, views, `geminiClient.ts`, `batchHistory.ts`, `fileParsers.ts`, `reconciliation.ts`, and `tests/`).
- [ ] Add ESLint (`strict-type-checked`, `react-hooks`, `jsx-a11y`) or Biome, enforce in CI.
- [ ] Fix `vite.config.ts` `__dirname` warning and lazy-load heavy parser libraries.

### Phase 3 — 100% Test Coverage & E2E
- [ ] Configure Vitest + `@vitest/coverage-v8` and reach **100%** line/branch/function/statement coverage across `src/lib/*`.
- [ ] Add React Testing Library tests for every UI primitive, modal, drawer, and view (covering every button state).
- [ ] Add Playwright E2E tests covering desktop + mobile (`390×844`) critical flows.
- [ ] Enforce coverage thresholds, lint, strict typecheck, E2E, and build inside `.github/workflows/ci.yml`.
- [ ] Add real CI, Coverage, and TypeScript Strict badges to `README.md`.

### Verification Gate (Run Before Publishing)
```bash
npm run typecheck
npm run lint
npm run test:coverage
npm run build
# plus lockfile-matched dependency audit:
npm audit   # or: bun audit
```
