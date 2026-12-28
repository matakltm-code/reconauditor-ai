[← README](../README.md) · [Architecture](ARCHITECTURE.md) · **Matching Engine** · [Security](SECURITY.md) · [Testing](TESTING.md) · [Roadmap](ROADMAP.md)

---

# Deterministic 3-Way Matching Engine

All financial matching runs locally inside [`src/lib/reconciliation.ts`](../src/lib/reconciliation.ts) with pure, deterministic TypeScript—no LLM is ever involved in calculating totals, variances, or match status.

---

## Matching Pipeline

1. **Hygiene & Normalization**
   - Strips repeated header rows, placeholder IDs (e.g., `ROW-*-*`), and zero-value metadata rows before matching.
   - Parses numeric formats cleanly, including European decimal commas, while preserving explicit ISO currency codes (`USD`, `ETB`, `EUR`).
   - Infers canonical fields (`transaction_id`, `batch_id`, `gross_amount`, `net_amount`, `processor_fee`, `settlement_date`, `channel`, `status`, `ignore`) via heuristic scoring (`inferCanonicalMappings`), with manual override support in the wizard.

2. **Duplicate Detection**
   - Flags repeated transaction IDs within the internal ledger before pairing.
   - Detects duplicate processor charges sharing a ledger reference via suffix normalization (`-DUP`, `-DUPLICATE`, `-RETRY`, `-COPY`, `-REV*`, `-R*`), e.g., `TB-8802` and `TB-8802-DUP`.

3. **Ledger ↔ Processor Pairing Strategies**
   - **`exact_id`** — Matches exact normalized transaction IDs within the same currency.
   - **`normalized_ref_amount`** — Pairs normalized reference tokens alongside amount equality within `amountTolerance`.
   - **`payout_batch`** — Aggregates ledger and processor rows by `payout_batch` + currency to verify batch-level deposits, with graceful fallback to row-level matching when `batch_id` is absent.

4. **Partial Refund vs. Fee Variance Separation**
   - **Partial refunds** — Separates refunded or reduced gross settlements beyond `amountTolerance` from gateway fee overcharges so refund deltas never masquerade as fee variance.
   - **Fee variance checking** — Compares explicit `expected_fee` against `processor_fee` when provided; otherwise applies contracted baseline rates per channel (below) and flags discrepancies exceeding both `amountTolerance` and `feeVariancePct`.

5. **Processor ↔ Bank Settlement Check**
   - Links payout batch IDs AND scans bank narration/description tokens (e.g., `TXN-1001`, `ETH-3001`, `CHP-4001`) so bank rows without populated `batch_id` columns still reconcile accurately.
   - Flags missing post-cutoff deposits and `Pending` bank batches exceeding the configured `dateWindowDays` clearing window (`0–14` days).

6. **Currency Isolation & Standalone Anomaly Accounting**
   - Computes KPIs, match rates, variances, and prior-run deltas per currency in `CurrencyBreakdown[]`—never summing mixed currencies under one symbol.
   - Tracks **`ledgerExceptionsCount`** separately from **`standaloneAnomaliesCount`** (post-loop unlinked duplicate processor rows and unlinked pending bank rows) so headline KPIs always reconcile against the ledger row count.
   - Manual exception resolutions (`Mark Matched`, `Write Off Fee`, `Flag for Finance`) recompute open counts, remaining variance, and **`effectiveMatchRatePct`** without silently overwriting the engine's deterministic **`matchRatePct`**.

---

## Contracted Baseline Fee Rates

Used inside `src/lib/reconciliation.ts` when no explicit `expected_fee` column is present in the source file:

| Payment Channel | Baseline Rate | Match Rule |
| :--- | ---: | :--- |
| **Stripe** | `2.90%` (`0.029`) | Channel contains `stripe` |
| **Chapa** | `2.50%` (`0.025`) | Channel contains `chapa` |
| **Telebirr** | `1.50%` (`0.015`) | Channel contains `telebirr` |
| **CBEBirr / CBE** | `1.00%` (`0.010`) | Channel contains `cbebirr` or `cbe` |
| **Default fallback** | `2.50%` (`0.025`) | Any other channel name |

*(Configurable per-channel rate editing in Workspace Settings is tracked in [Roadmap](ROADMAP.md).)*

---

## Tolerance Controls

| Rule | Default | Valid Range | Effect |
| :--- | ---: | :--- | :--- |
| `amountTolerance` | `0.05` | `>= 0` | Ignores small rounding differences in the active currency |
| `dateWindowDays` | `2` | `0 – 14` | Maximum clearing lag (± days) between processor settlement and bank posting |
| `feeVariancePct` | `0.25%` | `0 – 25%` | Threshold above contracted baseline fee rate before flagging |

---

## CSV Sample Schemas (`sample-data/`)

Synthetic CSV fixtures are bundled under [`sample-data/`](../sample-data/) and loadable in one click inside the **Reconcile** wizard via **Load Sample Dataset**:

| File | Source Role | Key Headers |
| :--- | :--- | :--- |
| `sample-data/ledger_q4_w51_synth.csv` | Internal Ledger | `order_txn_ref`, `order_date`, `gross_amount`, `channel`, `payout_batch_id`, `ledger_status` |
| `sample-data/stripe_chapa_w51_synth.csv` | Payment Processor | `transaction_id`, `gateway_gross_amt`, `chapa_fee_deducted`, `net_settlement_amt`, `settlement_date`, `provider`, `batch_ref`, `settlement_status` |
| `sample-data/chase_settlement_w51_synth.csv` | Bank Statement | `batch_id`, `credit_posting_date`, `deposit_amount`, `bank_name`, `bank_status` |

Custom headers are also supported—map any detected column to a canonical field (or `ignore`) in Step 2 of the wizard.

---

← Previous: [Architecture](ARCHITECTURE.md) · [Back to README](../README.md) · Next: [Security →](SECURITY.md)
