# Contributing to ReconAuditor AI

Thank you for your interest in contributing to **ReconAuditor AI**!

## Development Setup

1. Fork and clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Before opening a pull request, verify types, tests, and the production build:
   ```bash
   npm run check
   ```
   (Runs `npm run lint`, `npm test`, and `npm run build`.)

## Guidelines

- **Synthetic data only:** Never commit real customer transactions, bank statements, personally identifiable information (PII), or API keys.
- **Keep matching deterministic:** Core reconciliation math belongs in `src/lib/reconciliation.ts` as pure, testable TypeScript. AI helpers belong solely in `src/lib/geminiClient.ts` with safe JSON parsing and graceful fallbacks.
- **Browser-first privacy:** Do not introduce code that logs or transmits unmasked API keys. Use `maskApiKey()` from `src/lib/formatters.ts` for any audit log entry.
- **Consistent styling:** Use the Tailwind CSS v4 tokens defined in `src/index.css` and keep monetary figures, percentages, and timestamps aligned with `tabular-nums`.
- **Small, focused PRs:** Explain *what* changed and *why*, and attach screenshots for UI updates.

## Contact

For questions about contributing or project direction, contact the maintainer:

- **Micheal Ataklt**
- GitHub Issues: [github.com/matakltm-code/reconauditor-ai/issues](https://github.com/matakltm-code/reconauditor-ai/issues)
- GitHub Discussions: [github.com/matakltm-code/reconauditor-ai/discussions](https://github.com/matakltm-code/reconauditor-ai/discussions)
- LinkedIn: [linkedin.com/in/matakltm-code](https://www.linkedin.com/in/matakltm-code/)
