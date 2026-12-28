import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadCsv,
  formatCurrencySymbol,
  formatFileSize,
  formatMoney,
  formatMonthDay,
  formatRulesSummary,
  formatShortDate,
  maskApiKey,
  nowUtcTimestamp,
  redactApiKeysInText,
} from '../../src/lib/formatters';
import type { CurrencyCode } from '../../src/types';

describe('formatters', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('formats money for USD, ETB, EUR with signed, currency code, and fallback options', () => {
    expect(formatMoney(1234.5)).toBe('$1,234.50');
    expect(formatMoney(0, 'USD', { signed: true })).toBe('$0.00');
    expect(formatMoney(-45, 'USD', { showCode: true })).toBe('-$45.00 USD');
    expect(formatMoney(12.3, 'ETB', { signed: true, showCode: true })).toBe(
      '+Br 12.30 ETB'
    );
    expect(formatMoney(-150, 'ETB', { showCode: true })).toBe('-Br 150.00 ETB');
    expect(formatMoney(98.7, 'EUR')).toBe('€98,70');
    expect(formatMoney(15, 'EUR', { signed: true, showCode: true })).toBe(
      '+€15,00 EUR'
    );
    expect(formatMoney(25, 'GBP' as CurrencyCode)).toBe('$25.00');
  });

  it('returns correct currency symbols and human-readable file sizes', () => {
    expect(formatCurrencySymbol('USD')).toBe('$');
    expect(formatCurrencySymbol('ETB')).toBe('Br');
    expect(formatCurrencySymbol('EUR')).toBe('€');

    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('formats rules summaries across all primary key strategies', () => {
    expect(
      formatRulesSummary(
        {
          primaryKeyStrategy: 'exact_id',
          amountTolerance: 0.05,
          dateWindowDays: 2,
          feeVariancePct: 0.25,
        },
        'USD'
      )
    ).toBe('Rules: Exact ID · ±$0.05 · ±2d');

    expect(
      formatRulesSummary(
        {
          primaryKeyStrategy: 'normalized_ref_amount',
          amountTolerance: 1,
          dateWindowDays: 3,
          feeVariancePct: 0.5,
        },
        'ETB'
      )
    ).toBe('Rules: Normalized Ref + Amt · ±Br 1.00 · ±3d');

    expect(
      formatRulesSummary(
        {
          primaryKeyStrategy: 'payout_batch',
          amountTolerance: 0.1,
          dateWindowDays: 1,
          feeVariancePct: 0.25,
        },
        'USD'
      )
    ).toBe('Rules: Payout Batch Grouping · ±$0.10 · ±1d');
  });

  it('masks and redacts API keys cleanly', () => {
    expect(maskApiKey('')).toBe('(empty)');
    expect(maskApiKey('123456')).toBe('12••••');
    expect(maskApiKey('12345678')).toBe('12••••');
    expect(maskApiKey('AIzaSyFakeKey123456')).toBe('AIza••••••••3456');

    expect(redactApiKeysInText('')).toBe('');
    expect(redactApiKeysInText('Leak: AIzaSyFakeKey1234567890')).toBe(
      'Leak: [redacted-key]'
    );
    expect(redactApiKeysInText('Custom secret-token-9999', 'secret-token-9999')).toBe(
      'Custom secr••••••••9999'
    );
    expect(redactApiKeysInText('Short secret unchanged', 'short')).toBe(
      'Short secret unchanged'
    );
  });

  it('formats UTC timestamps and short/month-day dates with fallback', () => {
    expect(nowUtcTimestamp()).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(formatShortDate('2026-12-25')).toBe('Dec 25, 2026');
    expect(formatShortDate('not-a-date')).toBe('not-a-date');
    expect(formatMonthDay('2026-12-25')).toBe('Dec 25');
    expect(formatMonthDay('bad')).toBe('bad');
  });

  it('exports CSV with formula neutralization, quoting, and object URL cleanup', async () => {
    vi.useFakeTimers();
    let capturedBlob: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:mock-csv';
    });
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURL,
      configurable: true,
    });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    downloadCsv(
      'audit.csv',
      ['Ref', 'Formula', 'Numeric', 'Quoted', 'Empty', 'Plus', 'At', 'PlainNum'],
      [['TXN-1', '=SUM(A1:A2)', '-42.50', 'hello, "world"', null, '+cmd', '@macro', 12.5]]
    );

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlob).not.toBeNull();

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-csv');
    vi.useRealTimers();

    const csvText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(capturedBlob as Blob);
    });
    expect(csvText).toContain(
      'TXN-1,\'=SUM(A1:A2),-42.50,"hello, ""world""",,\'+cmd,\'@macro,12.5'
    );
  });
});
