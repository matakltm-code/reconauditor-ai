import type {
  AuditBatch,
  AuditException,
  CanonicalField,
  ColumnMapping,
  CsvDataset,
  CurrencyCode,
  MatchRules,
  ReconciliationSource,
} from '../types';
import { inferCanonicalMappings } from './reconciliation';
import { redactApiKeysInText } from './formatters';

const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const VALID_CANONICAL_FIELDS: CanonicalField[] = [
  'transaction_id',
  'batch_id',
  'gross_amount',
  'net_amount',
  'processor_fee',
  'settlement_date',
  'channel',
  'status',
  'ignore',
];

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  return trimmed;
}

function safeParseJson<T>(rawText: string): T | null {
  try {
    return JSON.parse(extractJsonText(rawText)) as T;
  } catch {
    return null;
  }
}

type GeminiPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } };

async function callGeminiParts(
  apiKey: string,
  parts: GeminiPart[],
  options?: { json?: boolean; timeoutMs?: number; maxRetries?: number }
): Promise<{ text: string; latencyMs: number }> {
  const timeoutMs = options?.timeoutMs ?? 12000;
  const maxRetries = options?.maxRetries ?? 1;
  const started = performance.now();

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey.trim(),
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: options?.json
            ? { responseMimeType: 'application/json', temperature: 0.1 }
            : { temperature: 0.2 },
        }),
      });
      globalThis.clearTimeout(timer);

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const shortDetail = redactApiKeysInText(errBody.slice(0, 180), apiKey);
        const shouldRetry = response.status === 429 || response.status >= 500;
        if (shouldRetry && attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        throw new Error(
          response.status === 400 || response.status === 403
            ? `API key rejected (${response.status}). Check your Gemini API key.`
            : `Gemini API error (${response.status}): ${shortDetail || response.statusText}`
        );
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text =
        data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ??
        '';
      return {
        text: text.trim(),
        latencyMs: Math.round(performance.now() - started),
      };
    } catch (err) {
      globalThis.clearTimeout(timer);
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      lastError = new Error(
        isAbort
          ? 'Connection timed out reaching Gemini API.'
          : err instanceof Error
          ? redactApiKeysInText(err.message, apiKey)
          : 'Network error calling Gemini API.'
      );
      if (attempt < maxRetries && !isAbort) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
    }
  }

  throw lastError ?? new Error('Unable to reach Gemini API.');
}

async function callGeminiDirect(
  apiKey: string,
  prompt: string,
  options?: { json?: boolean; timeoutMs?: number; maxRetries?: number }
): Promise<{ text: string; latencyMs: number }> {
  return callGeminiParts(apiKey, [{ text: prompt }], options);
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  mode: 'demo' | 'live';
}

export async function testGeminiConnection(
  apiKey: string,
  demoMode: boolean
): Promise<ConnectionTestResult> {
  if (demoMode && !apiKey.trim()) {
    return {
      ok: true,
      latencyMs: 0,
      mode: 'demo',
      message: 'Connection ready · Demo Mode active (local)',
    };
  }
  if (!apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      mode: demoMode ? 'demo' : 'live',
      message: 'Enter a Gemini API key or enable Demo Mode.',
    };
  }
  try {
    const res = await callGeminiDirect(
      apiKey,
      'Reply strictly with the word OK.',
      { timeoutMs: 10000, maxRetries: 0 }
    );
    return {
      ok: true,
      latencyMs: res.latencyMs,
      mode: 'live',
      message: `Connection verified · ${GEMINI_MODEL} responded in ${res.latencyMs}ms`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: 0,
      mode: 'live',
      message:
        err instanceof Error
          ? err.message
          : 'Gemini connection failed. Verify your browser-stored API key.',
    };
  }
}

export interface MappingSuggestionResult {
  mappings: ColumnMapping[];
  usedAi: boolean;
  latencyMs: number;
  notice: string;
}

export async function suggestColumnMappings(
  datasets: CsvDataset[],
  apiKey: string,
  demoMode: boolean
): Promise<MappingSuggestionResult> {
  const heuristic = inferCanonicalMappings(datasets);
  if (demoMode || !apiKey.trim()) {
    return {
      mappings: heuristic,
      usedAi: false,
      latencyMs: 0,
      notice:
        'Mapped locally using heuristic rules (Demo Mode active).',
    };
  }

  const schemaSummary = datasets.map((ds) => ({
    source: ds.source,
    headers: ds.headers.map((h) => ({
      rawHeader: h,
      sampleValue:
        ds.rows.find((r) => r[h] && r[h].trim().length > 0)?.[h] ?? '',
    })),
  }));

  const prompt = `You are a fintech data reconciliation schema normalizer.
Map each raw CSV header below to one canonical field from:
${JSON.stringify(VALID_CANONICAL_FIELDS)}

Input:
${JSON.stringify(schemaSummary)}

Return ONLY a JSON array of objects matching:
[{"source":"ledger"|"processor"|"bank","rawHeader":"string","canonicalField":"string","confidence":number(0-100)}]`;

  try {
    const res = await callGeminiDirect(apiKey, prompt, {
      json: true,
      timeoutMs: 12000,
      maxRetries: 1,
    });
    const parsed = safeParseJson<
      Array<{
        source?: string;
        rawHeader?: string;
        canonicalField?: string;
        confidence?: number;
      }>
    >(res.text);

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('Invalid JSON schema response from Gemini.');
    }

    const updated = heuristic.map((item) => {
      const hit = parsed.find(
        (p) => p.source === item.source && p.rawHeader === item.rawHeader
      );
      if (
        hit &&
        hit.canonicalField &&
        VALID_CANONICAL_FIELDS.includes(hit.canonicalField as CanonicalField)
      ) {
        return {
          ...item,
          canonicalField: hit.canonicalField as CanonicalField,
          confidence: Math.max(
            40,
            Math.min(100, Math.round(hit.confidence ?? item.confidence))
          ),
        };
      }
      return item;
    });

    return {
      mappings: updated,
      usedAi: true,
      latencyMs: res.latencyMs,
      notice: `Gemini (${GEMINI_MODEL}) normalized ${updated.length} columns in ${res.latencyMs}ms.`,
    };
  } catch (err) {
    return {
      mappings: heuristic,
      usedAi: false,
      latencyMs: 0,
      notice: `Gemini unavailable (${
        err instanceof Error ? err.message : 'error'
      }) — fell back to deterministic heuristic mapping.`,
    };
  }
}

export async function generateBatchInsightNarrative(
  batch: AuditBatch,
  apiKey: string,
  demoMode: boolean
): Promise<{ text: string; usedAi: boolean }> {
  const fallback = `${batch.id} reconciled ${batch.matchedCount.toLocaleString()} of ${batch.ledgerRows.toLocaleString()} rows (${batch.matchRatePct.toFixed(
    1
  )}%). Priority triage: ${batch.exceptions.length} open exception${
    batch.exceptions.length === 1 ? '' : 's'
  } across ${batch.processorLabel} vs ${batch.bankLabel}.`;

  if (demoMode || !apiKey.trim()) {
    return { text: fallback, usedAi: false };
  }

  const prompt = `Write a concise 2-sentence audit executive summary for a finance controller.
Batch: ${batch.id} (${batch.title})
Match rate: ${batch.matchRatePct}%
Total processed: ${batch.totalProcessed}
Unmatched delta: ${batch.unmatchedDelta}
Fee variance: ${batch.feeVariance}
Top exceptions: ${JSON.stringify(
    batch.exceptions.slice(0, 6).map((e) => ({
      ref: e.referenceId,
      channel: e.channel,
      category: e.category,
      delta: e.delta,
    }))
  )}
Be crisp, factual, and avoid filler.`;

  try {
    const res = await callGeminiDirect(apiKey, prompt, {
      timeoutMs: 12000,
      maxRetries: 1,
    });
    return { text: res.text || fallback, usedAi: true };
  } catch {
    return { text: fallback, usedAi: false };
  }
}

export async function explainExceptionWithGemini(
  exc: AuditException,
  apiKey: string,
  demoMode: boolean
): Promise<{ note: string; usedAi: boolean }> {
  if (demoMode || !apiKey.trim()) {
    return { note: exc.aiNote, usedAi: false };
  }
  const prompt = `Provide a single concise 2-sentence audit root-cause explanation and recommended resolution action for this 3-way payment exception:
Reference: ${exc.referenceId} (${exc.channel})
Category: ${exc.category}
Delta: ${exc.delta}
Ledger: ${JSON.stringify(exc.ledger)}
Processor: ${JSON.stringify(exc.processor)}
Bank: ${JSON.stringify(exc.bank)}`;

  try {
    const res = await callGeminiDirect(apiKey, prompt, {
      timeoutMs: 10000,
      maxRetries: 1,
    });
    return { note: res.text || exc.aiNote, usedAi: true };
  } catch {
    return { note: exc.aiNote, usedAi: false };
  }
}

export const EXTRACTION_CANONICAL_HEADERS: Array<Exclude<CanonicalField, 'ignore'>> = [
  'transaction_id',
  'batch_id',
  'gross_amount',
  'net_amount',
  'processor_fee',
  'settlement_date',
  'channel',
  'status',
];

export interface MultimodalExtractionInput {
  source: ReconciliationSource;
  fileName: string;
  mimeType: string;
  base64Data?: string;
  extractedText?: string;
  apiKey: string;
  demoMode: boolean;
}

export interface MultimodalExtractionResult {
  ok: boolean;
  headers: string[];
  rows: Record<string, string>[];
  pageCount?: number;
  latencyMs: number;
  notice: string;
  requiresByok?: boolean;
}

function normalizeExtractedCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function parseExtractionPayload(
  rawJsonText: string
): { headers: string[]; rows: Record<string, string>[]; pageCount?: number } | null {
  const parsed = safeParseJson<
    | Array<Record<string, unknown>>
    | {
        headers?: unknown;
        rows?: unknown;
        pageCount?: unknown;
      }
  >(rawJsonText);

  if (!parsed) return null;

  let rawRows: Array<Record<string, unknown>> = [];
  let pageCount: number | undefined;
  let declaredHeaders: string[] = [];

  if (Array.isArray(parsed)) {
    rawRows = parsed.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
  } else if (typeof parsed === 'object') {
    if (Array.isArray(parsed.rows)) {
      rawRows = parsed.rows.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item)
      );
    }
    if (Array.isArray(parsed.headers)) {
      declaredHeaders = parsed.headers
        .map((h) => normalizeExtractedCell(h))
        .filter((h) => h.length > 0);
    }
    if (typeof parsed.pageCount === 'number' && Number.isFinite(parsed.pageCount)) {
      pageCount = Math.max(1, Math.round(parsed.pageCount));
    }
  }

  if (rawRows.length === 0) return null;

  const discoveredKeys = new Set<string>(declaredHeaders);
  for (const row of rawRows) {
    for (const key of Object.keys(row)) {
      if (key.trim().length > 0) discoveredKeys.add(key.trim());
    }
  }

  // Prefer canonical ordering first, then preserve any extra columns returned
  const orderedHeaders: string[] = [];
  for (const h of EXTRACTION_CANONICAL_HEADERS) {
    if (discoveredKeys.has(h)) {
      orderedHeaders.push(h);
      discoveredKeys.delete(h);
    }
  }
  for (const h of discoveredKeys) {
    orderedHeaders.push(h);
  }

  const normalizedRows: Record<string, string>[] = [];
  for (const row of rawRows) {
    const out: Record<string, string> = {};
    let hasValue = false;
    for (const h of orderedHeaders) {
      const val = normalizeExtractedCell(row[h]);
      out[h] = val;
      if (val.length > 0) hasValue = true;
    }
    if (hasValue) normalizedRows.push(out);
  }

  if (normalizedRows.length === 0 || orderedHeaders.length === 0) return null;
  return {
    headers: orderedHeaders,
    rows: normalizedRows,
    ...(pageCount !== undefined ? { pageCount } : {}),
  };
}

/**
 * Extracts structured reconciliation rows from scanned PDFs, image statements,
 * or unstructured document text strictly using the user's browser-stored BYOK key.
 * Never sends files or API keys to an application backend.
 */
export async function extractStatementRowsWithGemini(
  input: MultimodalExtractionInput
): Promise<MultimodalExtractionResult> {
  if (input.demoMode || !input.apiKey.trim()) {
    return {
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 0,
      requiresByok: true,
      notice:
        'BYOK Gemini API key is required for scanned PDF, image, or unstructured document extraction.',
    };
  }

  const roleHint =
    input.source === 'ledger'
      ? 'Internal ERP Ledger export'
      : input.source === 'processor'
      ? 'Payment Processor settlement report (e.g., Stripe, Chapa, Telebirr, CBEBirr)'
      : 'Bank settlement statement';

  const schemaPrompt = `You are a high-precision financial statement parser.
Extract every transaction or settlement batch row from this ${roleHint} (${input.fileName}).
Return ONLY strict JSON matching this schema:
{
  "pageCount": number,
  "rows": [
    {
      "transaction_id": "string (order/txn/ref id, or empty string)",
      "batch_id": "string (payout/deposit/batch id, or empty string)",
      "gross_amount": "string numeric without currency symbol (e.g. 1250.00)",
      "net_amount": "string numeric without currency symbol",
      "processor_fee": "string numeric without currency symbol",
      "settlement_date": "YYYY-MM-DD",
      "channel": "string (Stripe, Chapa, Telebirr, CBEBirr, Chase, etc.)",
      "status": "string (Settled, Cleared, Pending, Refunded, etc.)"
    }
  ]
}
Rules:
- Preserve exact amounts and signs. Do not invent rows or sum totals as transaction rows.
- Skip headers, footers, page numbers, account balance summaries, and disclaimers.
- If a column is absent in the document, leave it as "".
- If no transaction rows exist, return {"pageCount": 1, "rows": []}.`;

  const parts: GeminiPart[] = [];
  if (input.base64Data) {
    parts.push({
      inline_data: {
        mime_type: input.mimeType,
        data: input.base64Data,
      },
    });
  }
  if (input.extractedText) {
    const truncated = input.extractedText.slice(0, 60000);
    parts.push({
      text: `${schemaPrompt}\n\nDocument text:\n${truncated}`,
    });
  } else {
    parts.push({ text: schemaPrompt });
  }

  try {
    const res = await callGeminiParts(input.apiKey, parts, {
      json: true,
      timeoutMs: 32000,
      maxRetries: 1,
    });
    const payload = parseExtractionPayload(res.text);
    if (!payload) {
      return {
        ok: false,
        headers: [],
        rows: [],
        latencyMs: res.latencyMs,
        notice:
          'Gemini did not detect structured transaction rows in this file. Try a clearer image or CSV export.',
      };
    }

    return {
      ok: true,
      headers: payload.headers,
      rows: payload.rows,
      ...(payload.pageCount !== undefined ? { pageCount: payload.pageCount } : {}),
      latencyMs: res.latencyMs,
      notice: `Extracted ${payload.rows.length} rows via Gemini (${GEMINI_MODEL}) in ${res.latencyMs}ms.`,
    };
  } catch (err) {
    return {
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 0,
      notice:
        err instanceof Error
          ? err.message
          : 'Multimodal extraction failed. Verify your BYOK Gemini API key and try again.',
    };
  }
}

export type WizardAutofillField = 'batchTitle' | 'batchId' | 'auditNotes';

export interface WizardAutofillContext {
  field: WizardAutofillField;
  fileNames: {
    ledger: string;
    processor: string;
    bank: string;
  };
  rowCounts: {
    ledger: number;
    processor: number;
    bank: number;
  };
  channels: string[];
  currencies: CurrencyCode[];
  rules: MatchRules;
  existingBatchCount: number;
  apiKey: string;
  demoMode: boolean;
}

export interface WizardAutofillResult {
  ok: boolean;
  value: string;
  mode: 'gemini' | 'local';
  requiresByok?: boolean;
  latencyMs: number;
  notice: string;
}

function buildLocalWizardSuggestion(ctx: WizardAutofillContext): string {
  const channelText =
    ctx.channels.length > 0
      ? ctx.channels.slice(0, 3).join(' & ')
      : 'Multi-Channel';
  const ccyText =
    ctx.currencies.length > 1
      ? ctx.currencies.join('/')
      : ctx.currencies[0] ?? 'USD';

  const now = new Date();
  const year = now.getUTCFullYear();
  const startOfYear = Date.UTC(year, 0, 1);
  const weekNum = Math.max(
    1,
    Math.min(53, Math.ceil(((now.getTime() - startOfYear) / 86400000 + 1) / 7))
  );
  const quarter = Math.floor(now.getUTCMonth() / 3) + 1;

  if (ctx.field === 'batchId') {
    const ccyTag = ctx.currencies.length > 1 ? 'MC' : ctx.currencies[0] ?? 'USD';
    return `Q${quarter}-${year}-W${String(weekNum).padStart(2, '0')}-${ccyTag}-${ctx.existingBatchCount + 1}`;
  }

  if (ctx.field === 'auditNotes') {
    const primaryCcy = ctx.currencies[0] ?? 'USD';
    const strategyLabel =
      ctx.rules.primaryKeyStrategy === 'exact_id'
        ? 'exact ID matching'
        : ctx.rules.primaryKeyStrategy === 'normalized_ref_amount'
        ? 'normalized ref + amount matching'
        : 'payout batch grouping';
    return `3-way audit across ${channelText} (${ccyText}): ${ctx.rowCounts.ledger} ledger, ${ctx.rowCounts.processor} processor, and ${ctx.rowCounts.bank} bank rows using ${strategyLabel} (±${primaryCcy} ${ctx.rules.amountTolerance.toFixed(2)}, ±${ctx.rules.dateWindowDays}d window, ${ctx.rules.feeVariancePct}% fee threshold).`;
  }

  // batchTitle
  return `${channelText} ${ccyText} Q${quarter} Settlement Audit`;
}

function sanitizeAutofillValue(field: WizardAutofillField, raw: string): string {
  const unwrapped = raw
    .trim()
    .replace(/^```(?:\w+)?\s*/i, '')
    .replace(/```$/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();

  if (field === 'batchId') {
    const cleaned = (unwrapped.split('\n')[0] ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    return cleaned.slice(0, 32);
  }
  if (field === 'batchTitle') {
    return unwrapped.replace(/\s+/g, ' ').slice(0, 72);
  }
  return unwrapped.replace(/\s+/g, ' ').slice(0, 260);
}

/**
 * Generates a concise wizard field value using ONLY sanitized audit metadata
 * (filenames, detected channels/currencies, row counts, tolerances — never raw PII or keys).
 */
export async function generateWizardAutofill(
  ctx: WizardAutofillContext
): Promise<WizardAutofillResult> {
  const apiKey = ctx.apiKey.trim();

  if (!ctx.demoMode && !apiKey) {
    return {
      ok: false,
      value: '',
      mode: 'local',
      requiresByok: true,
      latencyMs: 0,
      notice:
        'Add a Gemini API key in Settings (or switch on Demo Mode) to autofill this field.',
    };
  }

  if (ctx.demoMode || !apiKey) {
    const suggestion = buildLocalWizardSuggestion(ctx);
    return {
      ok: true,
      value: suggestion,
      mode: 'local',
      latencyMs: 0,
      notice: 'Suggested locally from uploaded metadata (Demo Mode active).',
    };
  }

  const sanitizedMetadata = {
    filenames: ctx.fileNames,
    rowCounts: ctx.rowCounts,
    detectedChannels: ctx.channels.slice(0, 6),
    detectedCurrencies: ctx.currencies,
    tolerances: {
      strategy: ctx.rules.primaryKeyStrategy,
      amountTolerance: ctx.rules.amountTolerance,
      dateWindowDays: ctx.rules.dateWindowDays,
      feeVariancePct: ctx.rules.feeVariancePct,
    },
    runNumber: ctx.existingBatchCount + 1,
  };

  const fieldInstruction =
    ctx.field === 'batchTitle'
      ? 'Return ONLY a concise, executive-ready settlement audit Batch Title (3 to 7 words, max 65 chars). No quotes, no trailing period.'
      : ctx.field === 'batchId'
      ? 'Return ONLY a compact uppercase Batch ID slug using letters, numbers, and hyphens (e.g., Q4-2026-STR-USD-04, max 28 chars). No quotes or spaces.'
      : 'Return ONLY a crisp 1-sentence Audit Notes scope summary mentioning channels, currencies, row counts, and tolerances (max 220 chars). No quotes.';

  const prompt = `You are helping a finance controller name a 3-way payment reconciliation audit run.
Using ONLY this sanitized run metadata (no transaction rows or PII):
${JSON.stringify(sanitizedMetadata)}

Task: ${fieldInstruction}`;

  try {
    const res = await callGeminiDirect(apiKey, prompt, {
      timeoutMs: 10000,
      maxRetries: 1,
    });
    const cleaned = sanitizeAutofillValue(ctx.field, res.text);
    if (!cleaned) {
      throw new Error('Gemini returned an empty suggestion.');
    }
    return {
      ok: true,
      value: cleaned,
      mode: 'gemini',
      latencyMs: res.latencyMs,
      notice: `Autofilled via Gemini (${GEMINI_MODEL}) in ${res.latencyMs}ms.`,
    };
  } catch (err) {
    return {
      ok: false,
      value: '',
      mode: 'gemini',
      latencyMs: 0,
      notice:
        err instanceof Error
          ? err.message
          : 'Gemini autofill failed. Verify your API key in Settings.',
    };
  }
}

