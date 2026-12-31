/**
 * The customer app in Arabic for the sales demo: join Pearl Fresh Laundry, place an express order to drop
 * off and collect, follow it until it is ready (the app's demo backend moves it at demo speed), then open
 * the pickup pass and tell the shop "I'm outside" with a car plate.
 *
 * Writes public/demo/app-*.jpg (393×852 @3x) and merges element boxes (CSS px) into src/demo/boxes.json.
 * Needs the customer app's web build (laundry-customer-app/dist). Takes about five minutes.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (defaults to the project's own).
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'demo');
const APP = process.env.APP_DIR ?? path.resolve(ROOT, '../../../laundry-customer-app');
const DIST = path.join(APP, 'dist');
fs.mkdirSync(OUT, { recursive: true });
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
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, colorScheme: 'light', locale: 'ar-BH', timezoneId: 'Asia/Bahrain' });
const page = await ctx.newPage();
page.on('dialog', (d) => void d.accept());
// The app's demo backend runs in the browser, so its clock decides opening hours and every time shown.
// Film at 10:40 in Bahrain today (APP_CLOCK overrides), when the shop is open; the clock keeps running.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bahrain' }).format(new Date());
await page.clock.install({ time: new Date(process.env.APP_CLOCK ?? `${today}T10:40:00+03:00`) });
const B = {};
const t0 = Date.now();
const shot = async (name, wait = 600) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, `app-${name}.jpg`), type: 'jpeg', quality: 90 });
  console.log('shot', name, `${Math.round((Date.now() - t0) / 1000)}s`);
};
const box = async (name, loc) => {
  const b = await loc.boundingBox();
  if (b) B[name] = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
};
const visible = (t) => page.getByText(t, { exact: false }).locator('visible=true').first();

let placedAt = 0;
try {
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'أدخل رمز المغسلة' }).click();
  await page.getByPlaceholder('ABC123').fill('PEARL7');
  await page.getByRole('button', { name: 'نعم، متابعة' }).click();
  await page.getByPlaceholder('3900 1234').fill('39001234');
  await page.getByRole('button', { name: 'إرسال الرمز' }).click();
  await page.getByLabel('أدخل الرمز').fill('123456');
  await page.getByRole('tab', { name: 'الرئيسية' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);

  // The order: three thobes and a shirt.
  await page.getByRole('button', { name: 'طلب جديد' }).first().click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: /إضافة ثوب/ }).first().click().catch(async () => {
      await page.getByRole('button', { name: /زيادة.*ثوب|ثوب.*زيادة/ }).first().click();
    });
    await page.waitForTimeout(200);
  }
  await page.getByRole('button', { name: /إضافة قميص/ }).first().click();
  await shot('00-items');
  await page.getByRole('button', { name: 'إتمام الطلب' }).click();
  await visible('إيصال الملابس إلينا').waitFor({ timeout: 10000 });

  // Express, drop it off, collect it from the counter.
  const express = page.getByRole('switch', { name: 'مستعجل' });
  await express.click();
  await page.getByRole('button', { name: /^سأوصلها بنفسي/ }).click();
  await page.getByRole('button', { name: /^سأستلمها بنفسي/ }).click();
  await page.waitForTimeout(500);
  await shot('01-checkout-top', 300);
  await box('expressRow', page.getByRole('switch', { name: 'مستعجل' }));
  await box('dropoff', page.getByRole('button', { name: /^سأوصلها بنفسي/ }));
  await box('collect', page.getByRole('button', { name: /^سأستلمها بنفسي/ }));
  await box('place', page.getByRole('button', { name: 'تأكيد الطلب' }));
  await page.getByRole('button', { name: 'تأكيد الطلب' }).click();
  placedAt = Date.now();
  await page.getByText('تم تقديم الطلب').first().waitFor({ timeout: 10000 });
  await shot('02-placed', 900);

  // Demo speed for express drop-off: washing at 45 s, ironing at 120 s, ready at 210 s.
  const at = async (secs, name) => {
    const wait = placedAt + secs * 1000 - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await shot(name, 200);
  };
  await at(60, '03-washing');
  await at(135, '04-ironing');
  await at(222, '05-ready');
  await visible('جاهز').waitFor({ timeout: 30000 });
  await box('pass', page.getByText(/تذكرة|اعرض هذا|QR/).locator('visible=true').first());

  // Home: the ready card offers the pass and "I'm outside".
  await page.getByRole('tab', { name: 'الرئيسية' }).click().catch(async () => {
    await page.goBack();
    await page.getByRole('tab', { name: 'الرئيسية' }).click();
  });
  await visible('عرض تذكرة الاستلام').waitFor({ timeout: 15000 });
  await shot('06-home-ready', 800);
  await box('showPass', visible('عرض تذكرة الاستلام'));
  await box('curbside', page.getByRole('button', { name: 'أنا بالخارج' }).first());

  await visible('عرض تذكرة الاستلام').click();
  await page.waitForTimeout(1200);
  await shot('07-pass', 600);
  await box('passQr', page.locator('svg, canvas, img').filter({ has: page.locator('rect, path') }).first());

  await page.getByRole('button', { name: 'أنا بالخارج' }).first().click();
  const plate = page.getByPlaceholder('مثال: 123456');
  await plate.waitFor({ timeout: 10000 });
  await shot('08-arrived', 500);
  await plate.fill('412790');
  await page.waitForTimeout(300);
  await shot('09-plate', 300);
  await box('plate', plate);
  await box('send', page.getByRole('button', { name: 'أبلغهم' }));
  await page.getByRole('button', { name: 'أبلغهم' }).click();
  await visible('على علم بأنك بالخارج').waitFor({ timeout: 15000 });
  await shot('10-sent', 800);
  await box('sent', visible('على علم بأنك بالخارج'));
} catch (e) {
  await shot('FAIL').catch(() => {});
  console.error('FAILED', e.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  const boxesFile = path.join(ROOT, 'src', 'demo', 'boxes.json');
  const prev = fs.existsSync(boxesFile) ? JSON.parse(fs.readFileSync(boxesFile, 'utf8')) : {};
  fs.writeFileSync(boxesFile, JSON.stringify({ ...prev, app: { ...(prev.app ?? {}), ...B } }, null, 1));
  await browser.close();
  server.close();
}
