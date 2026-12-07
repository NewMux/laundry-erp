// Renders each slide of slides.html to out/ghassla-intro-NN.jpg at 2× (2160 × 2700), for a LinkedIn photo post.
// node render.mjs            (run python3 extract_deck.py <deck.pdf> first, for the deck's mockups)
// TARGET=instagram node render.mjs: the Instagram carousel, with a swipe cue on the first slide and "Link in bio" on the
// last, written to ../instagram/out/ghassla-carousel-NN.jpg at Instagram's 1080 × 1350.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(new URL(import.meta.url).pathname);
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const ig = process.env.TARGET === 'instagram';
const out = ig ? path.join(here, '..', 'instagram', 'out') : path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(here, 'slides.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForLoadState('networkidle');
if (ig) await page.evaluate(() => document.body.classList.add('ig'));
const missing = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')));
if (missing.length) throw new Error(`images not loaded: ${missing.join(', ')}`);
const slides = await page.$$('section.slide');
for (const [i, s] of slides.entries()) {
  const n = String(i + 1).padStart(2, '0');
  const file = path.join(out, ig ? `ghassla-carousel-${n}.jpg` : `ghassla-intro-${n}.jpg`);
  if (ig) {
    // drawn at 2x, then scaled down to Instagram's 1080 x 1350 with a sharp filter
    const big = path.join(out, `.big-${n}.png`);
    await s.screenshot({ path: big });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', big, '-vf', 'scale=1080:1350:flags=lanczos', '-q:v', '2', file]);
    fs.rmSync(big);
  } else {
    await s.screenshot({ path: file, type: 'jpeg', quality: 92 });
  }
  console.log(file);
}
await browser.close();
