// ERP screenshots for the tester pack: node scripts/tester-pack/capture.mjs <output folder>
// Needs the API and web app running on the database made by seed.mts. WEB_URL defaults to http://localhost:5173.
// The desktop shots are 1280 × 860; the phone shots 390 × 800 at 2x (build.mjs adds the status bar strip).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const OUT = path.resolve(process.argv[2] ?? 'tester-pack-shots');
const WEB = process.env.WEB_URL ?? 'http://localhost:5173';
const only = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function session(user, phone, steps) {
  if (only && only !== steps.name) return;
  const context = await browser.newContext(
    phone ? { viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 },
  );
  const page = await context.newPage();
  // Keep print dialogs from opening.
  await page.addInitScript(() => { window.print = () => {}; });
  // The "customer outside" banner shows on every page; keep it to the counter's screens.
  if (steps !== counter) await page.route('**/api/orders/app?view=outside', (r) => r.fulfill({ json: { orders: [] } }));
  let last = 'login';
  const shot = async (key, wait = 700) => {
    last = key;
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(OUT, `${key}.jpg`), type: 'jpeg', quality: 86 });
  };
  // Some pages poll, so "network idle" may never come: wait for it, but not for long.
  const go = async (to) => {
    await page.goto(WEB + to);
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  };
  try {
    await go('/login');
    await page.getByLabel('Shop code').fill('demo');
    await page.getByLabel('Username or email').fill(user);
    await page.getByLabel('Password').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in' }).first().click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await steps(page, go, shot);
    console.log(`✓ ${steps.name}`);
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, `FAIL-${steps.name}.png`) }).catch(() => {});
    console.error(`✖ ${steps.name} after "${last}":`, e.message.split('\n').slice(0, 5).join('\n'));
    process.exitCode = 1;
  } finally {
    await context.close();
  }
}

async function counter(page, go, shot) {
  await go('/orders/app?view=open');
  await shot('app-orders');
  await go('/orders/app?view=outside');
  await shot('car-outside');
  await go('/customers');
  await shot('customers');
  await page.getByText('Mariam Hassan').first().click();
  await shot('customer', 1200);
  await page.getByRole('button', { name: 'Top up' }).click();
  await page.getByRole('button', { name: /Pay BHD 20, get BHD 25/ }).click();
  await shot('customer-topup');
  await go('/orders/board');
  await shot('board', 1000);
  await go('/delivery');
  const find = page.getByRole('main').getByRole('textbox').first();
  await find.fill('1005');
  await page.getByText('John Smith').first().click();
  await shot('delivery', 1200);
  await go('/pos');
  await page.getByLabel('Customer mobile').fill('33112233');
  await page.getByLabel('Customer mobile').press('Enter');
  await page.getByRole('button', { name: 'Change' }).waitFor();
  for (const item of ['Thobe', 'Thobe', 'Thobe', 'Ghutra', 'Ghutra', 'Shirt', 'Trousers']) await page.getByRole('button', { name: new RegExp(`^${item}`) }).first().click();
  await shot('pos');
  await page.getByRole('button', { name: /^Pay/ }).click();
  await page.getByRole('button', { name: /^Cash/ }).click();
  await shot('payment');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.getByText('Order received').waitFor();
  await shot('received', 1500);
}

async function workshop(page, go, shot) {
  await go('/scan');
  await shot('scan');
  await page.getByPlaceholder('Type or scan a code').fill('1001-1');
  await page.getByPlaceholder('Type or scan a code').press('Enter');
  await page.getByText('Moved to').waitFor();
  await page.getByText('Moved to').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('scan-moved', 1200);
  await page.getByRole('link', { name: '#1001' }).click();
  await page.getByText('Move to next step').waitFor();
  await shot('worker-order', 1200);
}

async function ownerPhone(page, go, shot) {
  await go('/dashboard');
  await shot('dashboard-phone', 1200);
  await page.getByText('Profit this month').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('dashboard-month', 1000);
  await page.locator('nav').getByRole('button', { name: 'More' }).click();
  await shot('more');
}

async function owner(page, go, shot) {
  for (const [key, to] of [
    ['dashboard', '/dashboard'],
    ['price-list', '/settings/price-list'],
    ['packages-setup', '/settings/packages'],
    ['app-settings', '/settings/customer-app'],
    ['cash', '/finance/cash'],
    ['expenses', '/finance/expenses'],
    ['profit', '/reports/profit-loss'],
    ['employees', '/staff/employees'],
    ['roles', '/settings/roles'],
  ]) {
    await go(to);
    await shot(key, 1000);
  }
  await go('/staff/payroll');
  const prepare = page.getByRole('button', { name: 'Prepare payroll' }).first();
  if (await prepare.isVisible()) await prepare.click();
  await shot('payroll', 1500);
}

// The counter and the workshop both change orders, so they run in turn; the owner only reads until payroll.
await Promise.all([
  (async () => { await session('cashier', false, counter); await session('worker', true, workshop); })(),
  session('owner', true, ownerPhone),
  session('owner', false, owner),
]);
await browser.close();
