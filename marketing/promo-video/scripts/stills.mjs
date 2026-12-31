/**
 * Renders a still from (by default) the middle of every scene, for both formats, into out/stills/,
 * reusing one bundle and one browser.   node scripts/stills.mjs [PromoVertical|PromoWide] [frame,frame,…]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ids = process.argv[2] ? [process.argv[2]] : ['PromoVertical', 'PromoWide'];
const timeline = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', ids[0].endsWith('Ar') ? 'timeline-ar.json' : 'timeline.json'), 'utf8'));
const frames = process.argv[3]
  ? process.argv[3].split(',').map((x) => ({ id: `f${x}`, frame: Number(x) }))
  : timeline.scenes.map((s) => ({ id: s.id, frame: Math.round(((s.start + s.end) / 2) * timeline.fps) }));
const out = path.join(ROOT, 'out', 'stills');
fs.mkdirSync(out, { recursive: true });

const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src', 'index.ts'), webpackOverride: (c) => c });
const shell = process.env.REMOTION_BROWSER ?? '/opt/pw-browsers/chromium_headless_shell';
const browserExecutable = fs.existsSync(shell) ? shell : null;
const puppeteerInstance = await openBrowser('chrome', { browserExecutable });
for (const id of ids) {
  const composition = await selectComposition({ serveUrl, id, puppeteerInstance, browserExecutable });
  for (const f of frames) {
    const output = path.join(out, `${id.startsWith('PromoWide') ? 'w' : 'v'}${id.endsWith('Ar') ? 'a' : ''}-${String(f.frame).padStart(4, '0')}-${f.id}.jpg`);
    await renderStill({ serveUrl, composition, frame: f.frame, output, imageFormat: 'jpeg', jpegQuality: 80, scale: 0.5, puppeteerInstance, browserExecutable });
    console.log(output);
  }
}
await puppeteerInstance.close({ silent: true });
