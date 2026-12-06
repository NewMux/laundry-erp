/**
 * The SaaS on a phone, full height (390×844 at 3×): the owner's dashboard and a worker scanning tags.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium, devices } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'shots');
const browser = await chromium.launch();
const phone = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 };

async function session(user) {
  const ctx = await browser.newContext(phone);
  await ctx.addInitScript(() => localStorage.setItem('ghassla.lang', 'en'));
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.locator('input').nth(0).fill('demo');
  await page.locator('input').nth(1).fill(user);
  await page.locator('input[type="password"]').fill(process.env.DEMO_PASSWORD ?? 'demo1234');
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForTimeout(1000);
  return { ctx, page };
}
const shot = async (page, name, wait = 700) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('shot', name);
};

{
  const { ctx, page } = await session('owner');
  await page.goto(BASE + '/dashboard');
  await page.getByText('Revenue vs expenses').first().waitFor();
  await shot(page, 'm-dashboard', 1500);
  await page.getByText('Month to date', { exact: false }).first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 500);
  await shot(page, 'm-dashboard-2', 1000);
  await ctx.close();
}
{
  const { ctx, page } = await session('worker');
  const { orders } = await page.evaluate(async () => (await fetch('/api/orders?status=RECEIVED&pageSize=50', { credentials: 'include' })).json());
  const order = orders.find((o) => o.pieceCount >= 4) ?? orders[0];
  await page.goto(BASE + '/scan');
  const box = page.getByPlaceholder('Type or scan a code');
  await box.waitFor();
  await shot(page, 'm-scan-0', 900);
  for (let k = 1; k <= 3; k++) {
    await box.fill(`${order.orderNo}-${k}`);
    await box.press('Enter');
    await page.getByText('Moved to').first().waitFor();
    await page.waitForTimeout(400);
    await shot(page, `m-scan-${k}`, 500);
  }
  console.log('scanned order', order.orderNo);
  await ctx.close();
}
await browser.close();
