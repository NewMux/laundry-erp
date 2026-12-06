/** Minimal HTML escaping for server/client rendered print templates. */
export function esc(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function nl2br(v: unknown): string {
  return esc(v).replace(/\r?\n/g, '<br>');
}

export type TFn = (key: string, vars?: Record<string, unknown>) => string;

function lookup(dict: Record<string, unknown> | undefined, key: string): string | undefined {
  let cur: unknown = dict;
  for (const part of key.split('.')) {
    if (cur && typeof cur === 'object') cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof cur === 'string' ? cur : undefined;
}

/**
 * Build a translator from a nested dictionary using i18next-style {{var}} interpolation. A key
 * missing from `dict` is looked up in `fallback` (English), and only then shown as the key itself.
 */
export function createTranslator(dict: Record<string, unknown>, fallback?: Record<string, unknown>): TFn {
  return (key, vars) => {
    let s = lookup(dict, key) ?? lookup(fallback, key) ?? key;
    if (vars) s = s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => String(vars[k] ?? ''));
    return s;
  };
}

/**
 * English and Arabic side by side ("Total / الإجمالي"), for documents printed in both languages. The
 * Arabic half is isolated right to left (RLI … PDI), so its figures stay with it in an English line:
 * "VAT 10% / ضريبة القيمة المضافة 10%", not "… المضافة%".
 */
export function bilingualTranslator(en: TFn, ar: TFn): TFn {
  return (key, vars) => {
    const a = en(key, vars);
    const b = ar(key, vars);
    return a === b ? a : `${a} / \u2067${b}\u2069`;
  };
}

/** Text direction of a language. */
export const dirOf = (lang: string): 'rtl' | 'ltr' => (lang === 'ar' ? 'rtl' : 'ltr');
