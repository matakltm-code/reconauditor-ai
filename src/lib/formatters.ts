import type { CurrencyCode, MatchRules } from '../types';

const CURRENCY_CONFIG: Record<CurrencyCode, { symbol: string; locale: string }> = {
  USD: { symbol: '$', locale: 'en-US' },
  ETB: { symbol: 'Br ', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
};

export function formatMoney(
  value: number,
  currency: CurrencyCode = 'USD',
  options?: { signed?: boolean; showCode?: boolean }
): string {
  const cfg = CURRENCY_CONFIG[currency] ?? CURRENCY_CONFIG.USD;
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString(cfg.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value < 0 ? '-' : options?.signed && value > 0 ? '+' : '';
  const suffix = options?.showCode ? ` ${currency}` : '';
  return `${sign}${cfg.symbol}${formatted}${suffix}`;
}

export function formatCurrencySymbol(currency: CurrencyCode): string {
  return currency === 'ETB' ? 'Br' : currency === 'EUR' ? '€' : '$';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRulesSummary(
  rules: MatchRules,
  currency: CurrencyCode
): string {
  const keyLabel =
    rules.primaryKeyStrategy === 'exact_id'
      ? 'Exact ID'
      : rules.primaryKeyStrategy === 'normalized_ref_amount'
      ? 'Normalized Ref + Amt'
      : 'Payout Batch Grouping';
  return `Rules: ${keyLabel} · ±${formatMoney(rules.amountTolerance, currency)} · ±${rules.dateWindowDays}d`;
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '(empty)';
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}••••`;
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

const GOOGLE_KEY_PATTERN = /AIza[0-9A-Za-z_\-]{10,}/g;

/**
 * Redacts literal API key values and Google AIza* key patterns from arbitrary
 * error messages, notices, and audit log details.
 */
export function redactApiKeysInText(text: string, explicitKey?: string): string {
  if (!text) return '';
  let out = text.replace(GOOGLE_KEY_PATTERN, '[redacted-key]');
  const trimmed = explicitKey?.trim() ?? '';
  if (trimmed.length >= 8) {
    out = out.split(trimmed).join(maskApiKey(trimmed));
  }
  return out;
}

export function nowUtcTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
    d.getUTCDate()
  )} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(
    d.getUTCSeconds()
  )}`;
}

export function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatMonthDay(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    timeZone: 'UTC',
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  let str = String(value);
  // Neutralize spreadsheet formula execution for non-numeric strings starting with =, +, -, @, tab, or CR
  if (
    typeof value === 'string' &&
    /^[=+\-@\t\r]/.test(str) &&
    !/^-?\d+(?:\.\d+)?$/.test(str.trim())
  ) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(
  fileName: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
