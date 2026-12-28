[← README](../README.md) · **Architecture** · [Matching Engine](MATCHING_ENGINE.md) · [Security](SECURITY.md) · [Testing](TESTING.md) · [Roadmap](ROADMAP.md)

---

# Architecture

ReconAuditor AI is a **client-side, privacy-first multi-channel payment reconciliation web application** built with React 19, TypeScript 7, Vite 8, and Tailwind CSS v4.

## Core Architectural Principles

1. **Zero Backend Financial Storage**: All uploaded statements, normalized rows, audit runs, manual resolutions, and tolerance settings stay inside the user's browser (`localStorage` / `sessionStorage`). No file bytes are uploaded to any application server.
2. **Deterministic Math, Optional AI Narrative**: The 3-way reconciliation engine (`src/lib/reconciliation.ts`) executes pure, repeatable TypeScript matching logic. Gemini is strictly optional (BYOK) and only assists with sanitized schema mapping suggestions, autofill hints, and audit note narratives.
3. **Currency Isolation**: KPIs, variances, fee totals, match rates, and prior-run deltas are strictly scoped by ISO currency code (`USD`, `ETB`, `EUR`)—mixed currencies are never summed under one symbol.
4. **Empty-First Launch & Opt-In Demo Mode**: First-time visitors see a clean empty workspace with `0` stored audits. Demo Mode loads explicitly synthetic Q4 2026 datasets for reviewers without a Gemini key.
5. **Visual System Consistency**: Preserves workspace tokens `#1E40AF` (primary), `#F8FAFC` (background), `#FFFFFF` (surface), `#E2E8F0` (border), fonts `Jost`, `Instrument Sans`, and `Source Code Pro`, plus `tabular-nums` alignment for all monetary values and timestamps.

---

## High-Level Data Flow

```text
CSV / XLSX / DOCX / PDF (Browser File API)
        │
        ▼
src/lib/fileParsers.ts (dynamic imports, lazy-loaded per format)
  - exceljs (XLSX, capped at 50,000 rows × 100 cols)
  - mammoth (DOCX multi-table HTML extraction)
  - pdfjs-dist (PDF per-page text layer & header/footer deduplication)
  - CSV / TSV delimiter detection & RFC-4180-style quoting
        │
        ▼
src/views/NewAuditWizardView.tsx (+ 6 modules in src/components/wizard/)
  - Step 1: Upload & Source Inspection (SourceDropzoneCard)
  - Step 2: Canonical Column Mapping (SchemaMappingTable)
  - Step 3: Tolerance Rules, Batch Strategy & Run Audit (MatchRulesForm)
        │
        ▼
src/lib/reconciliation.ts (Deterministic 3-Way Engine)
  - Strategies: exact_id | normalized_ref_amount | payout_batch
  - Bank narration token matching (TXN-*, ETH-*, CHP-*, etc.)
  - Duplicate suffix & shared-reference detection (-DUP, -RETRY, -REV*)
  - Fee variance, partial refund, amount tolerance & date-window checks
  - Separate tracking of ledgerExceptionsCount vs. standaloneAnomaliesCount
  - Per-currency KPI & variance breakdown
        │
        ▼
src/lib/batchHistory.ts + src/lib/storage.ts
  - Isolated timestamped AuditBatch snapshots in localStorage
  - Manual resolution recomputation (Initial vs. Effective match rate)
  - Tolerance re-runs without mutating historical snapshots
  - Optional BYOK Gemini REST calls (src/lib/geminiClient.ts) with redaction
```

---

## Route Splitting & Wizard Decomposition

- **All 6 route views are lazy-loaded** via `React.lazy()` + `<Suspense>` in `src/App.tsx`:
  - `AuditRunsHistoryView.tsx` (`#/`)
  - `NewAuditWizardView.tsx` (`#/reconcile`)
  - `ReconciliationDashboardView.tsx` (`#/results`)
  - `ExceptionsQueueView.tsx` (`#/exceptions`)
  - `AuditLogsView.tsx` (`#/logs`)
  - `WorkspaceSettingsView.tsx` (`#/settings`)
- Under `NODE_ENV=production vite build`, the entry chunk dropped from **777.32 kB → 319.22 kB** (`95.27 kB` gzip). The only outputs above 500 kB are dynamically imported file parsers loaded solely on upload (`exceljs.min` `925.81 kB`, `pdf.worker.min` `1,271.91 kB`).
- **`src/components/wizard/`** decomposes the 3-step wizard into 6 focused modules:
  - `WizardStepper.tsx` — sequential step progress & locking checklist
  - `SourceDropzoneCard.tsx` — drag-and-drop upload, sheet switcher, sample loader, inline status
  - `SchemaMappingTable.tsx` — mobile collapsible groups & desktop canonical override table
  - `MatchRulesForm.tsx` — Batch ID/Title/Notes autofill + Undo, rule tolerances, and Run CTA
  - `TextPreviewModal.tsx` — read-only extracted snippet preview for fallback documents
  - `wizardHelpers.tsx` — shared constants, slot feedback state, and sample dataset builders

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
│   ├── ARCHITECTURE.md           # This page
│   ├── MATCHING_ENGINE.md        # 3-way matching rules, fee rates, CSV schemas
│   ├── SECURITY.md               # BYOK model, export safety, exceljs note, secret scan
│   ├── TESTING.md                # Test suites, coverage baseline, Biome, CI breakdown
│   └── ROADMAP.md                # Active pending items & future enhancements
├── public/og-preview.png         # 1200×630 OpenGraph / LinkedIn preview card
├── sample-data/                  # Synthetic CSV datasets for immediate testing
├── src/
│   ├── components/
│   │   ├── ui/                   # Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader, SegmentedTabs
│   │   ├── wizard/               # 6 modular wizard components & helpers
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
│   │   └── storage.ts            # Browser localStorage/sessionStorage persistence & migrations
│   ├── views/                    # 6 lazy-loaded route views
│   ├── App.tsx                   # Client-side state, hash routing, React.lazy + Suspense
│   ├── index.css                 # Tailwind v4 design tokens & print styles
│   ├── main.tsx                  # Entrypoint wrapped in ErrorBoundary
│   └── types.ts                  # Shared TypeScript domain interfaces
├── tests/
│   ├── *.test.ts                 # node:test suites
│   ├── unit/*.spec.ts            # Vitest unit specs
│   ├── components/wizard.spec.tsx# Vitest + React Testing Library wizard tests
│   └── e2e/smoke.spec.ts         # Playwright E2E smoke spec (1280×800 & 390×844)
├── biome.json                    # Biome 2.6.12 lint & format config
├── playwright.config.ts          # Desktop & mobile E2E config
├── vitest.config.ts              # Vitest + v8 coverage config (90/90/80/80 baseline)
├── CHANGELOG.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
└── SECURITY.md
```

---

## Security & Privacy Summary

- **API Keys**: Stored client-side in `localStorage` (default) or opt-in `sessionStorage` (`src/lib/storage.ts`). Never embedded in code, URL query parameters, or error logs.
- **Legacy Excel Files (`.xls`)**: Rejected with a `needs_review` warning rather than shipping vulnerable legacy parsers.
- **AI Payloads**: Autofill and audit note requests send sanitized header metadata and aggregate evidence—never raw keys or full unredacted statements.
- Full details and the `exceljs@4.4.0` advisory note live in [Security](SECURITY.md).

---

## Extending the App

- **New matching rule**: Add the field to `MatchRules` in `src/types.ts`, implement deterministic evaluation in `src/lib/reconciliation.ts`, and add synthetic unit tests in `tests/reconciliation.test.ts`.
- **New parser format**: Add a dynamically imported handler in `src/lib/fileParsers.ts` with explicit row/column caps and add test coverage in `tests/fileParsers.test.ts`.
- **Strict TypeScript check**: Run `npm run typecheck` (all 14 strict flags enabled in `tsconfig.json`).

---

← Previous: [README](../README.md) · [Back to README](../README.md) · Next: [Matching Engine →](MATCHING_ENGINE.md)
