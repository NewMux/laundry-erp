import { CURRENCIES, GCC_COUNTRIES, type Country } from './currency';

/**
 * Phone numbers are stored as digits including the country code, e.g. "97333123456". A local
 * number is completed with the shop's country code; the country follows the shop's currency
 * (currencyInfo(settings.currency).country), as in the customer app. Bahrain is the default.
 */
export const DEFAULT_COUNTRY_CODE = '973';

type Plan = Pick<Country, 'dial' | 'nationalLength'>;
const BAHRAIN: Plan = CURRENCIES.BHD.country;

/** Latin digits only: Arabic-Indic (٠-٩) and Persian (۰-۹) digits become 0-9, everything else is dropped. */
export function latinDigits(input: string | null | undefined): string {
  return String(input ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
}

/**
 * Digits with the country code. "00" and "+" prefixes are dropped; a local number gets the
 * country's code, also when written with a leading trunk zero ("050 123 4567" in Saudi Arabia).
 * Numbers that already carry a code, or that don't fit the country, are kept as typed.
 */
export function normalizeMobile(input: string | null | undefined, country: Plan = BAHRAIN): string {
  let digits = latinDigits(input);
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === country.nationalLength + 1 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === country.nationalLength) digits = country.dial + digits;
  return digits;
}

export function isValidMobile(input: string | null | undefined, country: Plan = BAHRAIN): boolean {
  const d = normalizeMobile(input, country);
  return d.length >= 8 && d.length <= 15;
}

/** "+973 3311 2233", "+966 50 123 4567"; other numbers as "+" and their digits. */
export function formatMobile(stored: string | null | undefined): string {
  if (!stored) return '';
  const c = GCC_COUNTRIES.find((x) => stored.startsWith(x.dial) && stored.length === x.dial.length + x.nationalLength);
  if (!c) return `+${stored}`;
  const n = stored.slice(c.dial.length);
  const groups = n.length === 8 ? [n.slice(0, 4), n.slice(4)] : [n.slice(0, 2), n.slice(2, 5), n.slice(5)];
  return `+${c.dial} ${groups.join(' ')}`;
}

/** Digits to search on: strips formatting (and converts Arabic-Indic digits). */
export function phoneSearchDigits(q: string): string {
  return latinDigits(q);
}

/** WhatsApp click-to-chat link (no API needed). */
export function whatsappLink(mobile: string, text: string, country: Plan = BAHRAIN): string {
  const digits = normalizeMobile(mobile, country);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
