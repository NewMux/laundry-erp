/**
 * Measures more of the demo's screens for the edit's highlights (report rows, account badges, the closing log, the staff
 * tables, the cashier's menu), read-only, and merges the boxes into src/demo/boxes.json. Run after capture-demo.mjs.
 *   PLAYWRIGHT_PATH=… BASE=http://localhost:5174 node scripts/measure-demo-more.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch();
const B = {};
const box = async (loc) => {
  const b = await loc.first().boundingBox({ timeout: 4000 }).catch(() => null);
  return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
};
const card = (page, text) => page.getByText(text, { exact: false }).first().locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " card ")][1]');
const json = (page, url) => page.evaluate(async (u) => (await fetch(u)).json(), url);
async function session(user) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'ar-BH' });
  await ctx.addInitScript(() => localStorage.setItem('ghassla.lang', 'ar'));
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.locator('input').nth(0).fill('demo');
  await page.locator('input').nth(1).fill(user);
  await page.locator('input[type="password"]').fill('demo1234');
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForTimeout(1000);
  return { ctx, page };
}
const open = async (page, url, text) => {
  await page.goto(BASE + url);
  if (text) await page.getByText(text).locator('visible=true').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
};

{
  const { ctx, page } = await session('owner');
  const { orders } = await json(page, '/api/orders?status=READY&pageSize=100');
  const mine = orders.find((o) => o.orderNo === 1722) ?? orders[0];
  await open(page, `/orders/${mine.id}`, 'واتساب: الإيصال');
  B.orderReady = {
    whatsapp: await box(page.getByRole('button', { name: 'واتساب: جاهز' }).or(page.getByRole('link', { name: 'واتساب: جاهز' }))),
    receipt: await box(page.getByRole('button', { name: 'واتساب: الإيصال' }).or(page.getByRole('link', { name: 'واتساب: الإيصال' }))),
    invoice: await box(page.getByRole('button', { name: /فاتورة ضريبية/ }).or(page.getByRole('link', { name: /فاتورة ضريبية/ }))),
    items: await box(card(page, 'القطع')),
    status: await box(page.getByText('جاهز للاستلام').first()),
  };

  await open(page, '/reports', 'المبيعات حسب اليوم');
  const row = (t) => page.getByText(t, { exact: true }).first().locator('xpath=ancestor-or-self::*[self::a or self::button][1]');
  B.reports = {
    byDay: await box(row('المبيعات حسب اليوم')),
    byService: await box(row('المبيعات حسب الخدمة')),
    byCashier: await box(row('المبيعات حسب الكاشير')),
    pnl: await box(row('الأرباح والخسائر')),
    expenses: await box(row('المصروفات حسب الفئة')),
    vat: await box(row('تقرير الضريبة')),
  };
  await row('المبيعات حسب الخدمة').click();
  await page.getByText('غسيل وكي').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);
  B.rptService = { table: await box(page.locator('table').first()), top: await box(page.locator('table tbody tr').first()) };
  await row('الأرباح والخسائر').click();
  await page.getByText('صافي الربح').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);
  B.rptPnl = {
    revenue: await box(card(page, 'صافي الإيرادات')),
    expenses: await box(page.getByText('المصروفات', { exact: true }).first().locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " card ")][1]')),
    profit: await box(card(page, 'صافي الربح')),
    byCategory: await box(page.locator('table').nth(1)),
  };
  await row('تقرير الضريبة').click();
  await page.getByText('ضريبة المخرجات').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);
  B.rptVat = {
    excel: await box(page.getByRole('button', { name: /إكسل|Excel/ }).or(page.getByRole('link', { name: /إكسل|Excel/ }))),
    pdf: await box(page.getByRole('button', { name: /PDF/ }).or(page.getByRole('link', { name: /PDF/ }))),
    output: await box(card(page, 'ضريبة المخرجات')),
    table: await box(page.locator('table').first()),
  };

  const { customers } = await json(page, '/api/customers?q=Gulf%20Pearl');
  const hotel = (customers ?? []).find((c) => /Gulf Pearl/.test(c.name));
  await open(page, `/customers/${hotel.id}`, 'كشف الحساب');
  B.hotel = {
    credit: await box(page.getByText('حساب آجل', { exact: true }).first()),
    due: await box(card(page, 'حد الائتمان')),
    statement: await box(page.getByRole('button', { name: /كشف الحساب/ }).or(page.getByRole('link', { name: /كشف الحساب/ }))),
    orders: await box(page.locator('table').first()),
  };
  const { customers: cs } = await json(page, '/api/customers?q=' + encodeURIComponent('مريم'));
  const mariam = (cs ?? []).find((c) => /مريم حسن/.test(c.name));
  await open(page, `/customers/${mariam.id}`, 'الرصيد المدفوع مسبقًا');
  B.customer = { prepaid: await box(card(page, 'الرصيد المدفوع مسبقًا')), topup: await box(page.getByRole('button', { name: /^شحن/ })) };

  await open(page, '/finance/cash', 'سجل الإقفال');
  B.cashClosed = {
    summary: await box(card(page, 'تم إقفال اليوم')),
    log: await box(page.locator('table tbody tr').first()),
    expected: await box(card(page, 'النقد المتوقع')),
  };
  await open(page, '/staff/attendance');
  await page.locator('table').first().waitFor({ timeout: 15000 });
  await page.screenshot({ path: '/tmp/claude-0/s/209939796070/scratchpad/att-measure.png' });
  B.attendance = { table: await box(page.locator('table').first()) };
  await open(page, '/staff/payroll');
  await page.locator('table').first().waitFor({ timeout: 15000 }).catch(() => {});
  B.payroll = { table: await box(page.locator('table').first()), prepare: await box(page.getByRole('button', { name: 'إعداد كشف الرواتب' })) };
  await open(page, '/settings/roles', 'الأدوار والصلاحيات');
  B.roles = { table: await box(page.locator('table').first()), tabs: await box(page.getByRole('tab').first().locator('xpath=..')) };
  await open(page, '/orders/board', 'جاهز للاستلام');
  B.boardCols = {};
  for (const [k, t] of [['RECEIVED', 'مستلَم'], ['IN_PROCESS', 'قيد المعالجة'], ['IRONING', 'قيد الكي'], ['READY', 'جاهز للاستلام']]) {
    B.boardCols[k] = await box(page.getByText(t, { exact: true }).first().locator('xpath=ancestor::section[1] | ancestor::*[contains(@class,"rounded-2xl")][1]'));
  }
  await ctx.close();
}
{
  const { ctx, page } = await session('cashier');
  await open(page, '/pos', 'الطلب');
  B.cashier = {
    nav: await box(page.locator('aside, nav').first()),
    totals: await box(page.getByText('الإجمالي', { exact: true }).first().locator('xpath=ancestor::*[.//*[contains(text(),"المجموع الفرعي")]][1]')),
    express: await box(page.getByText('مستعجل', { exact: true }).first().locator('xpath=ancestor::*[.//button or .//input][1]')),
  };
  await ctx.close();
}
await browser.close();

const boxesFile = path.join(ROOT, 'src', 'demo', 'boxes.json');
const prev = fs.existsSync(boxesFile) ? JSON.parse(fs.readFileSync(boxesFile, 'utf8')) : {};
fs.writeFileSync(boxesFile, JSON.stringify({ ...prev, ...B }, null, 1));
console.log(JSON.stringify(B, null, 0));
