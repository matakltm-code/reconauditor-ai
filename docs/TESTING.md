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
| **Vitest + v8 coverage** | Passing (CI) | **15/15 passed** across 3 files (`tests/unit/*.spec.ts`, `tests/components/*.spec.tsx`) |
| **Production build (`vite build`)** | Passing (CI) | `index-*.js` **319.22 kB** (`95.27 kB` gzip) under `NODE_ENV=production` |
| **Biome lint (`npm run lint:biome`)** | Local-only | **11 pre-existing errors** (17 warnings, 10 infos) across 5 untouched files |
| **Playwright E2E (`npm run test:e2e`)** | Local-only | Ready (`1280×800` & `390×844`); awaiting `npx playwright install chromium` |

---

## Vitest v8 Coverage Baseline (Scoped)

The `Coverage` badge in `README.md` reflects the verified **Vitest v8 baseline on the scoped modules** configured in `vitest.config.ts`—no external coverage service (such as Codecov or Coveralls) is wired yet:

| Metric | Verified Baseline | Enforced Threshold |
| :--- | ---: | ---: |
| **Lines** | `94.84%` | `90%` |
| **Statements** | `93.95%` | `90%` |
| **Branches** | `83.05%` | `80%` |
| **Functions** | `83.33%` | `80%` |

Per-file breakdown from `npm run test:coverage`:

| File | Stmts | Branch | Funcs | Lines |
| :--- | ---: | ---: | ---: | ---: |
| `src/lib/formatters.ts` | `100.00%` | `97.82%` | `100.00%` | `100.00%` |
| `src/lib/storage.ts` | `98.07%` | `76.92%` | `100.00%` | `98.98%` |
| `src/components/wizard/TextPreviewModal.tsx` | `100.00%` | `87.50%` | `100.00%` | `100.00%` |
| `src/components/wizard/WizardStepper.tsx` | `100.00%` | `91.93%` | `100.00%` | `100.00%` |
| `src/components/wizard/SchemaMappingTable.tsx` | `89.47%` | `77.94%` | `83.33%` | `88.88%` |
| `src/components/wizard/MatchRulesForm.tsx` | `52.63%` | `71.73%` | `47.05%` | `53.33%` |

Expanding Vitest coverage to **100%** across all `src/lib/*` modules and route views is tracked in [Roadmap](ROADMAP.md).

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

`biome.json` uses **Biome 2.6.12** with `css.parser.tailwindDirectives: true`. Currently `npm run lint:biome` is not CI-gated because 11 pre-existing errors remain in untouched files:

- `src/components/TopNav.tsx` (1 `a11y/noInteractiveElementToNoninteractiveRole`)
- `src/components/ui/Modal.tsx` (3 `a11y` keyboard/static-element rules)
- `src/lib/fileParsers.ts` (1 `style/useConst`)
- `src/lib/reconciliation.ts` (3 `suspicious/useIterableCallbackReturn`)
- `src/views/ExceptionsQueueView.tsx` (3 `correctness/useExhaustiveDependencies` — 2 missing `flushPendingNote`, 1 extra dependency `selectedException?.id`)

---

## Scripts Reference

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit` with all 14 max-strict flags) |
| `npm run lint` | Alias for `tsc --noEmit` (run in CI) |
| `npm run lint:biome` | Run Biome `2.6.12` lint on `src/` (local; 11 pre-existing errors) |
| `npm test` | Run `node:test` unit suites (`tests/*.test.ts`, run in CI) |
| `npm run test:vitest` | Run Vitest unit & React Testing Library component specs |
| `npm run test:coverage` | Run Vitest with v8 coverage and enforced `90/90/80/80` thresholds (run in CI) |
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
4. Runs `npm test` (`node:test`).
5. Runs `npm run test:coverage` (Vitest + v8 thresholds).
6. Runs `npm run build`.

---

← Previous: [Security](SECURITY.md) · [Back to README](../README.md) · Next: [Roadmap →](ROADMAP.md)
