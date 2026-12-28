import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const excelState = {
  worksheets: [] as Array<{
    name: string;
    rowCount: number;
    columnCount: number;
    rows: Array<Array<unknown>>;
  }>,
  loadThrows: null as Error | null,
  missingWorksheet: false,
};

const mammothState = {
  html: '',
  rawText: '',
};

const pdfState = {
  pages: [] as Array<Array<{ str?: string; width?: number; transform: number[] }>>,
  shouldThrow: false,
};

vi.mock('exceljs', () => ({
  default: {
    Workbook: class {
      get worksheets() {
        return excelState.worksheets;
      }
      xlsx = {
        load: async () => {
          if (excelState.loadThrows) throw excelState.loadThrows;
        },
      };
      getWorksheet(name: string) {
        if (excelState.missingWorksheet) return undefined;
        const found = excelState.worksheets.find((ws) => ws.name === name);
        if (!found) return undefined;
        return {
          name: found.name,
          rowCount: found.rowCount,
          columnCount: found.columnCount,
          eachRow: (_opts: unknown, cb: (row: { getCell: (c: number) => { value: unknown } }) => void) => {
            for (const r of found.rows) {
              cb({
                getCell: (c: number) => ({ value: r[c - 1] }),
              });
            }
          },
        };
      }
    },
  },
}));

vi.mock('mammoth', () => ({
  default: {
    convertToHtml: async () => ({ value: mammothState.html }),
    extractRawText: async () => ({ value: mammothState.rawText }),
  },
}));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: () => ({
    promise: (async () => {
      if (pdfState.shouldThrow) throw new Error('corrupt pdf');
      return {
        numPages: pdfState.pages.length,
        getPage: async (p: number) => ({
          getTextContent: async () => ({
            items: pdfState.pages[p - 1] ?? [],
          }),
        }),
      };
    })(),
  }),
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: '/mock-worker.js',
}));

const geminiMock = vi.hoisted(() => ({
  extractStatementRowsWithGemini: vi.fn(),
}));

vi.mock('../../src/lib/geminiClient', () => ({
  extractStatementRowsWithGemini: geminiMock.extractStatementRowsWithGemini,
}));

import {
  MAX_UPLOAD_SIZE_BYTES,
  MAX_WORKSHEET_ROWS,
  detectFileFormat,
  extractRowsFromHtmlTables,
  extractRowsFromPlainText,
  formatIngestionLogDetails,
  ingestSourceFile,
  mergePdfPageLines,
  normalizeTabularMatrix,
  stripRtfToPlainText,
  switchSpreadsheetSheet,
} from '../../src/lib/fileParsers';

function makeFile(content: string | Uint8Array, name: string, type = ''): File {
  const bytes =
    typeof content === 'string'
      ? new TextEncoder().encode(content)
      : new Uint8Array(content);
  const file = new File([bytes], name, { type });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: async () => new TextDecoder().decode(bytes),
    });
  }
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    });
  }
  return file;
}

describe('fileParsers helpers', () => {
  beforeEach(() => {
    excelState.worksheets = [];
    excelState.loadThrows = null;
    excelState.missingWorksheet = false;
    mammothState.html = '';
    mammothState.rawText = '';
    pdfState.pages = [];
    pdfState.shouldThrow = false;
    geminiMock.extractStatementRowsWithGemini.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('detects all known extensions, MIME fallbacks, and unknown formats', () => {
    expect(detectFileFormat('a.csv').formatLabel).toBe('CSV');
    expect(detectFileFormat('a.tsv').formatLabel).toBe('TSV');
    expect(detectFileFormat('a.xlsx').formatLabel).toBe('XLSX');
    expect(detectFileFormat('a.xls').formatLabel).toBe('XLS');
    expect(detectFileFormat('a.pdf').formatLabel).toBe('PDF');
    expect(detectFileFormat('a.docx').formatLabel).toBe('DOCX');
    expect(detectFileFormat('a.doc').formatLabel).toBe('DOC');
    expect(detectFileFormat('a.rtf').formatLabel).toBe('RTF');
    expect(detectFileFormat('a.txt').formatLabel).toBe('TXT');
    expect(detectFileFormat('a.png').formatLabel).toBe('PNG');
    expect(detectFileFormat('a.jpg').formatLabel).toBe('JPG');
    expect(detectFileFormat('a.jpeg').formatLabel).toBe('JPG');
    expect(detectFileFormat('a.webp').formatLabel).toBe('WEBP');
    expect(detectFileFormat('noext', 'image/gif')).toEqual({
      ext: '.img',
      formatLabel: 'IMAGE',
      category: 'image',
      mimeType: 'image/gif',
    });
    expect(detectFileFormat('scan.bin', 'application/pdf').formatLabel).toBe('PDF');
    expect(detectFileFormat('weird.xyz').formatLabel).toBe('XYZ');
    expect(detectFileFormat('noext').formatLabel).toBe('UNKNOWN');
  });

  it('normalizes matrices, strips RTF, extracts plain text and HTML tables (DOM & regex)', () => {
    expect(normalizeTabularMatrix([])).toEqual({ headers: [], rows: [] });
    expect(
      normalizeTabularMatrix([
        ['Only One Header'],
        ['txn_id', 'txn_id', ''],
        ['T-1', '100', null],
        [new Date('2026-12-10T00:00:00Z'), '200', undefined],
        'not-an-array' as unknown as unknown[],
      ]).headers
    ).toEqual(['txn_id', 'txn_id_2']);

    expect(stripRtfToPlainText('plain text')).toBe('plain text');
    expect(
      stripRtfToPlainText(
        "{\\rtf1{\\fonttbl{\\f0 Arial;}}a\\'20b\\'01\\line\\par\\par c\\tab d}"
      )
    ).toContain('a b');

    expect(extractRowsFromPlainText('', 'ledger', 'e.txt').confident).toBe(false);
    expect(extractRowsFromPlainText('only one line', 'ledger', 'o.txt').confident).toBe(false);
    expect(
      extractRowsFromPlainText('txn_id,amount\nT-1,10\nT-2,20', 'ledger', 'c.txt').confident
    ).toBe(true);
    expect(
      extractRowsFromPlainText('h1  h2  h3\n1  2  3\n4  5  6', 'ledger', 's.txt').confident
    ).toBe(true);
    expect(
      extractRowsFromPlainText('just prose line one\njust prose line two', 'ledger', 'p.txt')
        .confident
    ).toBe(false);

    // DOMParser branch
    expect(extractRowsFromHtmlTables('')).toEqual({ headers: [], rows: [] });
    const html = `
      <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
      <table><tr><th>a</th><th>b</th></tr><tr><td>3</td><td>4</td></tr></table>
      <table><tr><th>Only</th></tr><tr><td>x</td></tr></table>
    `;
    const domRes = extractRowsFromHtmlTables(html);
    expect(domRes.rows).toHaveLength(2);

    // Node regex fallback branch
    vi.stubGlobal('DOMParser', undefined);
    const regexRes = extractRowsFromHtmlTables(html);
    expect(regexRes.rows).toHaveLength(2);

    expect(mergePdfPageLines([])).toBe('');
    expect(mergePdfPageLines([['Header', 'Row 1']])).toBe('Header\nRow 1');
    expect(
      mergePdfPageLines([
        ['Header', 'Row 1', 'Page 1 of 2'],
        ['', 'Header', 'Row 2', 'Page 2 of 2'],
      ])
    ).toBe('Header\nRow 1\nPage 1 of 2\nRow 2');

    expect(
      formatIngestionLogDetails({
        fileName: 'a.pdf',
        format: 'PDF',
        sourceLabel: 'Bank',
        rowCount: 3,
        parserMode: 'local_pdf_text',
        pageCount: 1,
      })
    ).toContain('1 page');
    expect(
      formatIngestionLogDetails({
        fileName: 'b.pdf',
        format: 'PDF',
        sourceLabel: 'Bank',
        rowCount: 5,
        parserMode: 'local_pdf_text',
        pageCount: 3,
      })
    ).toContain('3 pages');

    // Empty row/cell and blank-header normalization branches
    expect(
      normalizeTabularMatrix([
        ['', 'H2'],
        ['', ''],
        ['', 'val'],
      ]).headers
    ).toEqual(['col_1', 'H2']);
  });

  it('ingests empty, oversized, CSV, TSV, legacy XLS, and unsupported files', async () => {
    const empty = await ingestSourceFile({
      file: makeFile('', 'empty.csv'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(empty.ok).toBe(false);

    const bigFile = { name: 'huge.csv', type: 'text/csv', size: MAX_UPLOAD_SIZE_BYTES + 1 } as File;
    const huge = await ingestSourceFile({
      file: bigFile,
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(huge.ok).toBe(false);

    const csvMissingRows = await ingestSourceFile({
      file: makeFile('txn_id,amount', 'hdr.csv'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(csvMissingRows.status).toBe('needs_review');

    const tsvOk = await ingestSourceFile({
      file: makeFile('txn_id\tamount\nT-1\t10', 'data.tsv'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(tsvOk.ok).toBe(true);
    expect(tsvOk.parserMode).toBe('local_tsv');

    const csvOk = await ingestSourceFile({
      file: makeFile('txn_id,amount\nT-1,10', 'data.csv'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(csvOk.ok).toBe(true);
    expect(csvOk.parserMode).toBe('local_csv');

    const xls = await ingestSourceFile({
      file: makeFile('binary', 'old.xls'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(xls.status).toBe('needs_review');

    const unsupported = await ingestSourceFile({
      file: makeFile('abc', 'archive.zip'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(unsupported.status).toBe('error');
  });

  it('ingests XLSX workbooks via mocked ExcelJS and supports sheet switching', async () => {
    const file = makeFile('xlsx-bytes', 'book.xlsx');

    // No worksheets
    excelState.worksheets = [];
    const noWs = await ingestSourceFile({ file, source: 'ledger', apiKey: '', demoMode: true });
    expect(noWs.status).toBe('error');

    // Missing worksheet handle
    excelState.worksheets = [{ name: 'Sheet1', rowCount: 2, columnCount: 2, rows: [] }];
    excelState.missingWorksheet = true;
    const missWs = await ingestSourceFile({ file, source: 'ledger', apiKey: '', demoMode: true });
    expect(missWs.status).toBe('error');
    excelState.missingWorksheet = false;

    // Exceeds row safety limit
    excelState.worksheets = [{ name: 'Big', rowCount: MAX_WORKSHEET_ROWS + 1, columnCount: 2, rows: [] }];
    const tooBig = await ingestSourceFile({ file, source: 'ledger', apiKey: '', demoMode: true });
    expect(tooBig.status).toBe('error');

    // Empty tabular data
    excelState.worksheets = [{ name: 'EmptyData', rowCount: 1, columnCount: 2, rows: [['Title', '']] }];
    const emptyTbl = await ingestSourceFile({ file, source: 'ledger', apiKey: '', demoMode: true });
    expect(emptyTbl.status).toBe('needs_review');

    // Multi-sheet workbook with formulas, richText, nested text, error cells, and switching
    excelState.worksheets = [
      {
        name: 'Summary',
        rowCount: 3,
        columnCount: 4,
        rows: [
          ['txn_id', 'amount', 'note', 'err'],
          [{ result: 'T-1' }, 100, { richText: [{ text: 'hi' }, { text: 123 }] }, { error: '#DIV/0!' }],
          [{ text: 'T-2' }, 200, { unknown: true }, null],
        ],
      },
      {
        name: 'Detail',
        rowCount: 2,
        columnCount: 2,
        rows: [
          ['txn_id', 'amount'],
          ['T-9', 99],
        ],
      },
    ];
    const ok = await ingestSourceFile({
      file,
      source: 'ledger',
      apiKey: '',
      demoMode: true,
      sheetName: 'Summary',
    });
    expect(ok.ok).toBe(true);
    expect(ok.sheetNames).toEqual(['Summary', 'Detail']);
    if (!ok.dataset) throw new Error('Expected parsed XLSX dataset');
    expect(ok.dataset.rows[0]?.['txn_id']).toBe('T-1');

    const switched = await switchSpreadsheetSheet(ok.dataset, 'Detail');
    expect(switched.ok).toBe(true);
    expect(switched.activeSheet).toBe('Detail');

    const datasetWithoutMeta = { ...ok.dataset };
    delete datasetWithoutMeta.meta;
    const noBuf = await switchSpreadsheetSheet(datasetWithoutMeta, 'Detail');
    expect(noBuf.ok).toBe(false);

    // Caught load error
    excelState.loadThrows = new Error('bad zip');
    const loadErr = await ingestSourceFile({ file, source: 'ledger', apiKey: '', demoMode: true });
    expect(loadErr.ok).toBe(false);
    expect(loadErr.error).toContain('bad zip');
  });

  it('ingests TXT, RTF, DOCX, DOC, PDF, and images across local and BYOK Gemini paths', async () => {
    // TXT & RTF local parse
    const txtOk = await ingestSourceFile({
      file: makeFile('txn_id,amount\nT-1,10', 'a.txt'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(txtOk.ok).toBe(true);

    const rtfOk = await ingestSourceFile({
      file: makeFile('{\\rtf1 txn_id\\tab amount\\par T-1\\tab 10\\par}', 'a.rtf'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(rtfOk.ok).toBe(true);
    expect(rtfOk.parserMode).toBe('local_rtf');

    // Unstructured TXT needs review without key, succeeds/fails with BYOK
    const txtNeeds = await ingestSourceFile({
      file: makeFile('random notes', 'u.txt'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(txtNeeds.requiresByok).toBe(true);

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: true,
      headers: ['transaction_id'],
      rows: [{ transaction_id: 'T-1' }],
      latencyMs: 5,
      notice: 'ok',
    });
    const txtAi = await ingestSourceFile({
      file: makeFile('random notes', 'u.txt'),
      source: 'ledger',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(txtAi.status).toBe('ai_extracted');

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 5,
      notice: 'no rows',
    });
    const txtAiFail = await ingestSourceFile({
      file: makeFile('random notes', 'u.txt'),
      source: 'ledger',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(txtAiFail.status).toBe('needs_review');

    // DOCX table -> text -> BYOK -> needs_review
    const docxFile = makeFile('docx', 'stmt.docx');
    mammothState.html = '<table><tr><th>txn_id</th><th>amount</th></tr><tr><td>T-1</td><td>10</td></tr></table>';
    expect((await ingestSourceFile({ file: docxFile, source: 'bank', apiKey: '', demoMode: true })).ok).toBe(true);

    mammothState.html = '';
    mammothState.rawText = 'txn_id,amount\nT-1,10';
    expect((await ingestSourceFile({ file: docxFile, source: 'bank', apiKey: '', demoMode: true })).ok).toBe(true);

    mammothState.rawText = 'unstructured docx text';
    expect((await ingestSourceFile({ file: docxFile, source: 'bank', apiKey: '', demoMode: true })).requiresByok).toBe(true);

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: true,
      headers: ['transaction_id'],
      rows: [{ transaction_id: 'T-2' }],
      latencyMs: 5,
      notice: 'ok',
    });
    expect(
      (await ingestSourceFile({ file: docxFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('ai_extracted');

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 5,
      notice: 'none',
    });
    expect(
      (await ingestSourceFile({ file: docxFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('needs_review');

    // Legacy .DOC salvage + BYOK
    const docFile = makeFile('Legacy readable statement content 1234567890', 'old.doc');
    expect((await ingestSourceFile({ file: docFile, source: 'bank', apiKey: '', demoMode: true })).requiresByok).toBe(true);
    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: true,
      headers: ['transaction_id'],
      rows: [{ transaction_id: 'T-3' }],
      latencyMs: 5,
      notice: 'ok',
    });
    expect(
      (await ingestSourceFile({ file: docFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('ai_extracted');
    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 5,
      notice: 'fail',
    });
    expect(
      (await ingestSourceFile({ file: docFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('needs_review');

    // PDF text layer local parse, multi-page gap, error fallback, and BYOK multimodal
    const pdfFile = makeFile('pdf-bytes', 'stmt.pdf');
    pdfState.pages = [
      [
        { str: 'txn_id', width: 20, transform: [1, 0, 0, 1, 0, 100] },
        { str: 'channel', width: 20, transform: [1, 0, 0, 1, 60, 100] },
        { str: 'amount', width: 20, transform: [1, 0, 0, 1, 120, 100] },
        { str: 'TXN-100', width: 20, transform: [1, 0, 0, 1, 0, 80] },
        { str: 'Stripe', width: 20, transform: [1, 0, 0, 1, 60, 80] },
        { str: '125.00', width: 20, transform: [1, 0, 0, 1, 120, 80] },
        { str: 'extra', width: 2, transform: [1, 0, 0, 1, 145, 80] },
        { str: '   ', transform: [1, 0, 0, 1, 0, 60] },
      ],
    ];
    const pdfOk = await ingestSourceFile({ file: pdfFile, source: 'bank', apiKey: '', demoMode: true });
    expect(pdfOk.ok).toBe(true);
    expect(pdfOk.parserMode).toBe('local_pdf_text');

    pdfState.shouldThrow = true;
    const pdfScanned = await ingestSourceFile({ file: pdfFile, source: 'bank', apiKey: '', demoMode: true });
    expect(pdfScanned.requiresByok).toBe(true);
    pdfState.shouldThrow = false;

    pdfState.pages = [[{ str: 'non tabular long text '.repeat(5), transform: [1, 0, 0, 1, 0, 100] }]];
    const pdfComplex = await ingestSourceFile({ file: pdfFile, source: 'bank', apiKey: '', demoMode: true });
    expect(pdfComplex.requiresByok).toBe(true);

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: true,
      headers: ['transaction_id'],
      rows: [{ transaction_id: 'T-PDF' }],
      pageCount: 2,
      latencyMs: 5,
      notice: 'ok',
    });
    expect(
      (await ingestSourceFile({ file: pdfFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('ai_extracted');

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 5,
      notice: 'fail',
    });
    expect(
      (await ingestSourceFile({ file: pdfFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('needs_review');

    // Images: blocked without BYOK, ok & fail with BYOK
    const imgFile = makeFile('png', 'scan.png', 'image/png');
    expect((await ingestSourceFile({ file: imgFile, source: 'bank', apiKey: '', demoMode: true })).requiresByok).toBe(true);

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: true,
      headers: ['transaction_id'],
      rows: [{ transaction_id: 'T-IMG' }],
      latencyMs: 5,
      notice: 'ok',
    });
    expect(
      (await ingestSourceFile({ file: imgFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('ai_extracted');

    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: false,
      headers: [],
      rows: [],
      latencyMs: 5,
      notice: 'no rows',
    });
    expect(
      (await ingestSourceFile({ file: imgFile, source: 'bank', apiKey: 'AIzaSyKey1234567890', demoMode: false })).status
    ).toBe('needs_review');

    // TSV missing rows, RTF unstructured, PDF 2 pages local parse, and non-Error catch
    const tsvNoRows = await ingestSourceFile({
      file: makeFile('txn_id\tamount', 'hdr.tsv'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(tsvNoRows.parserMode).toBe('local_tsv');
    expect(tsvNoRows.status).toBe('needs_review');

    const rtfNeeds = await ingestSourceFile({
      file: makeFile('{\\rtf1 unstructured note only}', 'note.rtf'),
      source: 'ledger',
      apiKey: '',
      demoMode: true,
    });
    expect(rtfNeeds.parserMode).toBe('local_rtf');
    expect(rtfNeeds.requiresByok).toBe(true);

    pdfState.pages = [
      [
        { str: 'txn_id', width: 20, transform: [1, 0, 0, 1, 0, 100] },
        { str: 'channel', width: 20, transform: [1, 0, 0, 1, 60, 100] },
        { str: 'amount', width: 20, transform: [1, 0, 0, 1, 120, 100] },
        { str: 'TXN-100', width: 20, transform: [1, 0, 0, 1, 0, 80] },
        { str: 'Stripe', width: 20, transform: [1, 0, 0, 1, 60, 80] },
        { str: '125.00', width: 20, transform: [1, 0, 0, 1, 120, 80] },
      ],
      [
        { str: 'TXN-101', width: 20, transform: [1, 0, 0, 1, 0, 80] },
        { str: 'Chapa', width: 20, transform: [1, 0, 0, 1, 60, 80] },
        { str: '200.00', width: 20, transform: [1, 0, 0, 1, 120, 80] },
      ],
    ];
    const pdf2 = await ingestSourceFile({ file: pdfFile, source: 'bank', apiKey: '', demoMode: true });
    expect(pdf2.ok).toBe(true);
    expect(pdf2.statusMessage).toContain('2 pages');

    // Non-Error rejection inside ingestSourceFile catch block
    const brokenFile = {
      name: 'bad.csv',
      type: 'text/csv',
      size: 10,
      text: async () => {
        throw 'non-error string';
      },
    } as unknown as File;
    const nonErr = await ingestSourceFile({ file: brokenFile, source: 'ledger', apiKey: '', demoMode: true });
    expect(nonErr.ok).toBe(false);
    expect(nonErr.error).toBe('File parsing error.');

    // PDF with no text layer + BYOK success using default pdfText.pageCount
    pdfState.pages = [[]];
    geminiMock.extractStatementRowsWithGemini.mockResolvedValueOnce({
      ok: true,
      headers: ['transaction_id'],
      rows: [{ transaction_id: 'T-SCAN' }],
      latencyMs: 5,
      notice: 'ok',
    });
    const scanAi = await ingestSourceFile({
      file: pdfFile,
      source: 'bank',
      apiKey: 'AIzaSyKey1234567890',
      demoMode: false,
    });
    expect(scanAi.ok).toBe(true);
    expect(scanAi.pageCount).toBe(1);
  });
});
