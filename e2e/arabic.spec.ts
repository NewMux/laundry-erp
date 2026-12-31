import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * The app in Arabic: right-to-left screens, Arabic menus, Arabic names at the counter, the
 * language & currency settings, and a user's own language following them to another device.
 * Set SCREENSHOT_DIR to also save the Arabic screens as images.
 */
const { slug } = JSON.parse(fs.readFileSync(path.join(__dirname, '.state.json'), 'utf8')) as { slug: string };
const PASSWORD = 'demo1234';
const SHOTS = process.env.SCREENSHOT_DIR;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

async function signIn(page: Page, username: string, labels = { shop: 'Shop code', user: 'Username or email', password: 'Password', submit: 'Sign in' }) {
  await page.getByLabel(labels.shop).fill(slug);
  await page.getByLabel(labels.user).fill(username);
  await page.getByLabel(labels.password).fill(PASSWORD);
  await page.getByRole('button', { name: labels.submit }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

test('the owner works in Arabic, right to left, with Arabic names at the counter', async ({ page }) => {
  // Chosen on the sign-in page: this device only, the owner's own setting stays as it is.
  await page.goto('/login');
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await shot(page, 'login');
  await signIn(page, 'owner', { shop: 'رمز المحل', user: 'اسم المستخدم أو البريد الإلكتروني', password: 'كلمة المرور', submit: 'تسجيل الدخول' });

  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('button', { name: 'التنبيهات' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'طلب جديد' }).first()).toBeVisible();
  await expect(page.getByText('المالك').first()).toBeVisible(); // the built-in role, translated
  await expect(page.getByText('منذ بداية الشهر').first()).toBeVisible();
  await shot(page, 'dashboard');

  await page.goto('/pos');
  await expect(page.getByText('ثوب', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'رجالي' })).toBeVisible(); // a starter category, translated
  await shot(page, 'pos');

  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: 'الطلبات' })).toBeVisible();
  await shot(page, 'orders');
  await page.locator('main table a[href^="/orders/"]').first().click();
  await expect(page.getByRole('heading', { name: 'السجل' })).toBeVisible();
  await shot(page, 'order');

  await page.goto('/reports');
  await expect(page.getByText('الأرباح والخسائر').first()).toBeVisible(); // report titles come from the server, in Arabic
  await shot(page, 'reports');

  await page.goto('/settings/pricing');
  await expect(page.getByText('اللغة والعملة')).toBeVisible();
  await expect(page.getByRole('combobox').first()).toHaveValue('BHD');
  await shot(page, 'settings');
});

test("a user's own language is saved and follows them to another device", async ({ browser }) => {
  const first = await browser.newPage();
  await first.goto('/login');
  await signIn(first, 'manager');
  await first.getByRole('button', { name: /Fatima/ }).click();
  await first.getByRole('button', { name: 'العربية' }).click();
  await expect(first.locator('html')).toHaveAttribute('dir', 'rtl');

  // Another device: English until they sign in, then their saved Arabic.
  const second = await browser.newPage();
  await second.goto('/login');
  await expect(second.locator('html')).toHaveAttribute('dir', 'ltr');
  await signIn(second, 'manager');
  await expect(second.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(second.getByRole('button', { name: 'التنبيهات' })).toBeVisible();

  // Back to English, saved again, so the other tests find the manager as they expect.
  await second.getByRole('button', { name: /Fatima/ }).click();
  await second.getByRole('button', { name: 'English' }).click();
  await expect(second.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(second.getByRole('button', { name: 'Alerts' })).toBeVisible();
});
