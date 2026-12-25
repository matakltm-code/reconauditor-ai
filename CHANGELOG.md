# Changelog

All notable changes to **ReconAuditor AI** are documented in this file.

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
- Downloadable synthetic CSV templates in `sample-data/` and directly inside the upload wizard.
- Multi-currency display formatting (`USD`, `ETB`, `EUR`), CSV exports, and print-ready PDF audit report styles.
- React `ErrorBoundary` with safe recovery and MIT-licensed open-source documentation.
