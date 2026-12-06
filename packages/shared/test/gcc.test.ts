/** GCC currencies (2- and 3-decimal rounding and formatting), GCC phone numbers, and Arabic helpers. */
import { describe, expect, it } from 'vitest';
import {
  CURRENCIES,
  bilingualTranslator,
  calcOrder,
  createTranslator,
  currencyInfo,
  formatMobile,
  formatMoney,
  normalizeMobile,
  parseSettings,
  roundMoney,
  shopText,
  splitWalletUse,
  vatShare,
} from '../src';

const LRI = '⁦';
const PDI = '⁩';
const NBSP = ' ';
const base = { express: false, expressSurchargeType: 'PERCENT' as const, expressSurchargeValue: 50, pricesIncludeVat: false };
/** True when the amount has no more decimals than the currency allows. */
const fits = (v: number, decimals: number) => Number.isInteger(Math.round(v * 1000) / 10 ** (3 - decimals));

describe('GCC currencies', () => {
  it('knows the six currencies, with the same decimals and symbols as the customer app', () => {
    expect(Object.keys(CURRENCIES)).toEqual(['BHD', 'SAR', 'AED', 'KWD', 'QAR', 'OMR']);
    expect(Object.values(CURRENCIES).map((c) => `${c.code}:${c.decimals}:${c.symbol.ar}`)).toEqual([
      'BHD:3:د.ب',
      'SAR:2:ر.س',
      'AED:2:د.إ',
      'KWD:3:د.ك',
      'QAR:2:ر.ق',
      'OMR:3:ر.ع',
    ]);
    expect(currencyInfo('XYZ').code).toBe('BHD');
    expect(currencyInfo(undefined).code).toBe('BHD');
  });

  it('formats each currency with its own decimals', () => {
    expect(formatMoney(1234.5, 'SAR')).toBe('SAR 1,234.50');
    expect(formatMoney(1234.5, 'KWD')).toBe('KWD 1,234.500');
    expect(formatMoney(-0.1, 'AED', { withCurrency: false })).toBe('-0.10');
    expect(formatMoney(10.005, 'QAR')).toBe('QAR 10.01');
    expect(formatMoney(0, 'OMR')).toBe('OMR 0.000');
  });

  it('writes Arabic amounts number first, symbol after, with the number kept left to right', () => {
    expect(formatMoney(1234.5, 'BHD', { lang: 'ar' })).toBe(`${LRI}1,234.500${PDI}${NBSP}د.ب`);
    expect(formatMoney(-2.5, 'SAR', { lang: 'ar', withCurrency: false })).toBe(`${LRI}-2.50${PDI}`);
  });

  it('rounds to what the currency can express', () => {
    expect(roundMoney(0.125, 'SAR')).toBe(0.13);
    expect(roundMoney(0.125, 'BHD')).toBe(0.125);
    expect(roundMoney(-0.125, 'AED')).toBe(-0.13);
  });
});

describe('order totals in a 2-decimal currency', () => {
  it('rounds VAT to halalas where BHD keeps fils', () => {
    const line = [{ unitPrice: 9.99, unit: 'PIECE' as const, quantity: 1 }];
    const sar = calcOrder({ ...base, vatRate: 15, currency: 'SAR', lines: line });
    expect(sar.vatAmount).toBe(1.5); // 1.4985
    expect(sar.total).toBe(11.49);
    const bhd = calcOrder({ ...base, vatRate: 15, lines: line });
    expect(bhd.vatAmount).toBe(1.499);
  });

  it('keeps every figure to 2 decimals: m² prices, percentages, surcharge, VAT included in prices', () => {
    const r = calcOrder({
      ...base,
      currency: 'SAR',
      vatRate: 15,
      express: true,
      expressSurchargeValue: 33,
      orderDiscountType: 'PERCENT',
      orderDiscountValue: 7,
      lines: [
        { unitPrice: 12.5, unit: 'SQM', quantity: 1, area: 2.35 }, // 29.375
        { unitPrice: 3.33, unit: 'PIECE', quantity: 1, discountType: 'PERCENT', discountValue: 10 }, // 0.333 off
      ],
    });
    expect(r.lines.map((l) => [l.gross, l.discount])).toEqual([
      [29.38, 0],
      [3.33, 0.33],
    ]);
    for (const v of [r.subtotal, r.expressSurcharge, r.orderDiscount, r.netAmount, r.vatAmount, r.total]) expect(fits(v, 2), String(v)).toBe(true);

    const incl = calcOrder({ ...base, currency: 'AED', vatRate: 15, pricesIncludeVat: true, lines: [{ unitPrice: 10, unit: 'PIECE', quantity: 1 }] });
    expect(incl).toMatchObject({ total: 10, vatAmount: 1.3, netAmount: 8.7 });
  });

  it('splits wallet payments and VAT shares in whole halalas', () => {
    expect(splitWalletUse(1, 1, 2, 'SAR')).toEqual({ paid: 0.33, bonus: 0.67 });
    expect(splitWalletUse(1, 1, 2)).toEqual({ paid: 0.333, bonus: 0.667 });
    expect(vatShare(5, 1.5, 11.5, 'SAR')).toBe(0.65);
    expect(vatShare(5, 1.5, 11.5)).toBe(0.652);
  });
});

describe('GCC phone numbers', () => {
  const sa = CURRENCIES.SAR.country;
  it('completes local numbers with the shop country, with or without the trunk zero', () => {
    expect(normalizeMobile('050 123 4567', sa)).toBe('966501234567');
    expect(normalizeMobile('50 123 4567', sa)).toBe('966501234567');
    expect(normalizeMobile('+966 50 123 4567', sa)).toBe('966501234567');
    expect(normalizeMobile('0501234567', CURRENCIES.AED.country)).toBe('971501234567');
    expect(normalizeMobile('5123 4567', CURRENCIES.KWD.country)).toBe('96551234567');
  });

  it('keeps Bahrain as the default, reads Arabic-Indic digits, and leaves foreign numbers alone', () => {
    expect(normalizeMobile('٣٣١١ ٢٢٣٣')).toBe('97333112233');
    expect(normalizeMobile('+966 50 123 4567')).toBe('966501234567');
    expect(normalizeMobile('3311 2233', sa)).toBe('33112233');
  });

  it('formats every GCC number in groups', () => {
    expect(formatMobile('966501234567')).toBe('+966 50 123 4567');
    expect(formatMobile('96551234567')).toBe('+965 5123 4567');
    expect(formatMobile('97333112233')).toBe('+973 3311 2233');
    expect(formatMobile('447700900123')).toBe('+447700900123');
  });
});

describe('Arabic helpers', () => {
  const en = createTranslator({ print: { total: 'Total', vat: 'VAT {{rate}}%', tel: 'Tel' } });
  const ar = createTranslator({ print: { total: 'الإجمالي', vat: 'الضريبة {{rate}}%' } }, { print: { tel: 'Tel' } });

  it('falls back to English for a missing Arabic text, and to the key last', () => {
    expect(ar('print.vat', { rate: 10 })).toBe('الضريبة 10%');
    expect(ar('print.tel')).toBe('Tel');
    expect(ar('print.nothing')).toBe('print.nothing');
  });

  it('prints both languages side by side, and an identical text once', () => {
    const both = bilingualTranslator(en, ar);
    expect(both('print.total')).toBe('Total / \u2067الإجمالي\u2069');
    expect(both('print.tel')).toBe('Tel');
  });

  it("shows an unchanged default shop text in the documents language, and the shop's own text as written", () => {
    const s = parseSettings({});
    expect(s.currency).toBe('BHD');
    expect(s.documentLanguage).toBe('en');
    expect(shopText(s.receipt.footer, 'receiptFooter', 'en')).toBe('Thank you for your visit!');
    expect(shopText(s.receipt.footer, 'receiptFooter', 'ar')).toBe('شكرًا لزيارتكم!');
    expect(shopText(s.receipt.footer, 'receiptFooter', 'both')).toBe('Thank you for your visit!\nشكرًا لزيارتكم!');
    expect(shopText('Come again', 'receiptFooter', 'ar')).toBe('Come again');
  });
});
