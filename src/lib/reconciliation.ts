import type {
  AuditBatch,
  AuditException,
  CanonicalField,
  ColumnMapping,
  CsvDataset,
  CurrencyBreakdown,
  CurrencyCode,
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

  const firstHeaderRow = rawRows[0] ?? [];
  const headers = firstHeaderRow.map((h, idx) => h || `col_${idx + 1}`);
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < rawRows.length; r++) {
    const rawRow = rawRows[r];
    if (!rawRow) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const header = headers[c];
      if (!header) continue;
      obj[header] = rawRow[c] ?? '';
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
      { regex: /^(ledger|processor|gateway|bank)_ref$/i, confidence: 96 },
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
        ds.rows.find((r) => {
          const val = r[header];
          return typeof val === 'string' && val.trim().length > 0;
        })?.[header] ?? '';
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
  let trimmed = raw.trim();
  if (!trimmed) return 0;

  // Handle accounting negatives like (125.00)
  let negative = false;
  if (/^\(.*\)$/.test(trimmed)) {
    negative = true;
    trimmed = trimmed.slice(1, -1).trim();
  }

  let cleaned = trimmed.replace(/[^0-9.,\-]/g, '');
  if (!cleaned) return 0;

  // Handle European decimal commas (e.g. "1.234,56" -> "1234.56" or "15,00" -> "15.00")
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const decimals = cleaned.length - lastComma - 1;
    if (decimals === 1 || decimals === 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const n = Number.parseFloat(cleaned);
  if (!Number.isFinite(n)) return 0;
  return negative ? -Math.abs(n) : n;
}

function normalizeId(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeDate(raw: string | undefined): string {
  if (!raw) return '2026-12-18';
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch && isoMatch[1]) return isoMatch[1];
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
  ledgerRef: string;
  batchId: string;
  grossAmount: number;
  netAmount: number;
  fee: number;
  expectedFee: number;
  currency: CurrencyCode;
  date: string;
  channel: string;
  status: string;
  narration: string;
  tokens: string[];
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

const DUP_SUFFIX_REGEX = /-(DUP|DUPLICATE|RETRY|COPY|REV\d*|R\d+)$/i;

function stripDupSuffix(id: string): string {
  return id.trim().toUpperCase().replace(DUP_SUFFIX_REGEX, '');
}

const REF_TOKEN_REGEX = /\b[A-Z]{2,8}[-_][A-Z0-9]+(?:[-_][A-Z0-9]+)*\b/gi;
const ISO_DATE_TOKEN_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function extractRefTokens(text: string): string[] {
  if (!text) return [];
  const matches = text.match(REF_TOKEN_REGEX) ?? [];
  const out = new Set<string>();
  for (const m of matches) {
    const upper = m.toUpperCase();
    if (ISO_DATE_TOKEN_REGEX.test(upper)) continue;
    if (isMetadataReference(upper)) continue;
    out.add(upper);
    const stripped = stripDupSuffix(upper);
    if (stripped && stripped !== upper && !isMetadataReference(stripped)) {
      out.add(stripped);
    }
  }
  return Array.from(out);
}

function findHeaderByRegex(headers: string[], regex: RegExp): string | undefined {
  return headers.find((h) => regex.test(h.trim()));
}

function detectCurrencyToken(text: string): CurrencyCode | null {
  const upper = text.toUpperCase();
  if (/\bETB\b|\bBIRR\b/.test(upper)) return 'ETB';
  if (/\bEUR\b|€/.test(upper)) return 'EUR';
  if (/\bUSD\b|\$/.test(upper)) return 'USD';
  return null;
}

function detectRowCurrency(
  rawCurrency: string,
  amountText: string,
  narration: string,
  defaultCurrency: CurrencyCode = 'USD'
): CurrencyCode {
  return (
    detectCurrencyToken(rawCurrency) ??
    detectCurrencyToken(amountText) ??
    detectCurrencyToken(narration) ??
    defaultCurrency
  );
}

function mapRowsForSource(
  ds: CsvDataset,
  mappings: ColumnMapping[],
  defaultCurrency: CurrencyCode = 'USD'
): NormalizedRow[] {
  const fieldMap: Partial<Record<CanonicalField, string>> = {};
  for (const m of mappings) {
    if (m.source === ds.source && m.canonicalField !== 'ignore') {
      if (!fieldMap[m.canonicalField]) {
        fieldMap[m.canonicalField] = m.rawHeader;
      }
    }
  }

  // Secondary/enrichment columns discovered directly from headers
  const ledgerRefHeader = findHeaderByRegex(
    ds.headers,
    /^(ledger_ref|order_ref|order_txn_ref|external_ref|merchant_ref|original_ref|parent_ref|source_ref|linked_ref)$/i
  );
  const expectedFeeHeader = findHeaderByRegex(
    ds.headers,
    /(expected|contracted|std|standard|target|calc)[_\s-]?fee/i
  );
  const currencyHeader = findHeaderByRegex(
    ds.headers,
    /^(currency|ccy|curr|iso_currency|txn_currency)$/i
  );
  const narrationHeaders = ds.headers.filter((h) =>
    /(narration|description|desc|memo|details|particulars|remarks|note|reference_text)/i.test(
      h.trim()
    )
  );
  const altTxnHeader = findHeaderByRegex(
    ds.headers,
    /(processor|gateway|bank|provider)[_\s-]?(txn|tx|ref|id)/i
  );

  const normalized: NormalizedRow[] = [];
  for (let rowIdx = 0; rowIdx < ds.rows.length; rowIdx++) {
    const raw = ds.rows[rowIdx];
    if (!raw) continue;
    const rawTxn = fieldMap.transaction_id ? raw[fieldMap.transaction_id] : '';
    const rawAltTxn = altTxnHeader ? raw[altTxnHeader] : '';
    const rawLedgerRef = ledgerRefHeader ? raw[ledgerRefHeader] : '';
    const rawBatch = fieldMap.batch_id ? raw[fieldMap.batch_id] : '';

    const txnId = normalizeId(rawTxn || rawAltTxn);
    const ledgerRef = normalizeId(rawLedgerRef);
    const batchId = normalizeId(rawBatch);

    const grossText = fieldMap.gross_amount ? raw[fieldMap.gross_amount] ?? '' : '';
    const netText = fieldMap.net_amount ? raw[fieldMap.net_amount] ?? '' : '';
    const feeText = fieldMap.processor_fee ? raw[fieldMap.processor_fee] ?? '' : '';

    const grossRaw = parseNumber(grossText);
    const netRaw = parseNumber(netText);
    const feeRaw = parseNumber(feeText);
    const expectedFee = expectedFeeHeader
      ? Math.max(0, parseNumber(raw[expectedFeeHeader]))
      : 0;

    const grossAmount = grossRaw || (netRaw ? round2(netRaw + feeRaw) : 0);
    const netAmount = netRaw || (grossRaw ? round2(grossRaw - feeRaw) : 0);
    const fee = feeRaw || (grossRaw && netRaw ? round2(grossRaw - netRaw) : 0);

    const narration = narrationHeaders
      .map((h) => raw[h]?.trim() ?? '')
      .filter((v) => v.length > 0)
      .join(' · ');

    // Strip repeated header/metadata rows and completely blank/zero records
    const explicitRef = txnId || ledgerRef || batchId;
    if (explicitRef && isMetadataReference(explicitRef)) continue;
    if (grossAmount === 0 && netAmount === 0 && fee === 0) continue;

    // Extract reference tokens across IDs and narration/description text
    const tokenSet = new Set<string>();
    for (const candidate of [txnId, ledgerRef, batchId]) {
      if (candidate && !isMetadataReference(candidate)) {
        tokenSet.add(candidate);
        const base = stripDupSuffix(candidate);
        if (base && !isMetadataReference(base)) tokenSet.add(base);
      }
    }
    for (const tok of extractRefTokens(narration)) {
      tokenSet.add(tok);
    }

    // Never drop valid non-zero bank statement rows just because a ref column is blank
    let primaryRef = explicitRef;
    if (!primaryRef) {
      if (ds.source === 'bank') {
        const firstToken = Array.from(tokenSet)[0];
        primaryRef = firstToken || `BNK-${rowIdx + 1}`;
      } else {
        continue;
      }
    }

    const currency = detectRowCurrency(
      currencyHeader ? raw[currencyHeader] ?? '' : '',
      `${grossText} ${netText}`,
      narration,
      defaultCurrency
    );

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
      ledgerRef,
      batchId,
      grossAmount,
      netAmount,
      fee,
      expectedFee,
      currency,
      date,
      channel,
      status,
      narration,
      tokens: Array.from(tokenSet),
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
  defaultCurrency?: CurrencyCode;
}

export function runThreeWayReconciliation(
  params: RunReconciliationParams
): AuditBatch {
  const startedAt = performance.now();
  const {
    batchId,
    title,
    ledger,
    processor,
    bank,
    mappings,
    rules,
    defaultCurrency = 'USD',
  } = params;

  const ledgerRows = mapRowsForSource(ledger, mappings, defaultCurrency);
  const procRows = mapRowsForSource(processor, mappings, defaultCurrency);
  const bankRows = mapRowsForSource(bank, mappings, defaultCurrency);

  // Build multi-key processor lookup (txnId, ledgerRef, stripped dup base, tokens)
  const procByKey = new Map<string, number[]>();
  const addProcKey = (key: string, idx: number) => {
    if (!key) return;
    const list = procByKey.get(key) ?? [];
    if (!list.includes(idx)) list.push(idx);
    procByKey.set(key, list);
  };
  procRows.forEach((r, idx) => {
    addProcKey(r.txnId, idx);
    addProcKey(stripDupSuffix(r.txnId), idx);
    if (r.ledgerRef) {
      addProcKey(r.ledgerRef, idx);
      addProcKey(stripDupSuffix(r.ledgerRef), idx);
    }
    for (const tok of r.tokens) {
      addProcKey(tok, idx);
    }
  });

  // Build multi-key bank lookup (batchId, txnId, narration tokens)
  const bankByBatch = new Map<string, number[]>();
  const bankByToken = new Map<string, number[]>();
  const addBankMap = (map: Map<string, number[]>, key: string, idx: number) => {
    if (!key) return;
    const list = map.get(key) ?? [];
    if (!list.includes(idx)) list.push(idx);
    map.set(key, list);
  };
  bankRows.forEach((b, idx) => {
    if (b.batchId) addBankMap(bankByBatch, b.batchId, idx);
    addBankMap(bankByToken, b.txnId, idx);
    if (b.ledgerRef) addBankMap(bankByToken, b.ledgerRef, idx);
    for (const tok of b.tokens) {
      addBankMap(bankByToken, tok, idx);
    }
  });

  const usedProcIndices = new Set<number>();
  const usedBankIndices = new Set<number>();
  const seenLedgerIds = new Map<string, number>();
  const exceptions: AuditException[] = [];

  // Per-currency accumulators (never sum USD + ETB blindly!)
  type CurrencyAcc = {
    currency: CurrencyCode;
    ledgerRows: number;
    matchedCount: number;
    totalProcessed: number;
    matchedVolume: number;
    unmatchedDelta: number;
    feeVariance: number;
    exceptionCount: number;
    ledgerExceptionsCount: number;
    standaloneAnomaliesCount: number;
  };
  const currencyMap = new Map<CurrencyCode, CurrencyAcc>();
  const getCurrencyAcc = (ccy: CurrencyCode): CurrencyAcc => {
    const existing = currencyMap.get(ccy);
    if (existing) return existing;
    const created: CurrencyAcc = {
      currency: ccy,
      ledgerRows: 0,
      matchedCount: 0,
      totalProcessed: 0,
      matchedVolume: 0,
      unmatchedDelta: 0,
      feeVariance: 0,
      exceptionCount: 0,
      ledgerExceptionsCount: 0,
      standaloneAnomaliesCount: 0,
    };
    currencyMap.set(ccy, created);
    return created;
  };

  let duplicateClusters = 0;
  let duplicateTotal = 0;

  const findBankMatch = (
    lRow: NormalizedRow,
    pMatch?: NormalizedRow
  ): { row: NormalizedRow; index: number } | null => {
    // 1. Exact batch ID match
    const batchKeys = [pMatch?.batchId, lRow.batchId].filter(
      (k): k is string => Boolean(k)
    );
    for (const bk of batchKeys) {
      const hits = bankByBatch.get(bk);
      const firstHit = hits?.[0];
      if (firstHit !== undefined) {
        const hitRow = bankRows[firstHit];
        if (hitRow) {
          return { row: hitRow, index: firstHit };
        }
      }
    }

    // 2. Direct reference & narration token match
    const candidateTokens = new Set<string>([
      lRow.txnId,
      stripDupSuffix(lRow.txnId),
      ...lRow.tokens,
    ]);
    if (lRow.ledgerRef) candidateTokens.add(lRow.ledgerRef);
    if (pMatch) {
      candidateTokens.add(pMatch.txnId);
      candidateTokens.add(stripDupSuffix(pMatch.txnId));
      if (pMatch.ledgerRef) candidateTokens.add(pMatch.ledgerRef);
      for (const t of pMatch.tokens) candidateTokens.add(t);
    }

    for (const tok of candidateTokens) {
      const hits = bankByToken.get(tok);
      const firstHit = hits?.[0];
      if (hits && firstHit !== undefined) {
        // Prefer same-currency bank hit if multiple exist
        const sameCcyIdx =
          hits.find((idx) => bankRows[idx]?.currency === lRow.currency) ??
          firstHit;
        const hitRow = bankRows[sameCcyIdx];
        if (hitRow) {
          return { row: hitRow, index: sameCcyIdx };
        }
      }
    }

    // 3. Fallback: amount + date window match on unlinked same-currency bank row
    const targetAmt = pMatch ? pMatch.netAmount : lRow.netAmount;
    const refDate = pMatch ? pMatch.date : lRow.date;
    for (let idx = 0; idx < bankRows.length; idx++) {
      const b = bankRows[idx];
      if (!b || usedBankIndices.has(idx)) continue;
      if (b.currency !== lRow.currency) continue;
      if (
        Math.abs(b.netAmount - targetAmt) <= rules.amountTolerance &&
        daysBetween(b.date, refDate) <= rules.dateWindowDays
      ) {
        return { row: b, index: idx };
      }
    }

    return null;
  };

  // Optional payout_batch aggregation branch:
  // Groups ledger, processor, and bank rows by (batchId, currency) when batch IDs exist.
  // Any ledger rows without a batchId gracefully fall through to row-level matching below.
  const handledLedgerIndices = new Set<number>();
  if (rules.primaryKeyStrategy === 'payout_batch') {
    const ledgerBatches = new Map<
      string,
      { batchKey: string; currency: CurrencyCode; indices: number[] }
    >();
    ledgerRows.forEach((row, idx) => {
      if (!row.batchId) return;
      const mapKey = `${row.currency}::${row.batchId}`;
      const existing = ledgerBatches.get(mapKey);
      if (existing) {
        existing.indices.push(idx);
      } else {
        ledgerBatches.set(mapKey, {
          batchKey: row.batchId,
          currency: row.currency,
          indices: [idx],
        });
      }
    });

    for (const group of ledgerBatches.values()) {
      const groupLedger = group.indices
        .map((idx) => ledgerRows[idx])
        .filter((r): r is NormalizedRow => Boolean(r));
      if (groupLedger.length === 0) continue;

      const matchingProcIndices = procRows
        .map((pr, idx) => ({ pr, idx }))
        .filter(
          ({ pr, idx }) =>
            !usedProcIndices.has(idx) &&
            pr.currency === group.currency &&
            pr.batchId === group.batchKey
        )
        .map(({ idx }) => idx);

      // If no processor rows share this batchId, fall back to row-level matching for these rows
      if (matchingProcIndices.length === 0) continue;

      const matchingBankIndices = bankRows
        .map((br, idx) => ({ br, idx }))
        .filter(
          ({ br, idx }) =>
            !usedBankIndices.has(idx) &&
            br.currency === group.currency &&
            (br.batchId === group.batchKey || br.tokens.includes(group.batchKey))
        )
        .map(({ idx }) => idx);

      const groupProc = matchingProcIndices
        .map((idx) => procRows[idx])
        .filter((r): r is NormalizedRow => Boolean(r));
      const groupBank = matchingBankIndices
        .map((idx) => bankRows[idx])
        .filter((r): r is NormalizedRow => Boolean(r));

      group.indices.forEach((idx) => {
        handledLedgerIndices.add(idx);
      });
      matchingProcIndices.forEach((idx) => {
        usedProcIndices.add(idx);
      });
      matchingBankIndices.forEach((idx) => {
        usedBankIndices.add(idx);
      });

      const acc = getCurrencyAcc(group.currency);
      const ledgerGross = round2(
        groupLedger.reduce((sum, r) => sum + r.grossAmount, 0)
      );
      const procGross = round2(
        groupProc.reduce((sum, r) => sum + r.grossAmount, 0)
      );
      const procFee = round2(groupProc.reduce((sum, r) => sum + r.fee, 0));
      const procNet = round2(
        groupProc.reduce((sum, r) => sum + r.netAmount, 0)
      );
      const expectedBatchFee = round2(
        groupProc.reduce(
          (sum, r, i) =>
            sum +
            (r.expectedFee > 0
              ? r.expectedFee
              : (groupLedger[i]?.expectedFee ?? 0) > 0
              ? (groupLedger[i]?.expectedFee ?? 0)
              : round2(r.grossAmount * getExpectedFeeRate(r.channel))),
          0
        )
      );
      const bankNet = round2(
        groupBank.reduce((sum, r) => sum + r.netAmount, 0)
      );
      const latestLedgerDate =
        groupLedger.map((r) => r.date).sort().reverse()[0] ?? '2026-12-18';
      const latestProcDate =
        groupProc.map((r) => r.date).sort().reverse()[0] ?? latestLedgerDate;
      const latestBankDate =
        groupBank.map((r) => r.date).sort().reverse()[0] ?? latestProcDate;
      const channelLabel =
        Array.from(new Set(groupProc.map((r) => r.channel).filter(Boolean))).join(
          ' + '
        ) ||
        groupLedger[0]?.channel ||
        'Gateway';
      const bankChannelLabel = groupBank[0]?.channel || 'Bank';

      acc.ledgerRows += groupLedger.length;
      acc.totalProcessed = round2(acc.totalProcessed + ledgerGross);

      if (groupBank.length === 0) {
        acc.unmatchedDelta = round2(acc.unmatchedDelta + procNet);
        acc.exceptionCount++;
        acc.ledgerExceptionsCount += groupLedger.length;
        exceptions.push({
          id: `exc-${batchId}-${exceptions.length + 1}`,
          batchId,
          referenceId: group.batchKey,
          channel: channelLabel,
          dateLabel: formatMonthDay(latestProcDate),
          isoDate: latestProcDate,
          category: 'unmatched_deposit',
          delta: -round2(procNet),
          status: 'open',
          currency: group.currency,
          aiNote: `Payout batch ${group.batchKey} aggregates ${groupLedger.length} ledger rows (${group.currency} ${ledgerGross.toFixed(
            2
          )}) and ${groupProc.length} processor rows (${group.currency} ${procNet.toFixed(
            2
          )} net), but no matching bank deposit cleared within ±${rules.dateWindowDays} days.`,
          resolutionNote: '',
          ledger: {
            present: true,
            amount: ledgerGross,
            secondaryLine: `${groupLedger.length} rows · ${latestLedgerDate}`,
            statusLine: 'Batch grouped',
            statusTone: 'success',
            date: latestLedgerDate,
            reference: group.batchKey,
          },
          processor: {
            present: true,
            amount: procNet,
            secondaryLine: `${groupProc.length} rows · Fee ${procFee.toFixed(2)}`,
            statusLine: 'Awaiting bank deposit',
            statusTone: 'warning',
            date: latestProcDate,
            fee: procFee,
          },
          bank: {
            present: false,
            amount: 0,
            secondaryLine: 'No matching batch deposit',
            statusLine: 'Missing in bank feed',
            statusTone: 'danger',
          },
        });
        continue;
      }

      const bankHasPending = groupBank.some((b) =>
        b.status.toLowerCase().includes('pending')
      );
      const dateLag = daysBetween(latestProcDate, latestBankDate);
      const netDiff = round2(bankNet - procNet);
      const grossDiff = round2(procGross - ledgerGross);
      const feeDiff = round2(procFee - expectedBatchFee);
      const feePctVariance =
        procGross > 0 ? Math.abs(feeDiff / procGross) * 100 : 0;

      if (Math.abs(grossDiff) > rules.amountTolerance) {
        acc.unmatchedDelta = round2(acc.unmatchedDelta + Math.abs(grossDiff));
        acc.exceptionCount++;
        acc.ledgerExceptionsCount += groupLedger.length;
        exceptions.push({
          id: `exc-${batchId}-${exceptions.length + 1}`,
          batchId,
          referenceId: group.batchKey,
          channel: channelLabel,
          dateLabel: formatMonthDay(latestProcDate),
          isoDate: latestProcDate,
          category: grossDiff < 0 ? 'partial_refund' : 'duplicate',
          delta: grossDiff,
          status: 'open',
          currency: group.currency,
          aiNote: `Payout batch ${group.batchKey} gross mismatch: ${groupLedger.length} ledger rows total ${group.currency} ${ledgerGross.toFixed(
            2
          )} vs ${groupProc.length} processor rows totaling ${group.currency} ${procGross.toFixed(
            2
          )} (delta ${grossDiff.toFixed(2)}).`,
          resolutionNote: '',
          ledger: {
            present: true,
            amount: ledgerGross,
            secondaryLine: `${groupLedger.length} rows · ${latestLedgerDate}`,
            statusLine: 'Batch total',
            statusTone: 'info',
            date: latestLedgerDate,
            reference: group.batchKey,
          },
          processor: {
            present: true,
            amount: procNet,
            secondaryLine: `${groupProc.length} rows · Gross ${procGross.toFixed(2)}`,
            statusLine: grossDiff < 0 ? 'Shortfall detected' : 'Over-reported gross',
            statusTone: grossDiff < 0 ? 'warning' : 'danger',
            date: latestProcDate,
            fee: procFee,
          },
          bank: {
            present: true,
            amount: bankNet,
            secondaryLine: `${groupBank.length} deposit(s) · ${latestBankDate}`,
            statusLine: `Status: ${groupBank[0]?.status ?? 'Cleared'}`,
            statusTone: 'info',
            date: latestBankDate,
          },
        });
        continue;
      }

      if (Math.abs(netDiff) > rules.amountTolerance) {
        acc.unmatchedDelta = round2(acc.unmatchedDelta + Math.abs(netDiff));
        acc.exceptionCount++;
        acc.ledgerExceptionsCount += groupLedger.length;
        exceptions.push({
          id: `exc-${batchId}-${exceptions.length + 1}`,
          batchId,
          referenceId: group.batchKey,
          channel: channelLabel,
          dateLabel: formatMonthDay(latestBankDate),
          isoDate: latestBankDate,
          category: netDiff < 0 ? 'partial_refund' : 'unmatched_deposit',
          delta: netDiff,
          status: 'open',
          currency: group.currency,
          aiNote: `Payout batch ${group.batchKey} net deposit mismatch: bank credited ${group.currency} ${bankNet.toFixed(
            2
          )} vs aggregated processor net ${group.currency} ${procNet.toFixed(
            2
          )} (delta ${netDiff.toFixed(2)}).`,
          resolutionNote: '',
          ledger: {
            present: true,
            amount: ledgerGross,
            secondaryLine: `${groupLedger.length} rows · ${latestLedgerDate}`,
            statusLine: 'Batch total',
            statusTone: 'success',
            date: latestLedgerDate,
            reference: group.batchKey,
          },
          processor: {
            present: true,
            amount: procNet,
            secondaryLine: `${groupProc.length} rows · Fee ${procFee.toFixed(2)}`,
            statusLine: 'Expected net payout',
            statusTone: 'info',
            date: latestProcDate,
            fee: procFee,
          },
          bank: {
            present: true,
            amount: bankNet,
            secondaryLine: `${bankChannelLabel} · ${latestBankDate}`,
            statusLine: 'Deposit variance',
            statusTone: 'warning',
            date: latestBankDate,
          },
        });
        continue;
      }

      if (
        procFee > 0 &&
        Math.abs(feeDiff) > rules.amountTolerance &&
        feePctVariance > rules.feeVariancePct
      ) {
        acc.feeVariance = round2(acc.feeVariance + Math.abs(feeDiff));
        acc.exceptionCount++;
        acc.ledgerExceptionsCount += groupLedger.length;
        exceptions.push({
          id: `exc-${batchId}-${exceptions.length + 1}`,
          batchId,
          referenceId: group.batchKey,
          channel: channelLabel,
          dateLabel: formatMonthDay(latestProcDate),
          isoDate: latestProcDate,
          category: 'fee_mismatch',
          delta: -feeDiff,
          status: 'open',
          currency: group.currency,
          aiNote: `Payout batch ${group.batchKey} matched bank deposit (${group.currency} ${bankNet.toFixed(
            2
          )}), but aggregated fee ${procFee.toFixed(
            2
          )} differs from expected ${expectedBatchFee.toFixed(2)} by ${feeDiff.toFixed(
            2
          )} (${feePctVariance.toFixed(2)}% > ${rules.feeVariancePct.toFixed(2)}%).`,
          resolutionNote: '',
          ledger: {
            present: true,
            amount: ledgerGross,
            secondaryLine: `${groupLedger.length} rows · ${latestLedgerDate}`,
            statusLine: 'Batch total',
            statusTone: 'success',
            date: latestLedgerDate,
            reference: group.batchKey,
          },
          processor: {
            present: true,
            amount: procNet,
            secondaryLine: `Fee ${procFee.toFixed(2)} (Expected ${expectedBatchFee.toFixed(2)})`,
            statusLine: 'Batch fee variance',
            statusTone: 'warning',
            date: latestProcDate,
            fee: procFee,
          },
          bank: {
            present: true,
            amount: bankNet,
            secondaryLine: `${bankChannelLabel} · ${latestBankDate}`,
            statusLine: `Status: ${groupBank[0]?.status ?? 'Cleared'}`,
            statusTone: 'success',
            date: latestBankDate,
          },
        });
        continue;
      }

      if (bankHasPending || dateLag > rules.dateWindowDays) {
        acc.exceptionCount++;
        acc.ledgerExceptionsCount += groupLedger.length;
        exceptions.push({
          id: `exc-${batchId}-${exceptions.length + 1}`,
          batchId,
          referenceId: group.batchKey,
          channel: bankChannelLabel,
          dateLabel: formatMonthDay(latestBankDate),
          isoDate: latestBankDate,
          category: 'pending_bank_batch',
          delta: bankNet,
          status: 'open',
          currency: group.currency,
          aiNote: `Payout batch ${group.batchKey} (${group.currency} ${bankNet.toFixed(
            2
          )}) is pending or settled ${dateLag}d after processor date (limit ±${rules.dateWindowDays} days).`,
          resolutionNote: '',
          ledger: {
            present: true,
            amount: ledgerGross,
            secondaryLine: `${groupLedger.length} rows · ${latestLedgerDate}`,
            statusLine: 'Batch total',
            statusTone: 'success',
          },
          processor: {
            present: true,
            amount: procNet,
            secondaryLine: `${groupProc.length} rows · Fee ${procFee.toFixed(2)}`,
            statusLine: 'Settled',
            statusTone: 'success',
            fee: procFee,
          },
          bank: {
            present: true,
            amount: bankNet,
            secondaryLine: `${latestBankDate} (${dateLag}d lag)`,
            statusLine: bankHasPending ? 'Status: Pending' : 'Window exceeded',
            statusTone: 'info',
            date: latestBankDate,
          },
        });
        continue;
      }

      acc.matchedCount += groupLedger.length;
      acc.matchedVolume = round2(acc.matchedVolume + ledgerGross);
    }
  }

  for (let i = 0; i < ledgerRows.length; i++) {
    if (handledLedgerIndices.has(i)) continue;
    const lRow = ledgerRows[i];
    if (!lRow) continue;
    const acc = getCurrencyAcc(lRow.currency);
    acc.ledgerRows++;
    acc.totalProcessed = round2(acc.totalProcessed + lRow.grossAmount);

    const seenCount = (seenLedgerIds.get(lRow.txnId) ?? 0) + 1;
    seenLedgerIds.set(lRow.txnId, seenCount);

    // Gather all matching processor rows for this ledger entry
    const procHitSet = new Set<number>();
    const ledgerKeys = [
      lRow.txnId,
      stripDupSuffix(lRow.txnId),
      lRow.ledgerRef,
      ...lRow.tokens,
    ].filter((k): k is string => Boolean(k));
    for (const k of ledgerKeys) {
      const hits = procByKey.get(k);
      if (hits) {
        for (const h of hits) {
          const candidateProc = procRows[h];
          if (!candidateProc || candidateProc.currency !== lRow.currency) continue;
          if (
            candidateProc.txnId === lRow.txnId ||
            stripDupSuffix(candidateProc.txnId) === stripDupSuffix(lRow.txnId) ||
            (candidateProc.ledgerRef &&
              (candidateProc.ledgerRef === lRow.txnId ||
                candidateProc.ledgerRef === lRow.ledgerRef))
          ) {
            procHitSet.add(h);
          }
        }
      }
    }

    let matchedProcIndices = Array.from(procHitSet);
    if (
      matchedProcIndices.length === 0 &&
      rules.primaryKeyStrategy === 'normalized_ref_amount'
    ) {
      const fallbackIdx = procRows.findIndex(
        (pr, idx) =>
          !usedProcIndices.has(idx) &&
          pr.currency === lRow.currency &&
          Math.abs(pr.grossAmount - lRow.grossAmount) <= rules.amountTolerance &&
          daysBetween(pr.date, lRow.date) <= rules.dateWindowDays
      );
      if (fallbackIdx >= 0) matchedProcIndices = [fallbackIdx];
    }

    const firstMatchedProcIdx = matchedProcIndices[0];

    // 1. Check duplicate ledger entry
    if (seenCount > 1) {
      const pFirst =
        firstMatchedProcIdx !== undefined
          ? procRows[firstMatchedProcIdx]
          : undefined;
      const bFound = findBankMatch(lRow, pFirst);
      duplicateClusters++;
      duplicateTotal = round2(duplicateTotal + lRow.grossAmount);
      acc.unmatchedDelta = round2(acc.unmatchedDelta + lRow.grossAmount);
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;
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
        currency: lRow.currency,
        aiNote: `Duplicate ledger row #${seenCount} detected for ${lRow.txnId} (${lRow.currency} ${lRow.grossAmount.toFixed(
          2
        )}). Processor shows ${matchedProcIndices.length} matching ${
          matchedProcIndices.length === 1 ? 'record' : 'records'
        }${bFound ? ` and bank reflects ${bFound.row.netAmount.toFixed(2)} on ${bFound.row.date}` : ''}.`,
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
          present: Boolean(pFirst),
          amount: pFirst ? pFirst.netAmount : 0,
          secondaryLine: pFirst
            ? `${pFirst.txnId} · ${matchedProcIndices.length} settlement(s)`
            : 'No matching processor row',
          statusLine: pFirst ? `Status: ${pFirst.status}` : 'Missing',
          statusTone: pFirst ? 'warning' : 'danger',
          ...(pFirst ? { date: pFirst.date } : {}),
        },
        bank: {
          present: Boolean(bFound),
          amount: bFound ? bFound.row.netAmount : 0,
          secondaryLine: bFound
            ? `${bFound.row.batchId || bFound.row.txnId} · ${bFound.row.date}`
            : 'No duplicate bank credit',
          statusLine: bFound ? `Status: ${bFound.row.status}` : 'Ledger overstated',
          statusTone: bFound ? 'warning' : 'danger',
          ...(bFound ? { date: bFound.row.date } : {}),
        },
      });
      continue;
    }

    // 2. Duplicate processor charges (e.g., TB-8802 & TB-8802-DUP sharing ledger_ref ETH-3002)
    if (matchedProcIndices.length > 1) {
      const pList = matchedProcIndices
        .map((idx) => {
          usedProcIndices.add(idx);
          return procRows[idx];
        })
        .filter((r): r is NormalizedRow => Boolean(r));
      const pPrimary = pList[0];
      const pExtra = pList.slice(1);
      const firstExtra = pExtra[0];
      if (!pPrimary || !firstExtra) continue;

      const extraGross = round2(pExtra.reduce((s, r) => s + r.grossAmount, 0));
      const bFound = findBankMatch(lRow, pPrimary);
      if (bFound) usedBankIndices.add(bFound.index);

      duplicateClusters++;
      duplicateTotal = round2(duplicateTotal + extraGross);
      acc.unmatchedDelta = round2(acc.unmatchedDelta + extraGross);
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;

      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: firstExtra.txnId,
        channel: pPrimary.channel || lRow.channel,
        dateLabel: formatMonthDay(firstExtra.date),
        isoDate: firstExtra.date,
        category: 'duplicate',
        delta: -extraGross,
        status: 'open',
        currency: lRow.currency,
        aiNote: `Duplicate processor charges detected for ${lRow.txnId}: ${pList
          .map((p) => `${p.txnId} (${p.currency} ${p.grossAmount.toFixed(2)})`)
          .join(', ')}. Ledger holds 1 entry (${lRow.currency} ${lRow.grossAmount.toFixed(
          2
        )})${
          bFound
            ? `; bank statement shows ${bFound.row.netAmount.toFixed(2)} on ${bFound.row.date}${
                bFound.row.narration ? ` (${bFound.row.narration.slice(0, 60)})` : ''
              }`
            : '; no bank deposit linked yet'
        }.`,
        resolutionNote: '',
        ledger: {
          present: true,
          amount: lRow.grossAmount,
          secondaryLine: `${lRow.txnId} · ${lRow.date}`,
          statusLine: `Status: ${lRow.status}`,
          statusTone: 'success',
          date: lRow.date,
          reference: lRow.txnId,
        },
        processor: {
          present: true,
          amount: round2(pList.reduce((s, r) => s + r.netAmount, 0)),
          secondaryLine: `${pList.map((p) => p.txnId).join(' + ')}`,
          statusLine: `${pList.length} charges matched same ref`,
          statusTone: 'danger',
          date: pPrimary.date,
          fee: round2(pList.reduce((s, r) => s + r.fee, 0)),
        },
        bank: {
          present: Boolean(bFound),
          amount: bFound ? bFound.row.netAmount : 0,
          secondaryLine: bFound
            ? `${bFound.row.batchId || bFound.row.txnId} · ${bFound.row.date}`
            : 'No matching bank deposit',
          statusLine: bFound ? `Status: ${bFound.row.status}` : 'Unsettled',
          statusTone: bFound ? 'warning' : 'danger',
          ...(bFound ? { date: bFound.row.date } : {}),
        },
      });
      continue;
    }

    const pMatch =
      firstMatchedProcIdx !== undefined
        ? procRows[firstMatchedProcIdx]
        : undefined;
    if (firstMatchedProcIdx !== undefined) {
      usedProcIndices.add(firstMatchedProcIdx);
    }

    const bFound = findBankMatch(lRow, pMatch);
    const bMatch = bFound?.row;
    if (bFound) {
      usedBankIndices.add(bFound.index);
    }

    // 3. Missing in processor (note actual bank evidence if bank row IS present!)
    if (!pMatch) {
      acc.unmatchedDelta = round2(acc.unmatchedDelta + lRow.grossAmount);
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;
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
        currency: lRow.currency,
        aiNote: bMatch
          ? `Transaction ${lRow.txnId} (${lRow.currency} ${lRow.grossAmount.toFixed(
              2
            )}) is present in ledger and matched in bank (${bMatch.currency} ${bMatch.netAmount.toFixed(
              2
            )} on ${bMatch.date}), but no processor settlement row was found within ±${rules.dateWindowDays} days.`
          : `Transaction ${lRow.txnId} (${lRow.currency} ${lRow.grossAmount.toFixed(
              2
            )}, ${lRow.channel}) appears in the ledger with no matching processor row or bank deposit within ±${rules.dateWindowDays} days.`,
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
          present: Boolean(bMatch),
          amount: bMatch ? bMatch.netAmount : 0,
          secondaryLine: bMatch
            ? `${bMatch.batchId || bMatch.txnId} · ${bMatch.date}`
            : 'No matching deposit',
          statusLine: bMatch ? `Status: ${bMatch.status}` : 'Unsettled',
          statusTone: bMatch ? 'info' : 'danger',
          ...(bMatch ? { date: bMatch.date } : {}),
        },
      });
      continue;
    }

    // 4. Partial refund / net payout shortfall check
    const expectedNetAfterFee = round2(lRow.grossAmount - pMatch.fee);
    const netShortfall =
      pMatch.netAmount > 0 && pMatch.fee > 0
        ? round2(expectedNetAfterFee - pMatch.netAmount)
        : 0;
    const isPartialRefund =
      pMatch.status.toLowerCase().includes('refund') ||
      (lRow.grossAmount > 0 &&
        lRow.grossAmount - pMatch.grossAmount > rules.amountTolerance &&
        pMatch.grossAmount > 0 &&
        pMatch.grossAmount < lRow.grossAmount) ||
      (lRow.grossAmount > 0 &&
        netShortfall > Math.max(rules.amountTolerance, 0.5) &&
        !pMatch.status.toLowerCase().includes('fee'));

    if (isPartialRefund) {
      const delta =
        lRow.grossAmount - pMatch.grossAmount > rules.amountTolerance
          ? round2(pMatch.grossAmount - lRow.grossAmount)
          : -netShortfall;
      acc.unmatchedDelta = round2(acc.unmatchedDelta + Math.abs(delta));
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;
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
        currency: lRow.currency,
        aiNote: `Processor ${pMatch.txnId} shows reduced/refunded payout (${pMatch.currency} ${pMatch.netAmount.toFixed(
          2
        )} net / ${pMatch.grossAmount.toFixed(2)} gross vs ${lRow.currency} ${lRow.grossAmount.toFixed(
          2
        )} ledger gross, status "${pMatch.status}")${
          bMatch
            ? `. Bank statement reflects ${bMatch.currency} ${bMatch.netAmount.toFixed(2)} on ${bMatch.date}`
            : ''
        }. Reconcile against refund credit note.`,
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
          secondaryLine: `${pMatch.txnId} · Fee ${pMatch.fee.toFixed(2)} · Gross ${pMatch.grossAmount.toFixed(2)}`,
          statusLine: `Status: ${pMatch.status}`,
          statusTone: 'warning',
          date: pMatch.date,
          fee: pMatch.fee,
        },
        bank: {
          present: Boolean(bMatch),
          amount: bMatch ? bMatch.netAmount : 0,
          secondaryLine: bMatch
            ? `${bMatch.batchId || bMatch.txnId} · ${bMatch.date}`
            : 'Pending adjustment',
          statusLine: bMatch ? `Status: ${bMatch.status}` : 'Unsettled delta',
          statusTone: bMatch ? 'info' : 'warning',
          ...(bMatch ? { date: bMatch.date } : {}),
        },
      });
      continue;
    }

    // 5. Missing bank batch deposit (cutoff / T+1 timing)
    if (!bMatch) {
      acc.unmatchedDelta = round2(acc.unmatchedDelta + lRow.grossAmount);
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;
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
        currency: lRow.currency,
        aiNote: `Ledger and ${pMatch.channel} (${pMatch.txnId}, ${pMatch.currency} ${pMatch.netAmount.toFixed(
          2
        )} net on ${pMatch.date}) matched, but no corresponding bank deposit cleared within ±${rules.dateWindowDays} days. Likely post-cutoff T+1 settlement.`,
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
          secondaryLine: `${pMatch.txnId} · Fee ${pMatch.fee.toFixed(2)}`,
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

    // 6. Fee discrepancy check (prefer explicit expected_fee column over rate guess)
    const expectedFee =
      pMatch.expectedFee > 0
        ? pMatch.expectedFee
        : lRow.expectedFee > 0
        ? lRow.expectedFee
        : round2(
            pMatch.grossAmount * getExpectedFeeRate(pMatch.channel || lRow.channel)
          );
    const feeDiff = round2(pMatch.fee - expectedFee);
    const feePctVariance =
      pMatch.grossAmount > 0 ? Math.abs(feeDiff / pMatch.grossAmount) * 100 : 0;

    if (
      pMatch.fee > 0 &&
      Math.abs(feeDiff) > rules.amountTolerance &&
      feePctVariance > rules.feeVariancePct
    ) {
      acc.feeVariance = round2(acc.feeVariance + Math.abs(feeDiff));
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;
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
        currency: lRow.currency,
        aiNote: `Matched across all 3 legs (${pMatch.txnId} → bank ${bMatch.currency} ${bMatch.netAmount.toFixed(
          2
        )} on ${bMatch.date}), but deducted ${pMatch.channel} fee (${pMatch.currency} ${pMatch.fee.toFixed(
          2
        )}) differs from expected fee (${expectedFee.toFixed(2)}) by ${feeDiff.toFixed(
          2
        )} (${feePctVariance.toFixed(2)}% > ${rules.feeVariancePct.toFixed(2)}% threshold).`,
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
          statusLine: 'Fee variance flagged',
          statusTone: 'warning',
          date: pMatch.date,
          fee: pMatch.fee,
        },
        bank: {
          present: true,
          amount: bMatch.netAmount,
          secondaryLine: `${bMatch.batchId || bMatch.txnId} · ${bMatch.date}`,
          statusLine: `Status: ${bMatch.status}`,
          statusTone: 'success',
          date: bMatch.date,
        },
      });
      continue;
    }

    // 7. Bank date window exceeded or pending status
    const dateGap = daysBetween(pMatch.date, bMatch.date);
    if (
      bMatch.status.toLowerCase().includes('pending') ||
      dateGap > rules.dateWindowDays
    ) {
      acc.exceptionCount++;
      acc.ledgerExceptionsCount++;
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
        currency: lRow.currency,
        aiNote: `Bank record ${bMatch.batchId || bMatch.txnId} (${bMatch.currency} ${bMatch.netAmount.toFixed(
          2
        )}) is marked "${bMatch.status}" with a ${dateGap}-day lag vs processor date ${pMatch.date} (limit ±${rules.dateWindowDays} days)${
          bMatch.narration ? ` · "${bMatch.narration.slice(0, 60)}"` : ''
        }.`,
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
          secondaryLine: `${pMatch.txnId} · Fee ${pMatch.fee.toFixed(2)}`,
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
    acc.matchedCount++;
    acc.matchedVolume = round2(acc.matchedVolume + lRow.grossAmount);
  }

  // Flag standalone duplicate processor rows that share a base ref or ledger_ref with another processor row
  procRows.forEach((pRow, idx) => {
    if (usedProcIndices.has(idx)) return;
    const baseKey = stripDupSuffix(pRow.txnId);
    const hasSibling = procRows.some(
      (other, otherIdx) =>
        otherIdx !== idx &&
        (stripDupSuffix(other.txnId) === baseKey ||
          (pRow.ledgerRef && other.ledgerRef === pRow.ledgerRef))
    );
    if (!hasSibling) return;

    const acc = getCurrencyAcc(pRow.currency);
    duplicateClusters++;
    duplicateTotal = round2(duplicateTotal + pRow.grossAmount);
    acc.unmatchedDelta = round2(acc.unmatchedDelta + pRow.grossAmount);
    acc.exceptionCount++;
    acc.standaloneAnomaliesCount++;
    exceptions.push({
      id: `exc-${batchId}-${exceptions.length + 1}`,
      batchId,
      referenceId: pRow.txnId,
      channel: pRow.channel,
      dateLabel: formatMonthDay(pRow.date),
      isoDate: pRow.date,
      category: 'duplicate',
      delta: -round2(pRow.grossAmount),
      status: 'open',
      currency: pRow.currency,
      isStandaloneAnomaly: true,
      aiNote: `Duplicate processor entry ${pRow.txnId} (${pRow.currency} ${pRow.grossAmount.toFixed(
        2
      )}) shares reference ${pRow.ledgerRef || baseKey} with an earlier processor charge.`,
      resolutionNote: '',
      ledger: {
        present: false,
        amount: 0,
        secondaryLine: pRow.ledgerRef ? `Ref: ${pRow.ledgerRef}` : 'Single entry',
        statusLine: 'No duplicate ledger entry',
        statusTone: 'warning',
      },
      processor: {
        present: true,
        amount: pRow.netAmount,
        secondaryLine: `${pRow.txnId} · Fee ${pRow.fee.toFixed(2)}`,
        statusLine: `Status: ${pRow.status}`,
        statusTone: 'danger',
        date: pRow.date,
        fee: pRow.fee,
      },
      bank: {
        present: false,
        amount: 0,
        secondaryLine: 'Verify duplicate charge reversal',
        statusLine: 'Review required',
        statusTone: 'danger',
      },
    });
  });

  // Flag unlinked bank rows marked Pending
  bankRows.forEach((bRow, idx) => {
    if (
      !usedBankIndices.has(idx) &&
      bRow.status.toLowerCase().includes('pending')
    ) {
      const acc = getCurrencyAcc(bRow.currency);
      acc.exceptionCount++;
      acc.standaloneAnomaliesCount++;
      exceptions.push({
        id: `exc-${batchId}-${exceptions.length + 1}`,
        batchId,
        referenceId: bRow.batchId || bRow.txnId,
        channel: bRow.channel || 'Bank',
        dateLabel: formatMonthDay(bRow.date),
        isoDate: bRow.date,
        category: 'pending_bank_batch',
        delta: round2(bRow.netAmount),
        status: 'open',
        currency: bRow.currency,
        isStandaloneAnomaly: true,
        aiNote: `Unlinked pending bank record ${bRow.batchId || bRow.txnId} (${bRow.currency} ${bRow.netAmount.toFixed(
          2
        )}) detected in statement${
          bRow.narration ? ` · "${bRow.narration.slice(0, 60)}"` : ''
        }. Confirm corresponding next-day payout export.`,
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
          secondaryLine: `Expected ${bRow.batchId || bRow.txnId}`,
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
  });

  // Finalize per-currency breakdowns (largest ledger count first, USD tie-breaker)
  const currencyBreakdowns: CurrencyBreakdown[] = Array.from(currencyMap.values())
    .sort((a, b) => {
      if (b.ledgerRows !== a.ledgerRows) return b.ledgerRows - a.ledgerRows;
      if (a.currency === 'USD') return -1;
      if (b.currency === 'USD') return 1;
      return a.currency.localeCompare(b.currency);
    })
    .map((acc) => ({
      ...acc,
      matchRatePct:
        acc.ledgerRows > 0
          ? round2(Math.min(100, (acc.matchedCount / acc.ledgerRows) * 100))
          : 0,
    }));

  const primary = currencyBreakdowns[0] ?? {
    currency: 'USD' as CurrencyCode,
    ledgerRows: 0,
    matchedCount: 0,
    totalProcessed: 0,
    matchedVolume: 0,
    matchRatePct: 0,
    unmatchedDelta: 0,
    feeVariance: 0,
    exceptionCount: 0,
    ledgerExceptionsCount: 0,
    standaloneAnomaliesCount: 0,
  };

  const totalMatchedCount = currencyBreakdowns.reduce(
    (s, c) => s + c.matchedCount,
    0
  );
  const totalLedgerExceptionsCount = currencyBreakdowns.reduce(
    (s, c) => s + (c.ledgerExceptionsCount ?? 0),
    0
  );
  const totalStandaloneAnomaliesCount = currencyBreakdowns.reduce(
    (s, c) => s + (c.standaloneAnomaliesCount ?? 0),
    0
  );
  const overallMatchRatePct =
    ledgerRows.length > 0
      ? round2(Math.min(100, (totalMatchedCount / ledgerRows.length) * 100))
      : 0;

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

  const dupSummary =
    duplicateClusters > 0
      ? currencyBreakdowns.length > 1
        ? `Detected ${duplicateClusters} duplicate ${
            duplicateClusters === 1 ? 'entry' : 'clusters'
          } across ${currencyBreakdowns.map((c) => c.currency).join(', ')} sources.`
        : `Detected ${duplicateClusters} duplicate ${
            duplicateClusters === 1 ? 'entry' : 'clusters'
          } totaling ${primary.currency} ${duplicateTotal.toFixed(2)}.`
      : 'No duplicate transaction clusters detected across uploaded sources.';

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
    // Keep primary currency totals at top level so mixed currencies are never summed blindly
    currency: primary.currency,
    currencyBreakdowns,
    totalProcessed: primary.totalProcessed,
    matchedCount: totalMatchedCount,
    matchedVolume: primary.matchedVolume,
    matchRatePct: overallMatchRatePct,
    effectiveMatchRatePct: overallMatchRatePct,
    ledgerExceptionsCount: totalLedgerExceptionsCount,
    standaloneAnomaliesCount: totalStandaloneAnomaliesCount,
    openExceptionsCount: exceptions.length,
    resolvedExceptionsCount: 0,
    unmatchedDelta: primary.unmatchedDelta,
    feeVariance: primary.feeVariance,
    rules,
    exceptions,
    insights: {
      duplicateClusters,
      duplicateTotal,
      duplicateSummary: dupSummary,
      estimatedHoursSaved: round2(Math.max(0.8, ledgerRows.length * 0.04)),
      hoursSavedSummary:
        'Automated client-side parsing, schema normalization, and deterministic 3-way matching.',
      modelLabel: 'Deterministic + Local',
    },
  };
}
