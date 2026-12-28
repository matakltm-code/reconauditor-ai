# ReconAuditor AI

[![CI](https://github.com/matakltm-code/reconauditor-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/matakltm-code/reconauditor-ai/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/badge/Coverage-100%25_lines_(scoped_%2B_lib)-0F766E.svg)](docs/TESTING.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-1E40AF.svg)](LICENSE)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript_7-Max_Strict_(14_flags)-1E40AF.svg)](tsconfig.json)
[![Tests: node:test + Vitest](https://img.shields.io/badge/Tests-node%3Atest_%2B_Vitest-0F766E.svg)](docs/TESTING.md)

**ReconAuditor AI** is an open-source, browser-only 3-way payment reconciliation workbench for finance controllers, treasury analysts, and payment engineers. It matches **Internal Ledger**, **Payment Processor** (Stripe, Chapa, Telebirr, CBEBirr), and **Bank Statements** entirely in the browser, with optional Bring-Your-Own-Key (BYOK) Gemini schema normalization and anomaly notes.

---

## Preview

Try the workspace live with one-click **Load Sample Demo Data** — no sign-up, backend, or API key required. Synthetic Demo Mode captures will be added under `docs/images/` *(never real statements, PII, or API keys)*.

---

## At a Glance

- **Deterministic math, optional AI** — matching executes in pure TypeScript (`src/lib/reconciliation.ts`); BYOK Gemini is strictly optional and receives sanitized metadata only.
- **Multi-currency isolation** — `USD`, `ETB`, and `EUR` totals, variances, and match rates are never mixed under a single currency symbol.
- **Initial vs. effective match rate** — manual resolutions update open exceptions and effective rate without mutating the engine's initial match rate.
- **Zero backend, lazy-loaded** — all 6 routes use `React.lazy()` (`index-*.js`: **319.44 kB** / **95.34 kB** gzip under `NODE_ENV=production`); `exceljs`, `mammoth`, and `pdfjs-dist` load dynamically on upload.
- **Privacy & safety by default** — empty-first launch, `localStorage` (default) or `sessionStorage` for keys, key redaction across logs/errors, and formula-safe CSV exports.

---

## Quickstart

**Prerequisites:** Node.js `>= 20` and **Bun** (`bun.lock`) or **npm** `>= 10`.

```bash
git clone https://github.com/matakltm-code/reconauditor-ai.git
cd reconauditor-ai
bun install                # standardized lockfile (or: npm install)
npm run dev                # http://localhost:3000
npm run check              # tsc --noEmit + node:test + vite build
```

---

## Documentation Wiki

| Guide | What You'll Find |
| :--- | :--- |
| **[Architecture](docs/ARCHITECTURE.md)** | Client-only data flow, 6 lazy-loaded routes, `src/components/wizard/` modules, and project tree |
| **[Matching Engine](docs/MATCHING_ENGINE.md)** | 3-way pairing strategies, contracted fee rates, duplicate/refund/date-window logic, anomaly accounting, and CSV sample schemas |
| **[Security](docs/SECURITY.md)** | BYOK Gemini model, `localStorage`/`sessionStorage`, key redaction, upload guardrails, `exceljs@4.4.0` advisory note, and `git log` secret scan |
| **[Testing](docs/TESTING.md)** | `node:test` (`38/38`), Vitest + v8 (`45/45`, `100%` lines/funcs across 11 targeted files; `100/100/100/100` gate on 7 scoped files), Biome `2.6.12` (`0` errors, CI-gated), Playwright E2E, scripts table, and CI breakdown |
| **[Roadmap](docs/ROADMAP.md)** | Pre-release launch checklist (Playwright Chromium E2E, git-history scan, optional screenshots) and future post-launch ideas |

See also: [`SECURITY.md`](SECURITY.md) (vulnerability reporting) · [`CHANGELOG.md`](CHANGELOG.md) (completed releases) · [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

---

## Roadmap & Status Summary

- **Done:** P0 privacy/supply-chain cleanup, all 14 strict TypeScript flags (`0` errors), Biome `2.6.12` (`0` errors, wired in CI), `payout_batch` aggregation, DOCX multi-table & PDF header dedup, full 6-module wizard decomposition, `React.lazy()` route splitting, synthetic multi-currency fixtures (`tests/fixtures/`), Vitest + v8 (`100/100/100/100` on 7 scoped files; `100/100/98/93` across all 11 targeted `src/lib/*` + wizard files), Playwright smoke spec, and interconnected wiki docs.
- **Pre-Release Remaining:** local/CI Chromium E2E run, final `git log` secret scan, and optional synthetic Demo Mode captures. Post-launch ideas (FX conversion, fee-rate editor, IndexedDB retention, FIFO log archival) are scoped out in **[docs/ROADMAP.md](docs/ROADMAP.md)**.

---

## Contributing

Contributions, bug reports, and ideas are welcome—see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

Licensed under the **MIT License**. See [`LICENSE`](LICENSE) for details.

## Maintainer

**Micheal Ataklt** — [GitHub Issues](https://github.com/matakltm-code/reconauditor-ai/issues) · [GitHub Discussions](https://github.com/matakltm-code/reconauditor-ai/discussions) · [LinkedIn](https://www.linkedin.com/in/matakltm-code/)
