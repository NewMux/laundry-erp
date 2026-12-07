/**
 * Films the Ghassla customer app (its web build, with the app's own demo backend) for the promo video.
 *
 *   APP_DIR=/path/to/laundry-customer-app node scripts/capture-app.mjs
 *
 * The app repository's dist/ must exist (npx expo export --platform web).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'shots');
const APP = process.env.APP_DIR ?? path.resolve(ROOT, '../../../laundry-customer-app');
const DIST = path.join(APP, 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

async function run(lang) {
  const rtl = lang === 'ar';
  const T = rtl
    ? { enter: 'أدخل رمز المغسلة', yes: 'نعم، متابعة', send: 'إرسال الرمز', otp: 'أدخل الرمز', home: 'الرئيسية', prices: 'الأسعار', orders: 'الطلبات', wallet: 'المحفظة', account: 'حسابي' }
    : { enter: 'Enter laundry code', yes: 'Yes, continue', send: 'Send code', otp: 'Enter the code', home: 'Home', prices: 'Prices', orders: 'Orders', wallet: 'Wallet', account: 'Account' };
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, colorScheme: 'light', locale: rtl ? 'ar-BH' : 'en-GB' });
  const page = await ctx.newPage();
  const shot = async (name, wait = 700) => {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(OUT, `app-${lang}-${name}.png`) });
    console.log('shot', `app-${lang}-${name}`);
  };
  const tab = (name) => page.getByRole('tab', { name }).click();
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await shot('00-welcome', 900);
  await page.getByRole('button', { name: T.enter }).click();
  await page.getByPlaceholder('ABC123').fill('PEARL7');
  await page.getByRole('button', { name: T.yes }).waitFor({ timeout: 10000 });
  await shot('01-code');
  await page.getByRole('button', { name: T.yes }).click();
  await page.getByPlaceholder('3900 1234').fill('39001234');
  await page.getByRole('button', { name: T.send }).click();
  await page.getByLabel(T.otp).waitFor();
  await page.getByLabel(T.otp).fill('123456');
  await page.getByRole('tab', { name: T.home }).waitFor({ timeout: 15000 });
  await shot('02-home', 1200);
  await tab(T.orders);
  await shot('03-orders', 800);
  const firstOrder = page.getByRole('button', { name: /PF-|NX-/ }).first();
  if (await firstOrder.count()) {
    await firstOrder.click();
    await shot('04-order', 1200);
    await page.goBack().catch(() => {});
  }
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await tab(T.wallet);
  await shot('05-wallet', 900);
  await tab(T.prices);
  await shot('06-prices', 900);
  await ctx.close();
}

try {
  await run('en');
  await run('ar');
} catch (e) {
  console.error('FAILED', e.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
