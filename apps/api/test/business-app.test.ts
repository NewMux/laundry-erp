/** The laundry side of the phone app: bearer sign-in, the staff web routes behind it, and opening an account. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createPrisma } from '../src/lib/prisma';
import { ensurePlans, ensureSuperAdmin } from '../src/seed/tenant-setup';
import { Client, createShop, loginAs, uniq } from './helpers';

const OTP = '424242';
let prisma: PrismaClient;
let app: FastifyInstance;
let closed: FastifyInstance;

beforeAll(async () => {
  prisma = createPrisma();
  await ensurePlans(prisma);
  await ensureSuperAdmin(prisma, 'admin@newmux.test', 'AdminPass123!');
  app = await buildApp(prisma, loadConfig({ isTest: true, customerOtpDevCode: OTP, publicSignup: true }));
  closed = await buildApp(prisma, loadConfig({ isTest: true, customerOtpDevCode: OTP, publicSignup: false }));
  await Promise.all([app.ready(), closed.ready()]);
});
afterAll(async () => {
  await Promise.all([app.close(), closed.close()]);
  await prisma.$disconnect();
});

async function biz(method: InjectOptions['method'], url: string, body?: unknown, token?: string, on = app) {
  const res = await on.inject({ method, url: `/api/v1/business${url}`, payload: body as object | undefined, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.statusCode, json: String(res.headers['content-type'] ?? '').includes('json') ? res.json() : null };
}
const signIn = async (slug: string, username = 'owner') => (await biz('POST', '/auth/login', { shopCode: slug, identifier: username, password: 'password123' })).json.token as string;

let seq = 0;
const newPhone = () => `+9735${String(Date.now() % 1000).padStart(3, '0')}${String(seq++ % 10000).padStart(4, '0')}`;

describe('signing in on the phone', () => {
  it('opens the shop with the same permissions as on the web', async () => {
    const shop = await createShop(prisma);
    const token = await signIn(shop.slug);
    expect((await biz('GET', '/me', undefined, token)).json).toMatchObject({ isOwner: true, tenant: { slug: shop.slug } });
    expect((await biz('GET', '/dashboard', undefined, token)).status).toBe(200);
    expect((await biz('GET', '/orders', undefined, token)).status).toBe(200);
    const worker = await signIn(shop.slug, 'worker');
    expect((await biz('GET', '/dashboard', undefined, worker)).status).toBe(403);
    expect((await biz('GET', '/customers', undefined, worker)).status).toBe(403);
    expect((await biz('GET', '/tracking/board', undefined, worker)).status).toBe(200);
  });

  it('refuses no token, a wrong password, a customer token and the platform admin', async () => {
    const shop = await createShop(prisma);
    for (const path of ['/me', '/dashboard', '/orders', '/settings', '/marketplace']) expect((await biz('GET', path)).status, path).toBe(401);
    expect((await biz('POST', '/auth/login', { shopCode: shop.slug, identifier: 'owner', password: 'nope' })).json.error.code).toBe('INVALID_LOGIN');
    expect((await biz('POST', '/auth/login', { identifier: 'admin@newmux.test', password: 'AdminPass123!' })).json.error.code).toBe('WEB_ONLY');
    expect((await biz('GET', '/me', undefined, 'not-a-session')).status).toBe(401);
  });

  it('keeps phone and browser sessions apart', async () => {
    const shop = await createShop(prisma);
    const web = await loginAs(app, shop.slug, 'owner');
    expect((await biz('GET', '/me', undefined, web.cookies.lms_sid)).status).toBe(401);
    const asCookie = new Client(app);
    asCookie.cookies.lms_sid = await signIn(shop.slug);
    expect((await asCookie.get('/api/orders')).status).toBe(401);
    // A cookie never signs in to the phone API, which answers any origin.
    expect((await web.get('/api/v1/business/orders')).status).toBe(401);
  });

  it('outlasts the counter idle timeout, and ends on sign-out', async () => {
    const shop = await createShop(prisma);
    const token = await signIn(shop.slug);
    await prisma.session.updateMany({ where: { tenantId: shop.tenant.id, isApp: true }, data: { lastSeenAt: new Date(Date.now() - 5 * 86_400_000) } });
    expect((await biz('GET', '/me', undefined, token)).status).toBe(200);
    expect((await biz('POST', '/auth/logout', {}, token)).status).toBe(200);
    expect((await biz('GET', '/me', undefined, token)).status).toBe(401);
  });

  it('only reads once the subscription has ended, but can still sign out', async () => {
    const shop = await createShop(prisma);
    const token = await signIn(shop.slug);
    await prisma.tenant.update({ where: { id: shop.tenant.id }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
    expect((await biz('GET', '/orders', undefined, token)).status).toBe(200);
    expect((await biz('POST', '/customers', { name: 'X', mobile: '33334444' }, token)).status).toBe(402);
    expect((await biz('POST', '/auth/logout', {}, token)).status).toBe(200);
  });

  it('never shows another shop', async () => {
    const [a, b] = [await createShop(prisma), await createShop(prisma)];
    const ta = await signIn(a.slug);
    const made = (await biz('POST', '/customers', { name: 'Only A', mobile: '33335555' }, ta)).json.customer;
    expect((await biz('GET', `/customers/${made.id}`, undefined, await signIn(b.slug))).status).toBe(404);
  });
});

describe('closing the account', () => {
  it('only the owner can ask, Ghassla sees it, and it can be taken back', async () => {
    const shop = await createShop(prisma);
    const token = await signIn(shop.slug);
    expect((await biz('POST', '/auth/close', { close: true }, await signIn(shop.slug, 'worker'))).status).toBe(403);
    expect((await biz('POST', '/auth/close', { close: true }, token)).status).toBe(200);
    expect((await biz('GET', '/me', undefined, token)).json.closeRequestedAt).toBeTruthy();
    const admin = await new Client(app).login(null, 'admin@newmux.test', 'AdminPass123!');
    const closing = async () => (await admin.get('/api/platform/marketplace')).json.closing.map((c: any) => c.id);
    expect(await closing()).toContain(shop.tenant.id);
    await biz('POST', '/auth/close', { close: false }, token);
    expect(await closing()).not.toContain(shop.tenant.id);
  });
});

describe('opening an account from the app', () => {
  const form = (phone: string, over: object = {}) => ({ shopName: 'Al Noor Laundry', ownerName: 'Noor', area: 'riffa', phone, otp: OTP, email: `${uniq('noor')}@example.test`, password: 'password123', ...over });

  it('creates a working shop when signup is open', async () => {
    const phone = newPhone();
    expect((await biz('POST', '/signup/code', { phone })).status).toBe(200);
    const body = form(phone);
    const made = await biz('POST', '/signup', body);
    expect(made.json.status).toBe('created');
    const me = (await biz('GET', '/me', undefined, made.json.token)).json;
    expect(me.tenant.slug).toMatch(/^al-noor-laundry-\d{4}$/);
    const market = (await biz('GET', '/marketplace', undefined, made.json.token)).json;
    expect(market).toMatchObject({ appEnabled: true, listing: { status: 'OFF' } });
    expect(market.code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await biz('POST', '/auth/login', { identifier: body.email, password: 'password123' })).status).toBe(200);
  });

  it('needs the code sent to the phone', async () => {
    const phone = newPhone();
    await biz('POST', '/signup/code', { phone });
    expect((await biz('POST', '/signup', form(phone, { otp: '000000' }))).json.error.code).toBe('invalid_otp');
  });

  it('takes a request instead while signup is closed, and Ghassla sees it once', async () => {
    const phone = newPhone();
    expect((await biz('GET', '/signup', undefined, undefined, closed)).json.open).toBe(false);
    const before = await prisma.tenant.count({ where: { phone } });
    for (const shopName of ['First name', 'Better name']) {
      await biz('POST', '/signup/code', { phone }, undefined, closed);
      expect((await biz('POST', '/signup', form(phone, { shopName, email: null, password: null }), undefined, closed)).json).toEqual({ status: 'requested' });
    }
    expect(await prisma.tenant.count({ where: { phone } })).toBe(before);
    const admin = await new Client(app).login(null, 'admin@newmux.test', 'AdminPass123!');
    const mine = async () => (await admin.get('/api/platform/marketplace')).json.requests.filter((r: any) => `+${r.phone}` === phone);
    expect(await mine()).toMatchObject([{ shopName: 'Better name', area: 'riffa' }]);
    await admin.post(`/api/platform/signup-requests/${(await mine())[0].id}/done`);
    expect(await mine()).toEqual([]);
  });
});
