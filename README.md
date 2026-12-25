# ReconAuditor AI

[![License: MIT](https://img.shields.io/badge/License-MIT-1E40AF.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-0F766E.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-1D4ED8.svg)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-047857.svg)](https://tailwindcss.com/)
[![Client-Side Only](https://img.shields.io/badge/Architecture-Browser--Only-475569.svg)](#privacy--byok-security-model)

**ReconAuditor AI** is an open-source, browser-only 3-way payment reconciliation workbench built for finance controllers, treasury analysts, and payment engineers.

It reconciles transactions across three settlement sources — **Internal Ledger**, **Payment Processor** (Stripe, Chapa, Telebirr, CBEBirr), and **Batched Bank Statements** (Chase, Commercial Bank of Ethiopia, Mercury, etc.) — completely inside the browser, with optional Bring-Your-Own-Key (BYOK) Gemini schema normalization and anomaly explanations.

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
- **Instant evaluation** — ships with realistic Q4 2026 synthetic demo batches and downloadable CSV templates.
- **Deterministic core logic** — financial matching math is 100% deterministic TypeScript, never delegated to an LLM.
- **Optional AI assistance** — connect your own Gemini API key directly in the browser for schema normalization and root-cause summaries.

---

## Features

| View | Route | Capabilities |
| :--- | :--- | :--- |
| **Dashboard / Audit Runs** | `#/` | KPI rollup strip, search, status tabs (`All`, `Completed`, `Review Required`, `In Progress`), sort controls, and batch summary cards |
| **New 3-Way Audit Wizard** | `#/reconcile` | 3-step guided workflow, RFC-4180 CSV drag-and-drop parsing, sample CSV loader & template downloads, schema mapping table with confidence badges and manual overrides, tolerance controls |
| **Reconciliation Results** | `#/results` | Batch switcher, 4 settlement KPIs, 3-source row status strip, active rule pill, filterable exceptions table, SVG settlement health donut chart, AI insights card, CSV & print-ready PDF export |
| **Exceptions & Resolution Queue** | `#/exceptions` | Category tabs, searchable selectable queue, side-by-side 3-way leg inspector (Ledger vs Processor vs Bank), editable resolution notes, actions (`Flag for Finance`, `Write Off Fee`, `Mark Matched`), CSV export |
| **Audit Logs & Activity Trail** | `#/logs` | Chronological UTC event log filtered by severity (`All`, `Info`, `Warning`, `BYOK Key Events`), masked API key auditing, persisted in browser storage, CSV export |
| **Workspace Settings (BYOK)** | `#/settings` | Demo Mode toggle, masked Gemini API key input with Show/Hide, live `Test Connection`, `sessionStorage` vs `localStorage` selector, default tolerances, currency format (`USD`, `ETB`, `EUR`), one-click dataset reset |

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          User's Web Browser                             │
│                                                                         │
│  ┌──────────────┐   ┌───────────────────────┐   ┌────────────────────┐  │
│  │  CSV Files   │──▶│  reconciliation.ts    │──▶│  6 Workspace Views │  │
│  │  (or Sample) │   │  • RFC-4180 parser    │   │  • Dashboard       │  │
│  └──────────────┘   │  • Heuristic mapper   │   │  • 3-Way Wizard    │  │
│                     │  • 3-way matcher      │   │  • Results & Chart │  │
│                     └───────────┬───────────┘   │  • Exceptions      │  │
│                                 │               │  • Audit Logs      │  │
│                                 ▼               │  • Settings (BYOK) │  │
│                     ┌───────────────────────┐   └─────────┬──────────┘  │
│                     │  Web Storage API      │             │             │
│                     │  • sessionStorage /   │             ▼ (optional)  │
│                     │    localStorage       │   ┌────────────────────┐  │
│                     │  • Masked audit logs  │   │  geminiClient.ts   │  │
│                     └───────────────────────┘   │  Direct REST call  │  │
│                                                 │  (x-goog-api-key)  │  │
└─────────────────────────────────────────────────┴─────────┼──────────┴──┘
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

Open `http://localhost:3000` in your browser. ReconAuditor AI launches directly into **Sample Demo Mode** with no configuration required.

### Build for Production

```bash
npm run typecheck
npm run build
npm run preview
```

The static production bundle is output to `dist/` and can be hosted on any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, or Nginx).

---

## CSV Schema & Sample Data

Sample synthetic CSV files are included in [`sample-data/`](./sample-data/) and can also be loaded or downloaded directly inside the **Reconcile** wizard:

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
- **No custom backend.** Uploaded CSV files are parsed strictly in browser memory.
- **Client-side API key storage.** When BYOK mode is enabled, the Gemini API key is stored in either `sessionStorage` (default, cleared when closing the tab) or `localStorage`, and passed directly via the `x-goog-api-key` header.
- **Key masking in logs.** Audit logs never store raw keys — only masked previews such as `AIza••••••••9X4k`.
- **Safe fallbacks.** Live Gemini calls use request timeouts, retry handling for transient `429`/`5xx` responses, and fenced JSON extraction, falling back transparently to deterministic heuristics when unavailable.

Read [`SECURITY.md`](./SECURITY.md) for vulnerability reporting instructions.

---

## Project Structure

```text
.
├── .github/workflows/ci.yml      # Typecheck and production build workflow
├── sample-data/                  # Synthetic CSV datasets for immediate testing
├── src/
│   ├── components/
│   │   ├── ErrorBoundary.tsx     # Graceful runtime recovery UI
│   │   ├── Footer.tsx            # License, links, and maintainer details
│   │   ├── StatusPill.tsx        # Semantic status/category/severity badges
│   │   ├── Toast.tsx             # Non-blocking action notifications
│   │   └── TopNav.tsx            # Responsive top navigation and BYOK pill
│   ├── lib/
│   │   ├── formatters.ts         # Currency, date, key-masking, CSV export
│   │   ├── geminiClient.ts       # Optional BYOK Gemini REST adapter
│   │   ├── reconciliation.ts     # CSV parser, mapper, 3-way match engine
│   │   ├── sampleData.ts         # Pre-loaded Q4 2026 synthetic batches & logs
│   │   └── storage.ts            # Browser sessionStorage/localStorage helpers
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
├── CHANGELOG.md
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
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm run lint` | Alias for `tsc --noEmit` |
| `npm test` | Run unit tests via Node test runner and `tsx` |
| `npm run check` | Run lint, unit tests, and production build together |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally on port `4173` |
| `npm run clean` | Remove the `dist/` build directory |

---

## Roadmap

- [ ] Configurable per-channel contracted fee rate editor in Workspace Settings
- [ ] Multi-currency FX conversion rules inside the matching engine
- [ ] Unit tests with Vitest covering CSV parsing and edge-case 3-way matches
- [ ] Optional Web Worker offloading for 100k+ row CSV imports
- [ ] Import/export of saved reconciliation rule presets as JSON

---

## Contributing

Contributions, bug reports, and feature ideas are welcome. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) to get started.

---

## License

This project is licensed under the **MIT License**. See [`LICENSE`](./LICENSE) for full details.

---

## Maintainer & Contact

**Micheal Ataklt**  
- Email: [matakltm.code@gmail.com](mailto:matakltm.code@gmail.com)  
- Phone: [0913833334](tel:0913833334)

If ReconAuditor AI helps your team or sparks ideas for your own reconciliation workflows, feel free to star the repo, open an issue, or reach out directly.
