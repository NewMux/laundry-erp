import { CURRENCIES, roundMoney, type CurrencyCode } from '@laundry/shared';

/**
 * Default price list templates offered during self-onboarding.
 * Prices are BHD (excl. VAT unless the tenant sets prices-include-VAT); a shop in another currency
 * gets them converted (templatePrice). Names come in English and Arabic (nameAr, shown in the
 * customer app and on Arabic receipts). The owner edits everything afterwards.
 */

export interface ServiceSeed {
  key: string;
  name: string;
  nameAr: string;
  iconKey: string;
  requiresProcessing: boolean;
  requiresIroning: boolean;
  turnaroundHours: number;
  expressTurnaroundHours: number;
}

export const SERVICES: ServiceSeed[] = [
  { key: 'WI', name: 'Wash & Iron', nameAr: 'غسيل وكي', iconKey: 'wash_iron', requiresProcessing: true, requiresIroning: true, turnaroundHours: 48, expressTurnaroundHours: 24 },
  { key: 'IO', name: 'Iron Only', nameAr: 'كي فقط', iconKey: 'iron', requiresProcessing: false, requiresIroning: true, turnaroundHours: 24, expressTurnaroundHours: 6 },
  { key: 'DC', name: 'Dry Clean', nameAr: 'تنظيف جاف', iconKey: 'dry_clean', requiresProcessing: true, requiresIroning: true, turnaroundHours: 72, expressTurnaroundHours: 24 },
  { key: 'WO', name: 'Wash Only', nameAr: 'غسيل فقط', iconKey: 'wash', requiresProcessing: true, requiresIroning: false, turnaroundHours: 48, expressTurnaroundHours: 24 },
  { key: 'DY', name: 'Dyeing', nameAr: 'صباغة', iconKey: 'dye', requiresProcessing: true, requiresIroning: false, turnaroundHours: 120, expressTurnaroundHours: 72 },
];

type P = number | null;
export interface ItemSeed {
  name: string;
  nameAr: string;
  imageKey: string;
  category: string;
  unit?: 'PIECE' | 'SQM';
  /** prices by service key */
  prices: Partial<Record<'WI' | 'IO' | 'DC' | 'WO' | 'DY', P>>;
}

const row = (WI: P, IO: P, DC: P, WO: P, DY: P = null) => ({ WI, IO, DC, WO, DY });

export const STANDARD_ITEMS: ItemSeed[] = [
  { name: 'Thobe', nameAr: 'ثوب', imageKey: 'thobe', category: 'Men', prices: row(0.4, 0.2, 0.8, 0.3, 2.5) },
  { name: 'Ghutra', nameAr: 'غترة', imageKey: 'ghutra', category: 'Men', prices: row(0.3, 0.15, 0.6, 0.2) },
  { name: 'Bisht', nameAr: 'بشت', imageKey: 'bisht', category: 'Men', prices: row(null, 1.0, 3.0, null) },
  { name: 'Shirt', nameAr: 'قميص', imageKey: 'shirt', category: 'Men', prices: row(0.3, 0.15, 0.7, 0.25) },
  { name: 'T-Shirt', nameAr: 'تيشيرت', imageKey: 'tshirt', category: 'Casual', prices: row(0.25, 0.15, null, 0.2) },
  { name: 'Trousers', nameAr: 'بنطلون', imageKey: 'trousers', category: 'Men', prices: row(0.35, 0.2, 0.7, 0.25, 2.0) },
  { name: 'Jeans', nameAr: 'جينز', imageKey: 'jeans', category: 'Casual', prices: row(0.4, 0.2, null, 0.3, 2.0) },
  { name: 'Suit (2 pcs)', nameAr: 'بدلة (قطعتان)', imageKey: 'suit', category: 'Formal', prices: row(1.5, 0.8, 2.0, null) },
  { name: 'Jacket / Blazer', nameAr: 'جاكيت / بليزر', imageKey: 'jacket', category: 'Formal', prices: row(0.9, 0.5, 1.2, null) },
  { name: 'Coat', nameAr: 'معطف', imageKey: 'coat', category: 'Formal', prices: row(null, 0.8, 2.0, null) },
  { name: 'Abaya', nameAr: 'عباءة', imageKey: 'abaya', category: 'Women', prices: row(0.7, 0.3, 1.0, 0.5, 2.5) },
  { name: 'Sheila', nameAr: 'شيلة', imageKey: 'sheila', category: 'Women', prices: row(0.25, 0.15, 0.4, 0.2, 1.0) },
  { name: 'Dress', nameAr: 'فستان', imageKey: 'dress', category: 'Women', prices: row(0.9, 0.5, 1.5, 0.7, 3.0) },
  { name: 'Skirt', nameAr: 'تنورة', imageKey: 'skirt', category: 'Women', prices: row(0.5, 0.3, 0.8, 0.4) },
  { name: 'Blouse', nameAr: 'بلوزة', imageKey: 'blouse', category: 'Women', prices: row(0.4, 0.2, 0.7, 0.3) },
  { name: 'Sweater', nameAr: 'كنزة', imageKey: 'sweater', category: 'Casual', prices: row(0.6, 0.3, 1.0, 0.5) },
  { name: 'Kids Wear', nameAr: 'ملابس أطفال', imageKey: 'kids', category: 'Kids', prices: row(0.25, 0.15, 0.5, 0.2) },
  { name: 'Uniform', nameAr: 'زي موحد', imageKey: 'uniform', category: 'Work', prices: row(0.5, 0.25, 0.8, 0.4) },
  { name: 'Tie', nameAr: 'ربطة عنق', imageKey: 'tie', category: 'Formal', prices: row(null, 0.2, 0.5, null) },
  { name: 'Wedding Dress', nameAr: 'فستان زفاف', imageKey: 'wedding_dress', category: 'Women', prices: row(null, 5.0, 15.0, null) },
  { name: 'Bed Sheet', nameAr: 'شرشف سرير', imageKey: 'bedsheet', category: 'Household', prices: row(0.6, 0.4, null, 0.5) },
  { name: 'Blanket', nameAr: 'بطانية', imageKey: 'blanket', category: 'Household', prices: row(2.5, null, 3.5, 2.0) },
  { name: 'Duvet', nameAr: 'لحاف', imageKey: 'duvet', category: 'Household', prices: row(3.0, null, 4.0, 2.5) },
  { name: 'Pillow', nameAr: 'وسادة', imageKey: 'pillow', category: 'Household', prices: row(1.0, null, null, 0.8) },
  { name: 'Towel', nameAr: 'منشفة', imageKey: 'towel', category: 'Household', prices: row(0.3, null, null, 0.25) },
  { name: 'Curtain (per m²)', nameAr: 'ستارة (لكل متر مربع)', imageKey: 'curtain', category: 'Household', unit: 'SQM', prices: row(0.8, 0.4, 1.2, 0.6) },
  { name: 'Carpet (per m²)', nameAr: 'سجاد (لكل متر مربع)', imageKey: 'carpet', category: 'Household', unit: 'SQM', prices: row(null, null, 1.5, 1.0) },
];

const DRY_CLEANER_KEYS = ['thobe', 'ghutra', 'bisht', 'shirt', 'trousers', 'suit', 'jacket', 'coat', 'abaya', 'dress', 'skirt', 'blouse', 'sweater', 'tie', 'wedding_dress', 'curtain'];

export const PRICE_TEMPLATES = {
  standard: { name: 'Standard laundry (Bahrain)', items: STANDARD_ITEMS },
  dry_cleaner: {
    name: 'Dry cleaner',
    items: STANDARD_ITEMS.filter((i) => DRY_CLEANER_KEYS.includes(i.imageKey)).map((i) => ({
      ...i,
      prices: { IO: i.prices.IO ?? null, DC: i.prices.DC ?? null, WI: i.prices.WI ?? null },
    })),
  },
  empty: { name: 'Start empty (services only)', items: [] as ItemSeed[] },
} as const;

export type PriceTemplateKey = keyof typeof PRICE_TEMPLATES;

/**
 * Rough BHD exchange (the GCC currencies are pegged to the dollar) and a price step per currency, so
 * a starter price list in another currency has believable prices: a 0.400 BHD thobe becomes 4.00 SAR.
 */
const TEMPLATE_RATES: Record<CurrencyCode, { factor: number; step: number }> = {
  BHD: { factor: 1, step: 0.001 },
  SAR: { factor: 10, step: 0.25 },
  AED: { factor: 10, step: 0.25 },
  QAR: { factor: 10, step: 0.25 },
  KWD: { factor: 0.8, step: 0.05 },
  OMR: { factor: 1, step: 0.05 },
};

/** A template price (BHD) in the shop's currency, rounded to a sensible step. */
export function templatePrice(bhd: number, currency: CurrencyCode = 'BHD', step = TEMPLATE_RATES[currency].step): number {
  const { factor } = TEMPLATE_RATES[currency];
  return roundMoney(Math.max(step, Math.round((bhd * factor) / step) * step), currency);
}

/** The starter packages, priced and named in the shop's currency and language. */
export function defaultPackages(currency: CurrencyCode = 'BHD', arabic = false) {
  const whole = (bhd: number) => templatePrice(bhd, currency, 1);
  const credit = (pay: number, get: number, sortOrder: number) => {
    const [p, g] = [whole(pay), whole(get)];
    const ar = CURRENCIES[currency].symbol.ar;
    const name = arabic ? `ادفع ${p} ${ar} واحصل على ${g} ${ar}` : `Pay ${currency} ${p}, get ${currency} ${g}`;
    return { name, kind: 'CREDIT' as const, price: p, creditValue: g, validityDays: null, sortOrder };
  };
  return [
    credit(20, 25, 1),
    credit(50, 65, 2),
    { name: arabic ? '30 ثوبًا غسيل وكي' : '30 Thobes Wash & Iron', kind: 'ITEMS' as const, price: whole(10), itemCount: 30, itemKey: 'thobe', serviceKey: 'WI', validityDays: 90, sortOrder: 3 },
  ];
}

export const DEFAULT_PLANS = [
  { code: 'starter', name: 'Starter', priceMonthly: 15, maxUsers: 3, features: { customPermissions: false, dataExport: true }, sortOrder: 1 },
  { code: 'business', name: 'Business', priceMonthly: 25, maxUsers: 8, features: { customPermissions: true, dataExport: true }, sortOrder: 2 },
  { code: 'premium', name: 'Premium', priceMonthly: 40, maxUsers: 25, features: { customPermissions: true, dataExport: true }, sortOrder: 3 },
];

export const TRIAL_DAYS = 14;
