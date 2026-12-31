/**
 * The six GCC currencies a shop can trade in. Each shop has one (settings.currency); amounts are
 * stored and calculated the same way for all of them (thousandths of the main unit, see money.ts),
 * but the riyals and the dirham have 2 decimals, so their amounts are rounded to whole halalas,
 * fils or dirhams wherever a calculation can produce a third decimal.
 *
 * Codes, decimals and symbols match the customer app (lib/money.ts there), so a receipt and the
 * app show the same thing. A shop's country (for phone numbers and the default VAT rate) follows
 * from its currency, as it does in the app's onboarding.
 */
export type Lang = 'en' | 'ar';
export const LANGS = ['en', 'ar'] as const;

export const CURRENCY_CODES = ['BHD', 'SAR', 'AED', 'KWD', 'QAR', 'OMR'] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const COUNTRY_CODES = ['BH', 'SA', 'AE', 'KW', 'QA', 'OM'] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

export interface Country {
  iso: CountryCode;
  name: Record<Lang, string>;
  /** International dialling code, without "+". */
  dial: string;
  /** Digits of a mobile number after the dialling code. */
  nationalLength: number;
  /** Standard VAT rate in percent (0 where there is no VAT), the default for a new shop. */
  vatRate: number;
  /** IANA zone, and its hours ahead of UTC (no daylight saving anywhere in the GCC). */
  timeZone: string;
  utcOffset: 3 | 4;
  /** Addresses there have a block number. */
  blocks: boolean;
}

export interface CurrencyInfo {
  code: CurrencyCode;
  /** Digits after the decimal point: 3 for the dinars and the Omani rial, 2 for the riyals and the dirham. */
  decimals: 2 | 3;
  symbol: Record<Lang, string>;
  name: Record<Lang, string>;
  country: Country;
  /** Roughly how many of these make one Bahraini dinar: limits that catch typing mistakes scale with it. */
  scale: 1 | 10;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  BHD: {
    code: 'BHD',
    decimals: 3,
    symbol: { en: 'BHD', ar: 'د.ب' },
    name: { en: 'Bahraini dinar', ar: 'دينار بحريني' },
    country: { iso: 'BH', name: { en: 'Bahrain', ar: 'البحرين' }, dial: '973', nationalLength: 8, vatRate: 10, timeZone: 'Asia/Bahrain', utcOffset: 3, blocks: true },
    scale: 1,
  },
  SAR: {
    code: 'SAR',
    decimals: 2,
    symbol: { en: 'SAR', ar: 'ر.س' },
    name: { en: 'Saudi riyal', ar: 'ريال سعودي' },
    country: { iso: 'SA', name: { en: 'Saudi Arabia', ar: 'السعودية' }, dial: '966', nationalLength: 9, vatRate: 15, timeZone: 'Asia/Riyadh', utcOffset: 3, blocks: false },
    scale: 10,
  },
  AED: {
    code: 'AED',
    decimals: 2,
    symbol: { en: 'AED', ar: 'د.إ' },
    name: { en: 'UAE dirham', ar: 'درهم إماراتي' },
    country: { iso: 'AE', name: { en: 'United Arab Emirates', ar: 'الإمارات' }, dial: '971', nationalLength: 9, vatRate: 5, timeZone: 'Asia/Dubai', utcOffset: 4, blocks: false },
    scale: 10,
  },
  KWD: {
    code: 'KWD',
    decimals: 3,
    symbol: { en: 'KWD', ar: 'د.ك' },
    name: { en: 'Kuwaiti dinar', ar: 'دينار كويتي' },
    country: { iso: 'KW', name: { en: 'Kuwait', ar: 'الكويت' }, dial: '965', nationalLength: 8, vatRate: 0, timeZone: 'Asia/Kuwait', utcOffset: 3, blocks: true },
    scale: 1,
  },
  QAR: {
    code: 'QAR',
    decimals: 2,
    symbol: { en: 'QAR', ar: 'ر.ق' },
    name: { en: 'Qatari riyal', ar: 'ريال قطري' },
    country: { iso: 'QA', name: { en: 'Qatar', ar: 'قطر' }, dial: '974', nationalLength: 8, vatRate: 0, timeZone: 'Asia/Qatar', utcOffset: 3, blocks: false },
    scale: 10,
  },
  OMR: {
    code: 'OMR',
    decimals: 3,
    symbol: { en: 'OMR', ar: 'ر.ع' },
    name: { en: 'Omani rial', ar: 'ريال عماني' },
    country: { iso: 'OM', name: { en: 'Oman', ar: 'عُمان' }, dial: '968', nationalLength: 8, vatRate: 5, timeZone: 'Asia/Muscat', utcOffset: 4, blocks: false },
    scale: 1,
  },
};

export const DEFAULT_CURRENCY: CurrencyCode = 'BHD';

export function isCurrencyCode(v: unknown): v is CurrencyCode {
  return typeof v === 'string' && (CURRENCY_CODES as readonly string[]).includes(v);
}

/** The currency's details; an unknown or missing code means the Bahraini dinar. */
export function currencyInfo(currency: CurrencyCode | CurrencyInfo | string | null | undefined): CurrencyInfo {
  if (currency && typeof currency === 'object') return currency;
  return isCurrencyCode(currency) ? CURRENCIES[currency] : CURRENCIES[DEFAULT_CURRENCY];
}

/** The currency a country's laundries trade in. */
export const currencyOf = (country: CountryCode): CurrencyCode => CURRENCY_CODES.find((c) => CURRENCIES[c].country.iso === country)!;

/** All GCC countries, in the order of CURRENCY_CODES. */
export const GCC_COUNTRIES: Country[] = CURRENCY_CODES.map((c) => CURRENCIES[c].country);
