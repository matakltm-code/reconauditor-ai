# Changelog

All notable changes to **ReconAuditor AI** are documented in this file.

## [Unreleased]

### Added
- Empty-first launch with opt-in Sample Demo Data loader and `Delete All Local Data` reset action in Settings.
- Branded 1200×630 social share preview (`public/og-preview.png`) wired into OpenGraph and Twitter meta tags.
- Multi-format browser ingestion (`CSV`, `TSV`, `XLSX` via ExcelJS with 50,000-row / 100-column guardrails, `DOCX` tables, text-layer `PDF`, `TXT`, `RTF`, and optional BYOK Gemini OCR for scanned PDFs/images).
- Isolated multi-audit history with prior-run comparisons, duplicate/re-run tolerance modal (with tightening warning and batch ID validation), and Initial vs. Effective match rate tracking.
- Dedicated `Pending Bank` and `Flagged` tabs in the Exceptions Queue, plus keyboard row activation and modal focus trapping/restoration.
- Dedicated `payout_batch` aggregation matching branch with missing-`batchId` fallback (`src/lib/reconciliation.ts`), DOCX multi-table merging (`extractRowsFromHtmlTables`), and PDF per-page header/footer deduplication (`mergePdfPageLines`).
- Decomposed `NewAuditWizardView.tsx` into 6 focused modules under `src/components/wizard/` (`WizardStepper`, `SourceDropzoneCard`, `SchemaMappingTable`, `MatchRulesForm`, `TextPreviewModal`, `wizardHelpers`).
- Installed and wired Biome `2.6.12` (`biome.json`), Vitest `5.1.2` + `@vitest/coverage-v8` (`vitest.config.ts` with `90/90/80/80` thresholds, `15/15` unit & component tests), and Playwright `1.66.1` smoke spec (`tests/e2e/smoke.spec.ts`).
- Refactored documentation into an interconnected wiki under `docs/` (`ARCHITECTURE.md`, `MATCHING_ENGINE.md`, `SECURITY.md`, `TESTING.md`, `ROADMAP.md`) with a streamlined `README.md` landing page.

### Changed
- Enabled all 14 maximum TypeScript strictness flags in `tsconfig.json` (resolved 232+ diagnostics to `0` errors).
- Lazy-loaded all 6 route views via `React.lazy()` + `<Suspense>` in `src/App.tsx` (reducing `NODE_ENV=production` entry chunk from `777.32 kB` to `319.22 kB` / `95.27 kB` gzip).
- Default browser storage mode is `localStorage` (with `sessionStorage` opt-in); unsaved API key drafts follow the active storage mode and clear from both storages on save/clear.
- Migrated `.xlsx` parsing from `xlsx@0.18.5` to `exceljs@4.4.0`, added clear guidance for legacy binary `.xls` files, and documented remaining transitive advisories in `SECURITY.md` and `docs/SECURITY.md`.
- Updated `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, governance templates (`.github/ISSUE_TEMPLATE/`, `PULL_REQUEST_TEMPLATE.md`, `dependabot.yml`, `CODE_OF_CONDUCT.md`), and CI workflow (`.github/workflows/ci.yml` running typecheck, `node:test`, Vitest coverage, and build).
- Removed duplicate Dashboard header CTA, fixed `Reset filters` to reset sort order, disabled redundant/empty action buttons, debounced exception note persistence, capped fee variance threshold at 25%, and made currency symbols dynamic across queue filters.

### Removed
- Removed unused packages (`express`, `@types/express`, `dotenv`, `autoprefixer`, and `xlsx`).
- Removed personal phone number from docs and the About modal, and removed raw development screenshots from `public/assets/aistudio/`.
- Replaced `docs/improvements.md` with the focused wiki under `docs/` (`docs/ROADMAP.md` holds all remaining pending items).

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
