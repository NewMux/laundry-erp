/**
 * Films the Arabic cut's screens: the web app in Arabic (right to left), with the shop's receipts,
 * tags, WhatsApp message and documents in Arabic. Saves to public/shots/ar/ under the English cut's
 * file names, and the Arabic layout's positions to src/boxes-ar.json.
 *
 *   DATABASE_URL=postgresql://…/laundry_video BASE=http://localhost:5174 node scripts/capture-ar.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium, devices } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const DB = process.env.DATABASE_URL ?? 'postgresql://laundry:laundry@localhost:5432/laundry_video';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'shots', 'ar');
const RAW = path.join(ROOT, 'scripts', '.raw', 'ar');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(RAW, { recursive: true });
const AR = JSON.parse(fs.readFileSync(path.join(ROOT, '../../packages/shared/locales/ar.json'), 'utf8'));
const L = (key) => key.split('.').reduce((o, k) => o[k], AR);
const PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';
const psql = (sql) => execFileSync('psql', [DB, '-Atc', sql], { encoding: 'utf8' }).trim();

// The shop prints and messages in Arabic for this shoot.
psql(`update "Tenant" set settings = jsonb_set(settings::jsonb, '{documentLanguage}', '"ar"') where slug = 'demo'`);

const browser = await chromium.launch();
const done = [];
async function session(user, phone = false, prints = false) {
  const ctx = await browser.newContext(
    phone
      ? { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, locale: 'ar-BH' }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'ar-BH' },
  );
  await ctx.addInitScript(() => localStorage.setItem('ghassla.lang', 'ar'));
  if (prints) {
    await ctx.addInitScript(() => {
      if (window.top !== window) return;
      window.__printed = [];
      new MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) if (n instanceof HTMLIFrameElement && n.dataset.print) window.__printed.push(n.srcdoc);
      }).observe(document, { childList: true, subtree: true });
      window.print = () => {};
    });
  }
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.locator('input').nth(0).fill('demo');
  await page.locator('input').nth(1).fill(user);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForTimeout(1200);
  return { ctx, page };
}
const snap = async (page, name, wait = 800) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  done.push(name);
  console.log('shot', name);
};
const json = (page, url) => page.evaluate(async (u) => (await fetch(u, { credentials: 'include', headers: { 'x-lang': 'ar' } })).json(), url);
async function download(page, url, file) {
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u, { credentials: 'include', headers: { 'x-lang': 'ar' } });
    const buf = new Uint8Array(await r.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return btoa(s);
  }, url);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
}
const box = async (loc) => {
  const b = await loc.first().boundingBox().catch(() => null);
  return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
};
const card = (page, text) => page.getByText(text, { exact: false }).first().locator('xpath=ancestor::*[contains(@class,"card")][1]');
const boxes = {};
const step = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    console.error(`FAILED ${name}: ${String(e.message).split('\n')[0]}`);
  }
};

// ── The counter, in Arabic: seven pieces by picture, Arabic receipt and tags ──
let newOrder = null;
await step('pos', async () => {
  const { ctx, page } = await session('cashier', false, true);
  await page.goto(BASE + '/pos');
  const mobile = page.locator('input[type="tel"]').first();
  await mobile.waitFor();
  await mobile.fill('39001234');
  await mobile.press('Enter');
  await page.getByRole('button', { name: L('common.change') }).first().waitFor().catch(() => page.waitForTimeout(1500));
  await snap(page, 'p-02-customer', 900);
  const names = ['ثوب', 'ثوب', 'ثوب', 'غترة', 'غترة', 'قميص', 'بنطلون'];
  for (const [n, en] of [['ثوب', 'Thobe'], ['غترة', 'Ghutra'], ['قميص', 'Shirt'], ['بنطلون', 'Trousers']]) {
    boxes[`pos.${en}`] = await box(page.getByRole('button', { name: new RegExp(`^${n}`) }));
  }
  for (let i = 0; i < names.length; i++) {
    await page.getByRole('button', { name: new RegExp(`^${names[i]}`) }).first().click();
    await snap(page, `p-${String(3 + i).padStart(2, '0')}-pick${i + 1}`, 350);
  }
  await page.getByRole('button', { name: new RegExp(`^${L('pos.pay')}`) }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: new RegExp(`^(${L('payment.cash')}|${L('paymentMethod.CASH')})`) }).first().click();
  await snap(page, 'p-10-pay', 600);
  await page.getByRole('button', { name: L('payment.confirm') }).last().click();
  await page.getByText(L('pos.success')).first().waitFor();
  await snap(page, 'p-11-success', 1200);
  for (let i = 0; i < 20 && (await page.evaluate(() => window.__printed.length)) < 2; i++) await page.waitForTimeout(300);
  const docs = await page.evaluate(() => window.__printed);
  docs.forEach((d, i) => fs.writeFileSync(path.join(RAW, `printed-${i}.html`), d));
  const { orders } = await json(page, '/api/orders?status=RECEIVED&pageSize=5');
  newOrder = orders[0];
  console.log('new order', newOrder?.orderNo, 'printed', docs.length);
  await ctx.close();
});

// ── The owner's screens ─────────────────────────────────────────────────────
await step('owner', async () => {
  const { ctx, page } = await session('owner');
  await page.goto(BASE + '/dashboard');
  await page.getByText(L('dashboard.trend')).first().waitFor();
  await snap(page, 'd-dashboard', 1500);
  boxes['dash.profit'] = await box(card(page, L('dashboard.profitMtd')));
  await page.goto(BASE + '/orders/board');
  await snap(page, 'd-board', 1500);
  boxes['board.ready'] = await box(page.getByText(L('orderStatus.READY')).first());
  await page.goto(BASE + '/settings/packages');
  await snap(page, 'd-packages', 1300);
  boxes['packages.first'] = await box(card(page, 'Pay BHD 20'));
  await page.goto(BASE + '/customers');
  await page.getByText('Mariam Hassan').first().click();
  await page.waitForURL(/\/customers\/.+/);
  await snap(page, 'd-customer-wallet', 1500);
  await page.goto(BASE + '/reports');
  await page.getByText(L('rpt.vat_report'), { exact: true }).first().click();
  await page.waitForTimeout(800);
  await snap(page, 'd-report-vat', 1800);
  boxes['vat.output'] = await box(card(page, L('rpt.output_vat')));
  boxes['vat.pdf'] = await box(page.getByRole('button', { name: 'PDF' }));
  await page.goto(BASE + '/finance/cash');
  await page.waitForTimeout(1200);
  await page.getByPlaceholder(/BHD|د\.ب/).last().fill('14.500').catch(() => {});
  await snap(page, 'd-cash-counted', 900);
  boxes['cash.card'] = await box(card(page, L('finance.expectedCash')));

  const { orders } = await json(page, '/api/orders?status=READY&pageSize=100');
  const mine = orders.find((o) => /Mohamed/.test(o.customer?.name ?? '')) ?? orders[0];
  await page.goto(`${BASE}/orders/${mine.id}`);
  await snap(page, 'd-order-ready', 1500);
  boxes['order.whatsappReady'] = await box(page.getByRole('button', { name: L('orders.whatsappReady') }).or(page.getByRole('link', { name: L('orders.whatsappReady') })));
  fs.writeFileSync(path.join(RAW, 'whatsapp-ready.json'), JSON.stringify(await json(page, `/api/orders/${mine.id}/whatsapp?type=ready`)));
  if (newOrder) await download(page, `/api/documents/invoice/${newOrder.id}`, path.join(RAW, 'invoice.pdf'));
  const { customers } = await json(page, '/api/customers?q=Gulf%20Pearl');
  const hotel = (customers ?? []).find((c) => /Gulf Pearl/.test(c.name));
  if (hotel) await download(page, `/api/documents/statement/${hotel.id}?type=credit`, path.join(RAW, 'statement.pdf'));
  await ctx.close();
});

// ── Phones: the owner's dashboard and a worker scanning the new order ──────────
await step('phones', async () => {
  const { ctx, page } = await session('owner', true);
  await page.goto(BASE + '/dashboard');
  await page.getByText(L('dashboard.trend')).first().waitFor();
  await snap(page, 'm-dashboard', 1500);
  await page.getByText(L('dashboard.monthToDate')).first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 500);
  await snap(page, 'm-dashboard-2', 1000);
  await ctx.close();
  const w = await session('worker', true);
  await w.page.goto(BASE + '/scan');
  const input = w.page.getByPlaceholder(L('tracking.manualCode'));
  await input.waitFor();
  await snap(w.page, 'm-scan-0', 900);
  const order = newOrder ?? (await json(w.page, '/api/orders?status=RECEIVED&pageSize=5')).orders[0];
  for (let k = 1; k <= 3; k++) {
    await input.fill(`${order.orderNo}-${k}`);
    await input.press('Enter');
    await w.page.getByText(L('tracking.movedTo')).first().waitFor();
    await snap(w.page, `m-scan-${k}`, 600);
  }
  await w.ctx.close();
});
await browser.close();

// Receipt and tags as printed, and the documents as images.
{
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 300, height: 400 }, deviceScaleFactor: 4 });
  const page = await ctx.newPage();
  for (const [file, name] of [
    ['printed-0.html', 'print-receipt'],
    ['printed-1.html', 'print-tags'],
  ]) {
    if (!fs.existsSync(path.join(RAW, file))) continue;
    await page.goto('file://' + path.join(RAW, file));
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
    console.log('shot', name);
  }
  await b.close();
}
for (const [pdf, name] of [
  ['invoice.pdf', 'doc-invoice'],
  ['statement.pdf', 'doc-statement'],
]) {
  const src = path.join(RAW, pdf);
  if (fs.existsSync(src) && fs.statSync(src).size > 1000) {
    execFileSync('pdftoppm', ['-png', '-r', '200', '-f', '1', '-l', '1', '-singlefile', src, path.join(OUT, name)]);
    console.log('shot', name);
  }
}
psql(`update "Tenant" set settings = jsonb_set(settings::jsonb, '{documentLanguage}', '"en"') where slug = 'demo'`);
fs.writeFileSync(path.join(ROOT, 'src', 'boxes-ar.json'), JSON.stringify(boxes, null, 1));
console.log(`done: ${done.length} shots`, boxes);
