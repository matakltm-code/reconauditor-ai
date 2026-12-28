[← README](../README.md) · [Architecture](ARCHITECTURE.md) · [Matching Engine](MATCHING_ENGINE.md) · [Security](SECURITY.md) · [Testing](TESTING.md) · **Roadmap**

---

# Roadmap & Launch Checklist

Completed milestones are recorded in [`CHANGELOG.md`](../CHANGELOG.md). Items below are split strictly between **Pre-Release & Launch** essentials and **Future / Out of Scope for Launch**.

---

## Pre-Release & Launch Checklist

- [x] **Biome lint CI gate (`npm run lint:biome`)** — resolved all 11 pre-existing errors (`0` errors across 38 files; 17 non-blocking warnings, 10 infos) and wired into `.github/workflows/ci.yml`.
- [ ] **Run Playwright E2E smoke suite (`npm run test:e2e`)** after installing Chromium (`npx playwright install chromium`) on desktop (`1280×800`) and mobile (`390×844`).
- [ ] **Run final pre-publish git-history secret & PII scan** before flipping the repository public (command in [Security](SECURITY.md#pre-publish-git-history-secret-scan)).
- [ ] **Optional Demo Mode captures into `docs/images/`** *(synthetic data only — no real statements, PII, or API keys)*: desktop dashboard, wizard, results, mobile results (`390×844`), and a 30s walkthrough GIF.
- [ ] **Track upstream `exceljs@4.4.0` transitive advisories** (`unzipper@0.10.14` high, `uuid@8.3.2` moderate) via `.github/dependabot.yml` and upgrade once patched releases ship.

---

## Future / Out of Scope for Launch

These enhancements are intentionally deferred past the v1.0 public launch:

- [ ] **Multi-currency FX conversion rules** inside the deterministic matching engine.
- [ ] **Configurable per-channel contracted fee-rate editor** in Workspace Settings.
- [ ] **Optional raw source retention (or IndexedDB)** so `rerunBatchWithTolerances()` can re-evaluate tightened tolerances against original raw rows instead of surviving exceptions only.
- [ ] **FIFO archival / cap for `AuditLogEvent[]`** in `src/lib/storage.ts` (e.g., max 500 entries) to prevent hitting `localStorage` quota over long-term use.
- [ ] **Expand Vitest coverage to 100% repo-wide** beyond the current scoped baseline (`94.84%` lines) across remaining `src/lib/*` modules and route views, plus wire an external coverage badge service (e.g., Codecov or Coveralls).
- [ ] **Additional UX & code-health polish**:
  - Clean up the 17 non-blocking Biome warnings and 10 infos.
  - Currency-safe sorting & weighted match rate in `AuditRunsHistoryView.tsx`.
  - Remove hardcoded fallback dates in `normalizeDate()` / empty `latestIso` handling.
  - Clarify inline `Clear` draft-vs-saved confirmation in `WorkspaceSettingsView.tsx`.
  - Complete a full WCAG AA contrast/keyboard audit across `SegmentedTabs.tsx` and all 6 views.
  - Add optional standalone sample CSV template download buttons in the wizard and deduplicate the CSV download helper.

---

← Previous: [Testing](TESTING.md) · [Back to README](../README.md) · Next: [README →](../README.md)
