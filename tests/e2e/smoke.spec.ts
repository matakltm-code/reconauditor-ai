import { expect, test } from '@playwright/test';

test.describe('ReconAuditor AI Smoke Flow', () => {
  test('empty-first launch loads cleanly, loads Demo Mode data, and runs 3-way audit', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();

    await expect(page.getByText('ReconAuditor AI').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Load Sample Demo Data/i })).toBeVisible();

    await page.getByRole('button', { name: /Load Sample Demo Data/i }).click();
    await expect(page.getByRole('button', { name: /View Audit Results/i }).first()).toBeVisible();

    // Verify no unexpected horizontal overflow on current viewport (desktop or 390x844 mobile)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // Navigate to New 3-Way Audit wizard, load sample sources, and run audit
    await page.getByRole('button', { name: /New 3-Way Audit/i }).click();
    const loadSampleBtn = page.getByRole('button', { name: /Load Sample Dataset/i });
    await expect(loadSampleBtn).toBeVisible();
    await loadSampleBtn.click();

    await expect(page.getByRole('button', { name: /Run 3-Way Audit/i })).toBeEnabled();
    await page.getByRole('button', { name: /Run 3-Way Audit/i }).click();
    await expect(page.getByText(/Reconciliation Dashboard|Audit Results/i).first()).toBeVisible();

    // Confirm mobile bottom nav clearance doesn't clip scroll area
    const resultsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(resultsOverflow).toBeLessThanOrEqual(2);
  });
});
