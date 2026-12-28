[← README](../README.md) · [Architecture](ARCHITECTURE.md) · [Matching Engine](MATCHING_ENGINE.md) · **Security** · [Testing](TESTING.md) · [Roadmap](ROADMAP.md)

---

# Security & BYOK Privacy Model

ReconAuditor AI is designed as a **browser-only** application with zero custom backend server, database, or user authentication layer.

For vulnerability disclosure instructions, see the repository root [`SECURITY.md`](../SECURITY.md).

---

## Client-Side Data & BYOK Gemini Model

- **Use synthetic data for demos.** A workspace banner reminds users not to upload live bank statements, customer PII, or production credentials into browser evaluation workspaces.
- **Browser-local parsing.** Uploaded files are processed strictly in browser memory via `src/lib/fileParsers.ts`. No statement rows are transmitted to an application server.
- **Direct BYOK REST calls.** When an optional Gemini API key is configured, requests are sent directly from the browser (`src/lib/geminiClient.ts`) to the Gemini REST API using the `x-goog-api-key` header.
- **Sanitized AI payloads.** Wizard autofill and schema-normalization requests send only sanitized metadata (filenames, column headers, channels, currencies, counts, and tolerances)—never raw API keys or unredacted full statements.
- **Resilient fallbacks.** Live Gemini calls enforce request timeouts, retry transient `429`/`5xx` responses, and parse fenced JSON safely, falling back cleanly to deterministic heuristics when unavailable.

---

## Browser Storage & Key Redaction

- **Default storage mode:** `localStorage` (`storageMode: 'local'` in `src/lib/storage.ts`), with **`sessionStorage`** opt-in in Workspace Settings (cleared when closing the browser tab).
- **Draft key isolation:** Unsaved API key drafts follow the active storage mode and are cleared from **both** `localStorage` and `sessionStorage` upon save or clear.
- **Key masking & redaction:** `maskApiKey()` and `redactApiKeysInText()` (`src/lib/formatters.ts`) scrub `AIza*` patterns and literal key strings across stored audit logs and error banners, displaying only masked previews (e.g., `AIza••••••••9X4k`).
- **One-click wipe:** Workspace Settings provides **Delete All Local Data** to return to the clean empty-first launch state.

---

## Upload Guardrails & Formula-Safe Exports

- **File size limit:** `15 MB` (`MAX_UPLOAD_SIZE_BYTES` in `src/lib/fileParsers.ts`).
- **Excel workbook bounds:** `50,000 rows × 100 columns` (`MAX_WORKSHEET_ROWS`, `MAX_WORKSHEET_COLS`).
- **Legacy binary `.xls` rejection:** Rejected with a `needs_review` warning rather than shipping unmaintained parsers with known high-severity advisories.
- **CSV formula injection defense:** `escapeCsvCell()` (`src/lib/formatters.ts`) prefixes non-numeric string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading apostrophe (`'`) before download.

---

## Transitive Dependency Advisory Note (`exceljs@4.4.0`)

`exceljs@4.4.0` currently carries two upstream transitive advisories in `npm` / `bun` audit scans:

| Package | Severity | Mitigation Status |
| :--- | :--- | :--- |
| `unzipper@0.10.14` | High | Node.js filesystem extraction Zip Slip path. ReconAuditor AI runs exclusively in the browser and loads `.xlsx` uploads via `workbook.xlsx.load(ArrayBuffer)`—`unzipper`'s filesystem extraction APIs are never invoked. |
| `uuid@8.3.2` | Moderate | Legacy transitive helper bundled by `exceljs`. |

Upstream `exceljs` updates are tracked automatically via `.github/dependabot.yml` and monitored on the [Roadmap](ROADMAP.md).

---

## Pre-Publish Git History Secret Scan

Before flipping a private clone or fork public, verify git history contains no accidental secrets, private keys, or personal contact details:

```bash
git log --all -p | grep -iE 'AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{16,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY'
```

Also verify no removed raw screenshots remain in git history if squashing before release (e.g., `git log --all --stat -- public/assets/aistudio`).

---

← Previous: [Matching Engine](MATCHING_ENGINE.md) · [Back to README](../README.md) · Next: [Testing →](TESTING.md)
