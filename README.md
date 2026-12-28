# ReconAuditor AI

[![License: MIT](https://img.shields.io/badge/License-MIT-1E40AF.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-0F766E.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-1D4ED8.svg)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-047857.svg)](https://tailwindcss.com/)
[![Client-Side Only](https://img.shields.io/badge/Architecture-Browser--Only-475569.svg)](#privacy--byok-security-model)

**ReconAuditor AI** is an open-source, browser-only 3-way payment reconciliation workbench built for finance controllers, treasury analysts, and payment engineers.

It reconciles transactions across three settlement sources — **Internal Ledger**, **Payment Processor** (Stripe, Chapa, Telebirr, CBEBirr), and **Batched Bank Statements** (Chase, Commercial Bank of Ethiopia, Mercury, etc.) — completely inside the browser, with optional Bring-Your-Own-Key (BYOK) Gemini schema normalization and anomaly explanations.

### Preview & Demo Walkthrough *(Synthetic Data Only)*

> Add captured assets under `docs/images/` using **synthetic Demo Mode data only**—never real bank statements, customer PII, or API keys.

- **30s Demo GIF:** `docs/images/demo-walkthrough.gif` *(Placeholder — record: Empty State → Load Sample Demo → 3-Way Wizard → Multi-Currency Results → Exception Triage)*
- **Desktop Dashboard Screenshot:** `docs/images/desktop-dashboard.png` *(1280×800)*
- **Mobile Exceptions Screenshot:** `docs/images/mobile-exceptions.png` *(390×844 — showing bottom-nav clearance)*

---

## Table of Contents

- [Why ReconAuditor AI?](#why-reconauditor-ai)
- [Features](#features)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [CSV Schema & Sample Data](#csv-schema--sample-data)
- [Deterministic Matching Engine](#deterministic-matching-engine)
- [Privacy & BYOK Security Model](#privacy--byok-security-model)
- [Project Structure](#project-structure)
- [Scripts](#scripts)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Maintainer & Contact](#maintainer--contact)

---

## Why ReconAuditor AI?

Manual reconciliation across internal ERP ledgers, multi-rail payment gateways, and batched bank deposits breaks down quickly once you introduce T+1/T+3 settlement cutoffs, gateway fee tiers, partial refunds, and duplicate webhook retries.

ReconAuditor AI gives teams a calm, auditable workspace with:

- **Zero backend required** — no database setup, no login walls, no user accounts.
- **Clean empty-first launch** — starts with 0 stored audits; upload your own files or opt in to synthetic Q4 2026 demo batches in one click.
- **Multi-format browser parsing** — supports `.csv`, `.xlsx` (ExcelJS with row/column limits), `.docx` (mammoth), and `.pdf` (pdf.js).
- **Deterministic core logic** — financial matching math is 100% deterministic TypeScript, never delegated to an LLM.
- **Optional AI assistance** — connect your own Gemini API key directly in the browser for schema normalization and root-cause summaries.

---

## Features

| View | Route | Capabilities |
| :--- | :--- | :--- |
| **Dashboard / Audit Runs** | `#/` | Inline KPI rollup strip with click tooltips, search, filter/sort dropdown, status tabs (`All`, `Completed`, `Review Required`, `In Progress`), executive impact callout in Demo Mode, and batch summary cards |
| **New 3-Way Audit Wizard** | `#/reconcile` | 3-step guided workflow, drag-and-drop parsing (`.csv`, `.xlsx`, `.docx`, `.pdf`), sample dataset loader, schema mapping table with confidence badges and manual overrides, tolerance controls, and optional AI autofill |
| **Reconciliation Results** | `#/results` | Batch switcher, currency-scoped settlement KPIs, 3-source row status strip, active rule pill, filterable exceptions table, SVG settlement health donut chart, AI insights card, CSV & print-ready PDF export |
| **Exceptions & Resolution Queue** | `#/exceptions` | Category tabs, searchable selectable queue, side-by-side 3-way leg inspector (Ledger vs Processor vs Bank), debounced resolution notes, actions (`Flag for Finance`, `Write Off Fee`, `Mark Matched`), formula-safe CSV export |
| **Audit Logs & Activity Trail** | `#/logs` | Chronological UTC event log filtered by severity (`All`, `Info`, `Warning`, `BYOK Key Events`), masked API key auditing, persisted in browser storage, CSV export |
| **Workspace Settings (BYOK)** | `#/settings` | Demo Mode toggle, masked Gemini API key input with Show/Hide, live `Test Connection`, `localStorage` (default) vs `sessionStorage` selector, default tolerances, currency format (`USD`, `ETB`, `EUR`), dataset reset and Delete All Local Data |

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          User's Web Browser                             │
│                                                                         │
│  ┌────────────────┐   ┌───────────────────────┐   ┌──────────────────┐  │
│  │ CSV / XLSX /   │──▶│ fileParsers.ts        │──▶│ 6 Workspace Views│  │
│  │ DOCX / PDF     │   │ • CSV + ExcelJS       │   │ • Dashboard      │  │
│  │ (or Sample)    │   │ • mammoth + pdf.js    │   │ • 3-Way Wizard   │  │
│  └────────────────┘   └───────────┬───────────┘   │ • Results & Chart│  │
│                                   ▼               │ • Exceptions     │  │
│                       ┌───────────────────────┐   │ • Audit Logs     │  │
│                       │  reconciliation.ts    │   │ • Settings (BYOK)│  │
│                       │  • Heuristic mapper   │   └────────┬─────────┘  │
│                       │  • 3-way matcher      │            │            │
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

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20`
- **npm** `>= 10` (or `pnpm` / `bun`)

### Installation

```bash
git clone https://github.com/matakltm-code/reconauditor-ai.git
cd reconauditor-ai
npm install
```

### Run Locally

```bash
npm run dev
```

Open `http://localhost:3000` in your browser. ReconAuditor AI opens in a **clean empty-first state** with zero stored audits — click **Start New Audit** to upload your own files or **Load Sample Demo Data** to explore realistic Q4 2026 synthetic batches immediately.

### Verify & Build for Production

```bash
npm run check
npm run preview
```

The static production bundle is output to `dist/` and can be hosted on any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, or Nginx).

---

## CSV Schema & Sample Data

Sample synthetic CSV files are included in [`sample-data/`](./sample-data/), and the full synthetic dataset can also be loaded directly inside the **Reconcile** wizard via **Load Sample Dataset**:

| File | Source Role | Key Headers |
| :--- | :--- | :--- |
| `sample-data/ledger_q4_w51_synth.csv` | Internal Ledger | `order_txn_ref`, `order_date`, `gross_amount`, `channel`, `payout_batch_id`, `ledger_status` |
| `sample-data/stripe_chapa_w51_synth.csv` | Payment Processor | `transaction_id`, `gateway_gross_amt`, `chapa_fee_deducted`, `net_settlement_amt`, `settlement_date`, `provider`, `batch_ref`, `settlement_status` |
| `sample-data/chase_settlement_w51_synth.csv` | Bank Statement | `batch_id`, `credit_posting_date`, `deposit_amount`, `bank_name`, `bank_status` |

Custom headers work too — the wizard maps arbitrary column names to canonical fields (`transaction_id`, `batch_id`, `gross_amount`, `net_amount`, `processor_fee`, `settlement_date`, `channel`, `status`, or `ignore`) and allows manual overrides.

---

## Deterministic Matching Engine

All financial matching runs locally inside [`src/lib/reconciliation.ts`](./src/lib/reconciliation.ts):

1. **Duplicate detection** — flags repeated transaction IDs within the internal ledger before pairing.
2. **Ledger ↔ Processor pairing** — supports `Exact Transaction ID`, `Normalized Reference + Amount`, or `Payout Batch Grouping`.
3. **Partial refund detection** — identifies processor status refunds or gross amounts reduced beyond the configured `amountTolerance`.
4. **Fee variance checking** — compares deducted fees against contracted baseline rates per channel (Stripe `2.90%`, Chapa `2.50%`, Telebirr `1.50%`, CBEBirr `1.00%`) and flags variances exceeding both `amountTolerance` and `feeVariancePct`.
5. **Processor ↔ Bank settlement check** — matches payout batch IDs to cleared bank deposits and flags missing post-cutoff deposits or `Pending` bank batches exceeding `dateWindowDays`.

---

## Privacy & BYOK Security Model

- **Use synthetic data for demos.** A privacy banner reminds users not to upload live bank statements, PII, or credentials into browser evaluation workspaces.
- **No custom backend.** Uploaded files are parsed strictly in browser memory (with a 15 MB file limit and 50,000-row / 100-column Excel safety limit).
- **Client-side API key storage.** When BYOK mode is enabled, the Gemini API key (and any unsaved input draft) is stored in either `localStorage` (default) or `sessionStorage` (cleared when closing the tab), and passed directly via the `x-goog-api-key` header.
- **Key masking & redaction.** Audit logs and Gemini error messages redact key patterns and never persist raw credentials — showing masked previews such as `AIza••••••••9X4k`.
- **Formula-safe CSV exports.** Exported CSV reports neutralize non-numeric spreadsheet formulas starting with `=`, `+`, `-`, `@`, tab, or carriage return.
- **Safe fallbacks.** Live Gemini calls use request timeouts, retry handling for transient `429`/`5xx` responses, and fenced JSON extraction, falling back transparently to deterministic heuristics when unavailable.

Before making a private fork or clone public, verify git history contains no accidental secrets or personal details:

```bash
git log --all -p | grep -iE 'AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{16,}|BEGIN PRIVATE KEY'
```

Read [`SECURITY.md`](./SECURITY.md) for vulnerability reporting instructions and [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) for the full client-only data-flow diagram.

---

## Project Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/           # Structured bug report & feature request forms
│   ├── workflows/ci.yml          # Typecheck, tests, and production build workflow
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── dependabot.yml            # Weekly npm & GitHub Actions dependency updates
├── docs/
│   ├── ARCHITECTURE.md           # Client-only architecture & security boundary
│   └── improvements.md           # Codebase audit and launch improvement plan
├── public/og-preview.png         # 1200×630 social preview card
├── sample-data/                  # Synthetic CSV datasets for immediate testing
├── src/
│   ├── components/
│   │   ├── ui/                   # Reusable Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader, SegmentedTabs
│   │   ├── wizard/               # Modular WizardStepper, SourceDropzoneCard, wizardHelpers
│   │   ├── ErrorBoundary.tsx     # Graceful runtime recovery UI
│   │   ├── Footer.tsx            # License, version, and About trigger
│   │   ├── PreviousAuditsDrawer.tsx
│   │   ├── RerunToleranceModal.tsx
│   │   ├── StatusPill.tsx        # Semantic status/category/severity badges
│   │   ├── Toast.tsx             # Non-blocking action notifications
│   │   └── TopNav.tsx            # Responsive top & mobile bottom navigation
│   ├── lib/
│   │   ├── batchHistory.ts       # Multi-run sorting, comparisons, tolerance re-runs, resolution metrics
│   │   ├── fileParsers.ts        # Multi-format browser ingestion (CSV/TSV/XLSX/DOCX/PDF/TXT/RTF/Images)
│   │   ├── formatters.ts         # Currency, date, key-masking, redaction, formula-safe CSV export
│   │   ├── geminiClient.ts       # Optional BYOK Gemini REST adapter
│   │   ├── reconciliation.ts     # Delimiter-aware parser, mapper, currency-scoped 3-way match engine
│   │   ├── sampleData.ts         # Opt-in Q4 2026 synthetic batches & logs
│   │   └── storage.ts            # Browser sessionStorage/localStorage persistence & migrations
│   ├── views/
│   │   ├── AuditLogsView.tsx
│   │   ├── AuditRunsHistoryView.tsx
│   │   ├── ExceptionsQueueView.tsx
│   │   ├── NewAuditWizardView.tsx
│   │   ├── ReconciliationDashboardView.tsx
│   │   └── WorkspaceSettingsView.tsx
│   ├── App.tsx                   # Client-side state, hash routing, actions
│   ├── index.css                 # Tailwind v4 design tokens & print styles
│   ├── main.tsx                  # App entrypoint wrapped in ErrorBoundary
│   └── types.ts                  # Shared TypeScript domain interfaces
├── tests/                        # Node test runner unit test suites
├── biome.json                    # Biome lint & formatting config
├── playwright.config.ts          # Desktop/mobile E2E test scaffolding
├── vitest.config.ts              # 100% coverage threshold scaffolding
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
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit` with max strictness enabled) |
| `npm run lint` | Alias for `tsc --noEmit` |
| `npm test` | Run unit tests via Node test runner and `tsx` |
| `npm run check` | Run lint, unit tests, and production build together |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally on port `4173` |
| `npm run clean` | Remove the `dist/` build directory |

---

## Roadmap

- [x] Enable full maximum TypeScript strictness flags in `tsconfig.json` (0 errors)
- [x] Implement dedicated `payout_batch` aggregation matching branch with missing-`batchId` fallback
- [x] Upgrade DOCX multi-table merging and PDF per-page header/footer deduplication
- [x] Extract `WizardStepper`, `SourceDropzoneCard`, and `wizardHelpers` from `NewAuditWizardView.tsx`
- [x] Add open-source governance files (`CODE_OF_CONDUCT.md`, issue/PR templates, Dependabot, `docs/ARCHITECTURE.md`)
- [x] Scaffold `biome.json`, `vitest.config.ts`, and `playwright.config.ts`
- [ ] Install Biome / Vitest / Playwright packages and expand automated unit, component, and E2E coverage to 100%
- [ ] Capture desktop/mobile screenshots and 30s Demo Mode walkthrough GIF under `docs/images/`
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
