#!/usr/bin/env node
// Verifies that every translation key used in the code exists in
// packages/shared/locales/en.json, and that ar.json translates every one of
// them, with the same {{placeholders}} and nothing extra.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const locale = (lang) => JSON.parse(fs.readFileSync(path.join(root, `packages/shared/locales/${lang}.json`), 'utf8'));
const dict = locale('en');
const ar = locale('ar');
const has = (key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), dict) !== undefined;

/** "a.b.c" → text, for every string in a nested dictionary. */
const flatten = (o, prefix = '', out = new Map()) => {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out.set(key, String(v));
  }
  return out;
};
const placeholders = (s) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(',');
const enFlat = flatten(dict);
const arFlat = flatten(ar);
const parity = [];
for (const [key, text] of enFlat) {
  const tr = arFlat.get(key);
  if (tr === undefined) parity.push(`ar.json is missing ${key}`);
  else if (!tr.trim()) parity.push(`ar.json has an empty ${key}`);
  else if (placeholders(tr) !== placeholders(text)) parity.push(`ar.json ${key}: placeholders {{${placeholders(tr)}}} instead of {{${placeholders(text)}}}`);
}
for (const key of arFlat.keys()) if (!enFlat.has(key)) parity.push(`ar.json has ${key}, which en.json does not`);
if (parity.length) {
  console.error(`Arabic translation out of step with English (${parity.length}):\n${parity.join('\n')}`);
  process.exit(1);
}

const files = [];
const walk = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) {
      if (!['node_modules', 'dist'].includes(f.name)) walk(p);
    } else if (/\.(tsx?|mts)$/.test(f.name)) files.push(p);
  }
};
['apps/web/src', 'apps/api/src', 'packages/shared/src'].forEach((d) => walk(path.join(root, d)));

const missing = [];
let count = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
    count++;
    if (!has(m[1])) missing.push(`${path.relative(root, f)}: ${m[1]}`);
  }
  // Dynamic keys like t(`orderStatus.${s}`): the prefix must exist as a group.
  for (const m of src.matchAll(/\bt\(\s*`([a-zA-Z0-9_.]+)\.\$\{/g)) {
    count++;
    if (!has(m[1])) missing.push(`${path.relative(root, f)}: ${m[1]}.*`);
  }
}
if (missing.length) {
  console.error(`Missing translation keys (${missing.length}):\n${missing.join('\n')}`);
  process.exit(1);
}

// Staff-facing API errors are translated on the server (packages/shared/locales/errors.ar.json): a
// fixed message by its English text, one with values in it by the key it is thrown with. Lower-case
// codes belong to the customer app's API, which the app translates itself.
const errorsAr = JSON.parse(fs.readFileSync(path.join(root, 'packages/shared/locales/errors.ar.json'), 'utf8'));
const errorGaps = [];
let errorCount = 0;
for (const f of files.filter((x) => x.includes(`${path.sep}apps${path.sep}api${path.sep}`))) {
  const src = fs.readFileSync(f, 'utf8');
  const where = path.relative(root, f);
  const throws = [
    ...[...src.matchAll(/new AppError\(\s*\d+,\s*'([A-Z][A-Z_]*)',\s*/g)].map((m) => ({ at: m.index + m[0].length, code: m[1] })),
    ...[...src.matchAll(/\b(forbidden|badRequest)\(\s*/g)].map((m) => ({ at: m.index + m[0].length, code: m[1] })),
  ];
  for (const { at, code } of throws) {
    const rest = src.slice(at);
    const quote = rest[0];
    if (quote !== "'" && quote !== '`') continue; // a variable: its own call site is checked
    const end = rest.indexOf(quote, 1);
    const message = rest.slice(1, end);
    const statement = rest.slice(0, rest.indexOf(';'));
    const keys = [...statement.matchAll(/\bkey:\s*'([A-Z][A-Z_]*)'/g)].map((k) => k[1]);
    errorCount++;
    if (keys.length) {
      for (const key of keys) if (!errorsAr.byKey[key]) errorGaps.push(`${where}: key ${key} is not in errors.ar.json byKey`);
    } else if (quote === '`' && message.includes('${')) {
      errorGaps.push(`${where}: ${code} "${message}" has values in it but no translation key`);
    } else if (!errorsAr.byMessage[message]) {
      errorGaps.push(`${where}: no Arabic for "${message}" (errors.ar.json byMessage)`);
    }
  }
}
if (errorGaps.length) {
  console.error(`API errors without an Arabic translation (${errorGaps.length}):\n${[...new Set(errorGaps)].join('\n')}`);
  process.exit(1);
}
console.log(`i18n OK — ${count} key references checked, ${enFlat.size} texts and ${errorCount} API errors translated into Arabic`);
