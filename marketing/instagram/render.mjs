// Renders the Bahraini Arabic carousel (carousel-ar.html) to out/ghassla-carousel-ar-NN.jpg at Instagram's 1080 × 1350:
// drawn at 2x, then scaled down with a sharp filter.
//   PLAYWRIGHT_PATH=… node render.mjs
// (The English carousel comes from the LinkedIn slides: TARGET=instagram node ../linkedin/render.mjs.)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const here = path.dirname(new URL(import.meta.url).pathname);
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(here, 'carousel-ar.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForLoadState('networkidle');
const missing = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')));
if (missing.length) throw new Error(`images not loaded: ${missing.join(', ')}`);
const fonts = await page.evaluate(() => ['700 40px ReadexAr', '400 40px ReadexAr', '700 30px Ruqaa'].filter((f) => !document.fonts.check(f, 'غسلة')));
if (fonts.length) throw new Error(`fonts not loaded: ${fonts.join(', ')}`);
const slides = await page.$$('section.slide');
for (const [i, s] of slides.entries()) {
  const n = String(i + 1).padStart(2, '0');
  const big = path.join(out, `.big-ar-${n}.png`);
  const file = path.join(out, `ghassla-carousel-ar-${n}.jpg`);
  await s.screenshot({ path: big });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', big, '-vf', 'scale=1080:1350:flags=lanczos', '-q:v', '2', file]);
  fs.rmSync(big);
  console.log(file);
}
await browser.close();
