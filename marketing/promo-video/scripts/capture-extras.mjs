/**
 * The rest of the SaaS footage: printed receipt and tags, the order that is ready (with its WhatsApp
 * message), a credit statement and tax invoice as images, the scan result on a phone, and the day
 * being closed. Run after capture-saas.mjs (it prints the order this script looks for).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium, devices } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'shots');
const RAW = path.join(ROOT, 'scripts', '.raw');
const PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';
const browser = await chromium.launch();

async function session(user, phone = false) {
  const ctx = await browser.newContext(
    phone ? { ...devices['iPhone 13'], deviceScaleFactor: 3 } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  );
  await ctx.addInitScript(() => localStorage.setItem('ghassla.lang', 'en'));
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.locator('input').nth(0).fill('demo');
  await page.locator('input').nth(1).fill(user);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForTimeout(1000);
  return { ctx, page };
}
const json = (page, url) => page.evaluate(async (u) => (await fetch(u, { credentials: 'include' })).json(), url);
async function download(page, url, file) {
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u, { credentials: 'include' });
    const buf = new Uint8Array(await r.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return btoa(s);
  }, url);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
}

// 1. Receipt and tags exactly as the counter printed them.
{
  const ctx = await browser.newContext({ viewport: { width: 300, height: 400 }, deviceScaleFactor: 4 });
  const page = await ctx.newPage();
  for (const [file, name] of [
    ['printed-0.html', 'print-receipt'],
    ['printed-1.html', 'print-tags'],
  ]) {
    await page.goto('file://' + path.join(RAW, file));
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
    console.log('shot', name);
  }
  await ctx.close();
}

// 2. Owner: the ready order, its WhatsApp message, a statement and an invoice.
{
  const { ctx, page } = await session('owner');
  const { orders } = await json(page, '/api/orders?status=READY&pageSize=100');
  const mine = orders.find((o) => /Mohamed/.test(o.customer?.name ?? '')) ?? orders[0];
  console.log('ready order', mine.orderNo, mine.customer?.name);
  await page.goto(`${BASE}/orders/${mine.id}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'd-order-ready.png') });
  console.log('shot d-order-ready');
  fs.writeFileSync(path.join(RAW, 'whatsapp-ready.json'), JSON.stringify(await json(page, `/api/orders/${mine.id}/whatsapp?type=ready`)));
  await download(page, `/api/documents/invoice/${mine.id}`, path.join(RAW, 'invoice.pdf'));

  const { customers } = await json(page, '/api/customers?q=Gulf%20Pearl');
  const hotel = (customers ?? []).find((c) => /Gulf Pearl/.test(c.name));
  if (hotel) await download(page, `/api/documents/statement/${hotel.id}?type=credit`, path.join(RAW, 'statement.pdf'));

  // Close the day at the counter, then the dashboard shows it closed.
  await page.goto(BASE + '/finance/cash');
  await page.waitForTimeout(1200);
  const counted = page.getByPlaceholder('BHD').last();
  await counted.fill('14.500').catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'd-cash-counted.png') });
  await page.getByRole('button', { name: /Close the day/ }).first().click().catch((e) => console.error('close', e.message));
  await page.waitForTimeout(800);
  const confirm = page.getByRole('button', { name: /^(Close the day|Confirm|Close)$/ });
  if (await confirm.count()) await confirm.last().click().catch(() => {});
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'd-cash-closed.png') });
  console.log('shot d-cash-closed');
  await ctx.close();
}

// 3. Worker: scan the tags of a fresh order and keep the result card in view.
{
  const { ctx, page } = await session('worker', true);
  const { orders } = await json(page, '/api/orders?status=RECEIVED&pageSize=50');
  const order = orders.find((o) => o.pieceCount >= 4) ?? orders[0];
  await page.goto(BASE + '/scan');
  const box = page.getByPlaceholder('Type or scan a code');
  await box.waitFor();
  for (let k = 1; k <= 3; k++) {
    await box.fill(`${order.orderNo}-${k}`);
    await box.press('Enter');
    await page.getByText('Moved to').first().waitFor();
    await page.waitForTimeout(500);
    await page.getByText('Moved to').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `m-scan-${k}.png`) });
    console.log('shot', `m-scan-${k}`, order.orderNo);
  }
  await ctx.close();
}
await browser.close();

for (const [pdf, name] of [
  ['invoice.pdf', 'doc-invoice'],
  ['statement.pdf', 'doc-statement'],
]) {
  const src = path.join(RAW, pdf);
  if (!fs.existsSync(src) || fs.statSync(src).size < 1000) {
    console.error('missing', pdf);
    continue;
  }
  execFileSync('pdftoppm', ['-png', '-r', '200', '-f', '1', '-l', '1', '-singlefile', src, path.join(OUT, name)]);
  console.log('shot', name);
}
