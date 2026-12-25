# Security Policy

## Architecture & Data Handling

ReconAuditor AI is designed as a **client-side-only** application:

- All CSV parsing and 3-way matching execute locally in browser memory.
- There is no backend server, database, or user authentication layer.
- Optional Gemini API keys (BYOK) are stored strictly in browser `sessionStorage` (default) or `localStorage` and transmitted directly to the Gemini REST API via the `x-goog-api-key` header.
- Audit logs always mask keys (e.g., `AIza••••••••9X4k`) and never store raw credentials.

## Reporting a Vulnerability

If you discover a security issue or privacy concern, please **do not** open a public issue with sensitive details. Report it privately to:

- **Maintainer:** Micheal Ataklt
- **Email:** [matakltm.code@gmail.com](mailto:matakltm.code@gmail.com)
- **Phone:** [0913833334](tel:0913833334)

Please include steps to reproduce, the affected file or browser environment, and any suggested mitigation. You can expect an acknowledgment within 72 hours.
