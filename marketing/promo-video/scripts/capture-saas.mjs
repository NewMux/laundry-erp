/**
 * Films the Ghassla web app for the promo video: real screens of the filming shop (see
 * seed-video-shop.ts), saved as high-DPI stills in public/shots.
 *
 *   BASE=http://localhost:5174 node scripts/capture-saas.mjs [only-prefix]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium, devices } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'shots');
const RAW = path.join(ROOT, 'scripts', '.raw');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(RAW, { recursive: true });
const ONLY = process.argv[2];
const PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';

const browser = await chromium.launch();
const done = [];

async function session({ user, lang = 'en', phone = false, prints = false }) {
  const ctx = await browser.newContext(
    phone
      ? { ...devices['iPhone 13'], deviceScaleFactor: 3, locale: lang === 'ar' ? 'ar-BH' : 'en-GB' }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: lang === 'ar' ? 'ar-BH' : 'en-GB' },
  );
  await ctx.addInitScript((l) => {
    try {
      localStorage.setItem('ghassla.lang', l);
    } catch {}
  }, lang);
  if (prints) {
    await ctx.addInitScript(() => {
      if (window.top !== window) return;
      window.__printed = [];
      new MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) if (n instanceof HTMLIFrameElement && n.dataset.print) window.__printed.push(n.srcdoc);
      }).observe(document, { childList: true, subtree: true });
      // Never open the print dialog while filming.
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

const want = (name) => !ONLY || name.startsWith(ONLY);
async function snap(page, name, opts = {}) {
  if (!want(name)) return;
  await page.waitForTimeout(opts.wait ?? 700);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts.shot });
  done.push(name);
  console.log('shot', name);
}
async function api(page, url) {
  return page.evaluate(async (u) => {
    const r = await fetch(u, { credentials: 'include', headers: { 'x-lang': 'en' } });
    return { status: r.status, body: await r.text() };
  }, url);
}
async function step(name, fn) {
  try {
    await fn();
  } catch (e) {
    console.error(`FAILED ${name}: ${String(e.message).split('\n')[0]}`);
  }
}

// ── Owner, desktop ────────────────────────────────────────────────────────────
await step('owner desktop', async () => {
  const { ctx, page } = await session({ user: 'owner' });
  await page.goto(BASE + '/dashboard');
  await page.getByText('Revenue vs expenses').first().waitFor();
  await snap(page, 'd-dashboard', { wait: 1500 });
  await page.goto(BASE + '/orders');
  await snap(page, 'd-orders', { wait: 1200 });
  await page.goto(BASE + '/orders/board');
  await snap(page, 'd-board', { wait: 1500 });
  await page.goto(BASE + '/customers');
  await snap(page, 'd-customers', { wait: 1200 });
  await page.goto(BASE + '/settings/pricing');
  await snap(page, 'd-settings-pricing', { wait: 1200 });
  await page.goto(BASE + '/settings/packages');
  await snap(page, 'd-packages', { wait: 1200 });
  await page.goto(BASE + '/settings/messages');
  await snap(page, 'd-messages', { wait: 1200 });

  // A prepaid customer (Mariam: the demo shop's "Pay 20 get 25").
  await page.goto(BASE + '/customers');
  await page.getByText('Mariam Hassan').first().click();
  await page.waitForURL(/\/customers\/.+/);
  await snap(page, 'd-customer-wallet', { wait: 1500 });

  // Reports: P&L and VAT for this month.
  for (const [label, name] of [
    ['Profit & Loss', 'd-report-pl'],
    ['VAT report', 'd-report-vat'],
    ['Sales by day', 'd-report-sales'],
  ]) {
    await page.goto(BASE + '/reports');
    await page.getByRole('link', { name: label }).first().click().catch(() => page.getByText(label, { exact: true }).first().click());
    await page.waitForTimeout(800);
    const show = page.getByRole('button', { name: 'Show' });
    if (await show.count()) await show.first().click();
    await snap(page, name, { wait: 1800 });
  }

  // Cash closing: before and after closing the day.
  await page.goto(BASE + '/finance/cash');
  await snap(page, 'd-cash', { wait: 1500 });

  // An order that is ready for pickup, with its WhatsApp buttons.
  const list = JSON.parse((await api(page, '/api/orders?status=READY&limit=50')).body);
  const rows = list.items ?? list.orders ?? list.data ?? list;
  const ready = Array.isArray(rows) ? rows.find((o) => /Mohamed/.test(o.customer?.name ?? o.customerName ?? '')) ?? rows[0] : null;
  if (ready) {
    await page.goto(`${BASE}/orders/${ready.id}`);
    await snap(page, 'd-order-ready', { wait: 1500 });
    const wa = await api(page, `/api/orders/${ready.id}/whatsapp?type=ready`);
    fs.writeFileSync(path.join(RAW, 'whatsapp-ready.json'), wa.body);
    const st = await api(page, `/api/orders/${ready.id}`);
    fs.writeFileSync(path.join(RAW, 'order-ready.json'), st.body);
  } else console.error('no ready order found');
  await ctx.close();
});

// ── Cashier at the counter: a 7-piece order by picture ───────────────────────
await step('pos flow', async () => {
  const { ctx, page } = await session({ user: 'cashier', prints: true });
  await page.goto(BASE + '/pos');
  await page.getByLabel('Customer mobile').waitFor();
  await snap(page, 'p-00-empty', { wait: 1000 });
  await page.getByLabel('Customer mobile').fill('39001234');
  await snap(page, 'p-01-typing', { wait: 300 });
  await page.getByLabel('Customer mobile').press('Enter');
  await page.getByRole('button', { name: 'Change' }).waitFor();
  await snap(page, 'p-02-customer', { wait: 800 });
  const picks = ['Thobe', 'Thobe', 'Thobe', 'Ghutra', 'Ghutra', 'Shirt', 'Trousers'];
  for (let i = 0; i < picks.length; i++) {
    await page.getByRole('button', { name: new RegExp(`^${picks[i]}`) }).first().click();
    await snap(page, `p-${String(3 + i).padStart(2, '0')}-pick${i + 1}`, { wait: 350 });
  }
  await page.getByRole('button', { name: /^Pay/ }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Cash/ }).click();
  await snap(page, 'p-10-pay', { wait: 600 });
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.getByText('Order received').waitFor();
  await snap(page, 'p-11-success', { wait: 1200 });
  for (let i = 0; i < 20; i++) {
    const n = await page.evaluate(() => window.__printed.length);
    if (n >= 2) break;
    await page.waitForTimeout(300);
  }
  const docs = await page.evaluate(() => window.__printed);
  docs.forEach((d, i) => fs.writeFileSync(path.join(RAW, `printed-${i}.html`), d));
  console.log('printed documents:', docs.length);
  await ctx.close();
});

// ── Phones: the owner's dashboard and a worker scanning tags ────────────────
await step('owner phone', async () => {
  const { ctx, page } = await session({ user: 'owner', phone: true });
  await page.goto(BASE + '/dashboard');
  await page.getByText('Revenue vs expenses').first().waitFor();
  await snap(page, 'm-dashboard', { wait: 1500 });
  await page.evaluate(() => window.scrollTo(0, 700));
  await snap(page, 'm-dashboard-2', { wait: 800 });
  await ctx.close();
});

await step('worker scan', async () => {
  const { ctx, page } = await session({ user: 'worker', phone: true });
  await page.goto(BASE + '/scan');
  await page.getByPlaceholder('Type or scan a code').waitFor();
  await snap(page, 'm-scan-0', { wait: 800 });
  const list = JSON.parse((await api(page, '/api/orders?status=RECEIVED&limit=20')).body);
  const rows = list.items ?? list.orders ?? list.data ?? list;
  const order = Array.isArray(rows) ? rows.find((o) => (o.pieceCount ?? 0) >= 3) ?? rows[0] : null;
  if (order) {
    for (let k = 1; k <= 3; k++) {
      await page.getByPlaceholder('Type or scan a code').fill(`${order.orderNo}-${k}`);
      await page.getByPlaceholder('Type or scan a code').press('Enter');
      await page.getByText('Moved to').first().waitFor();
      await snap(page, `m-scan-${k}`, { wait: 700 });
    }
  }
  await ctx.close();
});

// ── Arabic ───────────────────────────────────────────────────────────────────
await step('arabic', async () => {
  const { ctx, page } = await session({ user: 'owner', lang: 'ar' });
  await page.goto(BASE + '/dashboard');
  await page.waitForTimeout(2000);
  await snap(page, 'a-dashboard', { wait: 1200 });
  await page.goto(BASE + '/pos');
  await page.waitForTimeout(1500);
  const mobile = page.locator('input[type="tel"]').first();
  await mobile.fill('39001234');
  await mobile.press('Enter');
  await page.waitForTimeout(1200);
  const thobe = page.getByRole('button', { name: /^ثوب/ }).first();
  for (let i = 0; i < 3; i++) await thobe.click();
  await page.getByRole('button', { name: /^غترة/ }).first().click();
  await page.getByRole('button', { name: /^غترة/ }).first().click();
  await page.getByRole('button', { name: /^قميص/ }).first().click();
  await page.getByRole('button', { name: /^بنطلون/ }).first().click();
  await snap(page, 'a-pos', { wait: 800 });
  await page.goto(BASE + '/orders/board');
  await snap(page, 'a-board', { wait: 1500 });
  await ctx.close();
});

await browser.close();
console.log(`done: ${done.length} shots`);
