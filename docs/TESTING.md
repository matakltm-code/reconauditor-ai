[← README](../README.md) · [Architecture](ARCHITECTURE.md) · [Matching Engine](MATCHING_ENGINE.md) · [Security](SECURITY.md) · **Testing** · [Roadmap](ROADMAP.md)

---

# Testing, Linting & CI

ReconAuditor AI combines strict TypeScript compilation, `node:test` engine suites, Vitest + React Testing Library component specs with v8 coverage thresholds, Biome linting, and a Playwright E2E smoke spec.

---

## Verified Baseline Summary

| Suite / Check | Status | Details |
| :--- | :--- | :--- |
| **TypeScript (`tsc --noEmit`)** | Passing (CI) | **0 errors** across all 14 maximum strictness flags in `tsconfig.json` |
| **Engine unit tests (`node:test`)** | Passing (CI) | **38/38 passed** across 16 suites (`tests/*.test.ts`) |
| **Vitest + v8 coverage** | Passing (CI) | **45/45 passed** across 8 files (`tests/unit/*.spec.ts`, `tests/components/*.spec.tsx`) |
| **Production build (`vite build`)** | Passing (CI) | `index-*.js` **319.44 kB** (`95.34 kB` gzip) under `NODE_ENV=production` |
| **Biome lint (`npm run lint:biome`)** | Passing (CI) | **0 errors** across 38 files (17 non-blocking warnings, 10 infos) |
| **Playwright E2E (`npm run test:e2e`)** | Local-only | Ready (`1280×800` & `390×844`); awaiting `npx playwright install chromium` |

---

## Vitest v8 Coverage Baseline (Scoped vs. `src/lib/*`)

The `Coverage` badge in `README.md` reflects the verified **Vitest v8 baseline across the 11 targeted files** configured in `vitest.config.ts` (all 7 `src/lib/*` modules + 4 `src/components/wizard/*` modules)—no external coverage service (such as Codecov or Coveralls) is wired yet. Generated reports (`coverage/`, `test-results/`, and local `docs/tests/` logs) are gitignored.

| Scope / Metric | Verified Baseline | Enforced Threshold |
| :--- | ---: | ---: |
| **All 11 targeted files — Lines** | `100.00%` | `100%` |
| **All 11 targeted files — Functions** | `100.00%` | `100%` |
| **All 11 targeted files — Statements** | `98.63%` | `98%` |
| **All 11 targeted files — Branches** | `93.20%` | `93%` |
| **7 fully covered scoped files (`formatters.ts`, `storage.ts`, `sampleData.ts`, 4 wizard modules)** | `100 / 100 / 100 / 100` | `100 / 100 / 100 / 100` (per-file) |

Subtotal by directory from `npm run test:coverage`:

- **`src/components/wizard/` (4 files):** `100.00%` Stmts | `100.00%` Branch | `100.00%` Funcs | `100.00%` Lines
- **`src/lib/` (7 files):** `98.59%` Stmts | `92.36%` Branch | `100.00%` Funcs | `100.00%` Lines

Per-file breakdown from `npm run test:coverage`:

| File | Stmts | Branch | Funcs | Lines | Gate |
| :--- | ---: | ---: | ---: | ---: | :--- |
| `src/components/wizard/MatchRulesForm.tsx` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/components/wizard/SchemaMappingTable.tsx` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/components/wizard/TextPreviewModal.tsx` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/components/wizard/WizardStepper.tsx` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/lib/formatters.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/lib/sampleData.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/lib/storage.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` | `100/100/100/100` |
| `src/lib/batchHistory.ts` | `100.00%` | `98.88%` | `100.00%` | `100.00%` | global `100/100/98/93` |
| `src/lib/geminiClient.ts` | `100.00%` | `94.24%` | `100.00%` | `100.00%` | global `100/100/98/93` |
| `src/lib/reconciliation.ts` | `97.89%` | `90.85%` | `100.00%` | `100.00%` | global `100/100/98/93` |
| `src/lib/fileParsers.ts` | `97.86%` | `88.62%` | `100.00%` | `100.00%` | global `100/100/98/93` |

Remaining uncovered statements/branches in `batchHistory.ts`, `geminiClient.ts`, `reconciliation.ts`, and `fileParsers.ts` are defensive guards required by strict TypeScript (`noUncheckedIndexedAccess`, nullish fallbacks, and catch-type checks) with zero `!` assertions or `/* v8 ignore */` suppressions. `src/views/*` and `src/App.tsx` remain outside the blocking 100% gate and are tracked alongside Playwright E2E in [Roadmap](ROADMAP.md).

---

## Running Playwright E2E Locally

`tests/e2e/smoke.spec.ts` verifies empty-first launch, Demo Mode loading, 3-way wizard execution, and zero horizontal overflow on both **desktop (`1280×800`)** and **mobile (`390×844`)** viewports.

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

---

## Biome Lint Status (`npm run lint:biome`)

`biome.json` uses **Biome 2.6.12** with `css.parser.tailwindDirectives: true`. `npm run lint:biome` is wired into `.github/workflows/ci.yml` and passes with **0 errors** across all 38 files under `src/` (17 non-blocking warnings and 10 infos remain as optional post-launch cleanup in [Roadmap](ROADMAP.md)).

---

## Scripts Reference

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit` with all 14 max-strict flags) |
| `npm run lint` | Alias for `tsc --noEmit` (run in CI) |
| `npm run lint:biome` | Run Biome `2.6.12` lint on `src/` (run in CI; 0 errors, 17 warnings, 10 infos) |
| `npm test` | Run `node:test` unit suites (`tests/*.test.ts`, run in CI) |
| `npm run test:vitest` | Run Vitest unit & React Testing Library component specs |
| `npm run test:coverage` | Run Vitest with v8 coverage (global `100` lines / `100` funcs / `98` stmts / `93` branches; per-file `100/100/100/100` on 7 scoped files; run in CI) |
| `npm run test:e2e` | Run Playwright smoke spec on desktop & `390×844` mobile *(requires Chromium)* |
| `npm run check` | Run `lint`, `npm test`, and `vite build` together |
| `npm run build` | Build the production bundle into `dist/` *(pass `NODE_ENV=production` if shell defaults to dev)* |
| `npm run preview` | Preview `dist/` locally on port `4173` |
| `npm run clean` | Remove the `dist/` build directory |

---

## CI Workflow (`.github/workflows/ci.yml`)

Triggered on pushes and pull requests to `main` and `develop`. Job **`verify`** (`Lint, Test & Build (Node 22)`) runs on `ubuntu-latest`:

1. Checks out the repository and sets up **Node.js 22** (plus **Bun** when `bun.lock` is present).
2. Installs dependencies (`npm ci` if `package-lock.json`, `bun install --frozen-lockfile` for `bun.lock`, otherwise `npm install`).
3. Runs `npm run lint` (`tsc --noEmit`).
4. Runs `npm run lint:biome` (Biome `2.6.12` — 0 errors).
5. Runs `npm test` (`node:test`).
6. Runs `npm run test:coverage` (Vitest + v8 thresholds).
7. Runs `npm run build`.

---

← Previous: [Security](SECURITY.md) · [Back to README](../README.md) · Next: [Roadmap →](ROADMAP.md)
