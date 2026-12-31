import path from 'node:path';
import { expect, test } from '@playwright/test';

/** A laundry in Dubai: dirhams everywhere, Emirates areas only, and no BenefitPay, which is Bahrain's. */
const SHOTS = process.env.SCREENSHOT_DIR;

test('a shop in the UAE sees its own currency, areas and payment names', async ({ page }) => {
  const shot = async (name: string) => {
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  };
  await page.goto('/signup');
  const slug = `dubai${Date.now().toString(36)}`;
  const made = await page.request.post('/api/onboarding/signup', {
    data: {
      shop: { name: 'Marina Wash', slug },
      currency: 'AED',
      owner: { name: 'Omar', username: 'owner', email: `${slug}@example.com`, password: 'password123' },
    },
  });
  expect(made.ok(), await made.text()).toBe(true);

  await page.goto('/settings/rewards');
  await page.getByRole('switch', { name: 'Reward customers who bring a friend' }).click({ force: true });
  await expect(page.locator('main').getByText(/AED/).first()).toBeVisible();
  await expect(page.locator('main input[inputmode="decimal"]').first()).toHaveValue('10'); // the dinar's starting amounts, scaled
  await expect(page.locator('main')).not.toContainText('BHD');
  await shot('uae-rewards');

  await page.goto('/settings/marketplace');
  await expect(page.locator('option', { hasText: 'Dubai Marina' })).toHaveCount(1);
  await expect(page.locator('option', { hasText: 'Riffa' })).toHaveCount(0);
  await shot('uae-marketplace');

  await page.goto('/finance/expenses');
  await expect(page.locator('main')).not.toContainText('BHD');
  await page.getByRole('button', { name: /add expense|new expense/i }).first().click();
  await expect(page.locator('option', { hasText: 'Payment app' })).toHaveCount(1);
  await expect(page.locator('option', { hasText: 'BenefitPay' })).toHaveCount(0);
  await shot('uae-expense');
});
