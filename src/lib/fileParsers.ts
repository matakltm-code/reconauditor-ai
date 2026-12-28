import type {
  CsvDataset,
  FileFormatCategory,
  ParseStatus,
  ParserMode,
  ReconciliationSource,
} from '../types';
import { extractStatementRowsWithGemini } from './geminiClient';
import { detectDelimiter, parseCsvText } from './reconciliation';

export const MAX_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB client-side safety guardrail
export const MAX_WORKSHEET_ROWS = 50_000;
export const MAX_WORKSHEET_COLS = 100;

export const ACCEPTED_EXTENSIONS = [
  '.csv',
  '.tsv',
  '.xlsx',
  '.xls',
  '.pdf',
  '.docx',
  '.doc',
  '.txt',
  '.rtf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
] as const;

export const ACCEPTED_FILE_INPUT_TYPES = [
  '.csv',
  '.tsv',
  '.xlsx',
  '.xls',
  '.pdf',
  '.docx',
  '.doc',
  '.txt',
  '.rtf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  'text/csv',
  'text/tab-separated-values',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
  'application/rtf',
  'text/rtf',
  'image/png',
  'image/jpeg',
  'image/webp',
].join(',');

export const SUPPORTED_FORMAT_BADGES = [
  { label: 'CSV / TSV', category: 'spreadsheet' as FileFormatCategory },
  { label: 'XLSX / XLS', category: 'spreadsheet' as FileFormatCategory },
  { label: 'PDF', category: 'document' as FileFormatCategory },
  { label: 'DOCX / DOC', category: 'document' as FileFormatCategory },
  { label: 'TXT / RTF', category: 'document' as FileFormatCategory },
  { label: 'PNG / JPG / WEBP', category: 'image' as FileFormatCategory },
];

export interface DetectedFileFormat {
  ext: string;
  formatLabel: string;
  category: FileFormatCategory;
  mimeType: string;
}

export function detectFileFormat(
  fileName: string,
  mimeType = ''
): DetectedFileFormat {
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';

  switch (ext) {
    case '.csv':
      return {
        ext,
        formatLabel: 'CSV',
        category: 'spreadsheet',
        mimeType: mimeType || 'text/csv',
      };
    case '.tsv':
      return {
        ext,
        formatLabel: 'TSV',
        category: 'spreadsheet',
        mimeType: mimeType || 'text/tab-separated-values',
      };
    case '.xlsx':
      return {
        ext,
        formatLabel: 'XLSX',
        category: 'spreadsheet',
        mimeType:
          mimeType ||
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    case '.xls':
      return {
        ext,
        formatLabel: 'XLS',
        category: 'spreadsheet',
        mimeType: mimeType || 'application/vnd.ms-excel',
      };
    case '.pdf':
      return {
        ext,
        formatLabel: 'PDF',
        category: 'document',
        mimeType: 'application/pdf',
      };
    case '.docx':
      return {
        ext,
        formatLabel: 'DOCX',
        category: 'document',
        mimeType:
          mimeType ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    case '.doc':
      return {
        ext,
        formatLabel: 'DOC',
        category: 'document',
        mimeType: mimeType || 'application/msword',
      };
    case '.rtf':
      return {
        ext,
        formatLabel: 'RTF',
        category: 'document',
        mimeType: mimeType || 'application/rtf',
      };
    case '.txt':
      return {
        ext,
        formatLabel: 'TXT',
        category: 'document',
        mimeType: mimeType || 'text/plain',
      };
    case '.png':
      return {
        ext,
        formatLabel: 'PNG',
        category: 'image',
        mimeType: 'image/png',
      };
    case '.jpg':
    case '.jpeg':
      return {
        ext,
        formatLabel: 'JPG',
        category: 'image',
        mimeType: 'image/jpeg',
      };
    case '.webp':
      return {
        ext,
        formatLabel: 'WEBP',
        category: 'image',
        mimeType: 'image/webp',
      };
    default: {
      if (mimeType.startsWith('image/')) {
        return {
          ext: ext || '.img',
          formatLabel: 'IMAGE',
          category: 'image',
          mimeType,
        };
      }
      if (mimeType === 'application/pdf') {
        return {
          ext: '.pdf',
          formatLabel: 'PDF',
          category: 'document',
          mimeType: 'application/pdf',
        };
      }
      return {
        ext: ext || '.txt',
        formatLabel: ext ? ext.slice(1).toUpperCase() : 'UNKNOWN',
        category: 'document',
        mimeType: mimeType || 'application/octet-stream',
      };
    }
  }
}

export interface TabularResult {
  headers: string[];
  rows: Record<string, string>[];
}

function makeUniqueHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const base = raw.trim().replace(/\s+/g, ' ') || `col_${idx + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
}

/**
 * Converts a 2D cell matrix (e.g. from ExcelJS or DOCX HTML tables) into
 * headers + row objects. Automatically skips leading blank rows and single-cell
 * report title banners so real column headers are promoted cleanly.
 */
export function normalizeTabularMatrix(matrix: unknown[][]): TabularResult {
  const stringRows: string[][] = matrix
    .map((row) =>
      Array.isArray(row)
        ? row.map((cell) => {
            if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
              const pad = (n: number) => String(n).padStart(2, '0');
              return `${cell.getFullYear()}-${pad(cell.getMonth() + 1)}-${pad(
                cell.getDate()
              )}`;
            }
            if (cell === null || cell === undefined) return '';
            return String(cell).trim();
          })
        : []
    )
    .filter((row) => row.some((c) => c.length > 0));

  if (stringRows.length === 0) {
    return { headers: [], rows: [] };
  }

  // Pick header row: prefer first row within top 8 rows that has >= 2 populated cells
  let headerIdx = 0;
  for (let i = 0; i < Math.min(8, stringRows.length); i++) {
    const candidate = stringRows[i];
    if (!candidate) continue;
    const nonEmptyCount = candidate.filter((c) => c.length > 0).length;
    if (nonEmptyCount >= 2) {
      headerIdx = i;
      break;
    }
  }

  const rawHeaderRow = stringRows[headerIdx] ?? [];
  const width = Math.max(
    rawHeaderRow.length,
    ...stringRows.slice(headerIdx + 1).map((r) => r.length)
  );
  const paddedHeaders = Array.from(
    { length: width },
    (_, i) => rawHeaderRow[i] ?? ''
  );

  // Drop trailing completely empty columns
  let activeWidth = width;
  while (activeWidth > 0) {
    const colIdx = activeWidth - 1;
    const hasHeader = (paddedHeaders[colIdx] ?? '').length > 0;
    const hasData = stringRows
      .slice(headerIdx + 1)
      .some((r) => (r[colIdx] ?? '').length > 0);
    if (hasHeader || hasData) break;
    activeWidth--;
  }

  const headers = makeUniqueHeaders(paddedHeaders.slice(0, activeWidth));
  const rows: Record<string, string>[] = [];
  for (let r = headerIdx + 1; r < stringRows.length; r++) {
    const srcRow = stringRows[r];
    if (!srcRow) continue;
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const header = headers[c];
      if (!header) continue;
      const val = (srcRow[c] ?? '').trim();
      obj[header] = val;
      if (val.length > 0) hasValue = true;
    }
    if (hasValue) rows.push(obj);
  }

  return { headers, rows };
}

/**
 * Strips RTF formatting control words to produce readable plain text in-browser.
 */
export function stripRtfToPlainText(rtf: string): string {
  if (!rtf.trim().startsWith('{\\rtf')) return rtf;

  const text = rtf
    .replace(/\r\n/g, '\n')
    .replace(/\\par[d]?\b\s?/gi, '\n')
    .replace(/\\line\b\s?/gi, '\n')
    .replace(/\\row\b\s?/gi, '\n')
    .replace(/\\tab\b\s?/gi, '\t')
    .replace(/\\cell\b\s?/gi, '\t')
    // Remove font/color/stylesheet destination groups (insert space/newline so
    // preceding control words never merge into the first document word)
    .replace(/\{\\\*(?:[^{}]|\{[^{}]*\})*\}/g, ' ')
    .replace(
      /\{\\(?:fonttbl|colortbl|stylesheet|info|pict)(?:[^{}]|\{[^{}]*\})*\}/gi,
      '\n'
    )
    // Decode hex escapes like \'a0
    .replace(/\\'([0-9a-f]{2})/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    })
    // Strip remaining RTF control words
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '');

  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, '').trim())
    .filter(
      (line, idx, arr) =>
        line.length > 0 || (idx > 0 && (arr[idx - 1] ?? '').length > 0)
    )
    .join('\n')
    .trim();
}

/**
 * Extracts tabular rows from plain text statements using delimiter detection
 * first, then fixed-width (multi-space) column splitting.
 */
export function extractRowsFromPlainText(
  text: string,
  source: ReconciliationSource,
  fileName: string
): { result: TabularResult; confident: boolean } {
  const cleaned = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!cleaned) {
    return { result: { headers: [], rows: [] }, confident: false };
  }

  const nonEmptyLines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (nonEmptyLines.length < 2) {
    return { result: { headers: [], rows: [] }, confident: false };
  }

  // 1. Check delimited structure (comma, tab, semicolon, pipe)
  const delim = detectDelimiter(cleaned);
  const linesWithDelim = nonEmptyLines.filter((l) => l.includes(delim)).length;
  if (linesWithDelim >= Math.max(2, Math.floor(nonEmptyLines.length * 0.5))) {
    const parsed = parseCsvText(cleaned, source, fileName, undefined, false, delim);
    if (parsed.headers.length >= 2 && parsed.rows.length > 0) {
      return {
        result: { headers: parsed.headers, rows: parsed.rows },
        confident: true,
      };
    }
  }

  // 2. Check multi-space / whitespace-aligned table rows (common in PDFs & TXT statements)
  const splitRows = nonEmptyLines.map((line) =>
    line
      .split(/\t+|\s{2,}/)
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0)
  );
  const multiColRows = splitRows.filter((r) => r.length >= 3);
  if (multiColRows.length >= 2) {
    // Keep rows around the modal column count to avoid title/footer noise
    const normalized = normalizeTabularMatrix(multiColRows);
    if (normalized.headers.length >= 2 && normalized.rows.length > 0) {
      return { result: normalized, confident: normalized.headers.length >= 3 };
    }
  }

  // 3. Fallback: try single-space header/value columns only if structured nicely
  return { result: { headers: [], rows: [] }, confident: false };
}

function mergeCompatibleTables(tables: TabularResult[]): TabularResult {
  const groups = new Map<string, TabularResult>();

  for (const parsed of tables) {
    if (parsed.headers.length === 0 || parsed.rows.length === 0) continue;
    const signature = parsed.headers
      .map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim())
      .join('|');
    const existing = groups.get(signature);
    if (!existing) {
      groups.set(signature, {
        headers: [...parsed.headers],
        rows: [...parsed.rows],
      });
    } else {
      // Map compatible table rows onto the canonical header casing of the first table
      for (const row of parsed.rows) {
        const mapped: Record<string, string> = {};
        for (let i = 0; i < existing.headers.length; i++) {
          const targetHeader = existing.headers[i];
          const sourceHeader = parsed.headers[i];
          if (!targetHeader) continue;
          mapped[targetHeader] = sourceHeader ? (row[sourceHeader] ?? '') : '';
        }
        existing.rows.push(mapped);
      }
    }
  }

  let best: TabularResult = { headers: [], rows: [] };
  for (const group of groups.values()) {
    if (group.rows.length > best.rows.length) {
      best = group;
    }
  }
  return best;
}

/**
 * Extracts tabular rows from HTML markup (e.g. DOCX tables converted by mammoth).
 * Merges multiple compatible tables sharing the same header signature while
 * picking the largest group when unrelated summary tables are also present.
 * Uses DOMParser in browsers and a lightweight regex fallback in Node tests.
 */
export function extractRowsFromHtmlTables(html: string): TabularResult {
  if (!html || !html.toLowerCase().includes('<table')) {
    return { headers: [], rows: [] };
  }

  const parsedTables: TabularResult[] = [];

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));

    for (const table of tables) {
      const matrix = Array.from(table.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map(
          (cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? ''
        )
      );
      parsedTables.push(normalizeTabularMatrix(matrix));
    }
    return mergeCompatibleTables(parsedTables);
  }

  // Node / headless fallback parser for unit testing
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const tableHtml of tableMatches) {
    const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    const matrix = rowMatches.map((rowHtml) => {
      const cells = rowHtml.match(/<(?:td|th)[^>]*>[\s\S]*?<\/(?:td|th)>/gi) ?? [];
      return cells.map((cellHtml) =>
        cellHtml
          .replace(/<[^>]+>/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );
    });
    parsedTables.push(normalizeTabularMatrix(matrix));
  }
  return mergeCompatibleTables(parsedTables);
}

/**
 * Formats a sanitized audit log entry describing an ingested source file.
 * Strictly omits raw file contents, row values, and API keys.
 */
export function formatIngestionLogDetails(params: {
  fileName: string;
  format: string;
  sourceLabel: string;
  rowCount: number;
  parserMode: ParserMode;
  sheetName?: string;
  pageCount?: number;
}): string {
  const parts = [
    `${params.fileName} [${params.format}]`,
    params.sheetName ? `sheet "${params.sheetName}"` : null,
    params.pageCount
      ? `${params.pageCount} ${params.pageCount === 1 ? 'page' : 'pages'}`
      : null,
    `${params.rowCount} rows`,
    `mode=${params.parserMode}`,
    `slot=${params.sourceLabel}`,
  ].filter(Boolean);
  return `Ingested ${parts.join(' · ')}.`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function extractReadableTextFromBinaryDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const decoderUtf8 = new TextDecoder('utf-8', { fatal: false });
  const raw = decoderUtf8.decode(bytes);
  const runs = raw.match(/[A-Za-z0-9$€.,:/\-_ \t]{10,}/g) ?? [];
  return runs
    .map((r) => r.trim())
    .filter((r) => r.length >= 10 && !r.includes('Microsoft Word'))
    .slice(0, 600)
    .join('\n');
}

export interface IngestionResult {
  ok: boolean;
  dataset: CsvDataset | null;
  status: ParseStatus;
  statusMessage: string;
  format: string;
  category: FileFormatCategory;
  parserMode: ParserMode;
  sheetNames?: string[];
  activeSheet?: string;
  pageCount?: number;
  requiresByok?: boolean;
  usedAi?: boolean;
  previewLines?: string[];
  error?: string;
}

function unwrapExcelCellValue(raw: unknown): unknown {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date) return raw;
  if (typeof raw !== 'object') return raw;

  const obj = raw as Record<string, unknown>;
  if ('result' in obj && obj['result'] !== undefined) {
    return unwrapExcelCellValue(obj['result']);
  }
  if (Array.isArray(obj['richText'])) {
    return (obj['richText'] as Array<{ text?: unknown }>)
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('');
  }
  if ('text' in obj && obj['text'] !== undefined) {
    return unwrapExcelCellValue(obj['text']);
  }
  if ('error' in obj) {
    return '';
  }
  return '';
}

async function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  sizeBytes: number,
  source: ReconciliationSource,
  formatLabel: string,
  requestedSheet?: string
): Promise<IngestionResult> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer.slice(0));

  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  if (sheetNames.length === 0) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: 'Workbook contains no readable worksheets.',
      format: formatLabel,
      category: 'spreadsheet',
      parserMode: 'local_xlsx',
      error: `${fileName} contains no readable worksheets.`,
    };
  }

  const activeSheet =
    requestedSheet && sheetNames.includes(requestedSheet)
      ? requestedSheet
      : (sheetNames[0] ?? '');
  const worksheet = workbook.getWorksheet(activeSheet);
  if (!worksheet) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: `Worksheet "${activeSheet}" could not be read.`,
      format: formatLabel,
      category: 'spreadsheet',
      parserMode: 'local_xlsx',
      error: `${fileName} worksheet "${activeSheet}" is unavailable.`,
    };
  }

  if (worksheet.rowCount > MAX_WORKSHEET_ROWS) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: `Worksheet "${activeSheet}" exceeds the ${MAX_WORKSHEET_ROWS.toLocaleString()}-row browser safety limit.`,
      format: formatLabel,
      category: 'spreadsheet',
      parserMode: 'local_xlsx',
      error: `${fileName} has ${worksheet.rowCount.toLocaleString()} rows. Split or export smaller CSV chunks for local processing.`,
    };
  }

  const colLimit = Math.min(Math.max(worksheet.columnCount, 1), MAX_WORKSHEET_COLS);
  const matrix: unknown[][] = [];
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    if (matrix.length >= MAX_WORKSHEET_ROWS) return;
    const rowCells: unknown[] = [];
    let hasValue = false;
    for (let c = 1; c <= colLimit; c++) {
      const value = unwrapExcelCellValue(row.getCell(c).value);
      rowCells.push(value);
      if (value !== '' && value !== null && value !== undefined) {
        hasValue = true;
      }
    }
    if (hasValue) matrix.push(rowCells);
  });

  const tabular = normalizeTabularMatrix(matrix);
  if (tabular.headers.length === 0 || tabular.rows.length === 0) {
    return {
      ok: false,
      dataset: null,
      status: 'needs_review',
      statusMessage: `Worksheet "${activeSheet}" has no tabular data rows.`,
      format: formatLabel,
      category: 'spreadsheet',
      parserMode: 'local_xlsx',
      sheetNames,
      activeSheet,
      previewLines: matrix
        .slice(0, 12)
        .map((r) => (Array.isArray(r) ? r.join(' | ') : ''))
        .filter(Boolean),
    };
  }

  const statusMessage =
    sheetNames.length > 1
      ? `Parsed locally from sheet "${activeSheet}" (${sheetNames.length} sheets available).`
      : `Parsed locally from Excel worksheet "${activeSheet}".`;

  const dataset: CsvDataset = {
    source,
    fileName,
    sizeBytes,
    headers: tabular.headers,
    rows: tabular.rows,
    isSample: false,
    meta: {
      format: formatLabel,
      category: 'spreadsheet',
      parserMode: 'local_xlsx',
      status: 'parsed_local',
      statusMessage,
      sheetNames,
      activeSheet,
      rawBuffer: buffer.slice(0),
      usedAi: false,
    },
  };

  return {
    ok: true,
    dataset,
    status: 'parsed_local',
    statusMessage,
    format: formatLabel,
    category: 'spreadsheet',
    parserMode: 'local_xlsx',
    sheetNames,
    activeSheet,
    usedAi: false,
  };
}

/**
 * Re-parses a different worksheet from an already-loaded Excel dataset's
 * in-memory ArrayBuffer without requiring re-upload.
 */
export async function switchSpreadsheetSheet(
  dataset: CsvDataset,
  sheetName: string
): Promise<IngestionResult> {
  const buffer = dataset.meta?.rawBuffer;
  if (!buffer) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: 'Original workbook buffer is no longer in memory.',
      format: dataset.meta?.format ?? 'XLSX',
      category: 'spreadsheet',
      parserMode: 'local_xlsx',
      error: 'Please re-upload the workbook to switch worksheets.',
    };
  }
  return parseSpreadsheetBuffer(
    buffer,
    dataset.fileName,
    dataset.sizeBytes,
    dataset.source,
    dataset.meta?.format ?? 'XLSX',
    sheetName
  );
}

/**
 * Deduplicates repeated header and pagination footer lines across multi-page
 * PDF text layers while keeping the first page's header row intact.
 */
export function mergePdfPageLines(pages: string[][]): string {
  if (pages.length === 0) return '';
  const firstPage = pages[0] ?? [];
  if (pages.length === 1) return firstPage.join('\n').trim();

  const normalizeLine = (line: string) =>
    line.replace(/\s+/g, ' ').trim().toLowerCase();

  // Identify lines appearing at the top or bottom of page 1 that repeat on later pages
  const topCandidates = new Set(
    firstPage.slice(0, 6).map(normalizeLine).filter((l) => l.length > 0)
  );
  const pageFooterRegex = /^page\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i;
  const merged: string[] = [...firstPage];

  for (let p = 1; p < pages.length; p++) {
    const pageLines = pages[p] ?? [];
    for (let i = 0; i < pageLines.length; i++) {
      const line = pageLines[i];
      if (!line) continue;
      const normalized = normalizeLine(line);
      if (!normalized) continue;
      // Drop repeated table header / banner lines from top of continuation pages
      if (i < 6 && topCandidates.has(normalized)) continue;
      // Drop trailing pagination footers on continuation pages
      if (i >= pageLines.length - 3 && pageFooterRegex.test(normalized)) continue;
      merged.push(line);
    }
  }

  return merged.join('\n').trim();
}

async function extractPdfTextLayer(
  buffer: ArrayBuffer
): Promise<{ text: string; pageCount: number; hasTextLayer: boolean }> {
  const pdfjs = await import('pdfjs-dist');
  // Point pdf.js at its Vite-bundled worker asset
  try {
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    if (workerModule?.default) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
    }
  } catch {
    // Fallback gracefully if worker URL import isn't supported in environment
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const maxPages = Math.min(pageCount, 25);
  const pages: string[][] = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    // Group text items by rounded Y coordinate so table rows stay intact
    const lines = new Map<
      number,
      Array<{ x: number; width: number; str: string }>
    >();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const transform = item.transform as number[];
      const x = transform[4] ?? 0;
      const width =
        typeof (item as { width?: unknown }).width === 'number' &&
        Number.isFinite((item as { width: number }).width)
          ? (item as { width: number }).width
          : 0;
      const y = Math.round((transform[5] ?? 0) / 3) * 3;
      const group = lines.get(y) ?? [];
      group.push({ x, width, str: item.str.trim() });
      lines.set(y, group);
    }
    const sortedYs = Array.from(lines.keys()).sort((a, b) => b - a);
    const pageLines = sortedYs.map((y) => {
      const cells = (lines.get(y) ?? []).sort((a, b) => a.x - b.x);
      // Join items with double-space when visual gap after previous item's end indicates a column break
      let rowText = '';
      for (let i = 0; i < cells.length; i++) {
        const curr = cells[i];
        if (!curr) continue;
        if (i === 0) {
          rowText = curr.str;
        } else {
          const prev = cells[i - 1];
          const prevEnd = prev ? prev.x + prev.width : curr.x;
          const gap = curr.x - prevEnd;
          rowText += gap > 12 ? `  ${curr.str}` : ` ${curr.str}`;
        }
      }
      return rowText;
    });
    pages.push(pageLines);
  }

  const combined = mergePdfPageLines(pages);
  return {
    text: combined,
    pageCount,
    hasTextLayer: combined.replace(/\s+/g, '').length >= 40,
  };
}

export interface IngestFileParams {
  file: File;
  source: ReconciliationSource;
  apiKey: string;
  demoMode: boolean;
  sheetName?: string;
}

/**
 * Multi-format client-side ingestion orchestrator.
 * - CSV / TSV: deterministic delimiter-auto-detected parser
 * - XLSX: ExcelJS in-browser parser with multi-sheet support and row/col limits
 * - XLS (legacy binary): friendly guidance to re-save as .xlsx or .csv
 * - DOCX: mammoth HTML table + raw text extraction
 * - PDF: pdf.js text-layer extraction, falling back to BYOK Gemini multimodal OCR
 * - Images / Scanned PDFs / Messy DOC & RTF: BYOK Gemini extraction or safe fallback notice
 */
export async function ingestSourceFile(
  params: IngestFileParams
): Promise<IngestionResult> {
  const { file, source, apiKey, demoMode, sheetName } = params;
  const info = detectFileFormat(file.name, file.type);

  if (file.size === 0) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: 'Selected file is empty (0 bytes).',
      format: info.formatLabel,
      category: info.category,
      parserMode: 'local_text',
      error: `${file.name} is empty.`,
    };
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: 'File exceeds the 15 MB browser-processing limit.',
      format: info.formatLabel,
      category: info.category,
      parserMode: 'local_text',
      error: `${file.name} exceeds 15 MB. Split or export as CSV for faster local auditing.`,
    };
  }

  const hasLiveByok = !demoMode && apiKey.trim().length > 0;

  try {
    // 1. CSV & TSV (deterministic local)
    if (info.ext === '.csv' || info.ext === '.tsv') {
      const text = await file.text();
      const forcedDelim = info.ext === '.tsv' ? '\t' : undefined;
      const parsed = parseCsvText(
        text,
        source,
        file.name,
        file.size,
        false,
        forcedDelim
      );
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        return {
          ok: false,
          dataset: null,
          status: 'needs_review',
          statusMessage: `${info.formatLabel} file is missing headers or transaction rows.`,
          format: info.formatLabel,
          category: 'spreadsheet',
          parserMode: info.ext === '.tsv' ? 'local_tsv' : 'local_csv',
          previewLines: text.split(/\r?\n/).slice(0, 12),
        };
      }
      const parserMode: ParserMode = info.ext === '.tsv' ? 'local_tsv' : 'local_csv';
      const statusMessage = `Parsed locally (${parsed.rows.length.toLocaleString()} rows, ${parsed.headers.length} columns).`;
      return {
        ok: true,
        dataset: {
          ...parsed,
          meta: {
            format: info.formatLabel,
            category: 'spreadsheet',
            parserMode,
            status: 'parsed_local',
            statusMessage,
            usedAi: false,
          },
        },
        status: 'parsed_local',
        statusMessage,
        format: info.formatLabel,
        category: 'spreadsheet',
        parserMode,
        usedAi: false,
      };
    }

    // 2. XLSX (ExcelJS local, multi-sheet aware) & legacy .XLS guard
    if (info.ext === '.xlsx') {
      const buffer = await file.arrayBuffer();
      return await parseSpreadsheetBuffer(
        buffer,
        file.name,
        file.size,
        source,
        info.formatLabel,
        sheetName
      );
    }

    if (info.ext === '.xls') {
      return {
        ok: false,
        dataset: null,
        status: 'needs_review',
        statusMessage:
          'Legacy binary .xls workbooks are no longer parsed locally for security. Please re-save as .xlsx or export as .csv and upload again.',
        format: 'XLS',
        category: 'spreadsheet',
        parserMode: 'local_xlsx',
      };
    }

    // 3. TXT / RTF (local text extraction, optional Gemini fallback for messy layouts)
    if (info.ext === '.txt' || info.ext === '.rtf') {
      const rawText = await file.text();
      const plainText = info.ext === '.rtf' ? stripRtfToPlainText(rawText) : rawText;
      const previewLines = plainText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 14);
      const { result, confident } = extractRowsFromPlainText(
        plainText,
        source,
        file.name
      );

      if (confident && result.headers.length >= 2 && result.rows.length > 0) {
        const parserMode: ParserMode =
          info.ext === '.rtf' ? 'local_rtf' : 'local_text';
        const statusMessage = `Parsed locally from ${info.formatLabel} text (${result.rows.length.toLocaleString()} rows).`;
        return {
          ok: true,
          dataset: {
            source,
            fileName: file.name,
            sizeBytes: file.size,
            headers: result.headers,
            rows: result.rows,
            isSample: false,
            meta: {
              format: info.formatLabel,
              category: 'document',
              parserMode,
              status: 'parsed_local',
              statusMessage,
              previewLines,
              usedAi: false,
            },
          },
          status: 'parsed_local',
          statusMessage,
          format: info.formatLabel,
          category: 'document',
          parserMode,
          previewLines,
          usedAi: false,
        };
      }

      if (hasLiveByok) {
        const ai = await extractStatementRowsWithGemini({
          source,
          fileName: file.name,
          mimeType: 'text/plain',
          extractedText: plainText,
          apiKey,
          demoMode,
        });
        if (ai.ok && ai.rows.length > 0) {
          return {
            ok: true,
            dataset: {
              source,
              fileName: file.name,
              sizeBytes: file.size,
              headers: ai.headers,
              rows: ai.rows,
              isSample: false,
              meta: {
                format: info.formatLabel,
                category: 'document',
                parserMode: 'gemini_text',
                status: 'ai_extracted',
                statusMessage: ai.notice,
                previewLines,
                usedAi: true,
              },
            },
            status: 'ai_extracted',
            statusMessage: ai.notice,
            format: info.formatLabel,
            category: 'document',
            parserMode: 'gemini_text',
            previewLines,
            usedAi: true,
          };
        }
        return {
          ok: false,
          dataset: null,
          status: 'needs_review',
          statusMessage: ai.notice,
          format: info.formatLabel,
          category: 'document',
          parserMode: 'gemini_text',
          previewLines,
        };
      }

      return {
        ok: false,
        dataset: null,
        status: 'needs_review',
        statusMessage:
          'Unstructured text could not be split into reliable columns locally. Enable BYOK Ready mode for AI extraction or use a CSV/TSV export.',
        format: info.formatLabel,
        category: 'document',
        parserMode: info.ext === '.rtf' ? 'local_rtf' : 'local_text',
        requiresByok: true,
        previewLines,
      };
    }

    // 4. DOCX (mammoth table + raw text extraction)
    if (info.ext === '.docx') {
      const buffer = await file.arrayBuffer();
      const mammothModule = await import('mammoth');
      const mammoth = mammothModule.default ?? mammothModule;
      const htmlRes = await mammoth.convertToHtml({ arrayBuffer: buffer });
      const tableParsed = extractRowsFromHtmlTables(htmlRes.value ?? '');

      if (tableParsed.headers.length >= 2 && tableParsed.rows.length > 0) {
        const statusMessage = `Parsed locally from DOCX table (${tableParsed.rows.length.toLocaleString()} rows).`;
        return {
          ok: true,
          dataset: {
            source,
            fileName: file.name,
            sizeBytes: file.size,
            headers: tableParsed.headers,
            rows: tableParsed.rows,
            isSample: false,
            meta: {
              format: 'DOCX',
              category: 'document',
              parserMode: 'local_docx',
              status: 'parsed_local',
              statusMessage,
              usedAi: false,
            },
          },
          status: 'parsed_local',
          statusMessage,
          format: 'DOCX',
          category: 'document',
          parserMode: 'local_docx',
          usedAi: false,
        };
      }

      const textRes = await mammoth.extractRawText({ arrayBuffer: buffer });
      const rawText = (textRes.value ?? '').trim();
      const previewLines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 14);
      const fromText = extractRowsFromPlainText(rawText, source, file.name);
      if (fromText.confident && fromText.result.rows.length > 0) {
        const statusMessage = `Parsed locally from DOCX text (${fromText.result.rows.length.toLocaleString()} rows).`;
        return {
          ok: true,
          dataset: {
            source,
            fileName: file.name,
            sizeBytes: file.size,
            headers: fromText.result.headers,
            rows: fromText.result.rows,
            isSample: false,
            meta: {
              format: 'DOCX',
              category: 'document',
              parserMode: 'local_docx',
              status: 'parsed_local',
              statusMessage,
              previewLines,
              usedAi: false,
            },
          },
          status: 'parsed_local',
          statusMessage,
          format: 'DOCX',
          category: 'document',
          parserMode: 'local_docx',
          previewLines,
          usedAi: false,
        };
      }

      if (hasLiveByok && rawText.length > 0) {
        const ai = await extractStatementRowsWithGemini({
          source,
          fileName: file.name,
          mimeType: 'text/plain',
          extractedText: rawText,
          apiKey,
          demoMode,
        });
        if (ai.ok && ai.rows.length > 0) {
          return {
            ok: true,
            dataset: {
              source,
              fileName: file.name,
              sizeBytes: file.size,
              headers: ai.headers,
              rows: ai.rows,
              isSample: false,
              meta: {
                format: 'DOCX',
                category: 'document',
                parserMode: 'gemini_text',
                status: 'ai_extracted',
                statusMessage: ai.notice,
                previewLines,
                usedAi: true,
              },
            },
            status: 'ai_extracted',
            statusMessage: ai.notice,
            format: 'DOCX',
            category: 'document',
            parserMode: 'gemini_text',
            previewLines,
            usedAi: true,
          };
        }
        return {
          ok: false,
          dataset: null,
          status: 'needs_review',
          statusMessage: ai.notice,
          format: 'DOCX',
          category: 'document',
          parserMode: 'gemini_text',
          previewLines,
        };
      }

      return {
        ok: false,
        dataset: null,
        status: 'needs_review',
        statusMessage:
          'No structured table detected in DOCX. Switch to BYOK Ready mode for AI extraction or export as CSV/XLSX.',
        format: 'DOCX',
        category: 'document',
        parserMode: 'local_docx',
        requiresByok: true,
        previewLines,
      };
    }

    // 5. Legacy binary .DOC (attempt text salvage + BYOK Gemini)
    if (info.ext === '.doc') {
      const buffer = await file.arrayBuffer();
      const salvaged = extractReadableTextFromBinaryDoc(buffer);
      const previewLines = salvaged
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 14);

      if (hasLiveByok && salvaged.length >= 20) {
        const ai = await extractStatementRowsWithGemini({
          source,
          fileName: file.name,
          mimeType: 'text/plain',
          extractedText: salvaged,
          apiKey,
          demoMode,
        });
        if (ai.ok && ai.rows.length > 0) {
          return {
            ok: true,
            dataset: {
              source,
              fileName: file.name,
              sizeBytes: file.size,
              headers: ai.headers,
              rows: ai.rows,
              isSample: false,
              meta: {
                format: 'DOC',
                category: 'document',
                parserMode: 'gemini_text',
                status: 'ai_extracted',
                statusMessage: ai.notice,
                previewLines,
                usedAi: true,
              },
            },
            status: 'ai_extracted',
            statusMessage: ai.notice,
            format: 'DOC',
            category: 'document',
            parserMode: 'gemini_text',
            previewLines,
            usedAi: true,
          };
        }
      }

      return {
        ok: false,
        dataset: null,
        status: 'needs_review',
        statusMessage: hasLiveByok
          ? 'Legacy binary .doc could not be parsed cleanly. Re-save as .docx, .pdf, or .csv.'
          : 'Legacy .doc requires BYOK Ready mode for AI extraction, or re-save as .docx / .csv for local parsing.',
        format: 'DOC',
        category: 'document',
        parserMode: 'local_text',
        requiresByok: !hasLiveByok,
        previewLines,
      };
    }

    // 6. PDF (pdf.js text layer first; BYOK Gemini multimodal fallback for scanned PDFs)
    if (info.ext === '.pdf') {
      const buffer = await file.arrayBuffer();
      let pdfText = { text: '', pageCount: 1, hasTextLayer: false };
      try {
        pdfText = await extractPdfTextLayer(buffer);
      } catch {
        pdfText = { text: '', pageCount: 1, hasTextLayer: false };
      }

      const previewLines = pdfText.text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 14);

      if (pdfText.hasTextLayer) {
        const parsed = extractRowsFromPlainText(
          pdfText.text,
          source,
          file.name
        );
        if (parsed.confident && parsed.result.rows.length > 0) {
          const statusMessage = `Parsed locally from PDF text layer (${pdfText.pageCount} ${
            pdfText.pageCount === 1 ? 'page' : 'pages'
          }).`;
          return {
            ok: true,
            dataset: {
              source,
              fileName: file.name,
              sizeBytes: file.size,
              headers: parsed.result.headers,
              rows: parsed.result.rows,
              isSample: false,
              meta: {
                format: 'PDF',
                category: 'document',
                parserMode: 'local_pdf_text',
                status: 'parsed_local',
                statusMessage,
                pageCount: pdfText.pageCount,
                previewLines,
                usedAi: false,
              },
            },
            status: 'parsed_local',
            statusMessage,
            format: 'PDF',
            category: 'document',
            parserMode: 'local_pdf_text',
            pageCount: pdfText.pageCount,
            previewLines,
            usedAi: false,
          };
        }
      }

      // Scanned PDF or non-tabular text layer → route to BYOK Gemini multimodal
      if (hasLiveByok) {
        const base64Data = arrayBufferToBase64(buffer);
        const ai = await extractStatementRowsWithGemini({
          source,
          fileName: file.name,
          mimeType: 'application/pdf',
          base64Data,
          ...(pdfText.hasTextLayer ? { extractedText: pdfText.text } : {}),
          apiKey,
          demoMode,
        });
        if (ai.ok && ai.rows.length > 0) {
          const resolvedPages = ai.pageCount ?? pdfText.pageCount;
          return {
            ok: true,
            dataset: {
              source,
              fileName: file.name,
              sizeBytes: file.size,
              headers: ai.headers,
              rows: ai.rows,
              isSample: false,
              meta: {
                format: 'PDF',
                category: 'document',
                parserMode: 'gemini_multimodal',
                status: 'ai_extracted',
                statusMessage: ai.notice,
                pageCount: resolvedPages,
                previewLines,
                usedAi: true,
              },
            },
            status: 'ai_extracted',
            statusMessage: ai.notice,
            format: 'PDF',
            category: 'document',
            parserMode: 'gemini_multimodal',
            pageCount: resolvedPages,
            previewLines,
            usedAi: true,
          };
        }
        return {
          ok: false,
          dataset: null,
          status: 'needs_review',
          statusMessage: ai.notice,
          format: 'PDF',
          category: 'document',
          parserMode: 'gemini_multimodal',
          pageCount: pdfText.pageCount,
          previewLines,
        };
      }

      return {
        ok: false,
        dataset: null,
        status: 'needs_review',
        statusMessage: pdfText.hasTextLayer
          ? 'PDF layout is complex for local table splitting. Add a BYOK Gemini key in Settings for AI extraction, or inspect the extracted preview.'
          : 'Scanned PDF detected (no text layer). A BYOK Gemini API key is required for multimodal extraction.',
        format: 'PDF',
        category: 'document',
        parserMode: 'local_pdf_text',
        pageCount: pdfText.pageCount,
        requiresByok: true,
        previewLines,
      };
    }

    // 7. Images / Scanned Statements (PNG, JPG, JPEG, WEBP)
    if (info.category === 'image') {
      if (!hasLiveByok) {
        return {
          ok: false,
          dataset: null,
          status: 'needs_review',
          statusMessage:
            'Image statements require a browser-stored BYOK Gemini API key for multimodal extraction. Switch off Demo Mode in Settings to enable.',
          format: info.formatLabel,
          category: 'image',
          parserMode: 'gemini_multimodal',
          requiresByok: true,
        };
      }

      const buffer = await file.arrayBuffer();
      const base64Data = arrayBufferToBase64(buffer);
      const ai = await extractStatementRowsWithGemini({
        source,
        fileName: file.name,
        mimeType: info.mimeType,
        base64Data,
        apiKey,
        demoMode,
      });

      if (ai.ok && ai.rows.length > 0) {
        return {
          ok: true,
          dataset: {
            source,
            fileName: file.name,
            sizeBytes: file.size,
            headers: ai.headers,
            rows: ai.rows,
            isSample: false,
            meta: {
              format: info.formatLabel,
              category: 'image',
              parserMode: 'gemini_multimodal',
              status: 'ai_extracted',
              statusMessage: ai.notice,
              pageCount: ai.pageCount ?? 1,
              usedAi: true,
            },
          },
          status: 'ai_extracted',
          statusMessage: ai.notice,
          format: info.formatLabel,
          category: 'image',
          parserMode: 'gemini_multimodal',
          pageCount: ai.pageCount ?? 1,
          usedAi: true,
        };
      }

      return {
        ok: false,
        dataset: null,
        status: 'needs_review',
        statusMessage: ai.notice,
        format: info.formatLabel,
        category: 'image',
        parserMode: 'gemini_multimodal',
      };
    }

    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage: `Unsupported file format (${info.formatLabel}). Upload CSV, TSV, XLSX, XLS, PDF, DOCX, DOC, TXT, RTF, PNG, JPG, or WEBP.`,
      format: info.formatLabel,
      category: info.category,
      parserMode: 'local_text',
      error: `Unsupported file type: ${file.name}`,
    };
  } catch (err) {
    return {
      ok: false,
      dataset: null,
      status: 'error',
      statusMessage:
        err instanceof Error
          ? err.message
          : `Failed to read ${file.name}. Verify the file is not corrupted or password-protected.`,
      format: info.formatLabel,
      category: info.category,
      parserMode: 'local_text',
      error: err instanceof Error ? err.message : 'File parsing error.',
    };
  }
}
