/** Marketplace: a laundry is only shown once its owner opts in and Ghassla approves; search, offers, reviews, public page. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { addDays, bhDate } from '@laundry/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createPrisma } from '../src/lib/prisma';
import { ensurePlans, ensureSuperAdmin } from '../src/seed/tenant-setup';
import { Client, catalog, createShop, loginAs, uniq } from './helpers';

const OTP = '424242';
let app: FastifyInstance;
let prisma: PrismaClient;
let admin: Client;

beforeAll(async () => {
  prisma = createPrisma();
  await ensurePlans(prisma);
  await ensureSuperAdmin(prisma, 'admin@newmux.test', 'AdminPass123!');
  app = await buildApp(prisma, loadConfig({ isTest: true, customerOtpDevCode: OTP }));
  await app.ready();
  admin = await new Client(app).login(null, 'admin@newmux.test', 'AdminPass123!');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function v1(method: InjectOptions['method'], url: string, body?: unknown, token?: string) {
  const res = await app.inject({ method, url: `/api/v1${url}`, payload: body as object | undefined, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.statusCode, json: String(res.headers['content-type'] ?? '').includes('json') ? res.json() : null, headers: res.headers };
}

let seq = 0;
const newPhone = () => `+9736${String(Date.now() % 1000).padStart(3, '0')}${String(seq++ % 10000).padStart(4, '0')}`;
const content = (over: object = {}) => ({ area: 'riffa', serves: ['isa_town'], tagline: 'Pressed by hand', taglineAr: 'كي باليد', about: 'Family laundry <b>since</b> 1990', aboutAr: '', ...over });

async function shopWithApp() {
  const shop = await createShop(prisma);
  const owner = await loginAs(app, shop.slug, 'owner');
  const current = (await owner.get('/api/settings')).json.settings;
  const saved = await owner.put('/api/settings/preferences', { ...current, customerApp: { ...current.customerApp, enabled: true } });
  return { ...shop, owner, code: saved.json.customerCode as string, cat: await catalog(owner) };
}
type Shop = Awaited<ReturnType<typeof shopWithApp>>;

async function approve(shop: Shop) {
  const { listing } = (await shop.owner.get('/api/marketplace')).json;
  return admin.post(`/api/platform/marketplace/${shop.tenant.id}/approve`, { submittedAt: listing.submittedAt });
}
async function listedShop(over: object = {}) {
  const shop = await shopWithApp();
  expect((await shop.owner.put('/api/marketplace/listing', { enabled: true, content: content(over) })).status).toBe(200);
  expect((await approve(shop)).status).toBe(200);
  return shop;
}
async function signIn(code: string, phone = newPhone(), name = 'Fatima Ali') {
  await v1('POST', '/auth/otp', { phone, laundryCode: code });
  const r = await v1('POST', '/auth/verify', { phone, laundryCode: code, otp: OTP });
  const token = r.json.session.token as string;
  await v1('PATCH', `/laundries/${r.json.laundry.id}/profile`, { name }, token);
  return { token, laundryId: r.json.laundry.id as string, phone };
}
const codes = async (qs = '') => ((await v1('GET', `/market${qs}`)).json.laundries as { code: string }[]).map((l) => l.code);

/** An app order taken all the way to handed over. */
async function deliverOneOrder(shop: Shop, me: { token: string; laundryId: string }) {
  const line = { garmentId: shop.cat.item('thobe'), service: shop.cat.service('Wash & Iron'), quantity: 1 };
  const placed = await v1('POST', `/laundries/${me.laundryId}/orders`, { lines: [line], express: false, handover: { inbound: 'dropoff', outbound: 'collect' }, notes: '', paymentMethod: 'cash_counter', idempotencyKey: uniq('idem-key-') }, me.token);
  expect(placed.status, JSON.stringify(placed.json)).toBe(200);
  await prisma.order.update({ where: { id: placed.json.id }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
}

describe('getting listed', () => {
  it('needs the owner to opt in and Ghassla to approve', async () => {
    const shop = await shopWithApp();
    expect((await shop.owner.get('/api/marketplace')).json.listing.status).toBe('OFF');
    expect(await codes()).not.toContain(shop.code);

    const saved = await shop.owner.put('/api/marketplace/listing', { enabled: true, content: content() });
    expect(saved.json.listing).toMatchObject({ status: 'PENDING', visible: false });
    expect(await codes()).not.toContain(shop.code);
    expect((await v1('GET', `/market/${shop.code}`)).status).toBe(404);

    const queue = (await admin.get('/api/platform/marketplace')).json.listings;
    expect(queue.find((l: any) => l.tenantId === shop.tenant.id)).toMatchObject({ status: 'PENDING', code: shop.code });
    expect((await approve(shop)).status).toBe(200);
    expect((await shop.owner.get('/api/marketplace')).json.listing).toMatchObject({ status: 'LIVE', visible: true });
    expect(await codes()).toContain(shop.code);
  });

  it('keeps showing the approved text while an edit waits, and approves only what was read', async () => {
    const shop = await listedShop();
    await shop.owner.put('/api/marketplace/listing', { enabled: true, content: content({ tagline: 'First edit' }) });
    const seen = (await shop.owner.get('/api/marketplace')).json.listing;
    expect(seen.status).toBe('CHANGES_PENDING');
    expect((await v1('GET', `/market/${shop.code}`)).json.card.tagline.en).toBe('Pressed by hand');

    await new Promise((r) => setTimeout(r, 5));
    await shop.owner.put('/api/marketplace/listing', { enabled: true, content: content({ tagline: 'Second edit' }) });
    const stale = await admin.post(`/api/platform/marketplace/${shop.tenant.id}/approve`, { submittedAt: seen.submittedAt });
    expect(stale.status).toBe(409);
    expect((await approve(shop)).status).toBe(200);
    expect((await v1('GET', `/market/${shop.code}`)).json.card.tagline.en).toBe('Second edit');
  });

  it('sends a page back with a reason, and can take one down', async () => {
    const shop = await listedShop();
    await admin.post(`/api/platform/marketplace/${shop.tenant.id}/reject`, { reason: 'Wrong area', takeDown: true });
    expect((await shop.owner.get('/api/marketplace')).json.listing).toMatchObject({ status: 'REJECTED', rejectReason: 'Wrong area', live: null });
    expect((await v1('GET', `/market/${shop.code}`)).status).toBe(404);
  });

  it('hides a laundry that opts out, lapses, is suspended or turns the app off, and needs no new approval to return', async () => {
    const shop = await listedShop();
    await shop.owner.put('/api/marketplace/listing', { enabled: false, content: content() });
    expect(await codes()).not.toContain(shop.code);
    const back = await shop.owner.put('/api/marketplace/listing', { enabled: true, content: content() });
    expect(back.json.listing.status).toBe('LIVE');

    await prisma.tenant.update({ where: { id: shop.tenant.id }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
    expect(await codes()).not.toContain(shop.code);
    await prisma.tenant.update({ where: { id: shop.tenant.id }, data: { trialEndsAt: new Date(Date.now() + 86400_000) } });
    expect(await codes()).toContain(shop.code);
    await prisma.tenant.update({ where: { id: shop.tenant.id }, data: { status: 'SUSPENDED' } });
    expect((await v1('GET', `/market/${shop.code}`)).status).toBe(404);
  });

  it('cannot be turned on without the customer app, or by staff without the settings permission', async () => {
    const shop = await createShop(prisma);
    const owner = await loginAs(app, shop.slug, 'owner');
    expect((await owner.put('/api/marketplace/listing', { enabled: true, content: content() })).json.error.code).toBe('APP_OFF');
    const cashier = await loginAs(app, shop.slug, 'cashier');
    expect((await cashier.put('/api/marketplace/listing', { enabled: false, content: content() })).status).toBe(403);
    expect((await owner.post(`/api/platform/marketplace/${shop.tenant.id}/approve`, { submittedAt: new Date() })).status).toBe(403);
    expect((await owner.put('/api/marketplace/listing', { enabled: false, content: content({ area: 'atlantis' }) })).status).toBe(400);
  });
});

describe('finding a laundry', () => {
  it('searches name, tagline and offers, and filters by the areas a laundry is in or drives to', async () => {
    const word = uniq('zz');
    const shop = await listedShop({ area: 'hidd', serves: ['arad'], tagline: `Quick ${word}` });
    expect(await codes(`?q=${word.toUpperCase()}`)).toEqual([shop.code]);
    expect(await codes(`?q=${word}&area=arad`)).toEqual([shop.code]);
    expect(await codes(`?q=${word}&area=riffa`)).toEqual([]);
    const r = (await v1('GET', '/market')).json;
    expect(r.areas.find((a: any) => a.id === 'arad')).toMatchObject({ name: { en: 'Arad', ar: 'عراد' } });
    expect(r.laundries.find((l: any) => l.code === shop.code).fromPrice).toBeGreaterThan(0);
  });

  it('shows running offers only', async () => {
    const shop = await listedShop();
    const today = bhDate();
    await shop.owner.post('/api/marketplace/offers', { title: 'Running', titleAr: 'عرض', endsOn: today });
    await shop.owner.post('/api/marketplace/offers', { title: 'Ended', endsOn: addDays(today, -1) });
    await shop.owner.post('/api/marketplace/offers', { title: 'Paused', isActive: false });
    expect((await shop.owner.post('/api/marketplace/offers', { title: 'Backwards', startsOn: today, endsOn: addDays(today, -1) })).status).toBe(400);
    const page = (await v1('GET', `/market/${shop.code}`)).json;
    expect(page.offers.map((o: any) => o.title.en)).toEqual(['Running']);
    expect(page.card.offer.ar).toBe('عرض');
  });

  it("never leaks one shop's offers into another's hands", async () => {
    const [a, b] = [await listedShop(), await listedShop()];
    const { offer } = (await a.owner.post('/api/marketplace/offers', { title: 'Mine only' })).json;
    expect((await b.owner.put(`/api/marketplace/offers/${offer.id}`, { title: 'Stolen' })).status).toBe(404);
    await b.owner.del(`/api/marketplace/offers/${offer.id}`);
    expect((await a.owner.get('/api/marketplace')).json.offers).toHaveLength(1);
  });

  it('lets someone who found it join with the code on the page and order', async () => {
    const [first, found] = [await listedShop(), await listedShop()];
    const me = await signIn(first.code);
    const page = (await v1('GET', `/market/${found.code}`)).json;
    const joined = await v1('POST', '/laundries/join', { code: page.laundry.code }, me.token);
    expect(joined.status).toBe(200);
    expect(joined.json.laundry.id).toBe(page.laundry.id);
  });
});

describe('reviews', () => {
  it('come only from customers who got an order back, one each', async () => {
    const shop = await listedShop();
    const me = await signIn(shop.code);
    const path = `/laundries/${me.laundryId}/review`;
    expect((await v1('GET', path, undefined, me.token)).json).toEqual({ canReview: false, review: null });
    expect((await v1('PUT', path, { rating: 5 }, me.token)).json.error.code).toBe('not_available');
    await deliverOneOrder(shop, me);
    expect((await v1('PUT', path, { rating: 6 }, me.token)).status).toBe(400);
    expect((await v1('PUT', path, { rating: 5, comment: 'Lovely' }, me.token)).status).toBe(200);
    expect((await v1('PUT', path, { rating: 4, comment: 'Good' }, me.token)).status).toBe(200);
    const page = (await v1('GET', `/market/${shop.code}`)).json;
    expect(page.card.rating).toEqual({ average: 4, count: 1 });
    // First name only.
    expect(page.reviews[0]).toMatchObject({ name: 'Fatima', rating: 4, comment: 'Good' });
    expect(JSON.stringify(page)).not.toContain('Fatima Ali');
  });

  it('can be answered by the laundry, reported by customers and hidden only by Ghassla', async () => {
    const shop = await listedShop();
    const me = await signIn(shop.code);
    await deliverOneOrder(shop, me);
    await v1('PUT', `/laundries/${me.laundryId}/review`, { rating: 1, comment: 'rude words' }, me.token);
    const id = (await v1('GET', `/market/${shop.code}`)).json.reviews[0].id;
    expect((await shop.owner.put(`/api/marketplace/reviews/${id}/reply`, { reply: 'Sorry' })).status).toBe(200);
    expect((await v1('GET', `/market/${shop.code}`)).json.reviews[0].reply).toBe('Sorry');
    expect((await v1('POST', `/market/reviews/${id}/report`)).status).toBe(401);
    await v1('POST', `/market/reviews/${id}/report`, undefined, me.token);
    await v1('POST', `/market/reviews/${id}/report`, undefined, me.token);
    expect((await admin.get('/api/platform/marketplace')).json.reviews.find((r: any) => r.id === id).reports).toBe(1);
    expect((await shop.owner.patch(`/api/platform/reviews/${id}`, { hidden: true })).status).toBe(403);
    await admin.patch(`/api/platform/reviews/${id}`, { hidden: true });
    const page = (await v1('GET', `/market/${shop.code}`)).json;
    expect(page.reviews).toEqual([]);
    expect(page.card.rating.count).toBe(0);
  });

  it('go when the customer deletes their account', async () => {
    const shop = await listedShop();
    const me = await signIn(shop.code);
    await deliverOneOrder(shop, me);
    await v1('PUT', `/laundries/${me.laundryId}/review`, { rating: 5 }, me.token);
    expect((await v1('DELETE', '/account', undefined, me.token)).status).toBe(200);
    expect(await prisma.review.count({ where: { tenantId: shop.tenant.id } })).toBe(0);
  });
});

describe('public web page', () => {
  const page = (code: string, qs = '', headers = {}) => app.inject({ method: 'GET', url: `/l/${code}${qs}`, headers });

  it('shows prices in both languages and escapes what the owner typed', async () => {
    const shop = await listedShop();
    const en = await page(shop.code.toLowerCase());
    expect(en.statusCode).toBe(200);
    expect(en.headers['content-type']).toContain('text/html');
    expect(en.body).toContain('Pressed by hand');
    expect(en.body).toContain('0.400');
    expect(en.body).toContain('&lt;b&gt;since');
    expect(en.body).not.toContain('<script');
    const ar = await page(shop.code, '', { 'accept-language': 'ar-BH,ar;q=0.9' });
    expect(ar.body).toContain('dir="rtl"');
    expect(ar.body).toContain('كي باليد');
    expect((await page(shop.code, '?lang=en', { 'accept-language': 'ar' })).body).toContain('dir="ltr"');
  });

  it('says so when a laundry is not listed', async () => {
    const shop = await shopWithApp();
    const r = await page(shop.code);
    expect(r.statusCode).toBe(404);
    expect(r.body).toContain('not available');
    expect(r.body).not.toContain(shop.tenant.name);
  });
});
