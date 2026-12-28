# Changelog

All notable changes to **ReconAuditor AI** are documented in this file.

## [Unreleased]

### Added
- Empty-first launch with opt-in Sample Demo Data loader and `Delete All Local Data` reset action in Settings.
- Branded 1200×630 social share preview (`public/og-preview.png`) wired into OpenGraph and Twitter meta tags.
- Multi-format browser ingestion (`CSV`, `TSV`, `XLSX` via ExcelJS with 50,000-row / 100-column guardrails, `DOCX` tables, text-layer `PDF`, `TXT`, `RTF`, and optional BYOK Gemini OCR for scanned PDFs/images).
- Isolated multi-audit history with prior-run comparisons, duplicate/re-run tolerance modal (with tightening warning and batch ID validation), and Initial vs. Effective match rate tracking.
- Dedicated `Pending Bank` and `Flagged` tabs in the Exceptions Queue, plus keyboard row activation and modal focus trapping/restoration.

### Changed
- Default browser storage mode is `localStorage` (with `sessionStorage` opt-in); unsaved API key drafts follow the active storage mode and clear from both storages on save/clear.
- Migrated `.xlsx` parsing from `xlsx@0.18.5` to `exceljs` and added clear guidance for legacy binary `.xls` files.
- Updated `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, and CI workflow (`bun.lock` / `package-lock.json` support).
- Removed duplicate Dashboard header CTA, fixed `Reset filters` to reset sort order, disabled redundant/empty action buttons, debounced exception note persistence, capped fee variance threshold at 25%, and made currency symbols dynamic across queue filters.

### Removed
- Removed unused packages (`express`, `@types/express`, `dotenv`, `autoprefixer`, and `xlsx`).
- Removed personal phone number from docs and the About modal, and removed raw development screenshots from `public/assets/aistudio/`.

## [1.0.0] - 2026-12-25

### Added
- Complete 6-view client-side reconciliation workspace:
  - Audit Runs & Reconciliation History (`Dashboard`)
  - New 3-Way Audit & Column Mapping Wizard (`Reconcile`)
  - Reconciliation Dashboard & Audit Results (`Results`)
  - Exceptions & Resolution Queue (`Exceptions`)
  - Audit Logs & Activity Trail (`Audit Logs`)
  - Browser API Key & Workspace Settings (`Settings`)
- Deterministic RFC-4180 CSV parser, heuristic column mapper, and 3-way matching engine (`src/lib/reconciliation.ts`).
- Optional client-side BYOK Gemini adapter (`src/lib/geminiClient.ts`) with safe JSON extraction, retry handling, timeouts, and transparent heuristic fallback.
- Pre-loaded Q4 2026 synthetic settlement batches across Stripe, Chapa, Telebirr, CBEBirr, Chase, Commercial Bank, and Mercury.
- Multi-currency display formatting (`USD`, `ETB`, `EUR`), formula-safe CSV exports, and print-ready PDF audit report styles.
- React `ErrorBoundary` with safe recovery and MIT-licensed open-source documentation.
