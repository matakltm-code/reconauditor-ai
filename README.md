# ReconAuditor AI

[![CI](https://github.com/matakltm-code/reconauditor-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/matakltm-code/reconauditor-ai/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-1E40AF.svg)](LICENSE)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript_7-Max_Strict_(14_flags)-1E40AF.svg)](tsconfig.json)
[![Tests: node:test + Vitest](https://img.shields.io/badge/Tests-node%3Atest_%2B_Vitest-0F766E.svg)](.github/workflows/ci.yml)
[![Client-Side Only](https://img.shields.io/badge/Architecture-Browser--Only-475569.svg)](#privacy--byok-security-model)

**ReconAuditor AI** is an open-source, browser-only 3-way payment reconciliation workbench built for finance controllers, treasury analysts, and payment engineers.

It reconciles transactions across **Internal Ledger**, **Payment Processor** (Stripe, Chapa, Telebirr, CBEBirr), and **Batched Bank Statements** (Chase, Commercial Bank of Ethiopia, Mercury, etc.) entirely inside the browser—with optional Bring-Your-Own-Key (BYOK) Gemini schema normalization and anomaly explanations.

> **Verified Test & Coverage Baseline (no external badge service wired yet):** `38/38` `node:test` suites passing + `15/15` Vitest unit/component specs passing (**94.84%** lines · **93.95%** statements · **83.05%** branches · **83.33%** functions across the scoped `vitest.config.ts` baseline; ratcheted thresholds `90/90/80/80`). See [Verification & Status](#verification--status) for what runs in CI vs. locally pending items.

### Preview & Demo Walkthrough *(Pending — Synthetic Data Only)*

> Add captured assets under `docs/images/` using **synthetic Demo Mode data only**—never real bank statements, customer PII, or API keys.

- **30s Demo GIF:** `docs/images/demo-walkthrough.gif` *(Placeholder: Empty State → Load Sample Demo → 3-Way Wizard → Multi-Currency Results → Exception Triage)*
- **Desktop Dashboard:** `docs/images/desktop-dashboard.png` *(1280×800)*
- **Desktop 3-Way Wizard:** `docs/images/desktop-wizard.png` *(1280×800)*
- **Desktop Results:** `docs/images/desktop-results.png` *(1280×800)*
- **Mobile Results:** `docs/images/mobile-results.png` *(390×844 — verifying zero overflow & bottom-nav clearance)*

---

## Table of Contents

- [At a Glance](#at-a-glance)
- [Features](#features)
- [Architecture](#architecture)
- [Quickstart](#quickstart)
- [CSV Schema & Sample Data](#csv-schema--sample-data)
- [Deterministic Matching Engine](#deterministic-matching-engine)
- [Privacy & BYOK Security Model](#privacy--byok-security-model)
- [Project Structure](#project-structure)
- [Scripts](#scripts)
- [Verification & Status](#verification--status)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Maintainer & Contact](#maintainer--contact)

---

## At a Glance

Manual reconciliation breaks down once T+1/T+3 settlement cutoffs, gateway fee tiers, partial refunds, duplicate webhook retries, and mixed currencies enter the picture. Key engineering decisions behind ReconAuditor AI:

- **Deterministic core vs. optional AI** — matching math is 100% deterministic TypeScript (`src/lib/reconciliation.ts`). Optional BYOK Gemini REST calls assist only with column normalization, sanitized wizard autofill, and plain-language root-cause notes.
- **Strict multi-currency isolation** — `USD`, `ETB`, and `EUR` totals, variances, and match rates are never summed together under a single currency symbol.
- **Initial vs. effective match rate** — manual resolutions (`Mark Matched`, `Write Off Fee`, `Flag for Finance`) update open exception counts and effective rate without silently overwriting the deterministic engine's initial match rate.
- **Lazy-loaded, zero-backend architecture** — all 6 views use `React.lazy()` (`index-*.js`: **319.22 kB** / **95.27 kB** gzip under `NODE_ENV=production`), and heavy file parsers (`exceljs`, `mammoth`, `pdfjs-dist`) load dynamically only when uploading matching formats.
- **Clean empty-first launch** — opens with `0` stored audits; upload your own files or opt into synthetic Q4 2026 Demo Mode batches in one click.
- **Auditable browser storage & exports** — `localStorage` (default) or `sessionStorage` for BYOK keys, key redaction across logs/errors, and formula-safe CSV exports.

---

## Features

| View | Route | Capabilities |
| :--- | :--- | :--- |
| **Dashboard / Audit Runs** | `#/` | Inline KPI rollup strip with click tooltips, search, filter/sort dropdown, status tabs (`All`, `Completed`, `Review Required`, `In Progress`), executive impact callout in Demo Mode, and batch summary cards |
| **New 3-Way Audit Wizard** | `#/reconcile` | Modular 3-step workflow (`src/components/wizard/`), drag-and-drop ingestion (`.csv`, `.xlsx`, `.docx`, `.pdf`), sample dataset loader, schema mapping table with confidence badges and manual overrides, tolerance controls, and optional AI autofill with Undo |
| **Reconciliation Results** | `#/results` | Batch switcher, currency-scoped settlement KPIs, 3-source row status strip, active rule pill, filterable exceptions table, SVG settlement health donut chart, AI insights card, CSV & print-ready PDF export |
| **Exceptions & Resolution Queue** | `#/exceptions` | Category tabs, searchable keyboard-accessible queue, side-by-side 3-way leg inspector (Ledger vs Processor vs Bank), debounced resolution notes, actions (`Flag for Finance`, `Write Off Fee`, `Mark Matched`), formula-safe CSV export |
| **Audit Logs & Activity Trail** | `#/logs` | Chronological UTC event log filtered by severity (`All`, `Info`, `Warning`, `BYOK Key Events`), masked API key auditing, persisted in browser storage, CSV export |
| **Workspace Settings (BYOK)** | `#/settings` | Demo Mode toggle, masked Gemini API key input with Show/Hide, live `Test Connection`, `localStorage` (default) vs `sessionStorage` selector, default tolerances, currency format (`USD`, `ETB`, `EUR`), dataset reset and `Delete All Local Data` |

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          User's Web Browser                             │
│                                                                         │
│  ┌────────────────┐   ┌───────────────────────┐   ┌──────────────────┐  │
│  │ CSV / XLSX /   │──▶│ fileParsers.ts        │──▶│ 6 Lazy Routes    │  │
│  │ DOCX / PDF     │   │ (dynamic imports)     │   │ • Dashboard      │  │
│  │ (or Sample)    │   │ • CSV + ExcelJS       │   │ • 3-Way Wizard   │  │
│  └────────────────┘   │ • mammoth + pdf.js    │   │ • Results & Chart│  │
│                       └───────────┬───────────┘   │ • Exceptions     │  │
│                                   ▼               │ • Audit Logs     │  │
│                       ┌───────────────────────┐   │ • Settings (BYOK)│  │
│                       │  reconciliation.ts    │   └────────┬─────────┘  │
│                       │  • Heuristic mapper   │            │            │
│                       │  • Multi-currency     │            │            │
│                       │    3-way matcher      │            │            │
│                       └───────────┬───────────┘            │            │
│                                   ▼                        ▼ (optional) │
│                       ┌───────────────────────┐   ┌──────────────────┐  │
│                       │  Web Storage API      │   │ geminiClient.ts  │  │
│                       │  • localStorage       │   │ Direct REST call │  │
│                       │    (default) /        │   │ (x-goog-api-key) │  │
│                       │    sessionStorage     │   └────────┬─────────┘  │
│                       │  • Masked audit logs  │            │            │
│                       └───────────────────────┘            │            │
└────────────────────────────────────────────────────────────┼────────────┘
                                                             ▼
                                                Google Gemini REST API
                                            (called directly by browser)
```

Read [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) for the full client-only data-flow and boundary breakdown.

---

## Quickstart

**Prerequisites:** Node.js `>= 20` and **Bun** (active lockfile: `bun.lock`) or **npm** `>= 10`.

```bash
git clone https://github.com/matakltm-code/reconauditor-ai.git
cd reconauditor-ai
bun install                # standardized lockfile (or: npm install)
npm run dev                # http://localhost:3000 (empty-first launch)
```

Run checks and preview the production build locally:

```bash
npm run check              # tsc --noEmit + node:test unit suites + vite build
npm run test:coverage      # Vitest unit & component tests + v8 coverage thresholds
npm run lint:biome         # Biome 2.6.12 lint (reports 11 pre-existing errors — see Status)
NODE_ENV=production npm run build
npm run preview            # http://localhost:4173
```

The static production bundle outputs to `dist/` and deploys to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, or Nginx).

---

## CSV Schema & Sample Data

Synthetic CSV fixtures live in [`sample-data/`](./sample-data/) and can also be loaded in one click inside the **Reconcile** wizard via **Load Sample Dataset**:

| File | Source Role | Key Headers |
| :--- | :--- | :--- |
| `sample-data/ledger_q4_w51_synth.csv` | Internal Ledger | `order_txn_ref`, `order_date`, `gross_amount`, `channel`, `payout_batch_id`, `ledger_status` |
| `sample-data/stripe_chapa_w51_synth.csv` | Payment Processor | `transaction_id`, `gateway_gross_amt`, `chapa_fee_deducted`, `net_settlement_amt`, `settlement_date`, `provider`, `batch_ref`, `settlement_status` |
| `sample-data/chase_settlement_w51_synth.csv` | Bank Statement | `batch_id`, `credit_posting_date`, `deposit_amount`, `bank_name`, `bank_status` |

Custom headers work too — the wizard maps arbitrary column names to canonical fields (`transaction_id`, `batch_id`, `gross_amount`, `net_amount`, `processor_fee`, `settlement_date`, `channel`, `status`, or `ignore`) and supports manual overrides.

---

## Deterministic Matching Engine

All financial matching executes locally inside [`src/lib/reconciliation.ts`](./src/lib/reconciliation.ts):

1. **Duplicate detection** — flags repeated ledger transaction IDs and duplicate processor retries (`-DUP`, `-RETRY`, `-REV*`) sharing a ledger reference.
2. **Ledger ↔ Processor pairing** — supports `Exact Transaction ID`, `Normalized Reference + Amount`, and dedicated `Payout Batch Grouping` (with graceful row-level fallback when `batch_id` is absent).
3. **Partial refund detection** — separates refunded/reduced gross settlements beyond `amountTolerance` from gateway fee variances.
4. **Fee variance checking** — compares explicit `expected_fee` or contracted baseline rates per channel (Stripe `2.90%`, Chapa `2.50%`, Telebirr `1.50%`, CBEBirr `1.00%`, fallback `2.50%`) and flags variances exceeding both `amountTolerance` and `feeVariancePct`.
5. **Processor ↔ Bank settlement check** — matches payout batch IDs and bank narration tokens to cleared deposits, flagging missing deposits or `Pending` bank batches exceeding `dateWindowDays`.
6. **Standalone anomaly accounting** — tracks unlinked post-loop processor/bank anomalies separately from `ledgerExceptionsCount` so KPI row counts always reconcile cleanly.

---

## Privacy & BYOK Security Model

- **Use synthetic data for demos.** A workspace banner reminds users not to upload live bank statements, PII, or credentials into evaluation environments.
- **No custom backend.** Files are parsed strictly in browser memory with a **15 MB** file cap, **50,000-row × 100-column** Excel workbook limit, and legacy binary `.xls` rejection.
- **Client-side API key storage.** Optional BYOK Gemini API keys (and unsaved input drafts) stay in `localStorage` (default) or `sessionStorage` and are sent directly via the `x-goog-api-key` header.
- **Key masking & redaction.** Audit logs and Gemini error messages redact key patterns and never persist raw credentials (masked previews such as `AIza••••••••9X4k`).
- **Formula-safe CSV exports.** Exported CSV reports neutralize non-numeric spreadsheet formulas starting with `=`, `+`, `-`, `@`, tab, or carriage return.
- **Transitive advisory note.** `exceljs@4.4.0` currently carries two upstream transitive advisories (`unzipper@0.10.14` high in Node.js filesystem extraction, never invoked by browser `workbook.xlsx.load(ArrayBuffer)`, and `uuid@8.3.2` moderate). Upstream updates are tracked via `.github/dependabot.yml`; details in [`SECURITY.md`](./SECURITY.md).

Before making a private fork or clone public, scan git history for accidental secrets or removed assets:

```bash
git log --all -p | grep -iE 'AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{16,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY'
```

---

## Project Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/           # Structured bug report & feature request forms
│   ├── workflows/ci.yml          # Job `verify`: typecheck, node:test, Vitest coverage, vite build
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── dependabot.yml            # Weekly npm & GitHub Actions dependency updates
├── docs/
│   ├── ARCHITECTURE.md           # Client-only architecture & security boundary
│   └── improvements.md           # Codebase audit and release-readiness tracker
├── public/og-preview.png         # 1200×630 OpenGraph / LinkedIn preview card
├── sample-data/                  # Synthetic CSV datasets for immediate testing
├── src/
│   ├── components/
│   │   ├── ui/                   # Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader, SegmentedTabs
│   │   ├── wizard/               # MatchRulesForm, SchemaMappingTable, SourceDropzoneCard,
│   │   │                         # TextPreviewModal, WizardStepper, wizardHelpers
│   │   ├── ErrorBoundary.tsx     # Runtime error recovery UI
│   │   ├── Footer.tsx            # License, version, and About trigger
│   │   ├── PreviousAuditsDrawer.tsx
│   │   ├── RerunToleranceModal.tsx
│   │   ├── StatusPill.tsx        # Semantic status/category/severity badges
│   │   ├── Toast.tsx             # Non-blocking notifications
│   │   └── TopNav.tsx            # Responsive top & mobile bottom navigation
│   ├── lib/
│   │   ├── batchHistory.ts       # Multi-run sorting, comparisons, tolerance re-runs, resolution metrics
│   │   ├── fileParsers.ts        # Dynamic-import parsers (CSV/TSV/XLSX/DOCX/PDF/TXT/RTF/Images)
│   │   ├── formatters.ts         # Currency, date, key-masking, redaction, formula-safe CSV export
│   │   ├── geminiClient.ts       # Optional BYOK Gemini REST adapter
│   │   ├── reconciliation.ts     # Delimiter-aware parser, mapper, currency-scoped 3-way match engine
│   │   ├── sampleData.ts         # Opt-in Q4 2026 synthetic batches & logs
│   │   └── storage.ts            # Browser sessionStorage/localStorage persistence & migrations
│   ├── views/                    # 6 route-level views (all lazy-loaded via React.lazy)
│   │   ├── AuditLogsView.tsx
│   │   ├── AuditRunsHistoryView.tsx
│   │   ├── ExceptionsQueueView.tsx
│   │   ├── NewAuditWizardView.tsx
│   │   ├── ReconciliationDashboardView.tsx
│   │   └── WorkspaceSettingsView.tsx
│   ├── App.tsx                   # Client-side state, hash routing, React.lazy + Suspense
│   ├── index.css                 # Tailwind v4 design tokens & print styles
│   ├── main.tsx                  # Entrypoint wrapped in ErrorBoundary
│   └── types.ts                  # Shared TypeScript domain interfaces
├── tests/
│   ├── *.test.ts                 # node:test suites (reconciliation, batchHistory, fileParsers, formatters)
│   ├── unit/*.spec.ts            # Vitest unit specs (storage, formatters)
│   ├── components/wizard.spec.tsx# Vitest + React Testing Library wizard component tests
│   └── e2e/smoke.spec.ts         # Playwright E2E smoke spec (1280×800 & 390×844)
├── biome.json                    # Biome 2.6.12 lint & format config (tailwindDirectives enabled)
├── playwright.config.ts          # Desktop & mobile E2E config (local Chromium install required)
├── vitest.config.ts              # Vitest + v8 coverage config (90/90/80/80 baseline thresholds)
├── CHANGELOG.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
└── SECURITY.md
```

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit` with all 14 max-strict flags) |
| `npm run lint` | Alias for `tsc --noEmit` (run in CI) |
| `npm run lint:biome` | Run Biome 2.6.12 lint on `src/` (local; 11 pre-existing errors tracked in `docs/improvements.md`) |
| `npm test` | Run `node:test` unit suites (`tests/*.test.ts`, run in CI) |
| `npm run test:vitest` | Run Vitest unit & React Testing Library component specs |
| `npm run test:coverage` | Run Vitest with v8 coverage and enforced `90/90/80/80` thresholds (run in CI) |
| `npm run test:e2e` | Run Playwright smoke spec on desktop & `390×844` mobile *(local: requires `npx playwright install chromium`)* |
| `npm run check` | Run `lint`, `npm test`, and `vite build` together |
| `npm run build` | Build the production bundle into `dist/` *(run with `NODE_ENV=production` if shell defaults to dev)* |
| `npm run preview` | Preview `dist/` locally on port `4173` |
| `npm run clean` | Remove the `dist/` build directory |

---

## Verification & Status

What `.github/workflows/ci.yml` (job `verify` · `Lint, Test & Build (Node 22)`) enforces on `main` and `develop`:

- `npm run lint` (`tsc --noEmit` — **0 errors** under all 14 strict flags)
- `npm test` (`node:test` — **38/38 passed**)
- `npm run test:coverage` (Vitest + v8 — **15/15 passed**, baseline thresholds **90% lines / 90% stmts / 80% branches / 80% funcs**)
- `npm run build` (production bundle — `index-*.js` **319.22 kB** / **95.27 kB** gzip under `NODE_ENV=production`)

Items currently **Pending / Local-only** (not yet gated in CI):

- **Playwright E2E (`npm run test:e2e`)** — spec is ready, pending local/CI `npx playwright install chromium` binary download.
- **Biome lint (`npm run lint:biome`)** — 11 pre-existing errors across untouched files (`TopNav.tsx`, `Modal.tsx`, `fileParsers.ts`, `reconciliation.ts`, `ExceptionsQueueView.tsx`).
- **Full-repo coverage** — Vitest v8 coverage currently scopes `storage.ts`, `formatters.ts`, and 4 wizard components; expanding to 100% across all `src/lib/*` and route views is pending.
- **Media & upstream deps** — capturing synthetic Demo Mode screenshots/GIF into `docs/images/` and tracking upstream `exceljs@4.4.0` transitive advisories (`unzipper`, `uuid`).

---

## Roadmap

### Completed
- [x] P0 privacy & supply-chain cleanup (removed personal phone/raw screenshots, dropped unused deps, migrated `xlsx@0.18.5` → `exceljs@4.4.0`, standardized `bun.lock`)
- [x] Enable all 14 maximum TypeScript strictness flags in `tsconfig.json` (0 errors)
- [x] Implement dedicated `payout_batch` aggregation matching branch with missing-`batchId` fallback
- [x] Upgrade DOCX multi-table merging and PDF per-page header/footer deduplication
- [x] Full `NewAuditWizardView.tsx` decomposition into 6 modules under `src/components/wizard/`
- [x] Route-level `React.lazy()` code splitting across all 6 views (`index-*.js`: `777.32 kB → 319.22 kB` prod)
- [x] Add governance files (`CODE_OF_CONDUCT.md`, issue/PR templates, Dependabot, `docs/ARCHITECTURE.md`), `public/og-preview.png`, and `README.md` status badges
- [x] Install & wire Biome `2.6.12`, Vitest `5.1.2` + `@vitest/coverage-v8`, React Testing Library, and Playwright `1.66.1` smoke spec
- [x] Document `exceljs@4.4.0` transitive advisories and browser-only `ArrayBuffer` mitigations in `SECURITY.md`

### Pending / Next
- [ ] Run Playwright E2E smoke suite locally/CI after `npx playwright install chromium`
- [ ] Resolve 11 pre-existing `npm run lint:biome` errors in untouched files and add Biome to CI
- [ ] Expand Vitest coverage from scoped modules (`94.84%` lines baseline) to 100% across all `src/lib/*` and route views
- [ ] Capture synthetic Demo Mode screenshots & 30s GIF into `docs/images/` and complete final git-history secret scan before public launch
- [ ] Monitor/upgrade upstream `exceljs@4.4.0` once patched `unzipper` / `uuid` ship
- [ ] Configurable per-channel contracted fee rate editor in Workspace Settings
- [ ] Multi-currency FX conversion rules inside the matching engine

---

## Contributing

Contributions, bug reports, and feature ideas are welcome. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) to get started.

---

## License

This project is licensed under the **MIT License**. See [`LICENSE`](./LICENSE) for full details.

---

## Maintainer & Contact

**Micheal Ataklt**  
- GitHub Issues: [github.com/matakltm-code/reconauditor-ai/issues](https://github.com/matakltm-code/reconauditor-ai/issues)  
- GitHub Discussions: [github.com/matakltm-code/reconauditor-ai/discussions](https://github.com/matakltm-code/reconauditor-ai/discussions)  
- LinkedIn: [linkedin.com/in/matakltm-code](https://www.linkedin.com/in/matakltm-code/)

If ReconAuditor AI helps your team or sparks ideas for your own reconciliation workflows, feel free to star the repo, open an issue, or connect on LinkedIn.
