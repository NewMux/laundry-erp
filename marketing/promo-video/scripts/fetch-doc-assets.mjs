// Downloads the documentary's stock footage, archive photographs and music (both cuts) into public/doc/ (git-ignored).
// node scripts/fetch-doc-assets.mjs
// The sound effects come from Epidemic Sound through the Higgsfield connector, one download per video: see README.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/doc/assets.json'), 'utf8'));
const dir = (d) => fs.mkdirSync(path.join(ROOT, 'public/doc', d), { recursive: true });
['clips', 'archive', 'audio'].forEach(dir);

async function get(url, out) {
  if (fs.existsSync(out) && fs.statSync(out).size > 10000) return 'kept';
  const res = await fetch(url, { headers: { 'User-Agent': 'asset-fetch/1.0' }, redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return 'fetched';
}

const jobs = [
  ...manifest.clips.map((c) => [c.url, `clips/${c.id}.mp4`]),
  ...manifest.archive.map((a) => [a.url, `archive/${a.id}.jpg`]),
  ...manifest.music.map((m) => [m.url, `audio/${m.file}`]),
];
for (const [url, rel] of jobs) {
  try {
    console.log(await get(url, path.join(ROOT, 'public/doc', rel)), rel);
  } catch (e) {
    console.error('FAILED', rel, e.message);
    process.exitCode = 1;
  }
}
