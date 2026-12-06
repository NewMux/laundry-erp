import { currencyInfo, DEFAULT_CURRENCY, type CurrencyCode, type CurrencyInfo, type Lang } from './currency';
import type { DiscountType, ItemUnit } from './enums';

/**
 * Money is in the shop's currency (settings.currency, see currency.ts). All arithmetic is done in
 * integer thousandths of the main unit ("fils"; 1 BHD = 1000 fils) to avoid floating point drift,
 * and values cross API boundaries as main-unit numbers with at most 3 decimals. The riyals and the
 * dirham have only 2 decimals: wherever a calculation can produce a third one (percentages, VAT,
 * proportional splits, m² prices) it is rounded to the currency's step (moneyStep). The helpers
 * named "...Bhd" add and subtract amounts of any currency.
 */
export const FILS = 1000;

type CurrencyArg = CurrencyCode | CurrencyInfo | null | undefined;

/** The currency's smallest amount in thousandths: 1 for 3-decimal currencies, 10 for 2-decimal ones. */
export function moneyStep(currency: CurrencyArg = DEFAULT_CURRENCY): number {
  return 10 ** (3 - currencyInfo(currency).decimals);
}

/** Round thousandths to a whole number of `step` (half away from zero). */
export function roundToStep(fils: number, step = 1): number {
  const r = Math.round(Math.abs(fils) / step) * step;
  return (fils < 0 ? -r : r) || 0;
}

/** Round a main-unit amount to what the currency can express (3 or 2 decimals). */
export function roundMoney(amount: number | string | null | undefined, currency: CurrencyArg = DEFAULT_CURRENCY): number {
  return fromFils(roundToStep(toFils(amount), moneyStep(currency)));
}

export function toFils(bhd: number | string | null | undefined): number {
  if (bhd === null || bhd === undefined || bhd === '') return 0;
  const n = typeof bhd === 'string' ? Number(bhd) : bhd;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * FILS);
}

export function fromFils(fils: number): number {
  return Math.round(fils) / FILS;
}

/** Round a BHD amount to 3 decimals. */
export function round3(bhd: number): number {
  return fromFils(toFils(bhd));
}

/** Left-to-right isolate and its closing mark, and a no-break space: invisible bidi helpers. */
const LRI = String.fromCharCode(0x2066);
const PDI = String.fromCharCode(0x2069);
const NBSP = String.fromCharCode(0x00a0);

export interface FormatMoneyOptions {
  /** Add the currency: "BHD 1,234.500" in English, "1,234.500 د.ب" in Arabic. Default true. */
  withCurrency?: boolean;
  lang?: Lang;
}

/**
 * Format an amount with the currency's decimals: "BHD 1,234.500", "SAR 1,234.50". Digits are
 * Latin in both languages (as in the customer app). In Arabic the number comes first, then the
 * symbol, and the number is isolated left-to-right so a minus sign stays in front of it.
 */
export function formatMoney(
  amount: number | string | null | undefined,
  currency: CurrencyArg = DEFAULT_CURRENCY,
  { withCurrency = true, lang = 'en' }: FormatMoneyOptions = {},
): string {
  const c = currencyInfo(currency);
  const fils = roundToStep(toFils(amount), moneyStep(c));
  const sign = fils < 0 ? '-' : '';
  const abs = Math.abs(fils);
  const whole = Math.floor(abs / FILS).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = String((abs % FILS) / moneyStep(c)).padStart(c.decimals, '0');
  const number = `${sign}${whole}.${frac}`;
  if (lang === 'ar') {
    const isolated = `${LRI}${number}${PDI}`;
    return withCurrency ? `${isolated}${NBSP}${c.symbol.ar}` : isolated;
  }
  return withCurrency ? `${c.symbol.en} ${number}` : number;
}

/** `percent` of an amount in thousandths, rounded to the currency's step. */
function pct(fils: number, percent: number, step: number): number {
  return roundToStep((fils * percent) / 100, step);
}

export interface CalcLineInput {
  unitPrice: number; // BHD
  unit: ItemUnit;
  quantity: number; // pieces
  area?: number | null; // m² (SQM items: billed on area)
  discountType?: DiscountType | null;
  discountValue?: number | null; // BHD for AMOUNT, % for PERCENT
  coveredByPackage?: boolean;
}

export interface CalcOrderInput {
  lines: CalcLineInput[];
  express: boolean;
  expressSurchargeType: DiscountType; // AMOUNT (fixed per order) or PERCENT
  expressSurchargeValue: number;
  orderDiscountType?: DiscountType | null;
  orderDiscountValue?: number | null;
  vatRate: number; // e.g. 10
  pricesIncludeVat: boolean;
  /** Pickup / delivery charge, added after discounts; VAT applies. Defaults to 0. */
  serviceCharge?: number | null;
  /** The shop's currency: every computed amount is rounded to its decimals. Defaults to BHD. */
  currency?: CurrencyCode;
}

export interface CalcLineResult {
  gross: number;
  discount: number;
  net: number;
}

export interface CalcOrderResult {
  lines: CalcLineResult[];
  subtotal: number; // sum of line gross
  lineDiscountTotal: number;
  expressSurcharge: number;
  orderDiscount: number;
  /** Pickup / delivery charge; never discounted. */
  serviceCharge: number;
  discountTotal: number;
  /** Value before discounts (gross + surcharge); base for discount-limit checks. */
  discountBase: number;
  discountPercent: number;
  netAmount: number; // excl. VAT
  vatAmount: number;
  total: number; // incl. VAT
}

/** Billable units for a line: pieces, or m² for area-priced items. */
export function billableUnits(line: Pick<CalcLineInput, 'unit' | 'quantity' | 'area'>): number {
  if (line.unit === 'SQM') return Number(line.area ?? 0);
  return Number(line.quantity ?? 0);
}

export function calcOrder(input: CalcOrderInput): CalcOrderResult {
  const step = moneyStep(input.currency);
  const amount = (v: number | null | undefined) => roundToStep(toFils(v ?? 0), step);
  const lines: CalcLineResult[] = input.lines.map((l) => {
    const gross = l.coveredByPackage ? 0 : roundToStep(toFils(l.unitPrice) * billableUnits(l), step);
    let discount = 0;
    if (l.discountType && l.discountValue) {
      discount = l.discountType === 'PERCENT' ? pct(gross, Math.min(100, l.discountValue), step) : amount(l.discountValue);
    }
    discount = Math.max(0, Math.min(discount, gross));
    return { gross, discount, net: gross - discount };
  });

  const subtotal = lines.reduce((s, l) => s + l.gross, 0);
  const lineDiscountTotal = lines.reduce((s, l) => s + l.discount, 0);
  const afterLines = subtotal - lineDiscountTotal;

  let expressSurcharge = 0;
  if (input.express && input.expressSurchargeValue > 0 && subtotal > 0) {
    expressSurcharge =
      input.expressSurchargeType === 'PERCENT'
        ? pct(afterLines, input.expressSurchargeValue, step)
        : amount(input.expressSurchargeValue);
  }

  const base = afterLines + expressSurcharge;
  let orderDiscount = 0;
  if (input.orderDiscountType && input.orderDiscountValue) {
    orderDiscount =
      input.orderDiscountType === 'PERCENT'
        ? pct(base, Math.min(100, input.orderDiscountValue), step)
        : amount(input.orderDiscountValue);
  }
  orderDiscount = Math.max(0, Math.min(orderDiscount, base));

  const serviceCharge = Math.max(0, amount(input.serviceCharge));
  const afterDiscount = base - orderDiscount + serviceCharge;
  let netAmount: number;
  let vatAmount: number;
  let total: number;
  if (input.pricesIncludeVat) {
    total = afterDiscount;
    vatAmount = roundToStep((total * input.vatRate) / (100 + input.vatRate), step);
    netAmount = total - vatAmount;
  } else {
    netAmount = afterDiscount;
    vatAmount = pct(netAmount, input.vatRate, step);
    total = netAmount + vatAmount;
  }

  const discountTotal = lineDiscountTotal + orderDiscount;
  const discountBase = subtotal + expressSurcharge;
  const discountPercent = discountBase > 0 ? (discountTotal / discountBase) * 100 : 0;

  const f = fromFils;
  return {
    lines: lines.map((l) => ({ gross: f(l.gross), discount: f(l.discount), net: f(l.net) })),
    subtotal: f(subtotal),
    lineDiscountTotal: f(lineDiscountTotal),
    expressSurcharge: f(expressSurcharge),
    orderDiscount: f(orderDiscount),
    serviceCharge: f(serviceCharge),
    discountTotal: f(discountTotal),
    discountBase: f(discountBase),
    discountPercent: Math.round(discountPercent * 100) / 100,
    netAmount: f(netAmount),
    vatAmount: f(vatAmount),
    total: f(total),
  };
}

/** VAT contained in a gross (VAT-inclusive) amount, proportional to an invoice. */
export function vatShare(amount: number, invoiceVat: number, invoiceTotal: number, currency?: CurrencyCode): number {
  const total = toFils(invoiceTotal);
  if (total === 0) return 0;
  return fromFils(roundToStep((toFils(amount) * toFils(invoiceVat)) / total, moneyStep(currency)));
}

/**
 * Split a wallet deduction between paid credit and bonus credit,
 * proportionally to the current balances.
 */
export function splitWalletUse(
  amount: number,
  paidBalance: number,
  bonusBalance: number,
  currency?: CurrencyCode,
): { paid: number; bonus: number } {
  const a = toFils(amount);
  const p = Math.max(0, toFils(paidBalance));
  const b = Math.max(0, toFils(bonusBalance));
  const totalBal = p + b;
  if (a <= 0 || totalBal <= 0) return { paid: 0, bonus: 0 };
  let paid = roundToStep((a * p) / totalBal, moneyStep(currency));
  paid = Math.min(paid, p);
  let bonus = a - paid;
  if (bonus > b) {
    paid += bonus - b;
    bonus = b;
  }
  return { paid: fromFils(paid), bonus: fromFils(bonus) };
}

export function sumBhd(values: Array<number | string | null | undefined>): number {
  return fromFils(values.reduce<number>((s, v) => s + toFils(v as number), 0));
}

export function subBhd(a: number, b: number): number {
  return fromFils(toFils(a) - toFils(b));
}

export function addBhd(a: number, b: number): number {
  return fromFils(toFils(a) + toFils(b));
}

export function mulBhd(a: number, factor: number, currency?: CurrencyCode): number {
  return fromFils(roundToStep(toFils(a) * factor, moneyStep(currency)));
}
