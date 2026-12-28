# ReconAuditor AI — Comprehensive Audit & Public Open-Source Improvement Plan

**Audit Date:** December 26, 2026  
**Repository:** `reconauditor-ai` (`v1.0.0`, MIT License)  
**Target:** Public GitHub open-source launch + LinkedIn flagship portfolio showcase + 100% test coverage + maximum TypeScript strictness.

---

## 1. Executive Readiness Scorecard

| Dimension | Current State | Target Before Public Launch | Priority |
| :--- | :--- | :--- | :--- |
| **Core Features & Buttons** | P1 fixes **Done** (duplicate header CTA removed, disabled guards, `try/finally`, keyboard rows, debounced notes, ISO week ID, `Delete All Local Data`) | Zero duplicate/broken/misleading controls; clean keyboard & empty states | **P1 — Done** |
| **Privacy & Secret Hygiene** | **Done** — personal phone number (`0913833334`) & `public/assets/aistudio/` raw screenshots removed | Remove all personal phone numbers & `public/assets/aistudio/` screenshots | **P0 — Done** |
| **Dependency Health** | **Done** — removed `express`, `@types/express`, `dotenv`, `autoprefixer`, migrated `xlsx@0.18.5` → `exceljs@4.4.0` with row/col guardrails | Remove unused deps; replace/upgrade `xlsx` | **P0 — Done** |
| **Documentation Accuracy** | **Done** — `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md` synced (`localStorage` default, empty-first launch, multi-format parsing, `npm run check`) | Sync `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, add screenshots/GIF & `og:image` | **P0 — Done** *(screenshots/GIF Pending P2)* |
| **LinkedIn Social Preview** | **Done** — added `public/og-preview.png` (`1200×630`) and wired `og:image`, `og:url`, `twitter:image` in `index.html` | Add branded `1200×630` preview image so LinkedIn renders a crisp card | **P1 — Done** |
| **TypeScript Strictness** | **Done** — all 14 maximum strictness flags enabled in `tsconfig.json`; **0 errors** (down from 232+) | Enable full strict compiler flags + ESLint/Biome & pass with 0 errors | **Done** *(Biome 2.6.12 installed; 11 pre-existing lint errors Pending P2)* |
| **Test Coverage** | **38/38 `node:test` + 15/15 Vitest unit/component tests pass** (`storage.ts` 98.98%, `formatters.ts` 100%, `TextPreviewModal` 100%, `WizardStepper` 100%; scoped baseline 94.84% lines / 83.05% branches / 83.33% funcs). `playwright.config.ts` & `tests/e2e/smoke.spec.ts` added | **100% lines / branches / functions** on all `src/lib/*`, remaining views + Playwright Chromium E2E run | **Partially Done (P2)** |
| **Accessibility (a11y)** | **Partially Done** — `Modal` focus trap, focus restoration & `useId()` `aria-labelledby` done; keyboard table row activation done | Full keyboard support, focus management, WCAG AA contrast verification, Biome a11y errors | **P1 Done / Full audit Pending (P2)** |
| **Performance & Maintainability** | **Done** — `vite.config.ts` uses `import.meta.dirname`; `exceljs`, `mammoth`, and `pdfjs-dist` dynamically imported; **full `NewAuditWizardView.tsx` decomposition** done (6 focused modules under `src/components/wizard/`); **all 6 route views lazy-loaded** via `React.lazy()` (`index-*.js` dropped **777.32 kB → 319.22 kB** / `95.27 kB` gzip under `NODE_ENV=production`) | Monitor lazy parser chunks (`exceljs.min`, `pdf.worker.min`) | **Done** |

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
| ErrorBoundary `Reset Local Data` | `ErrorBoundary.tsx:69` | Done | Copy and button title now clarify that saved audits, resolutions, and activity logs will be removed while the API key stays untouched. |
| ErrorBoundary `Reload App` | `ErrorBoundary.tsx:76` | OK | Reloads window. |
| Modal `Close` (`×`) & backdrop click | `Modal.tsx` | Done | Added Tab/Shift+Tab focus trap, focus restoration on close, and guaranteed `aria-labelledby` fallback via `useId()`. |

### 2.2 Dashboard / Audit Runs History (`src/views/AuditRunsHistoryView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| Header `New 3-Way Audit` | `261–271` | Done | Consolidated duplicate header CTA into a single primary button. |
| 3 KPI icon tooltip buttons (`Audits`, `Match Rate`, `Anomalies`) | `296, 343, 412` | OK | Toggle accessible tooltips; close on outside click or `Escape`. |
| Empty-state `Start New Audit` / `Load Sample Demo Data` | `464, 473` | OK | Routes to wizard or loads sample showcase batches with Demo Mode. |
| Filter icon dropdown (`tune`) | `558` | OK | Opens status + sort menu with active count badge. |
| Dropdown `Reset` | `595` | OK | Resets both `statusFilter` and `sortMode`. |
| Dropdown status radio items & sort radio items | `611, 654` | OK | Updates filter/sort and closes dropdown. |
| Active filter chips `×` clear buttons | `695, 715` | OK | Clears individual status or sort override. |
| Empty-filter `Reset filters` link | `742` | Done | Now resets `search`, `statusFilter`, and `sortMode` back to `'newest'`. |
| Card `Re-run` | `931` | OK | Opens `RerunToleranceModal`. |
| Card `Duplicate` | `940` | OK | Creates an isolated copy with unique batch ID. |
| Card `Delete` | `949` | OK | Opens `ConfirmDialog` before deleting. |
| Card `View Audit Results` | `958` | OK | Selects batch and opens Results view. |
| `Executive Impact` variance readout | `520` | Done | Uses `varianceText` with explicit currency codes / multi-currency breakdown. |

### 2.3 New 3-Way Audit Wizard (`src/views/NewAuditWizardView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| Header `Clear Sources` | `873` | Done | Renamed from `Reset / Clear Sample` to `Clear Sources`. |
| Header `Load Sample Dataset` | `882` | Done | Now also prompts confirmation when `batchId`, `batchTitle`, or `auditNotes` have been edited. |
| Stepper buttons (`Step 1 / 2 / 3`) | `954` | OK | Sequentially locked until prerequisites are met. |
| Dropzone file input & drag/drop | `1234, 1279` | Done | Added `disabled={fb.busy}` to `<input type="file">` to prevent overlapping parses. |
| Downloadable sample CSV template links | — | Done (docs synced) | Removed misleading template-download claim from `README.md` / `CHANGELOG.md` (standalone template buttons remain optional P2). |
| Compact card `Change / Expand` & `CSV` | `1151, 1169` | OK | Expands slot or exports normalized CSV (deduplicate shared CSV download helper in P2). |
| Expanded card `Collapse` (`unfold_less`) & `Export CSV` | `1208, 1388` | OK | Collapses completed slot or exports normalized CSV. |
| Issue banner `Use Sample Source`, `Preview Text`, `Dismiss` | `1333, 1341, 1357` | OK | Helpful non-blocking recovery controls. |
| Mobile `Collapse All` / `Expand All` & group accordions | `1450, 1533` | OK | Toggles mobile schema mapping groups cleanly. |
| `Normalize with Gemini` / `Re-run Heuristic Map` | `1464` | Done | Wrapped `suggestColumnMappings(...)` in `try/finally` with error notification. |
| `Continue to Match Rules` | `1753` | OK | Sets step 3 active and smooth-scrolls to rules section. |
| Autofill sparkle buttons (`Batch ID`, `Batch Title`, `Audit Notes`) | `1830, 1891, 1962` | Done | Properly uses `disabled` when neither BYOK nor Demo Mode is active and wraps `generateWizardAutofill(...)` in `try/finally`. |
| Autofill `Undo` buttons | `1809, 1870, 1940` | OK | Restores previous field value cleanly. |
| `Fee Variance Threshold` numeric input | `2100` | Done | Added `max="25"` and `Math.min(25, ...)` clamp matching Settings and Rerun modal. |
| `Run 3-Way Audit` | `2133` | Done | Tracks `setTimeout` via `useRef` (cleared on unmount) and wraps `runThreeWayReconciliation()` in `try/catch/finally`. |
| Preview modal `Use Sample Source` / `Close` | `2169, 2179` | OK | Applies sample source or closes modal. |
| Default `Batch ID` | `220` | Done | Computes current ISO week dynamically (`Q{q}-{year}-W{ww}` with `-R{n}` suffix when existing batches exist). |
| Unused state `schemaNormalized` | `229` | Done | Removed unused state variable (`TS6133`). |

### 2.4 Reconciliation Results Dashboard (`src/views/ReconciliationDashboardView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `All Batches` back link | `232` | OK | Returns to Dashboard. |
| `Previous Audits (N)` | `256` | OK | Opens `PreviousAuditsDrawer`. |
| `Export CSV` | `265` | Done | Disabled when `activeBatch.exceptions.length === 0`. |
| `PDF Report` | `274` | OK | Logs export and triggers `window.print()`. |
| `Adjust & Re-run` | `283` | OK | Opens `RerunToleranceModal`. |
| `New Audit` | `292` | OK | Navigates to wizard. |
| Category `SegmentedTabs` (`All`, `Unmatched`, `Fee Anomalies`, `Pending Bank Batch`) | `576` | OK | Filters table accurately. |
| Row action link (`Investigate` / `Review` / `View Batch` / `Flagged` / `Resolved`) | `674` | Done | Displays `"Flagged"` when `exc.status === 'flagged'` instead of `"Resolved"`. |
| `Generate AI Summary` | `831` | Done | Wrapped `generateBatchInsightNarrative(...)` in `try/finally` with error notification. |
| `Open Resolution Queue (N)` | `843` | OK | Opens Exceptions Queue scoped to active batch. |

### 2.5 Exceptions & Resolution Queue (`src/views/ExceptionsQueueView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `Previous Audits (N)` | `363` | OK | Opens batch picker drawer. |
| `Batch Filter` dropdown & `All Audits` breadcrumb | `372, 404` | OK | Scopes queue and resets selection cleanly. |
| `Export Exceptions CSV` | `385` | Done | Disabled when `filteredList.length === 0`. |
| Queue category `SegmentedTabs` (8 tabs incl. `Pending Bank`, `Flagged`, `Resolved`) | `464` | OK | Correctly separates `Flagged` from `Resolved`. |
| `Hide <sym>0 entries` checkbox | `472` | Done | Uses `formatCurrencySymbol(inspectorCurrency)` instead of hardcoded `$`. |
| Queue table rows (`<tr>`) | `530` | Done | Added `tabIndex={0}` and `onKeyDown` (`Enter`/`Space`) selection handler. |
| Mobile `Prev` / `Next` & desktop `Next Exception` | `611, 623, 812` | OK | Cycles through filtered exceptions cleanly. |
| AI Note `Refresh` | `767` | Done | Wrapped `explainExceptionWithGemini(...)` in `try/finally` with error notification. |
| `Resolution & Reason Notes` textarea | `782` | Done | Debounced persistence (300ms timer via `useRef`) with flush on selection switch, action, and unmount. |
| `Auto-advance` checkbox | `801` | OK | Advances cleanly after action. |
| `Flag for Finance` | `828` | Done | Disabled when already `flagged` with `"Flagged for Finance"` label. |
| `Write Off Fee` | `836` | Done | Disabled when already `fee_written_off` with `"Fee Written Off"` label. |
| `Mark Matched` | `844` | Done | Disabled when already `matched` with `"Marked Matched"` label. |

### 2.6 Audit Logs & Activity Trail (`src/views/AuditLogsView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `Export Logs CSV` | `92` | Done | Disabled when `filteredLogs.length === 0`. |
| Severity `SegmentedTabs` | `110` | OK | Filters `all`, `info`, `warning`, `security`. |
| Empty-state `Reset filters` | `146` | OK | Clears severity and search filters. |
| Mobile log cards (`<button>`) | `163` | OK | Keyboard-accessible and opens detail bottom sheet. |
| Desktop log table rows (`<tr>`) | `231` | Done | Added `tabIndex={0}` and `onKeyDown` (`Enter`/`Space`) handler. |
| Detail modal `Copy` & `Close` | `279, 288` | OK | Copies formatted entry with clipboard error fallback. |

### 2.7 Workspace Settings (`src/views/WorkspaceSettingsView.tsx`)
| Control | Line(s) | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `Demo Mode` toggle | `365` | OK | Switches between Demo Mode and BYOK mode and updates status copy. |
| Inline `Clear` button (inside key input) | `399` | Needs Fix | Triggers full saved-key confirmation modal even when the user only typed an unsaved draft. Clarify or offer instant draft discard. |
| Inline `Paste` button | `408` | OK | Reads clipboard with permission handling & graceful fallback. |
| Inline `Show` / `Hide` button | `433` | OK | Toggles password masking cleanly. |
| `Test Connection` | `442` | Done | Wrapped `testGeminiConnection(...)` in `try/finally` with network error feedback. |
| `Browser Storage Mode` radios (`localStorage` / `sessionStorage`) | `485` | OK | Defaults to `localStorage`; moves active draft immediately on toggle. |
| Footer `Clear Key` | `523` | Done | Disabled when `!apiKey && !keyInput.trim()`. |
| Footer `Save to Browser` | `537` | OK | Green `success` button; saves key + mode and clears draft from both storages. |
| `Reset Sample Dataset` | `651` | OK | Confirmation modal restores default Q4 2026 sample batches. |
| `Delete All Local Data` | `662` | Done | Added with `ConfirmDialog`; calls `resetWorkspaceData()`, clears batches/logs/selection, and disables Demo Mode to return to empty-first state. |
| `About & Contact` button & modal links | `676, 724–752` | Done | Removed `0913833334` `tel:` link; replaced with GitHub Issues & GitHub Discussions links. |

### 2.8 Shared Drawers & Modals (`PreviousAuditsDrawer.tsx`, `RerunToleranceModal.tsx`)
| Control | File & Line | Status | Finding / Fix Needed |
| :--- | :--- | :--- | :--- |
| `New Audit` / `Done` / batch list items | `PreviousAuditsDrawer.tsx:47,61,81` | OK | Selects batch, closes drawer, or routes to wizard. |
| `Cancel` / `Execute Re-run` | `RerunToleranceModal.tsx` | Done | Validates non-empty and unique `Batch ID` inline and disables `Execute Re-run` when invalid. |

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
- [x] Added **`.github/ISSUE_TEMPLATE/`** (`bug_report.yml`, `feature_request.yml`) and **`.github/PULL_REQUEST_TEMPLATE.md`**.
- [x] Added **`CODE_OF_CONDUCT.md`** (Contributor Covenant v2.1).
- [x] Added **`.github/dependabot.yml`** for automated weekly dependency security updates.
- [x] Added **`docs/ARCHITECTURE.md`** (client-only data-flow diagram explaining deterministic engine vs. optional BYOK AI boundary).
- [x] Hardened **`.gitignore`** for secrets, build/test/coverage artifacts, OS/IDE files, scratch exports, and `.aistudio/`.
- [x] Synced **`README.md`**, **`CONTRIBUTING.md`**, and **`CHANGELOG.md`** with reality (incl. screenshot/30s GIF placeholders and pre-publish `git log` secret check command).

### 3.4 Pre-Publish Media & Secret Scan Checklist
Before flipping the GitHub repo from Private → Public, complete these two manual verification steps:

1. **Capture Synthetic Demo Mode Screenshots & 30s GIF into `docs/images/`** *(never use real bank/customer statements or API keys)*:
   - [ ] `docs/images/desktop-dashboard.png` — Empty-first launch or Demo Mode Audit Runs History (`1280×800`).
   - [ ] `docs/images/desktop-wizard.png` — 3-Way Audit Wizard with sample CSVs loaded & schema mappings visible (`1280×800`).
   - [ ] `docs/images/desktop-results.png` — Multi-currency Reconciliation Dashboard & Exceptions Queue (`1280×800`).
   - [ ] `docs/images/mobile-results.png` — Mobile viewport (`390×844`) showing zero overflow & bottom-nav clearance.
   - [ ] `docs/images/demo-walkthrough.gif` — ~30s recording: Empty State → Load Sample Demo Data → Run 3-Way Audit → Multi-Currency Results → Resolve Exception.
2. **Run Final Git-History Secret & PII Scan**:
   ```bash
   git log --all -p | grep -iE 'AIza[0-9A-Za-z_-]{10,}|sk-[0-9A-Za-z]{20,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|0913833334'
   ```
   Confirm zero matches (and verify `git log --all --stat -- public/assets/aistudio` shows no raw phone screenshots in history if squashing/cleaning before publishing).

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

### Current State (Measured After Hardening Pass)
- `tsconfig.json` now enables **all 14 maximum strictness flags** below.
- Running `tsc --noEmit`: **0 errors** across all `src/` and `tests/` files (reduced from **232+ diagnostics**).
- Note: Biome config (`biome.json`) is scaffolded cleanly instead of `@typescript-eslint` to avoid TypeScript 7.0 peer-dependency conflicts until ecosystem ESLint plugins support TS 7 natively.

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
- [x] Remove `0913833334` from `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, and `WorkspaceSettingsView.tsx`.
- [x] Delete `public/assets/aistudio/` (2.2 MB raw phone screenshots).
- [ ] Verify git history has no leaked secrets or personal images *(manual pre-publish step before flipping repo Public)*.
- [x] Remove unused deps (`express`, `@types/express`, `dotenv`, `autoprefixer`).
- [x] Replace `xlsx@0.18.5` with a maintained package free of high-severity advisories (`exceljs@4.4.0` with row/col guardrails).
- [x] Standardize on one lockfile (`bun.lock`) and sync `.github/workflows/ci.yml`.

### Phase 1 — Button & UX Fixes + LinkedIn Readiness
- [x] Fix **Needs Fix** / **Missing** items from Section 2 (duplicate header button, `Reset filters` sort reset, `Clear Key` disabled guard, `Mark Matched`/`Write Off`/`Flag` disabled guards, `Fee Variance` `max="25"`, dynamic currency symbol in `Hide <sym>0 entries`, `"Flagged"` label on Results table, `"Clear Sources"` label in wizard, `try/finally` on all async buttons, debounced exception note saving, keyboard table rows, dynamic ISO week batch ID, removed unused `schemaNormalized`, `Delete All Local Data` button, `RerunToleranceModal` Batch ID validation, `ErrorBoundary` copy).
- [x] Fix `Modal.tsx` `aria-labelledby`, focus trap, and focus restoration. *(Note: `SegmentedTabs.tsx` grid-cols audit and Settings inline `Clear` draft-vs-saved modal polish deferred to P2.)*
- [x] Add `public/og-preview.png` (`1200×630`) and wire `og:image`, `og:url`, and `twitter:image` in `index.html`.
- [x] Update `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/dependabot.yml`, `docs/ARCHITECTURE.md`, and `.gitignore`. *(Capturing actual screenshots/30s demo GIF into `docs/images/` remains **Pending (P2)**.)*

### Phase 2 — Max-Strict TypeScript, Engine Upgrades & Modularization
- [x] Enable all 14 maximum strictness flags from Section 5 in `tsconfig.json`.
- [x] Fix **all 232+ diagnostics** across `ErrorBoundary.tsx`, `Modal.tsx`, `App.tsx`, views, `geminiClient.ts`, `batchHistory.ts`, `fileParsers.ts`, `reconciliation.ts`, `vite.config.ts`, and `tests/`. (**0 errors verified**.)
- [x] Implement dedicated `payout_batch` aggregation matching branch with missing-`batchId` fallback in `src/lib/reconciliation.ts`.
- [x] Upgrade DOCX multi-table merging (`extractRowsFromHtmlTables`) and PDF per-page header/footer deduplication (`mergePdfPageLines`) in `src/lib/fileParsers.ts`.
- [x] Extract `wizardHelpers.tsx`, `WizardStepper.tsx`, and `SourceDropzoneCard.tsx` from `src/views/NewAuditWizardView.tsx`.
- [x] Fix `vite.config.ts` `__dirname` → `import.meta.dirname` warning.
- [x] Install `@biomejs/biome@2.6.12`, migrate `biome.json` schema + enable `css.parser.tailwindDirectives`, and add `npm run lint:biome`. *(Resolving the 11 pre-existing Biome lint errors across `TopNav`, `Modal`, `fileParsers`, `reconciliation`, and `ExceptionsQueueView` remains **Pending (P2)**.)*
- [x] Complete `NewAuditWizardView.tsx` decomposition (`SchemaMappingTable.tsx`, `MatchRulesForm.tsx`, `TextPreviewModal.tsx` wired with identical props, export & step-gating).
- [x] Route-level code-splitting (`React.lazy` + `Suspense`) across all 6 views in `src/App.tsx`; entry chunk dropped from **777.32 kB → 319.22 kB** (`95.27 kB` gzip) under `NODE_ENV=production`. *(Remaining >500 kB outputs are dynamically loaded on upload: `exceljs.min` `925.81 kB`, `pdf.worker.min` `1,271.91 kB`.)*
- [x] Document `exceljs@4.4.0` transitive advisories (`unzipper@0.10.14` high, `uuid@8.3.2` moderate) and browser-only `ArrayBuffer` mitigations in `SECURITY.md`.

### Phase 3 — Test Coverage, E2E & Release Polish
- [x] Add unit tests for `payout_batch` aggregation, missing-`batchId` fallback, multi-table DOCX HTML merging, and PDF header deduplication (`38/38` `node:test` tests passing).
- [x] Install `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `jsdom@31.3.0`, `@testing-library/react@16.3.3`, and `@playwright/test@1.66.1` cleanly (keeping `bun.lock` as single lockfile).
- [x] Wire `vitest.config.ts` with ratcheted baseline coverage thresholds (`90 / 80 / 80 / 90`), add `tests/unit/storage.spec.ts`, `tests/unit/formatters.spec.ts`, and `tests/components/wizard.spec.tsx` (**15/15 passing; 94.84% lines / 83.05% branches / 83.33% funcs** on scoped modules), and add `npm run test:coverage` to `.github/workflows/ci.yml`.
- [x] Add Playwright E2E smoke spec (`tests/e2e/smoke.spec.ts`) covering desktop (`1280×800`) and mobile (`390×844`) viewports.
- [ ] Run Playwright E2E smoke suite (`npx playwright install chromium && npm run test:e2e`) — **Pending (P2)**: Chromium browser binaries are not cached in this container environment (`~/.cache/ms-playwright` empty).
- [ ] Expand Vitest coverage from scoped modules (`94.84%` lines) to **100%** across all `src/lib/*` and remaining views (`geminiClient.ts`, `reconciliation.ts`, `batchHistory.ts`, `fileParsers.ts`, `sampleData.ts`, and route views) — **Pending (P2)**.
- [ ] Resolve upstream `exceljs@4.4.0` transitive advisories once upstream ships patched `unzipper` / `uuid` — **Pending (P2)**.
- [x] Add real CI status, MIT License, TypeScript Strict (`14` flags), and test runner badges to `README.md` (with verified v8 coverage baseline noted inline; no external coverage badge service wired yet).
- [x] Reconcile `README.md` against actual codebase (`src/components/wizard/`, `React.lazy()` routes, Biome `2.6.12`, Vitest + v8 thresholds, Playwright smoke spec, `bun.lock` quickstart, and updated Scripts/Roadmap).
- [ ] Capture synthetic Demo Mode screenshots & 30s GIF into `docs/images/` and run final git-history secret scan before flipping the repo public — **Pending (P2)**.

### Verification Gate (Run Before Publishing)
```bash
npm run typecheck
npm run lint
npm run lint:biome       # 11 pre-existing lint errors tracked for P2
npm test                 # 38/38 node:test unit tests
npm run test:coverage    # 15/15 Vitest unit & component tests with v8 thresholds
NODE_ENV=production npm run build
# plus Playwright E2E after installing Chromium:
npx playwright install chromium && npm run test:e2e
# plus lockfile-matched dependency audit:
bun audit
```
