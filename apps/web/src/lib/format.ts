import { DEFAULT_CURRENCY, bhDate, currencyInfo, fmtDate, fmtDateTime, formatMobile, formatMoney, latinDigits, normalizeMobile, roundMoney, setUtcOffset, type CurrencyCode } from '@laundry/shared';
import { currentLang, namePaymentApp } from '../i18n';

let shopCurrency: CurrencyCode = DEFAULT_CURRENCY;

/** The signed-in shop's currency (set by the auth provider): every amount on screen is in it. */
export function setShopCurrency(c: CurrencyCode | undefined) {
  shopCurrency = c ?? DEFAULT_CURRENCY;
  namePaymentApp(shopCurrency === 'BHD');
}
/** The shop currency's details (decimals, symbols). */
export const shopCurrencyInfo = () => currencyInfo(shopCurrency);
// Days and times on screen are the shop's, wherever the browser is.
setUtcOffset(() => shopCurrencyInfo().country.utcOffset);
/** The shop's currency symbol in the screen language: "BHD", or "د.ب" in Arabic. */
export const currencySymbol = () => currencyInfo(shopCurrency).symbol[currentLang()];

/** An amount in the shop's currency and its decimals: "1,234.500" ("1,234.50" for SAR). */
export const money = (v: number | string | null | undefined, withCurrency = false) =>
  formatMoney(Number(v ?? 0), shopCurrency, { withCurrency, lang: currentLang() });
/** An amount with the currency: "BHD 1,234.500", or "1,234.500 د.ب" in Arabic. */
export const withCurrency = (v: number | string | null | undefined) => money(v, true);
export const date = (d: string | Date | null | undefined) => fmtDate(d ?? null);
export const dateTime = (d: string | Date | null | undefined) => fmtDateTime(d ?? null);
/** A phone number for display; kept as one left-to-right run on an Arabic screen ("+973 3311 2233", not "2233 3311 973+"). */
export const phone = (m: string | null | undefined) => {
  const s = formatMobile(m ?? '');
  return s && currentLang() === 'ar' ? `\u2066${s}\u2069` : s;
};
export const today = () => bhDate();

const ARABIC_UNITS = { m: 'د', h: 'س', d: 'ي' } as const;

/** "in 3h" / "2d ago" relative to now ("بعد 3 س" / "قبل 2 ي" in Arabic). */
export function relative(d: string | Date | null | undefined): string {
  if (!d) return '';
  const ms = new Date(d).getTime() - Date.now();
  const abs = Math.abs(ms);
  const m = Math.round(abs / 60000);
  const h = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);
  const [n, unit] = m < 60 ? [m, 'm' as const] : h < 48 ? [h, 'h' as const] : [days, 'd' as const];
  if (currentLang() === 'ar') return `${ms >= 0 ? 'بعد' : 'قبل'} ${n} ${ARABIC_UNITS[unit]}`;
  return ms >= 0 ? `in ${n}${unit}` : `${n}${unit} ago`;
}

export const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'purple',
  RECEIVED: 'gray',
  IN_PROCESS: 'blue',
  IRONING: 'amber',
  READY: 'green',
  DELIVERED: 'dark',
  CANCELLED: 'red',
};

export const PAYMENT_COLOR: Record<string, string> = { UNPAID: 'red', PARTIAL: 'amber', PAID: 'green' };

/** Arabic-Indic digits and the Arabic decimal separator, as an Arabic keyboard types them, made plain. */
export function plainNumber(v: string): string {
  return String(v)
    .replace(/[٠-٩۰-۹]/g, (c) => latinDigits(c))
    .replace(/[٫,]/g, (c) => (c === '٫' ? '.' : c));
}

export function parseMoney(v: string | number): number {
  const n = typeof v === 'number' ? v : Number(plainNumber(String(v)).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? roundMoney(n, shopCurrency) : 0;
}

/** An arrow pointing the way the screen reads: "→", or "←" in Arabic. */
export const forward = () => (currentLang() === 'ar' ? '←' : '→');
/** An arrow pointing back: "←", or "→" in Arabic. */
export const backward = () => (currentLang() === 'ar' ? '→' : '←');

/** A phone number with the shop country's code (local numbers typed at the counter). */
export const normalizePhone = (v: string) => normalizeMobile(v, currencyInfo(shopCurrency).country);

/**
 * A name the shop started with (a built-in role, a starter item category) in the screen language.
 * Names the shop typed itself have no translation and are shown as typed.
 */
export function builtInName(t: (key: string, opts: Record<string, unknown>) => string, group: 'roles' | 'categories', name: string | null | undefined): string {
  if (!name) return '';
  return t(`${group}.${name}`, { defaultValue: name, nsSeparator: false });
}
