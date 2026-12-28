import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  explainExceptionWithGemini,
  extractStatementRowsWithGemini,
  generateBatchInsightNarrative,
  generateWizardAutofill,
  suggestColumnMappings,
  testGeminiConnection,
} from '../../src/lib/geminiClient';
import type { AuditBatch, AuditException, ColumnMapping, CsvDataset } from '../../src/types';

function mockGeminiTextResponse(text: string, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    text: async () => text,
  } as Response;
}

const SAMPLE_DATASET: CsvDataset = {
  source: 'ledger',
  fileName: 'ledger.csv',
  sizeBytes: 120,
  headers: ['txn_id', 'amount', 'empty_col'],
  rows: [{ txn_id: 'TXN-1', amount: '100.00', empty_col: '   ' }],
};

const SAMPLE_EXC: AuditException = {
  id: 'exc-1',
  batchId: 'B-1',
  referenceId: 'TXN-1',
  channel: 'Stripe',
  dateLabel: 'Dec 10',
  isoDate: '2026-12-10',
  category: 'fee_mismatch',
  delta: -3,
  status: 'open',
  aiNote: 'Fallback note',
  resolutionNote: '',
  ledger: { present: true, amount: 100, secondaryLine: '', statusLine: '', statusTone: 'success' },
  processor: { present: true, amount: 97, secondaryLine: '', statusLine: '', statusTone: 'warning' },
  bank: { present: true, amount: 97, secondaryLine: '', statusLine: '', statusTone: 'success' },
};

const SAMPLE_BATCH: AuditBatch = {
  id: 'B-1',
  title: 'Test Batch',
  periodLabel: 'Dec 10',
  dateLabel: 'Dec 10, 2026',
  isoDate: '2026-12-10',
  status: 'review',
  runDurationSec: 0.5,
  ledgerFileName: 'l.csv',
  processorLabel: 'Stripe',
  processorFileName: 'p.csv',
  bankLabel: 'Chase',
  bankFileName: 'b.csv',
  ledgerRows: 10,
  processorRows: 10,
  bankBatches: 2,
  totalProcessed: 1000,
  matchedCount: 9,
  matchedVolume: 900,
  matchRatePct: 90,
  unmatchedDelta: 100,
  feeVariance: 3,
  rules: {
    primaryKeyStrategy: 'exact_id',
    amountTolerance: 0.05,
    dateWindowDays: 2,
    feeVariancePct: 0.25,
  },
  exceptions: [SAMPLE_EXC],
  insights: {
    duplicateClusters: 0,
    duplicateTotal: 0,
    duplicateSummary: '',
    estimatedHoursSaved: 1,
    hoursSavedSummary: '',
    modelLabel: 'Local',
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('geminiClient', () => {
  it('tests connection in demo mode, missing key, live success, HTTP errors, and abort timeout', async () => {
    const demo = await testGeminiConnection('', true);
    expect(demo.ok).toBe(true);
    expect(demo.mode).toBe('demo');

    const missingLive = await testGeminiConnection('   ', false);
    expect(missingLive.ok).toBe(false);
    expect(missingLive.mode).toBe('live');

    const fetchMock = vi.fn().mockResolvedValueOnce(mockGeminiTextResponse('OK'));
    vi.stubGlobal('fetch', fetchMock);
    const liveOk = await testGeminiConnection('AIzaSyValidKey123456', false);
    expect(liveOk.ok).toBe(true);
    expect(liveOk.mode).toBe('live');

    // 400 / 403 key rejection
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      text: async () => 'bad key AIzaSySecretKey123456',
    } as Response);
    const authErr = await testGeminiConnection('AIzaSySecretKey123456', false);
    expect(authErr.ok).toBe(false);
    expect(authErr.message).toContain('403');

    // 500 error with empty body falls back to statusText
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      text: async () => {
        throw new Error('stream failed');
      },
    } as unknown as Response);
    const serverErr = await testGeminiConnection('AIzaSySecretKey123456', false);
    expect(serverErr.ok).toBe(false);
    expect(serverErr.message).toContain('Internal Server Error');

    // AbortError timeout branch
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'AbortError'));
    const abortErr = await testGeminiConnection('AIzaSySecretKey123456', false);
    expect(abortErr.ok).toBe(false);
    expect(abortErr.message).toContain('timed out');

    // Non-Error rejection branch
    fetchMock.mockRejectedValueOnce('raw string failure');
    const rawErr = await testGeminiConnection('AIzaSySecretKey123456', false);
    expect(rawErr.ok).toBe(false);
    expect(rawErr.message).toContain('Network error');

    // Empty candidates array returns empty text cleanly
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ candidates: [{ content: { parts: [{}] } }] }),
    } as Response);
    const emptyCand = await testGeminiConnection('AIzaSyValidKey123456', false);
    expect(emptyCand.ok).toBe(true);

    // Real AbortController timeout callback triggers controller.abort()
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('timed out', 'AbortError'));
          });
        })
    );
    const timerPromise = testGeminiConnection('AIzaSyValidKey123456', false);
    await vi.advanceTimersByTimeAsync(10001);
    const timerResult = await timerPromise;
    expect(timerResult.ok).toBe(false);
    expect(timerResult.message).toContain('timed out');
    vi.useRealTimers();
  });

  it('retries transient 429/500 and network errors before succeeding or failing', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => 'rate limited',
      } as Response)
      .mockResolvedValueOnce(
        mockGeminiTextResponse(
          '```json\n[{"source":"ledger","rawHeader":"txn_id","canonicalField":"transaction_id","confidence":99},{"source":"ledger","rawHeader":"amount","canonicalField":"gross_amount"}]\n```'
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const promise = suggestColumnMappings([SAMPLE_DATASET], 'AIzaSyRetryKey123456', false);
    await vi.runAllTimersAsync();
    const result = await promise;
    expect(result.usedAi).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.mappings.find((m: ColumnMapping) => m.rawHeader === 'txn_id')?.confidence).toBe(99);
    expect(result.mappings.find((m: ColumnMapping) => m.rawHeader === 'empty_col')?.canonicalField).toBe('ignore');
  });

  it('suggests column mappings locally in demo mode and falls back on invalid JSON or errors', async () => {
    const demo = await suggestColumnMappings([SAMPLE_DATASET], '', true);
    expect(demo.usedAi).toBe(false);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockGeminiTextResponse('not valid json'));
    vi.stubGlobal('fetch', fetchMock);
    const badJson = await suggestColumnMappings([SAMPLE_DATASET], 'AIzaSyBadJson123456', false);
    expect(badJson.usedAi).toBe(false);
    expect(badJson.notice).toContain('Invalid JSON schema');

    vi.useFakeTimers();
    fetchMock.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    const netFailPromise = suggestColumnMappings([SAMPLE_DATASET], 'AIzaSyNetFail123456', false);
    await vi.runAllTimersAsync();
    const netFail = await netFailPromise;
    expect(netFail.usedAi).toBe(false);
    expect(netFail.notice).toContain('offline');
  });

  it('generates batch insight narrative and exception explanation with AI and fallback paths', async () => {
    const demoNarrative = await generateBatchInsightNarrative(SAMPLE_BATCH, '', true);
    expect(demoNarrative.usedAi).toBe(false);
    expect(demoNarrative.text).toContain('1 open exception');

    const pluralBatch = { ...SAMPLE_BATCH, exceptions: [SAMPLE_EXC, SAMPLE_EXC] };
    const demoPlural = await generateBatchInsightNarrative(pluralBatch, '', true);
    expect(demoPlural.text).toContain('2 open exceptions');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockGeminiTextResponse('Executive summary here.'))
      .mockResolvedValueOnce(mockGeminiTextResponse('   '))
      .mockResolvedValueOnce(mockGeminiTextResponse('Root cause explained.'))
      .mockResolvedValueOnce(mockGeminiTextResponse(''));
    vi.stubGlobal('fetch', fetchMock);

    const aiNarr = await generateBatchInsightNarrative(SAMPLE_BATCH, 'AIzaSyKey1234567890', false);
    expect(aiNarr).toEqual({ text: 'Executive summary here.', usedAi: true });

    const emptyNarr = await generateBatchInsightNarrative(SAMPLE_BATCH, 'AIzaSyKey1234567890', false);
    expect(emptyNarr.usedAi).toBe(true);
    expect(emptyNarr.text).toContain('B-1 reconciled');

    const demoExc = await explainExceptionWithGemini(SAMPLE_EXC, '', true);
    expect(demoExc).toEqual({ note: 'Fallback note', usedAi: false });

    const aiExc = await explainExceptionWithGemini(SAMPLE_EXC, 'AIzaSyKey1234567890', false);
    expect(aiExc).toEqual({ note: 'Root cause explained.', usedAi: true });

    const emptyExc = await explainExceptionWithGemini(SAMPLE_EXC, 'AIzaSyKey1234567890', false);
    expect(emptyExc).toEqual({ note: 'Fallback note', usedAi: true });

    // Catch fallback on errors
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new Error('down'));
    const narrErrP = generateBatchInsightNarrative(SAMPLE_BATCH, 'AIzaSyKey1234567890', false);
    const excErrP = explainExceptionWithGemini(SAMPLE_EXC, 'AIzaSyKey1234567890', false);
    await vi.runAllTimersAsync();
    expect((await narrErrP).usedAi).toBe(false);
    expect((await excErrP).usedAi).toBe(false);
  });

  it('extracts structured statement rows across BYOK guard, array/object payloads, edge cells, and errors', async () => {
    const blocked = await extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'scan.png',
      mimeType: 'image/png',
      apiKey: '',
      demoMode: false,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.requiresByok).toBe(true);

    const fetchMock = vi
      .fn()
      // Object payload with headers, extra column, pageCount, mixed cell types, and empty row
      .mockResolvedValueOnce(
        mockGeminiTextResponse(
          JSON.stringify({
            pageCount: 2.4,
            headers: ['transaction_id', 'custom_col', ''],
            rows: [
              { transaction_id: 'TXN-1', gross_amount: 120.5, status: true, custom_col: null, ignoredObj: { a: 1 }, ' ': 'x' },
              { transaction_id: '', gross_amount: '' },
            ],
          })
        )
      )
      // Array payload with base64Data & extractedText
      .mockResolvedValueOnce(
        mockGeminiTextResponse(JSON.stringify([{ transaction_id: 'TXN-2', net_amount: '90.00' }, null]))
      )
      // Empty / invalid extraction payloads
      .mockResolvedValueOnce(mockGeminiTextResponse('{"rows":[]}'))
      .mockResolvedValueOnce(mockGeminiTextResponse('{"rows":[{}]}'))
      .mockResolvedValueOnce(mockGeminiTextResponse('not-json'));
    vi.stubGlobal('fetch', fetchMock);

    const objRes = await extractStatementRowsWithGemini({
      source: 'processor',
      fileName: 'proc.pdf',
      mimeType: 'application/pdf',
      base64Data: 'AAAA',
      extractedText: 'raw text',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(objRes.ok).toBe(true);
    expect(objRes.pageCount).toBe(2);
    expect(objRes.rows).toHaveLength(1);
    expect(objRes.headers).toContain('custom_col');
    expect(objRes.rows[0]?.['gross_amount']).toBe('120.5');

    const arrRes = await extractStatementRowsWithGemini({
      source: 'bank',
      fileName: 'bank.png',
      mimeType: 'image/png',
      base64Data: 'BBBB',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(arrRes.ok).toBe(true);
    expect(arrRes.pageCount).toBeUndefined();
    expect(arrRes.rows).toHaveLength(1);

    const emptyRes = await extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'empty.pdf',
      mimeType: 'application/pdf',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(emptyRes.ok).toBe(false);

    const blankRowsRes = await extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'blank.pdf',
      mimeType: 'application/pdf',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(blankRowsRes.ok).toBe(false);

    const badJsonRes = await extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'bad.pdf',
      mimeType: 'application/pdf',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(badJsonRes.ok).toBe(false);

    const noRowsObjRes = await extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'norows.pdf',
      mimeType: 'application/pdf',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(noRowsObjRes.ok).toBe(false);

    const primJsonRes = await extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'prim.pdf',
      mimeType: 'application/pdf',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(primJsonRes.ok).toBe(false);

    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new Error('extract failed'));
    const failP = extractStatementRowsWithGemini({
      source: 'ledger',
      fileName: 'fail.pdf',
      mimeType: 'application/pdf',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    await vi.runAllTimersAsync();
    const failRes = await failP;
    expect(failRes.ok).toBe(false);
    expect(failRes.notice).toContain('extract failed');
  });

  it('generates wizard autofill suggestions locally and via mocked Gemini across all fields', async () => {
    const baseCtx = {
      fileNames: { ledger: 'l.csv', processor: 'p.csv', bank: 'b.csv' },
      rowCounts: { ledger: 5, processor: 5, bank: 2 },
      channels: ['Stripe', 'Chapa'],
      currencies: ['USD' as const, 'ETB' as const],
      rules: {
        primaryKeyStrategy: 'exact_id' as const,
        amountTolerance: 0.05,
        dateWindowDays: 2,
        feeVariancePct: 0.25,
      },
      existingBatchCount: 1,
    };

    const requiresKey = await generateWizardAutofill({
      ...baseCtx,
      field: 'batchTitle',
      apiKey: '',
      demoMode: false,
    });
    expect(requiresKey.requiresByok).toBe(true);

    // Local demo suggestions for all 3 fields and all 3 strategies + empty channels/currencies
    const idMulti = await generateWizardAutofill({
      ...baseCtx,
      field: 'batchId',
      apiKey: '',
      demoMode: true,
    });
    expect(idMulti.value).toContain('-MC-2');

    const idSingle = await generateWizardAutofill({
      ...baseCtx,
      channels: [],
      currencies: [],
      field: 'batchId',
      apiKey: '',
      demoMode: true,
    });
    expect(idSingle.value).toContain('-USD-2');

    const notesNorm = await generateWizardAutofill({
      ...baseCtx,
      currencies: ['EUR'],
      rules: { ...baseCtx.rules, primaryKeyStrategy: 'normalized_ref_amount' },
      field: 'auditNotes',
      apiKey: '',
      demoMode: true,
    });
    expect(notesNorm.value).toContain('normalized ref + amount matching');

    const notesBatch = await generateWizardAutofill({
      ...baseCtx,
      currencies: [],
      rules: { ...baseCtx.rules, primaryKeyStrategy: 'payout_batch' },
      field: 'auditNotes',
      apiKey: '',
      demoMode: true,
    });
    expect(notesBatch.value).toContain('payout batch grouping');

    const notesExact = await generateWizardAutofill({
      ...baseCtx,
      field: 'auditNotes',
      apiKey: '',
      demoMode: true,
    });
    expect(notesExact.value).toContain('exact ID matching');

    const titleLocal = await generateWizardAutofill({
      ...baseCtx,
      field: 'batchTitle',
      apiKey: '',
      demoMode: true,
    });
    expect(titleLocal.value).toContain('Settlement Audit');

    // Live Gemini autofill for all fields + empty sanitized output error
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockGeminiTextResponse('```text\n"q4 2026 stripe!!"\n```'))
      .mockResolvedValueOnce(mockGeminiTextResponse('Weekly Stripe Audit'))
      .mockResolvedValueOnce(mockGeminiTextResponse('Concise 1-sentence audit note.'))
      .mockResolvedValueOnce(mockGeminiTextResponse('``` ```'))
      .mockResolvedValueOnce(mockGeminiTextResponse('``` ```'));
    vi.stubGlobal('fetch', fetchMock);

    const liveId = await generateWizardAutofill({
      ...baseCtx,
      field: 'batchId',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(liveId.ok).toBe(true);
    expect(liveId.value).toBe('Q4-2026-STRIPE');

    const liveTitle = await generateWizardAutofill({
      ...baseCtx,
      field: 'batchTitle',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(liveTitle.value).toBe('Weekly Stripe Audit');

    const liveNotes = await generateWizardAutofill({
      ...baseCtx,
      field: 'auditNotes',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(liveNotes.value).toBe('Concise 1-sentence audit note.');

    vi.useFakeTimers();
    const emptyAutoP = generateWizardAutofill({
      ...baseCtx,
      field: 'batchId',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    await vi.runAllTimersAsync();
    const emptyAuto = await emptyAutoP;
    expect(emptyAuto.ok).toBe(false);
    expect(emptyAuto.notice).toContain('empty suggestion');
  });
});
