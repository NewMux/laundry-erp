/**
 * Measures where things are on the filmed screens (CSS px of a 1440×900 page), so the video's cursor
 * and zooms land on the real buttons. Writes src/boxes.json. Run with the filming shop up, after the captures.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch();
const boxes = {};

async function session(user) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('ghassla.lang', 'en'));
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.locator('input').nth(0).fill('demo');
  await page.locator('input').nth(1).fill(user);
  await page.locator('input[type="password"]').fill(process.env.DEMO_PASSWORD ?? 'demo1234');
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1000);
  return { ctx, page };
}
const box = async (loc) => {
  const b = await loc.first().boundingBox();
  return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
};

{
  const { ctx, page } = await session('cashier');
  await page.goto(BASE + '/pos');
  await page.getByLabel('Customer mobile').waitFor();
  for (const item of ['Thobe', 'Ghutra', 'Shirt', 'Trousers']) boxes[`pos.${item}`] = await box(page.getByRole('button', { name: new RegExp(`^${item}`) }));
  boxes['pos.mobile'] = await box(page.getByLabel('Customer mobile'));
  boxes['pos.pay'] = await box(page.getByRole('button', { name: /^Pay/ }));
  boxes['pos.cart'] = await box(page.locator('aside').last());
  await ctx.close();
}
{
  const { ctx, page } = await session('owner');
  const { orders } = await page.evaluate(async () => (await fetch('/api/orders?status=READY&pageSize=100', { credentials: 'include' })).json());
  const mine = orders.find((o) => /Mohamed/.test(o.customer?.name ?? '')) ?? orders[0];
  await page.goto(`${BASE}/orders/${mine.id}`);
  await page.waitForTimeout(1200);
  boxes['order.whatsappReady'] = await box(page.getByRole('button', { name: 'WhatsApp: ready' }).or(page.getByRole('link', { name: 'WhatsApp: ready' })));
  boxes['order.title'] = await box(page.getByRole('heading').first());
  await page.goto(BASE + '/dashboard');
  await page.getByText('Revenue vs expenses').first().waitFor();
  await page.waitForTimeout(800);
  boxes['dash.profit'] = await box(page.getByText('Profit this month').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  boxes['dash.chart'] = await box(page.getByText('Revenue vs expenses').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  boxes['dash.today'] = await box(page.getByText('Orders received').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  await page.goto(BASE + '/orders/board');
  await page.waitForTimeout(1200);
  boxes['board.ready'] = await box(page.getByText('Ready for pickup', { exact: false }).first());
  await page.goto(BASE + '/finance/cash');
  await page.waitForTimeout(1200);
  boxes['cash.card'] = await box(page.getByText('Expected cash').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  boxes['cash.close'] = await box(page.getByRole('button', { name: /Close the day/ }));
  await page.goto(BASE + '/settings/packages');
  await page.waitForTimeout(1200);
  boxes['packages.first'] = await box(page.getByText('Pay BHD 20, get BHD 25').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  boxes['packages.items'] = await box(page.getByText('30 Thobes Wash & Iron').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  await page.goto(BASE + '/reports');
  await page.getByText('VAT report', { exact: true }).first().click();
  await page.waitForTimeout(1500);
  boxes['vat.output'] = await box(page.getByText('Output VAT', { exact: true }).locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  boxes['vat.pdf'] = await box(page.getByRole('button', { name: 'PDF' }));
  boxes['vat.table'] = await box(page.locator('main table').first());
  await page.goto(BASE + '/customers');
  await page.getByText('Mariam Hassan').first().click();
  await page.waitForTimeout(1200);
  boxes['customer.prepaid'] = await box(page.getByText('Prepaid balance').locator('xpath=ancestor::*[contains(@class,"card")][1]'));
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(ROOT, 'src', 'boxes.json'), JSON.stringify(boxes, null, 1));
console.log(boxes);
