# Security Policy

## Architecture & Data Handling

ReconAuditor AI is designed as a **client-side-only** application:

- All CSV parsing and 3-way matching execute locally in browser memory.
- There is no backend server, database, or user authentication layer.
- Optional Gemini API keys (BYOK) are stored strictly in browser `localStorage` (default) or `sessionStorage` and transmitted directly to the Gemini REST API via the `x-goog-api-key` header.
- Audit logs and error handlers redact key patterns and mask saved previews (e.g., `AIza••••••••9X4k`), never storing raw credentials.
- Exported CSV reports neutralize non-numeric spreadsheet formula prefixes.

## Reporting a Vulnerability

If you discover a security issue or privacy concern, please **do not** open a public issue with sensitive details. Report it privately via GitHub Security Advisories or directly to the maintainer:

- **Maintainer:** Micheal Ataklt
- **Email:** [matakltm.code@gmail.com](mailto:matakltm.code@gmail.com)
- **GitHub Advisories:** [github.com/matakltm-code/reconauditor-ai/security/advisories](https://github.com/matakltm-code/reconauditor-ai/security/advisories)

Please include steps to reproduce, the affected file or browser environment, and any suggested mitigation. You can expect an acknowledgment within 72 hours.
