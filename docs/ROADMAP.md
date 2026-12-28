[← README](../README.md) · [Architecture](ARCHITECTURE.md) · [Matching Engine](MATCHING_ENGINE.md) · [Security](SECURITY.md) · [Testing](TESTING.md) · **Roadmap**

---

# Roadmap & Pending Items

Completed milestones are recorded in [`CHANGELOG.md`](../CHANGELOG.md). This page tracks only **still-pending** engineering, release, and product items.

---

## Pre-Release & Quality (Pending)

- [ ] **Resolve 11 pre-existing `npm run lint:biome` errors** across `TopNav.tsx`, `Modal.tsx`, `fileParsers.ts`, `reconciliation.ts`, and `ExceptionsQueueView.tsx`, then promote Biome linting into `.github/workflows/ci.yml`. *(Optional polish: address 17 warnings and 10 infos.)*
- [ ] **Run Playwright E2E smoke suite (`npm run test:e2e`)** after installing Chromium (`npx playwright install chromium`) and wire it as an optional/dedicated CI job.
- [ ] **Expand Vitest coverage to 100% repo-wide** from the current scoped baseline (`94.84%` lines on `storage.ts`, `formatters.ts`, and 4 wizard components) to include `geminiClient.ts`, `reconciliation.ts`, `batchHistory.ts`, `fileParsers.ts`, `sampleData.ts`, and all 6 route views—and wire an external coverage badge service (e.g., Codecov or Coveralls).
- [ ] **Capture synthetic Demo Mode media into `docs/images/`** *(no real statements, PII, or API keys)*:
  - `docs/images/desktop-dashboard.png` (`1280×800`)
  - `docs/images/desktop-wizard.png` (`1280×800`)
  - `docs/images/desktop-results.png` (`1280×800`)
  - `docs/images/mobile-results.png` (`390×844` — bottom-nav clearance)
  - `docs/images/demo-walkthrough.gif` (~30s flow: Empty State → Load Sample Demo → Run 3-Way Audit → Multi-Currency Results → Resolve Exception)
- [ ] **Run final pre-publish git-history secret & PII scan** before flipping the repository public (command in [Security](SECURITY.md#pre-publish-git-history-secret-scan)).
- [ ] **Track upstream `exceljs@4.4.0` transitive advisories** (`unzipper@0.10.14` high, `uuid@8.3.2` moderate) and upgrade once upstream releases patched versions.

---

## Domain & UX Enhancements

- [ ] **Configurable per-channel contracted fee rates** in Workspace Settings (replacing hardcoded defaults in `src/lib/reconciliation.ts`).
- [ ] **Multi-currency FX conversion rules** inside the deterministic matching engine.
- [ ] **Optional raw source retention (or IndexedDB)** so `rerunBatchWithTolerances()` can re-evaluate tightened tolerances against the full original dataset instead of surviving exceptions only.
- [ ] **Currency-safe sorting & weighted match rate** (`sum(matched) / sum(ledgerRows)`) in `AuditRunsHistoryView.tsx`.
- [ ] **Cap or paginate `AuditLogEvent[]`** in `src/lib/storage.ts` (e.g., max 500 entries with FIFO archival notice) to prevent hitting `localStorage` quota over long-term use.
- [ ] **Remove hardcoded fallback dates** in `normalizeDate()` / empty `latestIso` handling in favor of explicit missing-date markers or current UTC dates.
- [ ] **UX & a11y polish**:
  - Clarify inline `Clear` button in `WorkspaceSettingsView.tsx` so discarding an unsaved key draft doesn't trigger the full saved-key confirmation modal.
  - Audit `SegmentedTabs.tsx` mobile grid columns and complete a full WCAG AA contrast/keyboard pass across all 6 views.
  - Add optional standalone sample CSV template download buttons in the wizard and deduplicate the shared CSV download helper.

---

← Previous: [Testing](TESTING.md) · [Back to README](../README.md) · Next: [README →](../README.md)
