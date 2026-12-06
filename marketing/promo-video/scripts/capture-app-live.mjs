/**
 * The customer app tracking an order live: place a pickup-and-delivery order at Pearl Fresh Laundry,
 * then film its tracking screen as the app's demo backend moves it through the shop (demo speed).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'shots', process.env.LANG_DIR ?? '');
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
const AR = process.env.APP_LANG === 'ar';
const T = AR
  ? { enter: 'أدخل رمز المغسلة', yes: 'نعم، متابعة', send: 'إرسال الرمز', otp: 'أدخل الرمز', home: 'الرئيسية', newOrder: 'طلب جديد', thobe: /إضافة ثوب/, shirt: /إضافة قميص/, checkout: 'إتمام الطلب', inTitle: 'إيصال الملابس إلينا', pickup: /^استلموها مني/, delivery: /^وصّلوها إليّ/, pickupTime: /^وقت الاستلام/, deliveryTime: /^وقت التوصيل/, window: /^(صباحًا|ظهرًا|مساءً)/, place: 'تأكيد الطلب', placed: 'تم تقديم الطلب' }
  : { enter: 'Enter laundry code', yes: 'Yes, continue', send: 'Send code', otp: 'Enter the code', home: 'Home', newOrder: 'New order', thobe: /Add Thobe/, shirt: /Add Shirt/, checkout: 'Checkout', inTitle: 'Getting it to us', pickup: /^Collect from me/, delivery: /^Deliver to me/, pickupTime: /^Pickup time/, deliveryTime: /^Delivery time/, window: /^(Morning|Afternoon|Evening)/, place: 'Place order', placed: 'Order placed' };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, colorScheme: 'light', locale: AR ? 'ar-BH' : 'en-GB' });
const page = await ctx.newPage();
page.on('dialog', (d) => void d.accept());
const shot = async (name, wait = 600) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, `app-live-${name}.png`) });
  console.log('shot', name, new Date().toISOString().slice(11, 19));
};
const text = (t) => page.getByText(t, { exact: false }).locator('visible=true').first();

try {
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: T.enter }).click();
  await page.getByPlaceholder('ABC123').fill('PEARL7');
  await page.getByRole('button', { name: T.yes }).click();
  await page.getByPlaceholder('3900 1234').fill('39001234');
  await page.getByRole('button', { name: T.send }).click();
  await page.getByLabel(T.otp).fill('123456');
  await page.getByRole('tab', { name: T.home }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);

  await page.getByRole('button', { name: T.newOrder }).first().click();
  await page.getByRole('button', { name: T.thobe }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: T.shirt }).first().click();
  await shot('00-items');
  await page.getByRole('button', { name: T.checkout }).click();
  await text(T.inTitle).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: T.pickup }).click();
  await page.getByRole('button', { name: T.delivery }).click();
  await page.waitForTimeout(400);
  const needsAddress = await page.getByRole('button', { name: /^Address/ }).count();
  if (needsAddress && (await page.getByText('Add a new address').count()) === 0) {
    // An address is already chosen or offered; open it only if checkout asks for one.
  }
  if (await page.getByRole('button', { name: 'Place order' }).isEnabled().catch(() => false)) {
    // nothing missing
  }
  for (const which of [T.pickupTime, T.deliveryTime]) {
    await page.getByRole('button', { name: which }).click();
    const windows = page.getByRole('button', { name: T.window });
    await windows.first().waitFor();
    const n = await windows.count();
    for (let k = 0; k < n; k++) {
      await windows.nth(k).click().catch(() => {});
      await page.waitForTimeout(400);
      if ((await page.getByRole('button', { name: T.window }).count()) === 0) break;
    }
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(300);
  if (!(await page.getByRole('button', { name: T.place }).isEnabled())) {
    await page.getByRole('button', { name: /^Address/ }).click();
    await page.getByRole('button', { name: 'Add a new address' }).first().click();
    await page.getByRole('textbox', { name: 'Area', exact: true }).fill('Riffa Views');
    await page.getByRole('textbox', { name: 'Block', exact: true }).fill('921');
    await page.getByRole('textbox', { name: 'Road', exact: true }).fill('2105');
    await page.getByRole('textbox', { name: 'Building', exact: true }).fill('77');
    await page.getByRole('button', { name: 'Save address' }).click();
    await text(T.inTitle).waitFor();
  }
  await shot('01-checkout');
  await page.getByRole('button', { name: T.place }).click();
  await page.getByText(T.placed).first().waitFor({ timeout: 10000 });
  await shot('02-placed', 900);
  // Demo speed: watch it move for a few minutes.
  for (let i = 1; i <= 9; i++) {
    await page.waitForTimeout(35000);
    await shot(`03-track-${String(i).padStart(2, '0')}`, 200);
  }
} catch (e) {
  await shot('FAIL').catch(() => {});
  console.error('FAILED', e.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
