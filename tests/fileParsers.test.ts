import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  detectFileFormat,
  extractRowsFromHtmlTables,
  extractRowsFromPlainText,
  formatIngestionLogDetails,
  mergePdfPageLines,
  normalizeTabularMatrix,
  stripRtfToPlainText,
} from '../src/lib/fileParsers';
import { detectDelimiter, parseCsvText } from '../src/lib/reconciliation';

describe('detectFileFormat', () => {
  it('categorizes spreadsheets, documents, and images accurately', () => {
    assert.deepEqual(detectFileFormat('ledger.csv'), {
      ext: '.csv',
      formatLabel: 'CSV',
      category: 'spreadsheet',
      mimeType: 'text/csv',
    });
    assert.equal(detectFileFormat('report.TSV').formatLabel, 'TSV');
    assert.equal(detectFileFormat('payouts.xlsx').category, 'spreadsheet');
    assert.equal(detectFileFormat('legacy.xls').formatLabel, 'XLS');
    assert.equal(detectFileFormat('statement.pdf').category, 'document');
    assert.equal(detectFileFormat('export.docx').formatLabel, 'DOCX');
    assert.equal(detectFileFormat('old.doc').formatLabel, 'DOC');
    assert.equal(detectFileFormat('summary.rtf').formatLabel, 'RTF');
    assert.equal(detectFileFormat('log.txt').formatLabel, 'TXT');
    assert.equal(detectFileFormat('scan.png').category, 'image');
    assert.equal(detectFileFormat('photo.jpeg').mimeType, 'image/jpeg');
    assert.equal(detectFileFormat('receipt.webp').mimeType, 'image/webp');
  });
});

describe('delimiter detection and TSV parsing', () => {
  it('auto-detects tab, semicolon, and pipe delimiters', () => {
    assert.equal(
      detectDelimiter('txn_id\tamount\tdate\nT-1\t100.00\t2026-12-10'),
      '\t'
    );
    assert.equal(
      detectDelimiter('txn_id;amount;date\nT-1;100.00;2026-12-10'),
      ';'
    );
    assert.equal(
      detectDelimiter('txn_id|amount|date\nT-1|100.00|2026-12-10'),
      '|'
    );

    const parsed = parseCsvText(
      'txn_id\tgross_amount\tsettlement_date\nT-1\t120.50\t2026-12-15\nT-2\t80.00\t2026-12-16',
      'ledger',
      'ledger.tsv'
    );
    assert.deepEqual(parsed.headers, [
      'txn_id',
      'gross_amount',
      'settlement_date',
    ]);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0]?.['gross_amount'], '120.50');
  });
});

describe('normalizeTabularMatrix', () => {
  it('skips blank and single-cell report banner rows and deduplicates headers', () => {
    const matrix = [
      [],
      ['Acme Corp Monthly Statement - Q4 2026'],
      ['txn_id', 'amount', 'amount', 'date', ''],
      ['TXN-1', '100.00', '97.10', new Date('2026-12-15T00:00:00Z'), ''],
      ['TXN-2', '250.00', '242.75', '2026-12-16', ''],
      ['', '', '', '', ''],
    ];

    const result = normalizeTabularMatrix(matrix);
    assert.deepEqual(result.headers, ['txn_id', 'amount', 'amount_2', 'date']);
    assert.equal(result.rows.length, 2);
    assert.equal(result.rows[0]?.['date'], '2026-12-15');
    assert.equal(result.rows[1]?.['amount_2'], '242.75');
  });
});

describe('stripRtfToPlainText', () => {
  it('removes RTF headers and converts control words into plain text', () => {
    const rtf =
      '{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}txn_id\\tab amount\\par TXN-99\\tab 450.00\\par}';
    const text = stripRtfToPlainText(rtf);
    assert.ok(text.includes('txn_id\tamount'));
    assert.ok(text.includes('TXN-99\t450.00'));
    assert.ok(!text.includes('\\fonttbl'));
    assert.ok(!text.includes('\\rtf1'));
  });
});

describe('extractRowsFromPlainText', () => {
  it('extracts multi-space aligned statement tables cleanly', () => {
    const text = [
      'txn_id    channel    gross_amount    settlement_date',
      'TXN-101   Stripe     125.00          2026-12-14',
      'TXN-102   Chapa      340.50          2026-12-15',
    ].join('\n');

    const { result, confident } = extractRowsFromPlainText(
      text,
      'processor',
      'statement.txt'
    );
    assert.equal(confident, true);
    assert.equal(result.rows.length, 2);
    assert.equal(result.rows[0]?.['channel'], 'Stripe');
    assert.equal(result.rows[1]?.['gross_amount'], '340.50');
  });
});

describe('extractRowsFromHtmlTables', () => {
  it('parses DOCX-style HTML tables into headers and rows', () => {
    const html = `
      <p>Q4 Payout Summary</p>
      <table>
        <tr><th>batch_id</th><th>net_amount</th><th>status</th></tr>
        <tr><td>BATCH-1</td><td>1200.50</td><td>Cleared</td></tr>
        <tr><td>BATCH-2</td><td>850.00</td><td>Pending &amp; Review</td></tr>
      </table>
    `;
    const table = extractRowsFromHtmlTables(html);
    assert.deepEqual(table.headers, ['batch_id', 'net_amount', 'status']);
    assert.equal(table.rows.length, 2);
    assert.equal(table.rows[1]?.['status'], 'Pending & Review');
  });

  it('merges multiple compatible DOCX HTML tables while ignoring smaller unrelated tables', () => {
    const html = `
      <table>
        <tr><th>Summary</th><th>Value</th></tr>
        <tr><td>Prepared By</td><td>Treasury</td></tr>
      </table>
      <table>
        <tr><th>batch_id</th><th>net_amount</th><th>status</th></tr>
        <tr><td>BATCH-1</td><td>500.00</td><td>Cleared</td></tr>
      </table>
      <table>
        <tr><th>BATCH_ID</th><th>NET_AMOUNT</th><th>STATUS</th></tr>
        <tr><td>BATCH-2</td><td>750.25</td><td>Cleared</td></tr>
        <tr><td>BATCH-3</td><td>320.00</td><td>Pending</td></tr>
      </table>
    `;
    const merged = extractRowsFromHtmlTables(html);
    assert.deepEqual(merged.headers, ['batch_id', 'net_amount', 'status']);
    assert.equal(merged.rows.length, 3);
    assert.equal(merged.rows[0]?.['batch_id'], 'BATCH-1');
    assert.equal(merged.rows[2]?.['net_amount'], '320.00');
  });
});

describe('mergePdfPageLines', () => {
  it('deduplicates repeated top headers and page footers on continuation pages', () => {
    const combined = mergePdfPageLines([
      [
        'Acme Settlement Report',
        'txn_id  amount  status',
        'TXN-1  100.00  Cleared',
        'Page 1 of 2',
      ],
      [
        'Acme Settlement Report',
        'txn_id  amount  status',
        'TXN-2  200.00  Cleared',
        'Page 2 of 2',
      ],
    ]);
    const lines = combined.split('\n');
    assert.equal(
      lines.filter((l) => l.includes('txn_id')).length,
      1,
      'header row should appear only once'
    );
    assert.ok(lines.some((l) => l.includes('TXN-1')));
    assert.ok(lines.some((l) => l.includes('TXN-2')));
    assert.ok(!lines.some((l) => /^page 2 of 2$/i.test(l.trim())));
  });
});

describe('formatIngestionLogDetails', () => {
  it('produces sanitized summary metadata without raw contents or keys', () => {
    const details = formatIngestionLogDetails({
      fileName: 'payouts_q4.xlsx',
      format: 'XLSX',
      sourceLabel: 'Processor Report',
      rowCount: 42,
      parserMode: 'local_xlsx',
      sheetName: 'Settlements',
    });
    assert.ok(details.includes('payouts_q4.xlsx [XLSX]'));
    assert.ok(details.includes('sheet "Settlements"'));
    assert.ok(details.includes('42 rows'));
    assert.ok(details.includes('mode=local_xlsx'));
    assert.ok(!details.includes('AIza'));
  });
});
