/**
 * Subscription periods: how Ghassla's "Renew" extends a paid period, and that it is audited.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addSubscriptionMonths, subscriptionInfo } from '../src/lib/subscription';
import { Client, createShop, setupApp, type TestEnv } from './helpers';

describe('addSubscriptionMonths', () => {
  it.each([
    ['2026-01-15T09:30:00.000Z', 1, '2026-02-15T09:30:00.000Z'],
    ['2026-01-31T09:30:00.000Z', 1, '2026-02-28T09:30:00.000Z'],
    ['2028-01-31T09:30:00.000Z', 1, '2028-02-29T09:30:00.000Z'],
    ['2026-03-31T00:00:00.000Z', 1, '2026-04-30T00:00:00.000Z'],
    ['2026-12-31T23:59:59.000Z', 1, '2027-01-31T23:59:59.000Z'],
    ['2026-11-30T12:00:00.000Z', 3, '2027-02-28T12:00:00.000Z'],
    ['2026-08-31T12:00:00.000Z', 36, '2029-08-31T12:00:00.000Z'],
  ])('%s plus %i months is %s', (from, months, expected) => {
    expect(addSubscriptionMonths(new Date(from), months).toISOString()).toBe(expected);
  });

  it('leaves the date it is given unchanged', () => {
    const from = new Date('2026-01-31T00:00:00.000Z');
    addSubscriptionMonths(from, 1);
    expect(from.toISOString()).toBe('2026-01-31T00:00:00.000Z');
  });
});

describe('renewing a subscription', () => {
  let env: TestEnv;
  let admin: Client;
  beforeAll(async () => {
    env = await setupApp();
    admin = await new Client(env.app).login(null, 'admin@newmux.test', 'AdminPass123!');
  });
  afterAll(async () => {
    await env.app.close();
    await env.prisma.$disconnect();
  });

  it('extends a running period by calendar months, marks it paid, and records it in the shop audit log', async () => {
    const shop = await createShop(env.prisma);
    await env.prisma.tenant.update({
      where: { id: shop.tenant.id },
      data: { status: 'ACTIVE', currentPeriodEnd: new Date('2031-01-31T12:00:00.000Z'), subscriptionPaymentStatus: 'UNPAID' },
    });

    const r = await admin.post(`/api/platform/tenants/${shop.tenant.id}/renew`, { months: 1 });
    expect(r.status).toBe(200);
    // One paid month from Jan 31 ends on Feb 28, not on Mar 3.
    expect(r.json.tenant.currentPeriodEnd).toBe('2031-02-28T12:00:00.000Z');
    const t = await env.prisma.tenant.findUniqueOrThrow({ where: { id: shop.tenant.id } });
    expect(t.subscriptionPaymentStatus).toBe('PAID');

    const logs = await env.prisma.auditLog.findMany({ where: { tenantId: shop.tenant.id, action: 'platform.tenant_renewed' } });
    expect(logs).toHaveLength(1);
    expect(logs[0].userName).toMatch(/\(Ghassla\)$/);
    expect(logs[0].oldValue).toMatchObject({ status: 'ACTIVE', currentPeriodEnd: '2031-01-31T12:00:00.000Z', subscriptionPaymentStatus: 'UNPAID' });
    expect(logs[0].newValue).toMatchObject({ months: 1, status: 'ACTIVE', currentPeriodEnd: '2031-02-28T12:00:00.000Z', subscriptionPaymentStatus: 'PAID' });
  });

  it('counts from today when the period has already ended, and lifts read-only mode', async () => {
    const shop = await createShop(env.prisma);
    await env.prisma.tenant.update({ where: { id: shop.tenant.id }, data: { status: 'ACTIVE', currentPeriodEnd: new Date('2025-01-31T00:00:00.000Z') } });
    expect(subscriptionInfo(await env.prisma.tenant.findUniqueOrThrow({ where: { id: shop.tenant.id } })).readOnly).toBe(true);

    const before = new Date();
    const r = await admin.post(`/api/platform/tenants/${shop.tenant.id}/renew`, { months: 2 });
    const after = new Date();
    expect(r.status).toBe(200);
    const end = new Date(r.json.tenant.currentPeriodEnd).getTime();
    expect(end).toBeGreaterThanOrEqual(addSubscriptionMonths(before, 2).getTime());
    expect(end).toBeLessThanOrEqual(addSubscriptionMonths(after, 2).getTime());
    expect(subscriptionInfo(await env.prisma.tenant.findUniqueOrThrow({ where: { id: shop.tenant.id } })).readOnly).toBe(false);
  });
});
