import type {
  AuditBatch,
  AuditException,
  CanonicalField,
  ColumnMapping,
  CsvDataset,
} from '../types';
import { inferCanonicalMappings } from './reconciliation';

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

async function callGeminiDirect(
  apiKey: string,
  prompt: string,
  options?: { json?: boolean; timeoutMs?: number; maxRetries?: number }
): Promise<{ text: string; latencyMs: number }> {
  const timeoutMs = options?.timeoutMs ?? 12000;
  const maxRetries = options?.maxRetries ?? 1;
  const started = performance.now();

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey.trim(),
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: options?.json
            ? { responseMimeType: 'application/json', temperature: 0.1 }
            : { temperature: 0.2 },
        }),
      });
      window.clearTimeout(timer);

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const shortDetail = errBody.slice(0, 180);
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
      window.clearTimeout(timer);
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      lastError = new Error(
        isAbort
          ? 'Connection timed out reaching Gemini API.'
          : err instanceof Error
          ? err.message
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
      message: 'Connection ready · Synthetic Demo Mode active (0ms local)',
    };
  }
  if (!apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      mode: demoMode ? 'demo' : 'live',
      message: 'Enter a Gemini API key or enable Sample Demo Mode.',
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
        'Mapped locally using synthetic heuristic rules (Demo Mode active).',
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
