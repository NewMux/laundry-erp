/**
 * Films the Arabic sales demo: the staff app in Arabic, step by step, with the boxes of what is clicked or pointed at so
 * the edit can move a cursor and the camera. Saves public/demo/*.jpg (desktop 1440 × 900 at 2×, phones 390 × 844 at 3×),
 * the printed receipt and tags, and src/demo/boxes.json (CSS pixels of each shot).
 *
 *   DATABASE_URL=postgresql://…/laundry_video BASE=http://localhost:5174 node scripts/capture-demo.mjs
 *
 * Never point it at a real shop: it takes an order at the counter, moves orders on the board and closes the day.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const DB = process.env.DATABASE_URL ?? 'postgresql://laundry:laundry@localhost:5432/laundry_video';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'demo');
const RAW = path.join(ROOT, 'scripts', '.raw', 'demo');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(RAW, { recursive: true });
const AR = JSON.parse(fs.readFileSync(path.join(ROOT, '../../packages/shared/locales/ar.json'), 'utf8'));
const L = (key) => key.split('.').reduce((o, k) => o[k], AR);
const PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';
const psql = (sql) => execFileSync('psql', [DB, '-Atc', sql], { encoding: 'utf8' }).trim();

// The shop prints and messages in Arabic for this shoot.
psql(`update "Tenant" set settings = jsonb_set(settings::jsonb, '{documentLanguage}', '"ar"') where slug = 'demo'`);

const browser = await chromium.launch();
const B = {};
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
  page.on('dialog', (d) => void d.accept());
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
  await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 90 });
  console.log('shot', name);
};
const json = (page, url) => page.evaluate(async (u) => (await fetch(u, { credentials: 'include', headers: { 'x-lang': 'ar' } })).json(), url);
const box = async (loc) => {
  const b = await loc.first().boundingBox().catch(() => null);
  return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
};
const card = (page, text) => page.getByText(text, { exact: false }).first().locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " card ")][1]');
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const step = async (name, fn) => {
  if (ONLY && !ONLY.includes(name)) return;
  try {
    await fn();
  } catch (e) {
    console.error(`FAILED ${name}: ${String(e.message).split('\n')[0]}`);
  }
};

// ── The owner's day at a glance ────────────────────────────────────────────────
await step('dashboard', async () => {
  const { ctx, page } = await session('owner');
  await page.goto(BASE + '/dashboard');
  await page.getByText(L('dashboard.trend')).first().waitFor();
  await snap(page, 'dash', 1800);
  B.dash = {
    orders: await box(card(page, L('dashboard.ordersToday'))),
    sales: await box(card(page, L('dashboard.salesToday'))),
    cash: await box(card(page, L('dashboard.cashInDrawer'))),
    ready: await box(card(page, L('dashboard.readyNotCollected'))),
    profit: await box(card(page, L('dashboard.profitMtd'))),
    trend: await box(card(page, L('dashboard.trend'))),
  };
  await ctx.close();
});

// ── The counter: a customer by mobile, seven pieces by picture, express, payment, receipt and tags ──
let newOrder = null;
await step('pos', async () => {
  const { ctx, page } = await session('cashier', false, true);
  await page.goto(BASE + '/pos');
  const mobile = page.locator('input[type="tel"]').first();
  await mobile.waitFor();
  await snap(page, 'pos-0', 1000);
  B.pos = { mobile: await box(mobile), tabs: await box(page.getByRole('button', { name: /^غسيل وكي/ }).first()) };
  await mobile.click();
  await mobile.pressSequentially('39001234', { delay: 30 });
  await snap(page, 'pos-1-typed', 300);
  await mobile.press('Enter');
  await page.getByRole('button', { name: L('common.change') }).first().waitFor().catch(() => page.waitForTimeout(1500));
  await snap(page, 'pos-2-customer', 1000);
  B.pos.customer = await box(page.getByRole('button', { name: L('common.change') }).first().locator('xpath=ancestor::*[contains(@class,"card") or contains(@class,"rounded")][1]'));
  const picks = ['ثوب', 'ثوب', 'ثوب', 'غترة', 'غترة', 'قميص', 'بنطلون'];
  for (let i = 0; i < picks.length; i++) {
    const btn = page.getByRole('button', { name: new RegExp(`^${picks[i]}`) }).first();
    B.pos[`pick${i + 1}`] = await box(btn);
    await btn.click();
    await snap(page, `pos-3-pick${i + 1}`, 400);
  }
  const express = page.getByText(L('pos.express'), { exact: true }).first();
  B.pos.express = await box(express);
  await express.click();
  await snap(page, 'pos-4-express', 700);
  const pay = page.getByRole('button', { name: new RegExp(`^${L('pos.pay')}`) }).first();
  B.pos.pay = await box(pay);
  await pay.click();
  await page.waitForTimeout(700);
  await snap(page, 'pos-5-paymodal', 300);
  const cash = page.getByRole('button', { name: new RegExp(`^(${L('paymentMethod.CASH')}|${L('payment.cash')})`) }).first();
  B.pos.cash = await box(cash);
  B.pos.card = await box(page.getByRole('button', { name: new RegExp(`^${L('paymentMethod.CARD')}`) }));
  B.pos.wallet = await box(page.getByRole('button', { name: new RegExp(`^${L('paymentMethod.WALLET')}`) }));
  await cash.click();
  await snap(page, 'pos-6-cash', 600);
  const confirm = page.getByRole('button', { name: L('payment.confirm') }).last();
  B.pos.confirm = await box(confirm);
  await confirm.click();
  await page.getByText(L('pos.success')).first().waitFor();
  await snap(page, 'pos-7-success', 1400);
  B.pos.printReceipt = await box(page.getByRole('button', { name: new RegExp(L('pos.printReceipt')) }));
  B.pos.printTags = await box(page.getByRole('button', { name: new RegExp(L('pos.printTags')) }));
  B.pos.whatsapp = await box(page.getByRole('button', { name: /واتساب/ }).or(page.getByRole('link', { name: /واتساب/ })));
  for (let i = 0; i < 20 && (await page.evaluate(() => window.__printed.length)) < 2; i++) await page.waitForTimeout(300);
  const docs = await page.evaluate(() => window.__printed);
  docs.forEach((d, i) => fs.writeFileSync(path.join(RAW, `printed-${i}.html`), d));
  const { orders } = await json(page, '/api/orders?status=RECEIVED&pageSize=5');
  newOrder = orders[0];
  console.log('new order', newOrder?.orderNo, 'printed', docs.length);
  await ctx.close();
});

// ── The floor: a worker scans the new order's tags on a phone ─────────────────
await step('scan', async () => {
  const w = await session('worker', true);
  await w.page.goto(BASE + '/scan');
  const input = w.page.getByPlaceholder(L('tracking.manualCode'));
  await input.waitFor();
  await snap(w.page, 'scan-0', 1000);
  B.scan = { input: await box(input) };
  const order = newOrder ?? (await json(w.page, '/api/orders?status=RECEIVED&pageSize=5')).orders[0];
  for (let k = 1; k <= 3; k++) {
    await input.fill(`${order.orderNo}-${k}`);
    await input.press('Enter');
    await w.page.getByText(L('tracking.movedTo')).first().waitFor();
    await snap(w.page, `scan-${k}`, 700);
  }
  B.scan.result = await box(w.page.getByText(L('tracking.movedTo')).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'));
  await w.ctx.close();
});

// ── The owner: the board, a ready order and WhatsApp, app orders, packages, accounts, cash, reports, staff, settings ──
await step('owner', async () => {
  const { ctx, page } = await session('owner');
  await page.goto(BASE + '/orders/board');
  await page.getByText(L('orderStatus.READY')).first().waitFor();
  await snap(page, 'board', 1600);
  B.board = {};
  for (const s of ['RECEIVED', 'IN_PROCESS', 'IRONING', 'READY']) B.board[s] = await box(page.getByText(L(`orderStatus.${s}`), { exact: true }).first());
  // move the first order in "in process" on to ironing
  const col = B.board.IN_PROCESS;
  const advs = page.getByRole('button', { name: L('orders.advance') });
  const n = await advs.count();
  for (let i = 0; i < n; i++) {
    const b = await box(advs.nth(i));
    if (b && col && b.x + b.w / 2 > col.x - 140 && b.x + b.w / 2 < col.x + col.w + 220 && b.y > col.y) {
      B.board.advance = b;
      B.board.card = await box(advs.nth(i).locator('xpath=ancestor::*[contains(@class,"rounded")][2]'));
      await advs.nth(i).click();
      await snap(page, 'board-moved', 1200);
      break;
    }
  }

  const { orders } = await json(page, '/api/orders?status=READY&pageSize=100');
  const mine = orders.find((o) => /Mohamed|محمد السيد/.test(o.customer?.name ?? '')) ?? orders[0];
  await page.goto(`${BASE}/orders/${mine.id}`);
  await snap(page, 'order-ready', 1600);
  B.orderReady = { whatsapp: await box(page.getByRole('button', { name: L('orders.whatsappReady') }).or(page.getByRole('link', { name: L('orders.whatsappReady') }))) };
  fs.writeFileSync(path.join(RAW, 'whatsapp-ready.json'), JSON.stringify(await json(page, `/api/orders/${mine.id}/whatsapp?type=ready`)));

  await page.goto(BASE + '/orders/app');
  await snap(page, 'app-orders', 1600);
  await page.goto(BASE + '/delivery');
  await snap(page, 'delivery', 1600);

  await page.goto(BASE + '/settings/packages');
  await snap(page, 'packages', 1500);
  B.packages = { credit: await box(card(page, /Pay BHD 20|ادفع 20/)), items: await box(card(page, /Thobes|30 ثوب/)) };

  await page.goto(BASE + '/customers');
  await page.getByText(/Mariam Hassan|مريم حسن/).first().click();
  await page.waitForURL(/\/customers\/.+/);
  await snap(page, 'customer', 1600);
  const { customers } = await json(page, '/api/customers?q=Gulf%20Pearl');
  const hotel = (customers ?? []).find((c) => /Gulf Pearl/.test(c.name));
  if (hotel) {
    await page.goto(`${BASE}/customers/${hotel.id}`);
    await snap(page, 'hotel', 1600);
  }

  await ctx.close();
});

// ── The owner: closing the day, reports, staff and settings ─────────────────────
await step('owner2', async () => {
  const { ctx, page } = await session('owner');
  await page.goto(BASE + '/finance/cash');
  await page.waitForTimeout(1200);
  const counted = page.getByText(L('finance.countedCash'), { exact: true }).last().locator('xpath=ancestor::*[.//input][1]').locator('input').last();
  B.cash = { expected: await box(card(page, L('finance.expectedCash'))), counted: await box(counted), close: await box(page.getByRole('button', { name: L('finance.closeDay') })) };
  await counted.click().catch(() => {});
  await counted.pressSequentially('17.000', { delay: 40 });
  const reason = page.getByText('سبب الفرق', { exact: true }).last().locator('xpath=ancestor::*[.//textarea][1]').locator('textarea').last();
  await reason.click();
  await reason.pressSequentially('فكة ناقصة', { delay: 40 });
  B.cash.reason = await box(reason);
  await snap(page, 'cash-counted', 900);
  await page.getByRole('button', { name: L('finance.closeDay') }).first().click();
  await page.waitForTimeout(700);
  await snap(page, 'cash-confirm', 300);
  await page.getByRole('dialog').getByRole('button', { name: L('finance.closeDay') }).last().click();
  await page.waitForTimeout(1200);
  await snap(page, 'cash-closed', 1200);

  await page.goto(BASE + '/reports');
  await page.getByText(L('rpt.vat_report'), { exact: true }).first().waitFor();
  await snap(page, 'reports', 1300);
  for (const [key, name] of [
    ['rpt.sales_by_service', 'rpt-service'],
    ['rpt.profit_loss', 'rpt-pnl'],
    ['rpt.vat_report', 'rpt-vat'],
  ]) {
    await page.goto(BASE + '/reports');
    await page.getByText(L(key), { exact: true }).first().click();
    await page.waitForTimeout(900);
    await snap(page, name, 1600);
  }
  B.vat = { excel: await box(page.getByRole('button', { name: 'Excel' })), pdf: await box(page.getByRole('button', { name: 'PDF' })), output: await box(card(page, L('rpt.output_vat'))) };

  for (const [url, name] of [
    ['/finance/expenses', 'expenses'],
    ['/staff/employees', 'employees'],
    ['/staff/attendance', 'attendance'],
    ['/settings/roles', 'roles'],
    ['/settings/price-list', 'pricelist'],
    ['/settings/customer-app', 'customer-app'],
  ]) {
    await page.goto(BASE + url);
    await snap(page, name, 1700);
  }
  await page.goto(BASE + '/staff/payroll');
  await page.getByRole('button', { name: L('payroll.prepare') }).first().click();
  await page.waitForTimeout(1500);
  await snap(page, 'payroll', 1500);
  await ctx.close();
});
await browser.close();

// The receipt and the tags as printed.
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
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 92, fullPage: true });
    console.log('shot', name);
  }
  await b.close();
}
psql(`update "Tenant" set settings = jsonb_set(settings::jsonb, '{documentLanguage}', '"en"') where slug = 'demo'`);
fs.mkdirSync(path.join(ROOT, 'src', 'demo'), { recursive: true });
const boxesFile = path.join(ROOT, 'src', 'demo', 'boxes.json');
const prev = fs.existsSync(boxesFile) ? JSON.parse(fs.readFileSync(boxesFile, 'utf8')) : {};
fs.writeFileSync(boxesFile, JSON.stringify({ ...prev, ...B }, null, 1));
console.log('done', Object.keys(B));
