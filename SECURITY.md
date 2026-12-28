# Security Policy

> For full architecture details, upload guardrails, and the pre-publish secret-scan command, see the [Security & BYOK Wiki](docs/SECURITY.md) · [Back to README](README.md).

## Architecture & Data Handling

ReconAuditor AI is designed as a **client-side-only** application:

- All CSV parsing and 3-way matching execute locally in browser memory.
- There is no backend server, database, or user authentication layer.
- Optional Gemini API keys (BYOK) are stored strictly in browser `localStorage` (default) or `sessionStorage` and transmitted directly to the Gemini REST API via the `x-goog-api-key` header.
- Audit logs and error handlers redact key patterns and mask saved previews (e.g., `AIza••••••••9X4k`), never storing raw credentials.
- Exported CSV reports neutralize non-numeric spreadsheet formula prefixes.

## Transitive Dependency Advisory Note

`exceljs@4.4.0` currently carries two transitive advisories in upstream `npm` / `bun` audit scans:

- **`unzipper@0.10.14` (High):** Node.js filesystem extraction Zip Slip path. ReconAuditor AI runs exclusively in the browser and loads uploaded `.xlsx` files via `workbook.xlsx.load(ArrayBuffer)` — `unzipper`'s filesystem extraction APIs are never invoked.
- **`uuid@8.3.2` (Moderate):** Legacy transitive helper bundled by `exceljs`.

Additional client-side upload guardrails enforce a **15 MB** file size cap, **50,000 rows × 100 columns** workbook limit, and reject legacy binary `.xls` files. Upstream `exceljs` updates are tracked via `.github/dependabot.yml`.

## Reporting a Vulnerability

If you discover a security issue or privacy concern, please **do not** open a public issue with sensitive details. Report it privately via GitHub Security Advisories or directly to the maintainer:

- **Maintainer:** Micheal Ataklt
- **Email:** [matakltm.code@gmail.com](mailto:matakltm.code@gmail.com)
- **GitHub Advisories:** [github.com/matakltm-code/reconauditor-ai/security/advisories](https://github.com/matakltm-code/reconauditor-ai/security/advisories)

Please include steps to reproduce, the affected file or browser environment, and any suggested mitigation. You can expect an acknowledgment within 72 hours.
