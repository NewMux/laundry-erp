/** The marketplace, drivers, rewards and fees in the other Gulf countries: their money, their clock, their areas and addresses. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { AREAS, COUNTRY_CODES, addDays, addMonths, bhDate, type CurrencyCode } from '@laundry/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { inShop } from '../src/lib/request-context';
import { createPrisma } from '../src/lib/prisma';
import type { PushMessage } from '../src/lib/push';
import { feesByMonth } from '../src/modules/growth.service';
import { ensurePlans, ensureSuperAdmin } from '../src/seed/tenant-setup';
import { Client, catalog, createShop, loginAs } from './helpers';

const OTP = '424242';
let app: FastifyInstance;
let prisma: PrismaClient;
let admin: Client;
const sent: PushMessage[] = [];

beforeAll(async () => {
  prisma = createPrisma();
  await ensurePlans(prisma);
  await ensureSuperAdmin(prisma, 'admin@newmux.test', 'AdminPass123!');
  app = await buildApp(prisma, loadConfig({ isTest: true, customerOtpDevCode: OTP, publicSignup: true }));
  app.config.pushSend = async (m) => {
    sent.push(...m);
    return m.map(() => ({ status: 'ok' as const }));
  };
  await app.ready();
  admin = await new Client(app).login(null, 'admin@newmux.test', 'AdminPass123!');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function v1(method: InjectOptions['method'], url: string, body?: unknown, token?: string) {
  const res = await app.inject({ method, url: `/api/v1${url}`, payload: body as object | undefined, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.statusCode, json: String(res.headers['content-type'] ?? '').includes('json') ? res.json() : null };
}
let seq = Date.now() % 100000;
const phoneIn = (dial: string, digits: number) => `+${dial}${String(5 * 10 ** (digits - 1) + seq++)}`;

async function shopIn(currency: CurrencyCode, customerApp: Record<string, unknown> = {}) {
  const shop = await createShop(prisma, { currency });
  const owner = await loginAs(app, shop.slug, 'owner');
  const settings = (await owner.get('/api/settings')).json.settings;
  const saved = await owner.put('/api/settings/preferences', {
    ...settings,
    customerApp: { ...settings.customerApp, enabled: true, pickup: { enabled: true, fee: 5 }, delivery: { enabled: true, fee: 5 }, ...customerApp },
  });
  expect(saved.status, JSON.stringify(saved.json)).toBe(200);
  return { ...shop, owner, code: saved.json.customerCode as string, cat: await catalog(owner), referral: settings.customerApp.referral };
}
const page = (area: string, serves: string[] = []) => ({ enabled: true, content: { area, serves, tagline: 'Back the next day' } });

describe('the marketplace in every Gulf country', () => {
  it('has areas for all six, each under its own country', () => {
    for (const c of COUNTRY_CODES) expect(AREAS.filter((a) => a.country === c).length, c).toBeGreaterThan(15);
    expect(new Set(AREAS.map((a) => a.id)).size).toBe(AREAS.length);
  });

  it('lists a Riyadh laundry under Saudi Arabia only, with prices in riyals', async () => {
    const shop = await shopIn('SAR');
    const mine = (await shop.owner.get('/api/marketplace')).json;
    expect(mine.areas.every((a: { country: string }) => a.country === 'SA')).toBe(true);
    expect((await shop.owner.put('/api/marketplace/listing', page('manama'))).json.error.code).toBe('WRONG_AREA');
    const sent = await shop.owner.put('/api/marketplace/listing', page('sa_riyadh_north', ['sa_diriyah']));
    expect(sent.status, JSON.stringify(sent.json)).toBe(200);
    await admin.post(`/api/platform/marketplace/${shop.tenant.id}/approve`, { submittedAt: sent.json.listing.submittedAt });

    const saudi = (await v1('GET', '/market?country=SA')).json;
    const card = saudi.laundries.find((l: { code: string }) => l.code === shop.code);
    expect(card).toMatchObject({ country: 'SA', currency: { code: 'SAR', decimals: 2 }, hours: { timeZone: 'Asia/Riyadh' }, area: { name: { ar: 'شمال الرياض' } } });
    expect(card.fromPrice % 5).toBe(0); // whole halalas from the SAR price list, not thousandths
    expect(card.fromPrice).toBeLessThan(2000);
    expect(saudi.countries.find((c: { id: string }) => c.id === 'SA').count).toBeGreaterThan(0);
    expect(saudi.countries).toHaveLength(6);
    const bahrain = (await v1('GET', '/market?country=BH')).json;
    expect(bahrain.laundries.some((l: { code: string }) => l.code === shop.code)).toBe(false);

    const html = (await app.inject({ url: `/l/${shop.code}?lang=en` })).payload;
    expect(html).toContain('Currency: SAR');
    expect(html).not.toContain('BHD');

    // A different country means different areas: the page comes down until the owner picks new ones.
    const s = (await shop.owner.get('/api/settings')).json.settings;
    expect((await shop.owner.put('/api/settings/preferences', { ...s, currency: 'KWD' })).status).toBe(200);
    expect((await v1('GET', `/market/${shop.code}`)).status).toBe(404);
  });

  it('opens an account in the owner’s country', async () => {
    const phone = phoneIn('965', 8);
    await v1('POST', '/business/signup/code', { phone });
    const r = await v1('POST', '/business/signup', { shopName: 'Salmiya Laundry', ownerName: 'Bader', area: 'kw_salmiya', phone, otp: OTP, email: `kw${Date.now()}@shop.test`, password: 'password123' });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const me = (await v1('GET', '/business/me', undefined, r.json.token)).json;
    expect(me.tenant).toMatchObject({ address: 'Salmiya, Kuwait', settings: { currency: 'KWD', vatRate: 0 } });
  });
});

describe('ordering from a laundry in Dubai', () => {
  it('uses dirhams, UAE time and addresses without a block', async () => {
    const shop = await shopIn('AED', { lateCredit: 5, referral: { enabled: true, friend: 10, reward: 10, minOrder: 30 } });
    expect(shop.referral).toMatchObject({ friend: 10, reward: 10, minOrder: 30 }); // starting amounts scale with the currency
    await shop.owner.post('/api/growth/promos', { code: 'EID', kind: 'AMOUNT', value: 12.5, minOrder: 20 });
    await prisma.tenant.update({ where: { id: shop.tenant.id }, data: { commissionPercent: 7, commissionOn: 'APP' } });

    const phone = phoneIn('971', 9);
    await v1('POST', '/auth/otp', { phone, laundryCode: shop.code });
    const signIn = await v1('POST', '/auth/verify', { phone, laundryCode: shop.code, otp: OTP });
    expect(signIn.json.laundry).toMatchObject({ lateCredit: 500, referral: { friend: 1000, minOrder: 3000 }, hours: { timeZone: 'Asia/Dubai' } });
    const token = signIn.json.session.token;
    const at = `/laundries/${shop.tenant.id}`;
    await v1('PATCH', `${at}/profile`, { name: 'Omar' }, token);
    await v1('POST', '/push-tokens', { token: `ExponentPushToken[dubai${Date.now()}]`, platform: 'ios', lang: 'ar' }, token);
    const address = await v1('POST', `${at}/addresses`, { label: 'Home', area: 'Al Barsha', road: 'Sheikh Zayed Road', building: 'Tower 2' }, token);
    expect(address.status, JSON.stringify(address.json)).toBe(200);

    const lines = [{ garmentId: shop.cat.item('thobe'), service: shop.cat.service('Wash & Iron'), quantity: 10 }];
    const handover = { inbound: 'pickup', outbound: 'delivery' };
    const quote = await v1('POST', `${at}/quote`, { lines, express: false, handover, code: 'eid' }, token);
    expect(quote.json.code).toEqual({ code: 'EID', ok: true });
    expect(quote.json.totals.discount).toBe(1250);

    const day = addDays(bhDate(new Date(), 4), 1);
    const placed = await v1('POST', `${at}/orders`, {
      lines, express: false, handover, code: 'EID', addressId: address.json.id, paymentMethod: 'cash_counter', idempotencyKey: `dubai-${Date.now()}`,
      pickupSlot: { date: day, slotId: 'morning' }, deliverySlot: { date: addDays(day, 5), slotId: 'evening' },
    }, token);
    expect(placed.status, JSON.stringify(placed.json)).toBe(200);
    expect(placed.json.totals.total).toBe(quote.json.totals.total);

    // Received and finished, but the delivery slot (16:00–20:00 in Dubai) is long gone.
    const id = placed.json.id;
    expect((await shop.owner.post(`/api/orders/${id}/receive-app`)).status).toBe(200);
    expect((await shop.owner.post(`/api/orders/${id}/status`, { status: 'READY' })).status).toBe(200);
    await prisma.order.update({ where: { id }, data: { deliverySlot: { date: addDays(day, -5), slotId: 'evening', startHour: 16, endHour: 20, label: { en: 'Evening', ar: 'مساءً' } } } });
    expect((await shop.owner.post(`/api/deliveries/${id}/start`)).status).toBe(200);
    const unpaid = await shop.owner.post(`/api/deliveries/${id}/delivered`, { name: 'Omar' });
    expect(unpaid.json.error).toMatchObject({ code: 'BALANCE_DUE' });
    expect(unpaid.json.error.message).toMatch(/^Collect AED \d+\.\d\d first$/);
    const done = await shop.owner.post(`/api/deliveries/${id}/delivered`, { name: 'Omar', payWith: 'CASH' });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(sent.find((m) => m.title === 'نعتذر عن التأخير')?.body).toContain('د.إ');

    const seen = await v1('GET', `${at}/orders/${id}`, undefined, token);
    expect(seen.json.lateCredit).toBe(500);
    const o = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(Number(o.commission)).toBeGreaterThan(0);
    expect((Number(o.commission) * 100) % 1).toBeCloseTo(0, 6);

    // 20:30 UTC on the last day of a month is already the next month in Dubai (and not yet in Bahrain).
    const month = '2026-03';
    await prisma.order.update({ where: { id }, data: { deliveredAt: new Date('2026-02-28T20:30:00Z') } });
    expect((await feesByMonth(prisma, shop.tenant.id)).map((f) => f.month)).toEqual([month]);
    const fees = (await admin.get(`/api/platform/fees?month=${month}`)).json;
    expect(fees.totals.map((t: { currency: string }) => t.currency)).toContain('AED');
    expect(addMonths(month, 0)).toBe(month);
  });

  it('needs the block in Kuwait, where addresses have one', async () => {
    const shop = await shopIn('KWD');
    const phone = phoneIn('965', 8);
    await v1('POST', '/auth/otp', { phone, laundryCode: shop.code });
    const token = (await v1('POST', '/auth/verify', { phone, laundryCode: shop.code, otp: OTP })).json.session.token;
    const a = { label: 'Home', area: 'Salmiya', road: 'Street 4', building: '12' };
    expect((await v1('POST', `/laundries/${shop.tenant.id}/addresses`, a, token)).status).toBe(400);
    expect((await v1('POST', `/laundries/${shop.tenant.id}/addresses`, { ...a, block: '10' }, token)).status).toBe(200);
  });
});

it('starts the day by the shop’s clock', () => {
  const late = new Date('2026-05-01T20:30:00Z'); // 23:30 in Riyadh, 00:30 in Dubai
  expect(inShop('SAR', () => bhDate(late))).toBe('2026-05-01');
  expect(inShop('AED', () => bhDate(late))).toBe('2026-05-02');
  expect(inShop('OMR', () => bhDate(late))).toBe('2026-05-02');
});
