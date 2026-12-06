// Renders each slide of slides.html to out/ghassla-intro-NN.jpg at 2× (2160 × 2700), for a LinkedIn photo post.
// node render.mjs            (run python3 extract_deck.py <deck.pdf> first, for the deck's mockups)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = path.dirname(new URL(import.meta.url).pathname);
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(here, 'slides.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForLoadState('networkidle');
const missing = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')));
if (missing.length) throw new Error(`images not loaded: ${missing.join(', ')}`);
const slides = await page.$$('section.slide');
for (const [i, s] of slides.entries()) {
  const file = path.join(out, `ghassla-intro-${String(i + 1).padStart(2, '0')}.jpg`);
  await s.screenshot({ path: file, type: 'jpeg', quality: 92 });
  console.log(file);
}
await browser.close();
