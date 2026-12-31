/**
 * Drivers, the on-time promise, reported problems, promo and referral codes, repeat orders and Ghassla's fees.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { addDays, addMonths, bhDate, bhMonth, commissionOf, isLate, promiseOf } from '@laundry/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { runMorningAlerts } from '../src/jobs';
import { hashPassword } from '../src/lib/crypto';
import { createPrisma } from '../src/lib/prisma';
import type { PushMessage } from '../src/lib/push';
import { deliveryCode } from '../src/modules/growth.service';
import { runRepeatOrders } from '../src/modules/repeat.service';
import { ensurePlans, ensureSuperAdmin } from '../src/seed/tenant-setup';
import { Client, catalog, createShop, loginAs } from './helpers';

const OTP = '424242';
let app: FastifyInstance;
let prisma: PrismaClient;
let sent: PushMessage[] = [];

beforeAll(async () => {
  prisma = createPrisma();
  await ensurePlans(prisma);
  await ensureSuperAdmin(prisma, 'admin@newmux.test', 'AdminPass123!');
  app = await buildApp(prisma, loadConfig({ isTest: true, customerOtpDevCode: OTP }));
  app.config.pushSend = async (m) => {
    sent.push(...m);
    return m.map(() => ({ status: 'ok' as const }));
  };
  await app.ready();
});
beforeEach(() => {
  sent = [];
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function v1(method: InjectOptions['method'], url: string, body?: unknown, token?: string) {
  const res = await app.inject({ method, url: `/api/v1${url}`, payload: body as object | undefined, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.statusCode, json: String(res.headers['content-type'] ?? '').includes('json') ? res.json() : null };
}

let seq = 0;
const newPhone = () => `+9736${String(Date.now() % 1000).padStart(3, '0')}${String(seq++).padStart(4, '0')}`;
let tok = 0;
const pushToken = () => `ExponentPushToken[growthtest${Date.now()}${tok++}]`;
const DRIVERS = { pickup: { enabled: true, fee: 0.5 }, delivery: { enabled: true, fee: 0.5 } };

async function shopWith(customerApp: Record<string, unknown> = {}) {
  const shop = await createShop(prisma);
  const owner = await loginAs(app, shop.slug, 'owner');
  const settings = (await owner.get('/api/settings')).json.settings;
  const saved = await owner.put('/api/settings/preferences', { ...settings, customerApp: { ...settings.customerApp, enabled: true, ...DRIVERS, ...customerApp } });
  expect(saved.status, JSON.stringify(saved.json)).toBe(200);
  const role = await shop.db.role.findFirstOrThrow({ where: { key: 'DRIVER' } });
  for (const username of ['salem', 'yusuf']) {
    await shop.db.user.create({ data: { tenantId: shop.tenant.id, name: `${username} the driver`, username, passwordHash: await hashPassword('password123'), roleId: role.id } });
  }
  return { ...shop, owner, code: saved.json.customerCode as string, cat: await catalog(owner) };
}
type Shop = Awaited<ReturnType<typeof shopWith>>;

async function customer(shop: Shop, from?: 'market') {
  const phone = newPhone();
  await v1('POST', '/auth/otp', { phone, laundryCode: shop.code });
  const r = await v1('POST', '/auth/verify', { phone, laundryCode: shop.code, otp: OTP, ...(from ? { from } : {}) });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  const token = r.json.session.token as string;
  await v1('PATCH', `/laundries/${shop.tenant.id}/profile`, { name: 'Mariam Hasan' }, token);
  const push = pushToken();
  await v1('POST', '/push-tokens', { token: push, platform: 'ios', lang: 'en' }, token);
  const at = (path: string) => `/laundries/${shop.tenant.id}${path}`;
  return {
    token,
    push,
    get: (p: string) => v1('GET', at(p), undefined, token),
    post: (p: string, b?: unknown) => v1('POST', at(p), b ?? {}, token),
    del: (p: string) => v1('DELETE', at(p), undefined, token),
    told: () => sent.filter((m) => m.to === push).map((m) => m.title),
  };
}
type Cust = Awaited<ReturnType<typeof customer>>;

let key = 0;
const lines = (shop: Shop, quantity = 10) => [{ garmentId: shop.cat.item('thobe'), service: shop.cat.service('Wash & Iron'), quantity }];
const place = (shop: Shop, c: Cust, extra: Record<string, unknown> = {}) =>
  c.post('/orders', { lines: lines(shop), express: false, handover: { inbound: 'dropoff', outbound: 'collect' }, notes: '', paymentMethod: 'cash_counter', idempotencyKey: `growth-${Date.now()}-${key++}`, ...extra });

async function placeDriven(shop: Shop, c: Cust, extra: Record<string, unknown> = {}) {
  const addr = await c.post('/addresses', { label: 'Home', area: 'Riffa', block: '901', road: '12', building: '34', geo: { lat: 26.1, lng: 50.5 } });
  const slot = shop.owner && ((await shop.owner.get('/api/settings')).json.settings.customerApp.slots[0].id as string);
  const r = await place(shop, c, {
    handover: { inbound: 'pickup', outbound: 'delivery' },
    addressId: addr.json.id,
    pickupSlot: { date: addDays(bhDate(), 1), slotId: slot },
    deliverySlot: { date: addDays(bhDate(), 5), slotId: slot },
    ...extra,
  });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json;
}

/** Take an order through the shop until it is ready. */
async function finish(shop: Shop, id: string, received = false) {
  if (!received) expect((await shop.owner.post(`/api/orders/${id}/receive-app`)).status).toBe(200);
  const r = await shop.owner.post(`/api/orders/${id}/status`, { status: 'READY' });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
}
const payAndHand = (shop: Shop, id: string, amount: number) => shop.owner.post(`/api/orders/${id}/deliver`, { payments: amount > 0 ? [{ method: 'CASH', amount }] : [] });
const wallet = async (c: Cust) => (await c.get('/membership')).json.walletBalance as number;

describe('driver side', () => {
  it('runs a pickup and a delivery from the driver’s phone, telling the customer at each step', async () => {
    const shop = await shopWith();
    const c = await customer(shop);
    const o = await placeDriven(shop, c);
    const login = await v1('POST', '/business/auth/login', { shopCode: shop.slug, identifier: 'salem', password: 'password123' });
    const driver = (m: InjectOptions['method'], p: string, b?: unknown) => v1(m, `/business${p}`, b ?? (m === 'GET' ? undefined : {}), login.json.token);
    const driverPush = pushToken();
    expect((await driver('POST', '/push-tokens', { token: driverPush, platform: 'android', lang: 'ar' })).status).toBe(200);

    // Signing out takes the phone off the list in the same request.
    const second = await v1('POST', '/business/auth/login', { shopCode: shop.slug, identifier: 'salem', password: 'password123' });
    const spare = pushToken();
    await v1('POST', '/business/push-tokens', { token: spare, platform: 'ios', lang: 'en' }, second.json.token);
    expect((await v1('POST', '/business/auth/logout', { pushToken: spare }, second.json.token)).status).toBe(200);
    expect(await app.prisma.staffPushToken.count({ where: { token: spare } })).toBe(0);
    expect(await app.prisma.staffPushToken.count({ where: { token: driverPush } })).toBe(1);

    // A driver sees nothing of the shop but the stops.
    for (const p of ['/orders', '/customers', '/dashboard', '/settings', '/growth/fees', '/growth/issues']) expect((await driver('GET', p)).status, p).toBe(403);
    const list = await driver('GET', '/deliveries');
    expect(list.json.stops).toHaveLength(1);
    expect(list.json).toMatchObject({ canAssign: false, drivers: [] });
    expect(list.json.stops[0]).toMatchObject({ kind: 'PICKUP', state: 'WAITING', customer: 'Mariam Hasan', due: null, driverId: null, address: { area: 'Riffa', geo: { lat: 26.1 } } });

    // The manager gives it to Salem, who is told; the other driver no longer sees it.
    const crew = (await shop.owner.get('/api/deliveries')).json;
    const salem = crew.drivers.find((d: { name: string }) => d.name.startsWith('salem'));
    expect(crew.drivers[0].driver).toBe(true);
    expect((await shop.owner.post(`/api/deliveries/${o.id}/assign`, { driverId: salem.id })).status).toBe(200);
    expect(sent.find((m) => m.to === driverPush)?.title).toBe('محطة جديدة لك');
    const yusuf = await loginAs(app, shop.slug, 'yusuf');
    expect((await yusuf.get('/api/deliveries')).json.stops).toHaveLength(0);
    expect((await yusuf.post(`/api/deliveries/${o.id}/start`)).status).toBe(403);
    expect((await yusuf.post(`/api/deliveries/${o.id}/assign`, { driverId: null })).status).toBe(403);

    expect((await driver('POST', `/deliveries/${o.id}/start`)).status).toBe(200);
    expect((await c.get(`/orders/${o.id}`)).json).toMatchObject({ status: 'pickup_en_route', driver: 'salem' });
    expect((await driver('POST', `/deliveries/${o.id}/missed`)).status).toBe(200);
    expect((await driver('POST', `/deliveries/${o.id}/missed`)).status).toBe(409);
    expect((await driver('GET', '/deliveries')).json.stops[0]).toMatchObject({ state: 'WAITING', tries: 1, mine: true });
    await driver('POST', `/deliveries/${o.id}/start`);
    expect((await driver('POST', `/deliveries/${o.id}/collected`)).status).toBe(200);
    expect((await c.get(`/orders/${o.id}`)).json).toMatchObject({ status: 'pickup_en_route', collected: true });
    // The driver has the clothes, so it is too late to cancel in the app.
    expect((await c.post(`/orders/${o.id}/cancel`)).status).toBe(409);
    expect(c.told()).toEqual(['Driver on the way', 'We missed you', 'Driver on the way', 'We have your clothes']);

    await finish(shop, o.id);
    const ready = (await c.get(`/orders/${o.id}`)).json;
    expect(ready.deliveryCode).toBe(deliveryCode(app.config.appSecret, o.id));
    const stop = (await driver('GET', '/deliveries')).json.stops[0];
    expect(stop).toMatchObject({ kind: 'DELIVERY', due: ready.totals.total / 1000, driverId: null, tries: 0, pieces: 10 });
    expect((await driver('POST', `/deliveries/${o.id}/delivered`, { name: 'Ali' })).status).toBe(409);
    await driver('POST', `/deliveries/${o.id}/start`);
    const wrong = ready.deliveryCode === '0000' ? '1111' : '0000';
    expect((await driver('POST', `/deliveries/${o.id}/delivered`, { code: wrong, payWith: 'CASH' })).json.error.code).toBe('BAD_CODE');
    expect((await driver('POST', `/deliveries/${o.id}/delivered`, { payWith: 'CASH' })).json.error.code).toBe('PROOF_NEEDED');
    expect((await driver('POST', `/deliveries/${o.id}/delivered`, { code: ready.deliveryCode })).json.error.code).toBe('BALANCE_DUE');
    expect((await driver('POST', `/deliveries/${o.id}/delivered`, { code: ready.deliveryCode, payWith: 'CASH' })).status).toBe(200);
    const row = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row).toMatchObject({ status: 'DELIVERED', paymentState: 'PAID', handedVerified: true, driverName: 'salem the driver', late: false });
    expect((await c.get(`/orders/${o.id}`)).json.deliveryCode).toBeUndefined();
    expect((await driver('GET', '/deliveries')).json.stops).toHaveLength(0);
  });

  it('keeps one laundry’s stops away from another', async () => {
    const [a, b] = [await shopWith(), await shopWith()];
    const o = await placeDriven(a, await customer(a));
    expect((await b.owner.get('/api/deliveries')).json.stops).toHaveLength(0);
    expect((await b.owner.post(`/api/deliveries/${o.id}/start`)).status).toBe(409);
    const stranger = (await a.owner.get('/api/deliveries')).json.drivers[0].id;
    const mine = await placeDriven(b, await customer(b));
    expect((await b.owner.post(`/api/deliveries/${mine.id}/assign`, { driverId: stranger })).status).toBe(404);
  });
});

describe('on-time promise', () => {
  it('counts half an hour of grace, from the slot for deliveries and the promised time otherwise', () => {
    const slot = { date: '2026-05-01', slotId: 'a', endHour: 12 };
    const end = promiseOf({ outbound: 'DELIVERY', deliverySlot: slot, promisedAt: new Date(0) })!;
    expect(end.toISOString()).toBe('2026-05-01T09:00:00.000Z');
    expect(isLate(end, new Date(+end + 29 * 60_000))).toBe(false);
    expect(isLate(end, new Date(+end + 31 * 60_000))).toBe(true);
    expect(isLate(null, new Date())).toBe(false);
  });

  it('credits a late order once, and moving the ready time afterwards doesn’t dodge it', async () => {
    const shop = await shopWith({ lateCredit: 0.75 });
    const c = await customer(shop);
    expect((await v1('GET', `/laundries/by-code/${shop.code}`)).json.lateCredit).toBe(750);
    const o = (await place(shop, c)).json;
    await shop.owner.post(`/api/orders/${o.id}/receive-app`);
    await prisma.order.update({ where: { id: o.id }, data: { promisedAt: new Date(Date.now() - 3600_000), expectedAt: new Date(Date.now() + 86400_000) } });
    await finish(shop, o.id, true);
    expect(await wallet(c)).toBe(750);
    expect((await c.get(`/orders/${o.id}`)).json.lateCredit).toBe(750);
    expect(c.told()).toContain('Sorry we were late');
    await shop.owner.post(`/api/orders/${o.id}/status`, { status: 'IRONING' });
    await finish(shop, o.id, true);
    expect((await payAndHand(shop, o.id, o.totals.total / 1000)).status).toBe(200);
    expect(await wallet(c)).toBe(750);
    expect((await c.get('/transactions')).json[0].title.en).toMatch(/^Late order credit/);
  });

  it('gives nothing for an order on time, one put on hold, or one where nobody was home', async () => {
    const shop = await shopWith({ lateCredit: 1 });
    const c = await customer(shop);
    const ontime = (await place(shop, c)).json;
    await finish(shop, ontime.id);
    const held = (await place(shop, c)).json;
    await shop.owner.post(`/api/orders/${held.id}/receive-app`);
    await prisma.order.update({ where: { id: held.id }, data: { promisedAt: new Date(Date.now() - 7200_000) } });
    await shop.owner.post(`/api/orders/${held.id}/hold`, { onHold: true, reason: 'Ask about a stain' });
    await shop.owner.post(`/api/orders/${held.id}/hold`, { onHold: false });
    await finish(shop, held.id, true);
    const away = await placeDriven(shop, c);
    await finish(shop, away.id);
    const row = await prisma.order.findUniqueOrThrow({ where: { id: away.id } });
    await prisma.order.update({ where: { id: away.id }, data: { deliverySlot: { ...(row.deliverySlot as object), date: addDays(bhDate(), -1) } } });
    await shop.owner.post(`/api/deliveries/${away.id}/start`);
    await shop.owner.post(`/api/deliveries/${away.id}/missed`);
    await shop.owner.post(`/api/deliveries/${away.id}/start`);
    expect((await shop.owner.post(`/api/deliveries/${away.id}/delivered`, { name: 'Neighbour', payWith: 'CARD' })).status).toBe(200);
    expect(await wallet(c)).toBe(0);
    const rows = await prisma.order.findMany({ where: { tenantId: shop.tenant.id }, select: { late: true } });
    expect(rows.map((r) => r.late)).toEqual([false, false, false]);
  });

  it('takes a reported problem from the customer to the laundry, and to Ghassla when it isn’t settled', async () => {
    const shop = await shopWith();
    const c = await customer(shop);
    const other = await customer(shop);
    const o = (await place(shop, c)).json;
    const staff = await v1('POST', '/business/auth/login', { shopCode: shop.slug, identifier: 'owner', password: 'password123' });
    const ownerPush = pushToken();
    await v1('POST', '/business/push-tokens', { token: ownerPush, platform: 'ios', lang: 'en' }, staff.json.token);

    expect((await other.post(`/orders/${o.id}/issues`, { kind: 'LATE' })).status).toBe(404);
    const r = await c.post(`/orders/${o.id}/issues`, { kind: 'DAMAGED', text: 'A button is missing' });
    expect(r.json.issues[0]).toMatchObject({ kind: 'DAMAGED', resolved: false, canEscalate: false });
    expect(r.json.canReport).toBe(false);
    expect((await c.post(`/orders/${o.id}/issues`, { kind: 'LATE' })).status).toBe(409);
    expect(sent.find((m) => m.to === ownerPush)).toMatchObject({ title: 'A customer reported a problem', data: { business: '1', screen: 'issues' } });

    const issue = (await shop.owner.get('/api/growth/issues')).json.open[0];
    expect(issue).toMatchObject({ kind: 'DAMAGED', text: 'A button is missing', customer: 'Mariam Hasan' });
    const cashier = await loginAs(app, shop.slug, 'worker');
    expect((await cashier.post(`/api/growth/issues/${issue.id}/answer`, { reply: 'Sorry' })).status).toBe(403);
    expect((await c.post(`/orders/${o.id}/issues/${issue.id}/escalate`)).status).toBe(409);
    const [first, second] = await Promise.all([1, 2].map(() => shop.owner.post(`/api/growth/issues/${issue.id}/answer`, { reply: 'Sorry, we sewed it back', credit: 1 })));
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(await wallet(c)).toBe(1000);
    expect(c.told()).toContain('Reply to your problem');

    // Closed, but not settled for the customer.
    const up = await c.post(`/orders/${o.id}/issues/${issue.id}/escalate`);
    expect(up.json.issues[0]).toMatchObject({ escalated: true, resolved: false, reply: 'Sorry, we sewed it back', credit: 1000 });
    expect((await shop.owner.post(`/api/growth/issues/${issue.id}/answer`, { reply: 'Sorry, we sewed it back' })).status).toBe(200);
    expect((await shop.owner.get('/api/growth/issues')).json.open).toHaveLength(1);
    const admin = await new Client(app).login(null, 'admin@newmux.test', 'AdminPass123!');
    const service = (await admin.get('/api/platform/service')).json;
    expect(service.escalated.find((i: { id: string }) => i.id === issue.id)).toMatchObject({ customer: 'Mariam Hasan', kind: 'DAMAGED' });
    expect(service.laundries.find((l: { tenantId: string }) => l.tenantId === shop.tenant.id)).toMatchObject({ openIssues: 1 });
    expect((await admin.post(`/api/platform/issues/${issue.id}/close`, { note: 'We spoke to both sides' })).status).toBe(200);
    expect((await c.get(`/orders/${o.id}`)).json.issues[0]).toMatchObject({ resolved: true, reply: 'We spoke to both sides', canEscalate: false });
    expect((await shop.owner.get('/api/platform/service')).status).toBe(403);
  });

  it('sends the morning count of what is due and late', async () => {
    const shop = await shopWith();
    const c = await customer(shop);
    const o = (await place(shop, c)).json;
    await shop.owner.post(`/api/orders/${o.id}/receive-app`);
    await prisma.order.update({ where: { id: o.id }, data: { promisedAt: new Date(Date.now() - 3600_000) } });
    const user = await shop.db.user.findFirstOrThrow({ where: { username: 'owner' } });
    const to = pushToken();
    await shop.db.staffPushToken.create({ data: { tenantId: shop.tenant.id, userId: user.id, token: to, platform: 'ios' } });
    await runMorningAlerts(app);
    expect(sent.find((m) => m.to === to)).toMatchObject({ title: '1 late' });
  });
});

describe('promo codes and bringing a friend', () => {
  it('takes a code off the order, keeps it when the shop receives it, and works once per customer', async () => {
    const shop = await shopWith();
    const c = await customer(shop);
    expect((await shop.owner.post('/api/growth/promos', { code: 'ab', kind: 'PERCENT', value: 20 })).status).toBe(400);
    expect((await shop.owner.post('/api/growth/promos', { code: 'x20', kind: 'PERCENT', value: 120 })).status).toBe(400);
    expect((await shop.owner.post('/api/growth/promos', { code: 'eid 20', kind: 'PERCENT', value: 20, maxDiscount: 0.5, minOrder: 2 })).status).toBe(200);
    expect((await shop.owner.post('/api/growth/promos', { code: 'EID20', kind: 'AMOUNT', value: 1 })).status).toBe(409);
    const cashier = await loginAs(app, shop.slug, 'cashier');
    expect((await cashier.post('/api/growth/promos', { code: 'FREE', kind: 'PERCENT', value: 100 })).status).toBe(403);

    const quote = async (code: string, quantity = 10) => (await c.post('/quote', { lines: lines(shop, quantity), handover: { inbound: 'dropoff', outbound: 'collect' }, code })).json;
    // 10 thobes at BHD 0.400 = 4.000; 20% is 0.800, capped at 0.500.
    const q = await quote('eid-20');
    expect(q.code).toEqual({ code: 'EID20', ok: true });
    expect(q.totals).toMatchObject({ subtotal: 4000, discount: 500 });
    expect((await quote('nope')).code).toEqual({ code: 'NOPE', ok: false, reason: 'unknown' });
    expect((await quote('EID20', 2)).code).toMatchObject({ ok: false, reason: 'min_order', minOrder: 2000 });

    const [a, b] = await Promise.all([place(shop, c, { code: 'EID20', expectedTotal: q.totals.total }), place(shop, c, { code: 'EID20' })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const o = a.status === 200 ? a.json : b.json;
    expect(o).toMatchObject({ promoCode: 'EID20', totals: { total: q.totals.total } });
    // A cashier may not give 12% themselves, but the customer's code is not their discount.
    const received = await cashier.post(`/api/orders/${o.id}/receive-app`);
    expect(received.status, JSON.stringify(received.json)).toBe(200);
    expect((await c.get(`/orders/${o.id}`)).json.totals).toMatchObject({ discount: 500, total: q.totals.total });
    expect((await quote('EID20')).code.reason).toBe('used');
    expect((await shop.owner.get('/api/growth/promos')).json.promos[0]).toMatchObject({ code: 'EID20', uses: 1, given: 0.5 });
  });

  it('respects the last use, the end date and first orders', async () => {
    const shop = await shopWith();
    const [a, b] = [await customer(shop), await customer(shop)];
    await shop.owner.post('/api/growth/promos', { code: 'ONE', kind: 'AMOUNT', value: 1, maxUses: 1 });
    const both = await Promise.all([place(shop, a, { code: 'ONE' }), place(shop, b, { code: 'ONE' })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    // Cancelling gives the use back.
    const winner = both[0].status === 200 ? a : b;
    await winner.post(`/orders/${both.find((r) => r.status === 200)!.json.id}/cancel`);
    expect((await place(shop, winner, { code: 'ONE' })).status).toBe(200);
    await shop.owner.post('/api/growth/promos', { code: 'OLD', kind: 'AMOUNT', value: 1, endsOn: addDays(bhDate(), -1) });
    await shop.owner.post('/api/growth/promos', { code: 'HELLO', kind: 'AMOUNT', value: 1, firstOrderOnly: true });
    expect((await place(shop, winner, { code: 'OLD' })).json.error).toMatchObject({ code: 'code_invalid', message: 'That code has ended' });
    expect((await place(shop, winner, { code: 'HELLO' })).json.error.message).toMatch(/first order/);
  });

  it('rewards a customer once the friend’s first order is delivered', async () => {
    const shop = await shopWith({ referral: { enabled: true, friend: 1, reward: 0.5, minOrder: 3 } });
    const [host, friend] = [await customer(shop), await customer(shop)];
    const { code } = (await host.get('/referral')).json;
    expect((await host.get('/referral')).json).toEqual({ code, friends: 0 });
    expect((await place(shop, host, { code })).json.error.message).toMatch(/your own/);
    const o = (await place(shop, friend, { code: code.toLowerCase() })).json;
    expect(o.totals.discount).toBe(1000);
    await finish(shop, o.id);
    expect(await wallet(host)).toBe(0);
    await payAndHand(shop, o.id, o.totals.total / 1000);
    expect(await wallet(host)).toBe(500);
    expect(host.told()).toEqual(['Your friend ordered']);
    // The friend's order is not the host's to open.
    expect(sent.find((m) => m.to === host.push)!.data).toEqual({ laundryId: shop.tenant.id });
    expect((await host.get('/referral')).json.friends).toBe(1);
    expect((await place(shop, friend, { code })).status).toBe(409);
  });
});

describe('repeat orders', () => {
  it('books the pickup the day before, moves on, and says so when it can’t', async () => {
    const shop = await shopWith();
    const c = await customer(shop);
    const counter = (await place(shop, c)).json;
    expect((await c.post('/repeats', { orderId: counter.id, everyDays: 7 })).status).toBe(409);
    const o = await placeDriven(shop, c);
    expect((await c.post('/repeats', { orderId: o.id, everyDays: 3 })).status).toBe(400);
    const list = (await c.post('/repeats', { orderId: o.id, everyDays: 7 })).json;
    const next = addDays(bhDate(), 8);
    expect(list).toMatchObject([{ everyDays: 7, nextOn: next, pieces: 10, problem: false }]);

    expect(await runRepeatOrders(app)).toBe(0);
    const mine = { where: { repeatOrderId: list[0].id } };
    await prisma.repeatOrder.update({ where: { id: list[0].id }, data: { nextOn: addDays(bhDate(), 1) } });
    await runRepeatOrders(app);
    await runRepeatOrders(app);
    const booked = await prisma.order.findMany(mine);
    expect(booked).toHaveLength(1);
    expect(booked[0]).toMatchObject({ status: 'DRAFT', handoverStatus: 'AWAITING_PICKUP', pickupSlot: { date: addDays(bhDate(), 1) }, deliverySlot: { date: addDays(bhDate(), 5) } });
    expect(c.told()).toContain('Your repeat order is booked');
    expect((await c.get('/repeats')).json[0].nextOn).toBe(next);

    // The shop stops collecting: the customer hears it wasn't booked, and it stays on for next time.
    const settings = (await shop.owner.get('/api/settings')).json.settings;
    await shop.owner.put('/api/settings/preferences', { ...settings, customerApp: { ...settings.customerApp, pickup: { enabled: false, fee: 0 } } });
    await prisma.repeatOrder.update({ where: { id: list[0].id }, data: { nextOn: addDays(bhDate(), 2) } });
    await runRepeatOrders(app, addDays(bhDate(), 1));
    expect(await prisma.order.count(mine)).toBe(1);
    expect(c.told()).toContain('We couldn’t book your repeat order');
    expect((await c.get('/repeats')).json).toMatchObject([{ problem: true, nextOn: addDays(bhDate(), 9) }]);
    expect((await c.del(`/repeats/${list[0].id}`)).json).toEqual([]);
  });
});

describe('Ghassla’s fees', () => {
  it('takes the percentage before VAT and without the driver charge', () => {
    expect(commissionOf({ netAmount: 10, driverFee: 0, vatRate: 10, vatIncluded: false }, 10)).toBe(1);
    expect(commissionOf({ netAmount: 10, driverFee: 1.1, vatRate: 10, vatIncluded: true }, 10)).toBe(0.9);
    expect(commissionOf({ netAmount: 0, driverFee: 1, vatRate: 10, vatIncluded: false }, 10)).toBe(0);
  });

  it('charges only marketplace customers unless every app order counts, and marks a month paid', async () => {
    const shop = await shopWith();
    const admin = await new Client(app).login(null, 'admin@newmux.test', 'AdminPass123!');
    const done = async (c: Cust) => {
      const o = (await place(shop, c)).json;
      await finish(shop, o.id);
      expect((await payAndHand(shop, o.id, o.totals.total / 1000)).status).toBe(200);
      return Number((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).commission);
    };
    const [regular, found] = [await customer(shop), await customer(shop, 'market')];
    expect(await done(found)).toBe(0); // no fee agreed yet
    expect((await shop.owner.patch(`/api/platform/tenants/${shop.tenant.id}`, { commissionPercent: 0 })).status).toBe(403);
    expect((await admin.patch(`/api/platform/tenants/${shop.tenant.id}`, { commissionPercent: 10 })).status).toBe(200);
    expect(await done(regular)).toBe(0);
    const net = Number((await prisma.order.findFirstOrThrow({ where: { tenantId: shop.tenant.id } })).netAmount);
    const fee = Math.round(net * 100) / 1000;
    expect(await done(found)).toBe(fee);
    await admin.patch(`/api/platform/tenants/${shop.tenant.id}`, { commissionOn: 'APP' });
    expect(await done(regular)).toBe(fee);

    const statement = (await shop.owner.get('/api/growth/fees')).json;
    expect(statement).toMatchObject({ terms: { percent: 10, on: 'APP' }, months: [{ month: bhMonth(), orders: 2, paidAt: null }] });
    expect(statement.months[0].fee).toBeCloseTo(2 * fee, 3);
    expect((await admin.put(`/api/platform/fees/${shop.tenant.id}/${bhMonth()}`, { paid: true })).json.error.code).toBe('MONTH_OPEN');

    const last = addMonths(bhMonth(), -1);
    await prisma.order.updateMany({ where: { tenantId: shop.tenant.id }, data: { deliveredAt: new Date(`${last}-15T09:00:00Z`) } });
    const row = async () => (await admin.get(`/api/platform/fees?month=${last}`)).json.laundries.find((l: { tenantId: string }) => l.tenantId === shop.tenant.id);
    expect(await row()).toMatchObject({ orders: 2, paidAt: null });
    expect(await row()).not.toHaveProperty('sales');
    expect((await admin.put(`/api/platform/fees/${shop.tenant.id}/${last}`, { paid: true })).status).toBe(200);
    expect((await row()).paidAmount).toBeCloseTo(2 * fee, 3);
    expect((await shop.owner.get('/api/growth/fees')).json.months[0].paidAt).not.toBeNull();
  });
});
