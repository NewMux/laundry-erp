/**
 * GCC currencies and Arabic through the API: a shop's currency (starting prices, 2-decimal
 * rounding, the customer app's minor units, phone numbers, and the lock once money has moved),
 * Arabic and bilingual receipts, documents and messages, Arabic error messages, and each user's
 * own screen language.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { bhDate } from '@laundry/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createPrisma } from '../src/lib/prisma';
import { translator } from '../src/lib/t';
import { invoiceData } from '../src/modules/documents.routes';
import { taxInvoiceHtml, type InvoiceData } from '../src/pdf/templates';
import { ensurePlans } from '../src/seed/tenant-setup';
import { Client, catalog, createShop, loginAs } from './helpers';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  prisma = createPrisma();
  await ensurePlans(prisma);
  app = await buildApp(prisma, loadConfig({ isTest: true }));
  await app.ready();
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

/** The same signed-in user, asking for Arabic messages. */
function inArabic(c: Client): Client {
  const ar = new Client(app);
  ar.cookies = c.cookies;
  ar.headers = { 'x-lang': 'ar' };
  return ar;
}
const ARABIC = /[؀-ۿ]/;

describe('a shop in Saudi riyals', () => {
  it('starts in SAR at 15% VAT, with prices converted from the BHD list and names in Arabic', async () => {
    const shop = await createShop(prisma, { currency: 'SAR' });
    const owner = await loginAs(app, shop.slug, 'owner');
    const s = (await owner.get('/api/settings')).json;
    expect(s.settings).toMatchObject({ currency: 'SAR', vatRate: 15 });
    expect(s.currencyLocked).toBe(false);

    const pos = (await owner.get('/api/catalog/pos')).json;
    const thobe = pos.items.find((i: { imageKey: string }) => i.imageKey === 'thobe');
    const washIron = pos.services.find((x: { name: string }) => x.name === 'Wash & Iron');
    expect([thobe.nameAr, washIron.nameAr]).toEqual(['ثوب', 'غسيل وكي']);
    const price = pos.prices.find((p: { itemTypeId: string; serviceTypeId: string }) => p.itemTypeId === thobe.id && p.serviceTypeId === washIron.id);
    expect(price.price).toBe(4); // 0.400 BHD in the template
    expect(pos.packages.map((p: { name: string }) => p.name)).toContain('Pay SAR 200, get SAR 250');
  });

  it('rounds discounts and VAT to whole halalas', async () => {
    const shop = await createShop(prisma, { currency: 'SAR' });
    const owner = await loginAs(app, shop.slug, 'owner');
    const cat = await catalog(owner);
    // 3 × 1.50 = 4.50; 7% off is 0.315 → 0.32; VAT 15% of 4.18 is 0.627 → 0.63.
    const r = await owner.post('/api/orders', {
      items: [{ itemTypeId: cat.item('ghutra'), serviceTypeId: cat.service('Iron Only'), quantity: 3 }],
      orderDiscountType: 'PERCENT',
      orderDiscountValue: 7,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const o = r.json.order;
    expect([Number(o.subtotal), Number(o.discountTotal), Number(o.vatAmount), Number(o.total)]).toEqual([4.5, 0.32, 0.63, 4.81]);
  });

  it('rounds an amount typed with a third decimal, and reads Saudi mobile numbers', async () => {
    const shop = await createShop(prisma, { currency: 'SAR' });
    const owner = await loginAs(app, shop.slug, 'owner');
    const cats = (await owner.get('/api/finance/categories')).json.categories;
    const supplies = cats.find((c: { name: string }) => c.name === 'Detergents & Supplies');
    const exp = await owner.post('/api/finance/expenses', { categoryId: supplies.id, amount: 10.005, date: bhDate(), method: 'CASH' });
    expect(exp.status, JSON.stringify(exp.json)).toBe(200);
    expect(Number(exp.json.expense.amount)).toBe(10.01);

    const c = await owner.post('/api/customers', { name: 'Faisal', mobile: '050 123 4567' });
    expect(c.status, JSON.stringify(c.json)).toBe(200);
    expect(c.json.customer.mobile).toBe('966501234567');
  });

  it('lets the currency change until money has moved, then refuses (in Arabic when asked)', async () => {
    const shop = await createShop(prisma, { currency: 'SAR' });
    const owner = await loginAs(app, shop.slug, 'owner');
    const current = (await owner.get('/api/settings')).json.settings;
    expect((await owner.put('/api/settings/preferences', { ...current, currency: 'AED' })).status).toBe(200);
    const cat = await catalog(owner);
    expect((await owner.post('/api/orders', { items: [{ itemTypeId: cat.item('thobe'), serviceTypeId: cat.service('Wash & Iron'), quantity: 1 }] })).status).toBe(200);
    expect((await owner.get('/api/settings')).json.currencyLocked).toBe(true);

    const refused = await inArabic(owner).put('/api/settings/preferences', { ...current, currency: 'KWD' });
    expect(refused.status).toBe(409);
    expect(refused.json.error.code).toBe('CURRENCY_LOCKED');
    expect(refused.json.error.message).toMatch(ARABIC);
    expect((await owner.get('/api/settings')).json.settings.currency).toBe('AED');
  });

  it("sends the customer app its prices in halalas, with the shop's currency", async () => {
    const shop = await createShop(prisma, { currency: 'SAR' });
    const owner = await loginAs(app, shop.slug, 'owner');
    const current = (await owner.get('/api/settings')).json.settings;
    const saved = await owner.put('/api/settings/preferences', { ...current, customerApp: { ...current.customerApp, enabled: true } });
    const r = await app.inject({ method: 'GET', url: `/api/v1/laundries/by-code/${saved.json.customerCode}` });
    expect(r.statusCode).toBe(200);
    const laundry = r.json();
    expect(laundry.currency).toEqual({ code: 'SAR', decimals: 2, symbol: { en: 'SAR', ar: 'ر.س' } });
    const cat = await catalog(owner);
    const thobe = laundry.garments.find((g: { name: { en: string } }) => g.name.en === 'Thobe');
    expect(thobe.prices[cat.service('Wash & Iron')]).toBe(400); // 4.00 SAR
    expect(thobe.name.ar).toBe('ثوب');
  });
});

describe('Arabic', () => {
  it('answers errors in Arabic when the screen is in Arabic, and in English otherwise', async () => {
    const shop = await createShop(prisma);
    const owner = await loginAs(app, shop.slug, 'owner');
    const ar = inArabic(owner);

    const missing = await ar.get('/api/orders/no-such-order');
    expect(missing.status).toBe(404);
    expect(missing.json.error).toMatchObject({ code: 'NOT_FOUND', message: 'لم يتم العثور على الطلب' });
    expect((await owner.get('/api/orders/no-such-order')).json.error.message).toBe('Order not found');

    const invalid = await ar.post('/api/customers', { name: 'X', mobile: '1' });
    expect(invalid.status).toBe(400);
    expect(invalid.json.error.code).toBe('VALIDATION');
    expect(invalid.json.error.message).toMatch(ARABIC);
  });

  it("keeps each user's own screen language", async () => {
    const shop = await createShop(prisma);
    const cashier = await loginAs(app, shop.slug, 'cashier');
    expect((await cashier.get('/api/auth/me')).json.user.language).toBeNull();
    expect((await cashier.put('/api/auth/language', { language: 'ar' })).status).toBe(200);
    expect((await cashier.get('/api/auth/me')).json.user.language).toBe('ar');
    // Another user of the same shop is not affected.
    const owner = await loginAs(app, shop.slug, 'owner');
    expect((await owner.get('/api/auth/me')).json.user.language).toBeNull();
  });

  it("prints receipts and writes messages in the shop's documents language", async () => {
    const shop = await createShop(prisma, { documentLanguage: 'ar' });
    const owner = await loginAs(app, shop.slug, 'owner');
    const cat = await catalog(owner);
    const customer = (await owner.post('/api/customers', { name: 'Ahmed', mobile: '33112244' })).json.customer;
    const order = (
      await owner.post('/api/orders', { customerId: customer.id, items: [{ itemTypeId: cat.item('thobe'), serviceTypeId: cat.service('Wash & Iron'), quantity: 2 }] })
    ).json.order;

    const print = (await owner.get(`/api/orders/${order.id}/print`)).json;
    expect(print.shop).toMatchObject({ currency: 'BHD', language: 'ar' });
    expect(print.order.items[0]).toMatchObject({ itemName: 'ثوب', serviceName: 'غسيل وكي' });
    // The A4 tax invoice names its lines the same way.
    const invoice = (lang: 'ar' | 'both') => invoiceData(shop.db, order.id, translator(lang), lang);
    expect((await invoice('ar')).items[0].description).toBe('ثوب — غسيل وكي');
    expect((await invoice('both')).items[0].description).toBe('Thobe / ثوب — Wash & Iron / غسيل وكي');

    const wa = (await owner.get(`/api/orders/${order.id}/whatsapp?type=receipt`)).json;
    expect(wa.text).toMatch(/^عزيزنا Ahmed، شكرًا لطلبك رقم/);
    expect(wa.text).toContain('د.ب');

    // Both languages: English and Arabic names side by side.
    const settings = (await owner.get('/api/settings')).json.settings;
    expect((await owner.put('/api/settings/preferences', { ...settings, documentLanguage: 'both' })).status).toBe(200);
    expect((await owner.get(`/api/orders/${order.id}/print`)).json.order.items[0].itemName).toBe('Thobe / ثوب');
  });

  it("shows sold lines under the catalogue's Arabic names on the dashboard, the board and the sales reports", async () => {
    const shop = await createShop(prisma);
    const owner = await loginAs(app, shop.slug, 'owner');
    const cat = await catalog(owner);
    const r = await owner.post('/api/orders', { items: [{ itemTypeId: cat.item('thobe'), serviceTypeId: cat.service('Wash & Iron'), quantity: 2 }] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);

    const month = (await owner.get('/api/dashboard')).json.month;
    expect(month.topItems[0]).toMatchObject({ name: 'Thobe', nameAr: 'ثوب', pieces: 2 });
    expect(month.topServices[0]).toMatchObject({ name: 'Wash & Iron', nameAr: 'غسيل وكي' });

    const received = (await owner.get('/api/tracking/board')).json.columns.RECEIVED;
    expect(received[0].items[0]).toMatchObject({ itemName: 'Thobe', itemNameAr: 'ثوب', quantity: 2 });

    // Reports are written in the request's language.
    const report = async (c: Client, key: string) => (await c.get(`/api/reports/${key}?from=${bhDate()}&to=${bhDate()}`)).json.tables[0].rows[0].name;
    expect(await report(inArabic(owner), 'sales-by-service')).toBe('غسيل وكي');
    expect(await report(inArabic(owner), 'sales-by-item')).toBe('ثوب');
    expect(await report(owner, 'sales-by-service')).toBe('Wash & Iron');
  });

  it('lays out Arabic invoices right to left, and bilingual ones left to right with both labels', () => {
    const d: InvoiceData = {
      orderNo: 7,
      createdAt: new Date('2026-12-05T08:00:00Z'),
      status: 'RECEIVED',
      customer: { name: 'Ahmed', mobile: '966501234567' },
      items: [{ lineNo: 1, description: 'ثوب — غسيل وكي', quantity: 2, unitLabel: '2', unitPrice: 4, discount: 0, net: 8 }],
      subtotal: 8,
      expressSurcharge: 0,
      discountTotal: 0,
      netAmount: 8,
      vatRate: 15,
      vatAmount: 1.2,
      total: 9.2,
      paidAmount: 0,
      balanceDue: 9.2,
      pricesIncludeVat: false,
      payments: [],
    };
    const shop = { name: 'Clean', vatNumber: '300000000000003', currency: 'SAR' as const };
    const ar = taxInvoiceHtml({ ...shop, language: 'ar' }, d, translator('ar'));
    expect(ar).toContain('<html lang="ar" dir="rtl">');
    expect(ar).toContain('فاتورة ضريبية');
    expect(ar).toContain('الإجمالي (ر.س)');
    expect(ar).toContain('9.20');
    const both = taxInvoiceHtml({ ...shop, language: 'both' }, d, translator('both'));
    expect(both).toContain('<html lang="en" dir="ltr">');
    expect(both).toContain('Tax Invoice / \u2067فاتورة ضريبية\u2069');
    expect(both).toContain('Total (SAR) / \u2067الإجمالي (SAR)\u2069');
  });
});
