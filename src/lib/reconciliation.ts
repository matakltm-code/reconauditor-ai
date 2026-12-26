import type {
  AuditBatch,
  AuditException,
  CanonicalField,
  ColumnMapping,
  CsvDataset,
  MatchRules,
  ReconciliationSource,
} from '../types';
import { formatMonthDay, formatShortDate } from './formatters';

/**
 * Auto-detects the most likely field delimiter across the first non-empty lines
 * while ignoring delimiters inside double-quoted strings.
 */
export function detectDelimiter(text: string): ',' | '\t' | ';' | '|' {
  const candidates: Array<',' | '\t' | ';' | '|'> = [',', '\t', ';', '|'];
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 12);

  if (lines.length === 0) return ',';

  let bestDelim: ',' | '\t' | ';' | '|' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (!inQuotes && ch === delim) {
          count++;
        }
      }
      return count;
    });

    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;

    const first = counts[0];
    const consistent = nonZero.filter((c) => c === first).length;
    const avg = nonZero.reduce((sum, n) => sum + n, 0) / lines.length;
    const score = consistent * 10 + avg;

    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

/**
 * Deterministic RFC-4180-friendly delimited text parser (CSV, TSV, semicolon, pipe)
 * running strictly in the browser.
 */
export function parseCsvText(
  csvText: string,
  source: ReconciliationSource,
  fileName: string,
  sizeBytes?: number,
  isSample = false,
  forcedDelimiter?: ',' | '\t' | ';' | '|'
): CsvDataset {
  const normalizedText = csvText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const delimiter = forcedDelimiter ?? detectDelimiter(normalizedText);
  const rawRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < normalizedText.length; i++) {
    const ch = normalizedText[i];
    const next = normalizedText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) {
          rawRows.push(row);
        }
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) {
    rawRows.push(row);
  }

  if (rawRows.length === 0) {
    return {
      source,
      fileName,
      sizeBytes: sizeBytes ?? new Blob([csvText]).size,
      headers: [],
      rows: [],
      isSample,
    };
  }

  const headers = rawRows[0].map((h, idx) => h || `col_${idx + 1}`);
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < rawRows.length; r++) {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rawRows[r][c] ?? '';
    }
    rows.push(obj);
  }

  return {
    source,
    fileName,
    sizeBytes: sizeBytes ?? new Blob([csvText]).size,
    headers,
    rows,
    isSample,
  };
}

const HEURISTIC_RULES: Array<{
  field: CanonicalField;
  patterns: Array<{ regex: RegExp; confidence: number }>;
}> = [
  {
    field: 'transaction_id',
    patterns: [
      { regex: /^(order_)?txn_?(id|ref)$/i, confidence: 99 },
      { regex: /transaction[_\s-]?id|payment[_\s-]?ref|txn|order[_\s-]?id|ref[_\s-]?id/i, confidence: 95 },
    ],
  },
  {
    field: 'batch_id',
    patterns: [
      { regex: /^(payout_)?batch_?(id|ref)$/i, confidence: 98 },
      { regex: /batch|deposit[_\s-]?id|payout[_\s-]?id|settlement[_\s-]?ref/i, confidence: 92 },
    ],
  },
  {
    field: 'processor_fee',
    patterns: [
      { regex: /(chapa|stripe|telebirr|cbebirr|gateway|processor)?[_\s-]?fee/i, confidence: 84 },
      { regex: /fee[_\s-]?deducted|commission|charge[_\s-]?fee|mdr/i, confidence: 91 },
    ],
  },
  {
    field: 'net_amount',
    patterns: [
      { regex: /net[_\s-]?(amt|amount|settlement|deposit|payout|credit)/i, confidence: 96 },
      { regex: /credit[_\s-]?amount|settled[_\s-]?amount|bank[_\s-]?credit/i, confidence: 94 },
    ],
  },
  {
    field: 'gross_amount',
    patterns: [
      { regex: /(gateway|order|ledger)?[_\s-]?gross[_\s-]?(amt|amount)/i, confidence: 97 },
      { regex: /amount|total|gross|value|sum/i, confidence: 90 },
    ],
  },
  {
    field: 'settlement_date',
    patterns: [
      { regex: /(credit_)?posting_?date|settlement_?date|settled_?at/i, confidence: 96 },
      { regex: /date|timestamp|created_?at|txn_?date|booked_?at/i, confidence: 91 },
    ],
  },
  {
    field: 'channel',
    patterns: [
      { regex: /channel|gateway|processor|provider|method|rail/i, confidence: 93 },
    ],
  },
  {
    field: 'status',
    patterns: [
      { regex: /status|state|stage|settlement_?status/i, confidence: 95 },
    ],
  },
];

export function inferCanonicalMappings(datasets: CsvDataset[]): ColumnMapping[] {
  const mappings: ColumnMapping[] = [];
  for (const ds of datasets) {
    for (const header of ds.headers) {
      const sampleValue =
        ds.rows.find((r) => r[header] && r[header].trim().length > 0)?.[header] ?? '';
      let matchedField: CanonicalField = 'ignore';
      let confidence = 62;

      for (const rule of HEURISTIC_RULES) {
        let hit = false;
        for (const p of rule.patterns) {
          if (p.regex.test(header)) {
            matchedField = rule.field;
            confidence = p.confidence;
            hit = true;
            break;
          }
        }
        if (hit) break;
      }

      // Specific high-trust confidence refinement for well-known sample headers
      const lower = header.toLowerCase();
      if (lower === 'order_txn_ref') {
        matchedField = 'transaction_id';
        confidence = 99;
      } else if (lower === 'gateway_gross_amt') {
        matchedField = 'gross_amount';
        confidence = 97;
      } else if (lower === 'chapa_fee_deducted') {
        matchedField = 'processor_fee';
        confidence = 84;
      } else if (lower === 'credit_posting_date') {
        matchedField = 'settlement_date';
        confidence = 96;
      } else if (lower === 'net_settlement_amt' || lower === 'deposit_amount') {
        matchedField = 'net_amount';
        confidence = 97;
      }

      mappings.push({
        id: `${ds.source}:${header}`,
        source: ds.source,
        rawHeader: header,
        sampleValue,
        canonicalField: matchedField,
        confidence,
        overridden: false,
      });
    }
  }
  return mappings;
}

function parseNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[^0-9.\-]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizeId(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeDate(raw: string | undefined): string {
  if (!raw) return '2026-12-18';
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getUTCFullYear()}-${pad(parsed.getUTCMonth() + 1)}-${pad(
    parsed.getUTCDate()
  )}`;
}

function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00Z`).getTime();
  const b = new Date(`${dateB}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.abs(Math.round((a - b) / (1000 * 60 * 60 * 24)));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface NormalizedRow {
  txnId: string;
  batchId: string;
  grossAmount: number;
  netAmount: number;
  fee: number;
  date: string;
  channel: string;
  status: string;
}

const PLACEHOLDER_REF_REGEX = /^ROW-(LEDGER|PROCESSOR|BANK)-\d+$/i;

const METADATA_HEADER_TOKENS = new Set([
  'order_txn_ref',
  'order_date',
  'order_id',
  'ledger_ref',
  'ledger_status',
  'ledger_date',
  'transaction_id',
  'txn_id',
  'txn_ref',
  'batch_id',
  'batch_ref',
  'payout_batch_id',
  'payout_id',
  'deposit_id',
  'deposit_amount',
  'gross_amount',
  'gateway_gross_amt',
  'net_amount',
  'net_settlement_amt',
  'processor_fee',
  'chapa_fee_deducted',
  'settlement_date',
  'credit_posting_date',
  'settlement_status',
  'bank_name',
  'bank_status',
  'provider',
  'channel',
  'status',
  'date',
  'amount',
  'fee',
  'total',
  'subtotal',
  'grand_total',
  'summary',
  'header',
  'footer',
  'page',
  'balance',
  'opening_balance',
  'closing_balance',
  'description',
  'notes',
  'reference',
  'reference_id',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  '—',
  '-',
]);

export function isPlaceholderRef(ref: string | undefined): boolean {
  if (!ref) return true;
  const trimmed = ref.trim();
  return trimmed.length === 0 || PLACEHOLDER_REF_REGEX.test(trimmed);
}

export function isMetadataReference(ref: string | undefined): boolean {
  if (!ref) return true;
  const normalized = ref.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized) return true;
  if (PLACEHOLDER_REF_REGEX.test(ref.trim())) return true;
  if (METADATA_HEADER_TOKENS.has(normalized)) return true;
  if (/^(page_\d+|row_\d+|col_\d+|untitled)$/.test(normalized)) return true;
  return false;
}

/**
 * Returns true if an AuditException represents raw header metadata,
 * a synthetic ROW-*-* placeholder, or a zero-value noise entry.
 */
export function isNoiseException(exc: AuditException): boolean {
  if (isMetadataReference(exc.referenceId)) return true;
  const ledgerAmt = Math.abs(exc.ledger.amount ?? 0);
  const procAmt = Math.abs(exc.processor.amount ?? 0);
  const bankAmt = Math.abs(exc.bank.amount ?? 0);
  const deltaAmt = Math.abs(exc.delta ?? 0);
  if (deltaAmt < 0.005 && ledgerAmt < 0.005 && procAmt < 0.005 && bankAmt < 0.005) {
    return true;
  }
  return false;
}

/**
 * Returns true when an AuditBatch has zero computed monetary activity and no valid rows.
 */
export function isZeroValueUncomputedBatch(batch: AuditBatch): boolean {
  return (
    batch.totalProcessed <= 0 &&
    batch.matchedVolume <= 0 &&
    batch.unmatchedDelta <= 0 &&
    batch.feeVariance <= 0 &&
    batch.exceptions.filter((e) => !isNoiseException(e)).length === 0
  );
}

function mapRowsForSource(
  ds: CsvDataset,
  mappings: ColumnMapping[]
): NormalizedRow[] {
  const fieldMap: Partial<Record<CanonicalField, string>> = {};
  for (const m of mappings) {
    if (m.source === ds.source && m.canonicalField !== 'ignore') {
      if (!fieldMap[m.canonicalField]) {
        fieldMap[m.canonicalField] = m.rawHeader;
      }
    }
  }

  const normalized: NormalizedRow[] = [];
  for (const raw of ds.rows) {
    const rawTxn = fieldMap.transaction_id ? raw[fieldMap.transaction_id] : '';
    const rawBatch = fieldMap.batch_id ? raw[fieldMap.batch_id] : '';
    const txnId = normalizeId(rawTxn);
    const batchId = normalizeId(rawBatch);

    const grossRaw = fieldMap.gross_amount ? parseNumber(raw[fieldMap.gross_amount]) : 0;
    const netRaw = fieldMap.net_amount ? parseNumber(raw[fieldMap.net_amount]) : 0;
    const feeRaw = fieldMap.processor_fee ? parseNumber(raw[fieldMap.processor_fee]) : 0;

    const grossAmount = grossRaw || (netRaw ? round2(netRaw + feeRaw) : 0);
    const netAmount = netRaw || (grossRaw ? round2(grossRaw - feeRaw) : 0);
    const fee = feeRaw || (grossRaw && netRaw ? round2(grossRaw - netRaw) : 0);

    // Strip repeated header/metadata rows and completely blank/zero unmapped records
    const primaryRef = txnId || batchId;
    if (primaryRef && isMetadataReference(primaryRef)) continue;
    if (grossAmount === 0 && netAmount === 0 && fee === 0) continue;
    if (!primaryRef) continue;

    const date = normalizeDate(
      fieldMap.settlement_date ? raw[fieldMap.settlement_date] : ''
    );
    const channel =
      (fieldMap.channel ? raw[fieldMap.channel]?.trim() : '') ||
      (ds.source === 'bank' ? 'Bank' : 'Gateway');
    const status =
      (fieldMap.status ? raw[fieldMap.status]?.trim() : '') || 'Settled';

    normalized.push({
      txnId: primaryRef,
      batchId,
      grossAmount,
      netAmount,
      fee,
      date,
      channel,
      status,
    });
  }

  return normalized;
}

function getExpectedFeeRate(channel: string): number {
  const lower = channel.toLowerCase();
  if (lower.includes('stripe')) return 0.029;
  if (lower.includes('chapa')) return 0.025;
  if (lower.includes('telebirr')) return 0.015;
  if (lower.includes('cbebirr') || lower.includes('cbe')) return 0.01;
  return 0.025;
}

export interface RunReconciliationParams {
  batchId: string;
  title: string;
  ledger: CsvDataset;
  processor: CsvDataset;
  bank: CsvDataset;
  mappings: ColumnMapping[];
  rules: MatchRules;
}

export function runThreeWayReconciliation(
  params: RunReconciliationParams
): AuditBatch {
  const startedAt = performance.now();
  const { batchId, title, ledger, processor, bank, mappings, rules } = params;

  const ledgerRows = mapRowsForSource(ledger, mappings);
  const procRows = mapRowsForSource(processor, mappings);
  const bankRows = mapRowsForSource(bank, mappings);

  // Build lookups
  const procByTxn = new Map<string, NormalizedRow[]>();
  for (const r of procRows) {
    const key =
      rules.primaryKeyStrategy === 'payout_batch' && r.batchId
        ? `${r.batchId}|${r.txnId}`
        : r.txnId;
    const list = procByTxn.get(key) ?? [];
    list.push(r);
    procByTxn.set(key, list);
  }
  // Fallback exact txn lookup
  const procExact = new Map<string, NormalizedRow[]>();
  for (const r of procRows) {
    const list = procExact.get(r.txnId) ?? [];
    list.push(r);
    procExact.set(r.txnId, list);
  }

  const bankByBatch = new Map<string, NormalizedRow[]>();
  const bankByTxn = new Map<string, NormalizedRow[]>();
  for (const b of bankRows) {
    if (b.batchId) {
      const list = bankByBatch.get(b.batchId) ?? [];
      list.push(b);
      bankByBatch.set(b.batchId, list);
    }
    if (b.txnId) {
      const list = bankByTxn.get(b.txnId) ?? [];
      list.push(b);
      bankByTxn.set(b.txnId, list);
    }
  }

  const seenLedgerIds = new Map<string, number>();
  const exceptions: AuditException[] = [];
  let matchedCount = 0;
  let matchedVolume = 0;
  let totalProcessed = 0;
  let feeVariance = 0;
  let unmatchedDelta = 0;
  let duplicateClusters = 0;
  let duplicateTotal = 0;

  const usedBankBatches = new Set<string>();

  for (let i = 0; i < ledgerRows.length; i++) {
    const lRow = ledgerRows[i];
    totalProcessed = round2(totalProcessed + lRow.grossAmount);
    const seenCount = (seenLedgerIds.get(lRow.txnId) ?? 0) + 1;
    seenLedgerIds.set(lRow.txnId, seenCount);

    // 1. Check duplicate ledger entry
    if (seenCount > 1) {
      duplicateClusters++;
      duplicateTotal = round2(duplicateTotal + lRow.grossAmount);
      unmatchedDelta = round2(unmatchedDelta + lRow.grossAmount);
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: lRow.txnId,
        channel: lRow.channel,
        dateLabel: formatMonthDay(lRow.date),
        isoDate: lRow.date,
        category: 'duplicate',
        delta: -round2(lRow.grossAmount),
        status: 'open',
        aiNote: `Duplicate ledger row #${seenCount} detected for ${lRow.txnId}. Retry webhook or double import likely inserted ${lRow.grossAmount.toFixed(2)} twice.`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: `${lRow.date} (Dup #${seenCount})`,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'danger',
          date: lRow.date,
          reference: lRow.batchId || lRow.txnId,
        },
        processor: {
          present: true,
          amount: lRow.netAmount,
          secondaryLine: `Only 1 settlement recorded`,
          statusLine: 'Status: Single Capture',
          statusTone: 'warning',
          date: lRow.date,
        },
        bank: {
          present: false,
          amount: 0,
          secondaryLine: 'No duplicate bank credit',
          statusLine: 'Ledger overstated',
          statusTone: 'danger',
        },
      });
      continue;
    }

    // Find matching processor row
    let pMatch: NormalizedRow | undefined;
    const exactList = procExact.get(lRow.txnId);
    if (exactList && exactList.length > 0) {
      pMatch = exactList[0];
    } else if (rules.primaryKeyStrategy === 'normalized_ref_amount') {
      pMatch = procRows.find(
        (pr) =>
          Math.abs(pr.grossAmount - lRow.grossAmount) <= rules.amountTolerance &&
          daysBetween(pr.date, lRow.date) <= rules.dateWindowDays
      );
    }

    const batchKey = pMatch?.batchId || lRow.batchId;
    const bList = batchKey
      ? bankByBatch.get(batchKey) ?? bankByTxn.get(lRow.txnId)
      : bankByTxn.get(lRow.txnId);
    const bMatch = bList && bList.length > 0 ? bList[0] : undefined;
    if (bMatch && bMatch.batchId) {
      usedBankBatches.add(bMatch.batchId);
    }

    // 2. Missing in processor or missing bank deposit
    if (!pMatch) {
      unmatchedDelta = round2(unmatchedDelta + lRow.grossAmount);
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: lRow.txnId,
        channel: lRow.channel,
        dateLabel: formatMonthDay(lRow.date),
        isoDate: lRow.date,
        category: 'unmatched_deposit',
        delta: -round2(lRow.grossAmount),
        status: 'open',
        aiNote: `Transaction ${lRow.txnId} appears in the internal ledger (${lRow.channel}) with no matching processor settlement record within ±${rules.dateWindowDays} days.`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: lRow.date,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'success',
          date: lRow.date,
          reference: lRow.batchId || lRow.txnId,
        },
        processor: {
          present: false,
          amount: 0,
          secondaryLine: 'No matching processor row',
          statusLine: 'Missing in gateway export',
          statusTone: 'danger',
        },
        bank: {
          present: false,
          amount: 0,
          secondaryLine: 'No matching deposit',
          statusLine: 'Unsettled',
          statusTone: 'danger',
        },
      });
      continue;
    }

    // 3. Partial refund check
    const isPartialRefund =
      pMatch.status.toLowerCase().includes('refund') ||
      (lRow.grossAmount - pMatch.grossAmount > rules.amountTolerance &&
        pMatch.grossAmount > 0 &&
        pMatch.grossAmount < lRow.grossAmount);

    if (isPartialRefund) {
      const delta = round2(pMatch.grossAmount - lRow.grossAmount);
      unmatchedDelta = round2(unmatchedDelta + Math.abs(delta));
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: lRow.txnId,
        channel: pMatch.channel || lRow.channel,
        dateLabel: formatMonthDay(lRow.date),
        isoDate: lRow.date,
        category: 'partial_refund',
        delta,
        status: 'open',
        aiNote: `Processor reflects a reduced/refunded amount (${pMatch.grossAmount.toFixed(2)} vs ${lRow.grossAmount.toFixed(2)} ledger gross). Reconcile refund memo against customer credit note.`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: lRow.date,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'info',
          date: lRow.date,
        },
        processor: {
          present: true,
          amount: pMatch.netAmount,
          secondaryLine: `Fee: ${pMatch.fee.toFixed(2)} · Gross ${pMatch.grossAmount.toFixed(2)}`,
          statusLine: `Status: ${pMatch.status}`,
          statusTone: 'warning',
          date: pMatch.date,
          fee: pMatch.fee,
        },
        bank: {
          present: Boolean(bMatch),
          amount: bMatch ? bMatch.netAmount : 0,
          secondaryLine: bMatch
            ? `Batch ${bMatch.batchId} · ${bMatch.date}`
            : 'Pending adjustment',
          statusLine: bMatch ? `Status: ${bMatch.status}` : 'Unsettled delta',
          statusTone: bMatch ? 'info' : 'warning',
          date: bMatch?.date,
        },
      });
      continue;
    }

    // 4. Missing bank batch deposit (cutoff / T+1 timing)
    if (!bMatch) {
      unmatchedDelta = round2(unmatchedDelta + lRow.grossAmount);
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: lRow.txnId,
        channel: pMatch.channel || lRow.channel,
        dateLabel: formatMonthDay(pMatch.date),
        isoDate: pMatch.date,
        category: 'unmatched_deposit',
        delta: -round2(lRow.grossAmount),
        status: 'open',
        aiNote: `${pMatch.channel} settled payout batch ${batchKey || 'N/A'} on ${pMatch.date}, but no corresponding bank deposit cleared within the ±${rules.dateWindowDays} day settlement window. Likely post-cutoff T+1 deposit.`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: lRow.date,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'success',
          date: lRow.date,
        },
        processor: {
          present: true,
          amount: pMatch.netAmount,
          secondaryLine: `Fee: ${pMatch.fee.toFixed(2)} · Batch ${batchKey || 'N/A'}`,
          statusLine: `Status: ${pMatch.status}`,
          statusTone: 'success',
          date: pMatch.date,
          fee: pMatch.fee,
        },
        bank: {
          present: false,
          amount: 0,
          secondaryLine: 'No matching deposit',
          statusLine: 'Missing in bank feed',
          statusTone: 'danger',
        },
      });
      continue;
    }

    // 5. Fee discrepancy check
    const expectedFee = round2(pMatch.grossAmount * getExpectedFeeRate(pMatch.channel || lRow.channel));
    const feeDiff = round2(pMatch.fee - expectedFee);
    const feePctVariance =
      pMatch.grossAmount > 0 ? Math.abs(feeDiff / pMatch.grossAmount) * 100 : 0;

    if (
      pMatch.fee > 0 &&
      feeDiff > rules.amountTolerance &&
      feePctVariance > rules.feeVariancePct
    ) {
      feeVariance = round2(feeVariance + feeDiff);
      matchedCount++;
      matchedVolume = round2(matchedVolume + lRow.grossAmount);
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: lRow.txnId,
        channel: pMatch.channel || lRow.channel,
        dateLabel: formatMonthDay(pMatch.date),
        isoDate: pMatch.date,
        category: 'fee_mismatch',
        delta: -feeDiff,
        status: 'open',
        aiNote: `Deducted ${pMatch.channel} fee (${pMatch.fee.toFixed(2)}) exceeds expected contracted fee (${expectedFee.toFixed(2)}) by ${feeDiff.toFixed(2)} (${feePctVariance.toFixed(2)}% variance > ${rules.feeVariancePct.toFixed(2)}% threshold).`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: lRow.date,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'success',
          date: lRow.date,
        },
        processor: {
          present: true,
          amount: pMatch.netAmount,
          secondaryLine: `Fee: ${pMatch.fee.toFixed(2)} (Expected ${expectedFee.toFixed(2)})`,
          statusLine: 'Fee overcharge flagged',
          statusTone: 'warning',
          date: pMatch.date,
          fee: pMatch.fee,
        },
        bank: {
          present: true,
          amount: bMatch.netAmount,
          secondaryLine: `Batch ${bMatch.batchId} · ${bMatch.date}`,
          statusLine: `Status: ${bMatch.status}`,
          statusTone: 'success',
          date: bMatch.date,
        },
      });
      continue;
    }

    // 6. Bank date window exceeded or pending
    const dateGap = daysBetween(pMatch.date, bMatch.date);
    if (
      bMatch.status.toLowerCase().includes('pending') ||
      dateGap > rules.dateWindowDays
    ) {
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: bMatch.batchId || lRow.txnId,
        channel: bMatch.channel || 'Bank',
        dateLabel: formatMonthDay(bMatch.date),
        isoDate: bMatch.date,
        category: 'pending_bank_batch',
        delta: round2(bMatch.netAmount),
        status: 'open',
        aiNote: `Bank batch ${bMatch.batchId || lRow.txnId} is marked "${bMatch.status}" with a ${dateGap}-day lag vs processor date (${pMatch.date}). Monitor for final ACH clearance.`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: lRow.date,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'success',
        },
        processor: {
          present: true,
          amount: pMatch.netAmount,
          secondaryLine: `Fee: ${pMatch.fee.toFixed(2)}`,
          statusLine: `Status: ${pMatch.status}`,
          statusTone: 'success',
          fee: pMatch.fee,
        },
        bank: {
          present: true,
          amount: bMatch.netAmount,
          secondaryLine: `${bMatch.date} (${dateGap}d lag)`,
          statusLine: `Status: ${bMatch.status}`,
          statusTone: 'info',
          date: bMatch.date,
        },
      });
      continue;
    }

    // Fully matched 3-way
    matchedCount++;
    matchedVolume = round2(matchedVolume + lRow.grossAmount);
  }

  // Flag any bank rows marked Pending that were not yet consumed by a ledger match
  for (const bRow of bankRows) {
    if (
      bRow.batchId &&
      !usedBankBatches.has(bRow.batchId) &&
      bRow.status.toLowerCase().includes('pending')
    ) {
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: bRow.batchId,
        channel: bRow.channel || 'Bank',
        dateLabel: formatMonthDay(bRow.date),
        isoDate: bRow.date,
        category: 'pending_bank_batch',
        delta: round2(bRow.netAmount),
        status: 'open',
        aiNote: `Unlinked pending bank batch ${bRow.batchId} (${bRow.netAmount.toFixed(2)}) detected in statement. Confirm corresponding next-day payout export.`,
        resolutionNote: '',
        ledger: {
          present: false,
          amount: null,
          secondaryLine: 'Awaiting payout mapping',
          statusLine: 'Pending linkage',
          statusTone: 'info',
        },
        processor: {
          present: false,
          amount: null,
          secondaryLine: `Expected batch ${bRow.batchId}`,
          statusLine: 'In transit',
          statusTone: 'info',
        },
        bank: {
          present: true,
          amount: bRow.netAmount,
          secondaryLine: bRow.date,
          statusLine: `Status: ${bRow.status}`,
          statusTone: 'info',
          date: bRow.date,
        },
      });
    }
  }

  const totalTxns = Math.max(1, ledgerRows.length);
  const matchRatePct = round2(Math.min(100, (matchedCount / totalTxns) * 100));
  const latestIso =
    ledgerRows.map((r) => r.date).sort().reverse()[0] ?? '2026-12-25';
  const earliestIso =
    ledgerRows.map((r) => r.date).sort()[0] ?? latestIso;
  const elapsedSec = Math.max(0.2, round2((performance.now() - startedAt) / 1000));
  const uniqueChannels = Array.from(
    new Set(procRows.map((r) => r.channel).filter(Boolean))
  );
  const uniqueBanks = Array.from(
    new Set(bankRows.map((r) => r.channel).filter(Boolean))
  );

  const status =
    exceptions.length === 0
      ? 'completed'
      : exceptions.some(
          (e) =>
            e.category === 'unmatched_deposit' ||
            e.category === 'duplicate' ||
            e.category === 'fee_mismatch'
        )
      ? 'review'
      : 'progress';

  return {
    id: batchId,
    title: title.trim() || 'Custom 3-Way Settlement Run',
    periodLabel: `${formatMonthDay(earliestIso)} – ${formatMonthDay(latestIso)}`,
    dateLabel: formatShortDate(latestIso),
    isoDate: latestIso,
    status,
    runDurationSec: elapsedSec,
    ledgerFileName: ledger.fileName,
    processorLabel:
      uniqueChannels.length > 0 ? uniqueChannels.join(' + ') : 'Processor Export',
    processorFileName: processor.fileName,
    bankLabel: uniqueBanks.length > 0 ? `${uniqueBanks[0]} Statement` : 'Bank Statement',
    bankFileName: bank.fileName,
    ledgerRows: ledgerRows.length,
    processorRows: procRows.length,
    bankBatches: bankRows.length,
    totalProcessed,
    matchedCount,
    matchedVolume,
    matchRatePct,
    unmatchedDelta,
    feeVariance,
    rules,
    exceptions,
    insights: {
      duplicateClusters,
      duplicateTotal,
      duplicateSummary:
        duplicateClusters > 0
          ? `Detected ${duplicateClusters} duplicate ledger ${
              duplicateClusters === 1 ? 'entry' : 'clusters'
            } totaling ${duplicateTotal.toFixed(2)}.`
          : 'No duplicate transaction clusters detected across uploaded ledger rows.',
      estimatedHoursSaved: round2(Math.max(0.8, ledgerRows.length * 0.04)),
      hoursSavedSummary:
        'Automated client-side CSV parsing, schema normalization, and deterministic 3-way matching.',
      modelLabel: 'Deterministic + Local',
    },
  };
}
