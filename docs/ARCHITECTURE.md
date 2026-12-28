# ReconAuditor AI — Architecture

ReconAuditor AI is a **client-side, privacy-first multi-channel payment & settlement reconciliation web application** built with React 19, TypeScript, Vite, and Tailwind CSS.

## Core Architectural Principles

1. **Zero Backend Financial Storage**: All uploaded statements, normalized rows, audit runs, manual resolutions, and tolerance settings stay inside the user's browser (`localStorage` / `sessionStorage`). No file bytes are uploaded to any application server.
2. **Deterministic Math, Optional AI Narrative**: The 3-way reconciliation engine (`src/lib/reconciliation.ts`) executes pure, repeatable TypeScript matching logic. Gemini is strictly optional (BYOK) and only assists with sanitized schema mapping suggestions, autofill hints, and audit note narratives.
3. **Currency Isolation**: KPIs, variances, fee totals, match rates, and prior-run deltas are strictly scoped by ISO currency code (e.g., `USD`, `ETB`, `EUR`)—mixed currencies are never summed under one symbol.
4. **Empty-First Launch & Opt-In Demo Mode**: First-time visitors see a clean empty workspace with zero fabricated metrics. Demo Mode loads explicitly synthetic datasets for reviewers without a Gemini key.

---

## High-Level Data Flow

```text
CSV / XLSX / DOCX / PDF (Browser File API)
        │
        ▼
src/lib/fileParsers.ts
  - Dynamic import of exceljs (XLSX, bounded to 50k rows x 100 cols)
  - Dynamic import of mammoth (DOCX multi-table HTML extraction)
  - Dynamic import of pdfjs-dist (PDF per-page text layer & header dedup)
  - CSV delimiter detection & RFC-4180-style quoting
        │
        ▼
src/views/NewAuditWizardView.tsx (+ src/components/wizard/*)
  - Step 1: Upload & Source Inspection
  - Step 2: Canonical Column Mapping (manual or optional sanitized AI autofill)
  - Step 3: Tolerance Rules, Batch Strategy & Run Audit
        │
        ▼
src/lib/reconciliation.ts (Deterministic 3-Way Engine)
  - Primary key strategies: transaction_id | reference_id | payout_batch
  - Bank narration token matching (TXN-*, ETH-*, CHP-*, etc.)
  - Duplicate suffix & shared-reference detection (-DUP, RETRY, REV)
  - Fee variance, partial refund, amount tolerance & date-window checks
  - Separate tracking of ledgerExceptionsCount vs. standaloneAnomaliesCount
  - Per-currency KPI & variance breakdown
        │
        ▼
src/lib/batchHistory.ts + src/lib/storage.ts
  - Isolated timestamped AuditBatch snapshots in localStorage
  - Manual resolution recomputation (Initial vs. Effective match rate)
  - Tolerance re-runs without mutating unrelated historical snapshots
  - Optional BYOK Gemini REST calls (src/lib/geminiClient.ts) with redaction
```

---

## Module Map

| Layer | Files | Responsibility |
| --- | --- | --- |
| Entry & State Orchestration | `src/App.tsx`, `src/main.tsx`, `src/types.ts` | Routing across views, audit run lifecycle, manual resolution KPI sync, toast notifications, global error boundary |
| Deterministic Engine | `src/lib/reconciliation.ts` | Normalization, 3-way matching, `payout_batch` aggregation with fallback, exception classification, currency breakdowns |
| Document Parsing | `src/lib/fileParsers.ts` | CSV, XLSX (`exceljs`), DOCX (`mammoth` multi-table merging), PDF (`pdfjs-dist` per-page header deduplication) |
| Persistence & History | `src/lib/storage.ts`, `src/lib/batchHistory.ts` | Storage keys, safe JSON read/write, run isolation, switching, duplicating, deletion, CSV export escaping |
| Optional AI Client | `src/lib/geminiClient.ts` | Client-side BYOK REST calls to Gemini, timeout/abort handling, payload redaction, key masking in errors |
| Formatting | `src/lib/formatters.ts` | Currency-scoped formatting, percentage & variance display, CSV formula neutralization |
| Wizard UI | `src/views/NewAuditWizardView.tsx`, `src/components/wizard/*` | Modular 3-step ingestion, mapping, and tolerance configuration flow |
| Analytical Views | `ReconciliationDashboardView.tsx`, `ExceptionsQueueView.tsx`, `AuditRunsHistoryView.tsx`, `AuditLogsView.tsx`, `WorkspaceSettingsView.tsx` | Dashboard KPIs, exception triage & debounced notes, run comparison, immutable audit trail, BYOK key/data settings |
| Shared Primitives | `src/components/ErrorBoundary.tsx`, `Modal.tsx`, `ConfirmDialog.tsx`, `RerunToleranceModal.tsx`, `Toast.tsx`, etc. | Accessible focus-trapped modals, error fallback, confirmation flows, tolerance re-run validation |

---

## Security & Privacy Boundary

- **API Keys**: Stored client-side in `sessionStorage` (default) or opt-in `localStorage`. Never embedded in the repository, URL query parameters, or error messages.
- **Legacy Excel Files (`.xls`)**: Intentionally rejected with a `needs_review` warning rather than pulling in unmaintained parsers with known advisories.
- **Transitive Dependency Note**: `exceljs@4.4.0` pulls in `unzipper` (Node extraction code path) and `uuid@8.3.2`. In the browser, `exceljs` only parses `ArrayBuffer` payloads via `workbook.xlsx.load(buffer)` and never invokes Node filesystem extraction.
- **AI Payloads**: Autofill and audit note requests send only sanitized header metadata, sample schema shapes, and aggregate evidence—never raw API keys or unredacted full statements.
- **Formula Injection Defense**: CSV exports neutralize leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## Extending the App

- **New matching rule**: Add the rule flag to `ToleranceRules` in `src/types.ts`, implement deterministic evaluation inside `src/lib/reconciliation.ts`, and add synthetic unit tests in `tests/reconciliation.test.ts`.
- **New parser format**: Add a dynamically imported handler in `src/lib/fileParsers.ts` returning `TabularResult` with explicit row/column caps and test coverage in `tests/fileParsers.test.ts`.
- **Strict TypeScript checks**: Run `npm run typecheck` (or full strict flags configured in `tsconfig.json`).
