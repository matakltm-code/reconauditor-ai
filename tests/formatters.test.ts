import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatFileSize,
  formatMoney,
  maskApiKey,
  redactApiKeysInText,
} from '../src/lib/formatters';

describe('formatters', () => {
  it('formats currencies and signed deltas accurately', () => {
    assert.equal(formatMoney(1234.5, 'USD'), '$1,234.50');
    assert.equal(formatMoney(-84.2, 'USD'), '-$84.20');
    assert.equal(formatMoney(12.5, 'USD', { signed: true }), '+$12.50');
    assert.equal(formatMoney(100, 'ETB'), 'Br 100.00');
    assert.equal(formatMoney(100, 'EUR'), '€100,00');
    assert.equal(formatMoney(-15, 'USD', { showCode: true }), '-$15.00 USD');
    assert.equal(formatMoney(-150, 'ETB', { showCode: true }), '-Br 150.00 ETB');
    assert.equal(
      formatMoney(15, 'EUR', { signed: true, showCode: true }),
      '+€15,00 EUR'
    );
  });

  it('masks API keys without exposing secrets', () => {
    assert.equal(maskApiKey(''), '(empty)');
    assert.equal(maskApiKey('short1'), 'sh••••');
    assert.equal(
      maskApiKey('AIzaSyDemoKey88412ReconAuditor9X4k'),
      'AIza••••••••9X4k'
    );
  });

  it('formats file sizes cleanly', () => {
    assert.equal(formatFileSize(512), '512 B');
    assert.equal(formatFileSize(2048), '2 KB');
    assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
  });

  it('redacts Google API key patterns and explicit secrets in error/log text', () => {
    const fakeKey = 'AIzaSyTestSecretKey1234567890AbCdEf';
    const raw = `Error calling API with key=${fakeKey} and alt=AIzaSyAnotherFakeKey9876543210XyZ`;
    const scrubbed = redactApiKeysInText(raw, fakeKey);
    assert.ok(!scrubbed.includes(fakeKey));
    assert.ok(!scrubbed.includes('AIzaSyAnotherFakeKey9876543210XyZ'));
    assert.ok(scrubbed.includes('[redacted-key]'));

    const customSecret = 'CustomSecretValue999';
    const scrubbedCustom = redactApiKeysInText(`Leak: ${customSecret}`, customSecret);
    assert.ok(!scrubbedCustom.includes(customSecret));
    assert.ok(scrubbedCustom.includes('Cust••••••••e999'));
  });
});
