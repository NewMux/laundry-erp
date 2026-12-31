/**
 * Measures where things are on the demo's screens without changing anything (no order is paid, nothing is moved), and
 * merges the boxes into src/demo/boxes.json. For when capture-demo.mjs ran in parts.
 *   BASE=http://localhost:5174 node scripts/measure-demo.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const BASE = process.env.BASE ?? 'http://localhost:5174';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AR = JSON.parse(fs.readFileSync(path.join(ROOT, '../../packages/shared/locales/ar.json'), 'utf8'));
const L = (key) => key.split('.').reduce((o, k) => o[k], AR);
const browser = await chromium.launch();
const B = {};
const box = async (loc) => {
  const b = await loc.first().boundingBox().catch(() => null);
  return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
};
const card = (page, text) => page.getByText(text, { exact: false }).first().locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " card ")][1]');
async function session(user, phone = false) {
  const ctx = await browser.newContext(
    phone ? { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ar-BH' } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'ar-BH' },
  );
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

{
  const { ctx, page } = await session('owner');
  await page.goto(BASE + '/dashboard');
  await page.getByText(L('dashboard.trend')).first().waitFor();
  await page.waitForTimeout(1200);
  B.dash = {
    orders: await box(card(page, L('dashboard.ordersToday'))),
    sales: await box(card(page, L('dashboard.salesToday'))),
    cash: await box(card(page, L('dashboard.cashInDrawer'))),
    ready: await box(card(page, L('dashboard.readyNotCollected'))),
    profit: await box(card(page, L('dashboard.profitMtd'))),
    trend: await box(card(page, L('dashboard.trend'))),
  };
  await page.goto(BASE + '/orders/board');
  await page.getByText(L('orderStatus.READY')).first().waitFor();
  await page.waitForTimeout(1200);
  B.board = {};
  for (const s of ['RECEIVED', 'IN_PROCESS', 'IRONING', 'READY']) B.board[s] = await box(page.getByText(L(`orderStatus.${s}`), { exact: true }).first());
  await ctx.close();
}
{
  const { ctx, page } = await session('cashier');
  await page.goto(BASE + '/pos');
  const mobile = page.locator('input[type="tel"]').first();
  await mobile.waitFor();
  await page.waitForTimeout(800);
  B.pos = { mobile: await box(mobile), tabs: await box(page.getByRole('button', { name: /^غسيل وكي/ }).first()) };
  await mobile.fill('39001234');
  await mobile.press('Enter');
  await page.getByRole('button', { name: L('common.change') }).first().waitFor();
  await page.waitForTimeout(800);
  const picks = ['ثوب', 'ثوب', 'ثوب', 'غترة', 'غترة', 'قميص', 'بنطلون'];
  for (let i = 0; i < picks.length; i++) B.pos[`pick${i + 1}`] = await box(page.getByRole('button', { name: new RegExp(`^${picks[i]}`) }).first());
  for (const p of picks) await page.getByRole('button', { name: new RegExp(`^${p}`) }).first().click();
  B.pos.express = await box(page.getByText(L('pos.express'), { exact: true }).first());
  B.pos.pay = await box(page.getByRole('button', { name: new RegExp(`^${L('pos.pay')}`) }).first());
  await page.getByRole('button', { name: new RegExp(`^${L('pos.pay')}`) }).first().click();
  await page.waitForTimeout(700);
  B.pos.cash = await box(page.getByRole('button', { name: new RegExp(`^${L('paymentMethod.CASH')}`) }));
  B.pos.card = await box(page.getByRole('button', { name: new RegExp(`^${L('paymentMethod.CARD')}`) }));
  B.pos.benefit = await box(page.getByRole('button', { name: new RegExp(`^${L('paymentMethod.BENEFIT_PAY')}`) }));
  B.pos.payLater = await box(page.getByRole('button', { name: L('pos.payLater') }));
  await page.getByRole('button', { name: new RegExp(`^${L('paymentMethod.CASH')}`) }).first().click();
  await page.waitForTimeout(500);
  B.pos.confirm = await box(page.getByRole('button', { name: L('payment.confirm') }).last());
  await ctx.close(); // nothing is paid: the cart was only on screen
}
{
  const { ctx, page } = await session('worker', true);
  await page.goto(BASE + '/scan');
  const input = page.getByPlaceholder(L('tracking.manualCode'));
  await input.waitFor();
  B.scan = { input: await box(input) };
  await ctx.close();
}
await browser.close();
const file = path.join(ROOT, 'src', 'demo', 'boxes.json');
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
fs.writeFileSync(file, JSON.stringify({ ...prev, ...B }, null, 1));
console.log(JSON.stringify(B.pos), JSON.stringify(B.dash));
