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
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, colorScheme: 'light', locale: 'en-GB' });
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
  await page.getByRole('button', { name: 'Enter laundry code' }).click();
  await page.getByPlaceholder('ABC123').fill('PEARL7');
  await page.getByRole('button', { name: 'Yes, continue' }).click();
  await page.getByPlaceholder('3900 1234').fill('39001234');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Enter the code').fill('123456');
  await page.getByRole('tab', { name: 'Home' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);

  await page.getByRole('button', { name: 'New order' }).first().click();
  await page.getByRole('button', { name: /Add Thobe/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: /Add Shirt/ }).first().click();
  await shot('00-items');
  await page.getByRole('button', { name: 'Checkout' }).click();
  await text('Getting it to us').waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: /^Collect from me/ }).click();
  await page.getByRole('button', { name: /^Deliver to me/ }).click();
  await page.waitForTimeout(400);
  const needsAddress = await page.getByRole('button', { name: /^Address/ }).count();
  if (needsAddress && (await page.getByText('Add a new address').count()) === 0) {
    // An address is already chosen or offered; open it only if checkout asks for one.
  }
  if (await page.getByRole('button', { name: 'Place order' }).isEnabled().catch(() => false)) {
    // nothing missing
  }
  await page.getByRole('button', { name: /^Pickup time/ }).click();
  await page.getByRole('button', { name: /^(Morning|Afternoon|Evening)/ }).first().click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Delivery time/ }).click();
  await page.getByRole('button', { name: /^(Morning|Afternoon|Evening)/ }).first().click();
  await page.waitForTimeout(300);
  if (!(await page.getByRole('button', { name: 'Place order' }).isEnabled())) {
    await page.getByRole('button', { name: /^Address/ }).click();
    await page.getByRole('button', { name: 'Add a new address' }).first().click();
    await page.getByRole('textbox', { name: 'Area', exact: true }).fill('Riffa Views');
    await page.getByRole('textbox', { name: 'Block', exact: true }).fill('921');
    await page.getByRole('textbox', { name: 'Road', exact: true }).fill('2105');
    await page.getByRole('textbox', { name: 'Building', exact: true }).fill('77');
    await page.getByRole('button', { name: 'Save address' }).click();
    await text('Getting it to us').waitFor();
  }
  await shot('01-checkout');
  await page.getByRole('button', { name: 'Place order' }).click();
  await page.getByText('Order placed').first().waitFor({ timeout: 10000 });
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
