import type { FastifyInstance, FastifyRequest } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { CURRENCY_CODES, bhDate, isLate, parseSettings, promiseOf, round3 } from '@laundry/shared';
import { requireSuperAdmin, scopedDb } from '../lib/context';
import { AppError, notFound } from '../lib/errors';
import { RESET_TTL_ADMIN_MIN, createResetToken, resetUrl } from '../lib/password-reset';
import { createSession } from '../lib/session';
import { addSubscriptionMonths, subscriptionInfo } from '../lib/subscription';
import { parse, zOptStr } from '../lib/validate';
import { createTenant } from '../seed/tenant-setup';
import { num } from '../lib/prisma';
import { feeTerms, feesByMonth } from './growth.service';
import { sendOrderNotices } from './order-notices';
import { listingState } from './marketplace.service';
import { signupSchema } from './onboarding.routes';

/**
 * Ghassla super admin panel. Super admins manage tenants, plans and
 * subscriptions and see usage stats — but not tenant financial details,
 * unless the tenant owner has granted support access.
 */
export default async function platformRoutes(app: FastifyInstance) {
  const { prisma } = app;
  app.addHook('preHandler', async (req) => {
    requireSuperAdmin(req);
  });

  async function usage(tenantIds: string[]) {
    const since = new Date(Date.now() - 30 * 86400_000);
    const [users, orders30, ordersAll, customers, lastSeen] = await Promise.all([
      prisma.user.groupBy({ by: ['tenantId'], where: { tenantId: { in: tenantIds }, isActive: true }, _count: true }),
      prisma.order.groupBy({ by: ['tenantId'], where: { tenantId: { in: tenantIds }, createdAt: { gte: since }, orderNo: { not: null } }, _count: true }),
      prisma.order.groupBy({ by: ['tenantId'], where: { tenantId: { in: tenantIds }, orderNo: { not: null } }, _count: true }),
      prisma.customer.groupBy({ by: ['tenantId'], where: { tenantId: { in: tenantIds } }, _count: true }),
      prisma.session.groupBy({ by: ['tenantId'], where: { tenantId: { in: tenantIds } }, _max: { lastSeenAt: true } }),
    ]);
    const map = <T extends { tenantId: string | null }>(rows: T[], f: (r: T) => unknown) =>
      Object.fromEntries(rows.map((r) => [r.tenantId, f(r)]));
    return {
      users: map(users, (r) => r._count),
      orders30: map(orders30, (r) => r._count),
      ordersAll: map(ordersAll, (r) => r._count),
      customers: map(customers, (r) => r._count),
      lastSeen: map(lastSeen, (r) => r._max.lastSeenAt),
    };
  }

  app.get('/stats', async () => {
    const tenants = await prisma.tenant.findMany({ select: { id: true, status: true, trialEndsAt: true, currentPeriodEnd: true, planId: true } });
    const byState: Record<string, number> = { TRIAL: 0, ACTIVE: 0, EXPIRED: 0, SUSPENDED: 0 };
    for (const t of tenants) byState[subscriptionInfo(t).state]++;
    const [users, orders30] = await Promise.all([
      prisma.user.count({ where: { tenantId: { not: null }, isActive: true } }),
      prisma.order.count({ where: { createdAt: { gte: new Date(Date.now() - 30 * 86400_000) }, orderNo: { not: null } } }),
    ]);
    return { tenants: tenants.length, byState, users, orders30 };
  });

  app.get('/tenants', async (req) => {
    const q = parse(z.object({ q: z.string().optional() }), req.query);
    const tenants = await prisma.tenant.findMany({
      where: q.q
        ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { slug: { contains: q.q.toLowerCase() } }, { phone: { contains: q.q } }] }
        : undefined,
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    const u = await usage(tenants.map((t) => t.id));
    return {
      tenants: tenants.map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        phone: t.phone,
        email: t.email,
        status: t.status,
        plan: t.plan ? { id: t.plan.id, name: t.plan.name, maxUsers: t.plan.maxUsers } : null,
        maxUsers: t.maxUsersOverride ?? t.plan?.maxUsers ?? null,
        trialEndsAt: t.trialEndsAt,
        subscriptionStart: t.subscriptionStart,
        currentPeriodEnd: t.currentPeriodEnd,
        subscriptionPaymentStatus: t.subscriptionPaymentStatus,
        subscription: subscriptionInfo(t),
        supportAccessUntil: t.supportAccessUntil,
        createdAt: t.createdAt,
        usage: {
          users: u.users[t.id] ?? 0,
          orders30: u.orders30[t.id] ?? 0,
          ordersAll: u.ordersAll[t.id] ?? 0,
          customers: u.customers[t.id] ?? 0,
          lastSeen: u.lastSeen[t.id] ?? null,
        },
      })),
    };
  });

  app.get('/tenants/:id', async (req) => {
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const t = await prisma.tenant.findUnique({ where: { id }, include: { plan: true } });
    if (!t) throw notFound('Tenant');
    const u = await usage([t.id]);
    const owners = await prisma.user.findMany({
      where: { tenantId: t.id, role: { key: 'OWNER' } },
      select: { id: true, name: true, username: true, email: true, lastLoginAt: true },
    });
    return {
      tenant: {
        ...t,
        settings: undefined,
        subscription: subscriptionInfo(t),
        owners,
        usage: {
          users: u.users[t.id] ?? 0,
          orders30: u.orders30[t.id] ?? 0,
          ordersAll: u.ordersAll[t.id] ?? 0,
          customers: u.customers[t.id] ?? 0,
          lastSeen: u.lastSeen[t.id] ?? null,
        },
      },
    };
  });

  app.post('/tenants', async (req) => {
    const body = parse(
      signupSchema.extend({ planCode: z.string().optional(), trialDays: z.number().int().min(0).max(365).optional() }),
      req.body,
    );
    if (await prisma.tenant.findUnique({ where: { slug: body.shop.slug } })) throw new AppError(409, 'SLUG_TAKEN', 'This shop code is already taken');
    if (body.owner.email && (await prisma.user.findUnique({ where: { email: body.owner.email } }))) {
      throw new AppError(409, 'EMAIL_TAKEN', 'This email is already registered');
    }
    const { tenant } = await createTenant(prisma, {
      slug: body.shop.slug,
      name: body.shop.name,
      crNumber: body.shop.crNumber,
      vatNumber: body.shop.vatNumber,
      address: body.shop.address,
      phone: body.shop.phone,
      email: body.shop.email ?? null,
      workingHours: body.shop.workingHours,
      template: body.template,
      planCode: body.planCode,
      trialDays: body.trialDays,
      currency: body.currency,
      documentLanguage: body.documentLanguage,
      owner: { name: body.owner.name, username: body.owner.username, email: body.owner.email ?? null, password: body.owner.password },
      settings: body.vatRate !== undefined ? { vatRate: body.vatRate } : undefined,
    });
    return { tenant: { id: tenant.id, slug: tenant.slug } };
  });

  const patchSchema = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    planId: z.string().nullable().optional(),
    status: z.enum(['TRIAL', 'ACTIVE', 'SUSPENDED']).optional(),
    trialEndsAt: z.coerce.date().nullable().optional(),
    subscriptionStart: z.coerce.date().nullable().optional(),
    currentPeriodEnd: z.coerce.date().nullable().optional(),
    subscriptionPaymentStatus: z.enum(['PAID', 'UNPAID', 'OVERDUE']).optional(),
    maxUsersOverride: z.number().int().min(1).max(500).nullable().optional(),
    adminNotes: zOptStr(2000),
    /** Ghassla's fee on app orders delivered from now on. */
    commissionPercent: z.number().min(0).max(50).optional(),
    commissionOn: z.enum(['MARKET', 'APP']).optional(),
  });

  app.patch('/tenants/:id', async (req) => {
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const body = parse(patchSchema, req.body);
    const before = await prisma.tenant.findUnique({ where: { id } });
    if (!before) throw notFound('Tenant');
    const t = await prisma.tenant.update({ where: { id }, data: body });
    if (body.status === 'SUSPENDED') await prisma.session.deleteMany({ where: { tenantId: id, supportMode: false } });
    await scopedDb(prisma, id).auditLog.create({
      data: {
        tenantId: id,
        userId: req.auth!.user.id,
        userName: `${req.auth!.user.name} (Ghassla)`,
        action: 'platform.tenant_updated',
        entity: 'tenant',
        entityId: id,
        oldValue: { status: before.status, planId: before.planId, currentPeriodEnd: before.currentPeriodEnd, trialEndsAt: before.trialEndsAt, commissionPercent: num(before.commissionPercent), commissionOn: before.commissionOn },
        newValue: JSON.parse(JSON.stringify(body)),
        ip: req.ip,
      },
    });
    return { tenant: { id: t.id, status: t.status } };
  });

  /**
   * A one-time link for an owner who is locked out and has no email on file. Ghassla hands it over
   * by hand (call, WhatsApp); it works once and lasts a day. Only the shop's own owners qualify.
   */
  app.post('/tenants/:id/reset-owner-link', async (req) => {
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const { userId } = parse(z.object({ userId: z.string() }), req.body);
    const owner = await prisma.user.findFirst({ where: { id: userId, tenantId: id, isActive: true, role: { key: 'OWNER' } } });
    if (!owner) throw notFound('Owner');
    const { token, expiresAt } = await createResetToken(prisma, owner.id, RESET_TTL_ADMIN_MIN);
    await scopedDb(prisma, id).auditLog.create({
      data: {
        tenantId: id,
        userId: req.auth!.user.id,
        userName: `${req.auth!.user.name} (Ghassla)`,
        action: 'platform.owner_reset_link',
        entity: 'user',
        entityId: owner.id,
        note: `Password reset link issued for ${owner.username}`,
        ip: req.ip,
      },
    });
    return { url: resetUrl(app.config, token), expiresAt, owner: { id: owner.id, name: owner.name, username: owner.username } };
  });

  /** Record a subscription payment: extend the period by N months and activate. */
  app.post('/tenants/:id/renew', async (req) => {
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const { months } = parse(z.object({ months: z.number().int().min(1).max(36) }), req.body);
    const t = await prisma.tenant.findUnique({ where: { id } });
    if (!t) throw notFound('Tenant');
    const now = new Date();
    const from = t.currentPeriodEnd && t.currentPeriodEnd > now ? t.currentPeriodEnd : now;
    const end = addSubscriptionMonths(from, months);
    const updated = await prisma.tenant.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        subscriptionStart: t.subscriptionStart ?? now,
        currentPeriodEnd: end,
        subscriptionPaymentStatus: 'PAID',
      },
    });
    // A payment Ghassla recorded: the shop's audit log shows who extended it, by how much, and from what.
    await scopedDb(prisma, id).auditLog.create({
      data: {
        tenantId: id,
        userId: req.auth!.user.id,
        userName: `${req.auth!.user.name} (Ghassla)`,
        action: 'platform.tenant_renewed',
        entity: 'tenant',
        entityId: id,
        oldValue: { status: t.status, currentPeriodEnd: t.currentPeriodEnd, subscriptionPaymentStatus: t.subscriptionPaymentStatus },
        newValue: { months, status: updated.status, currentPeriodEnd: updated.currentPeriodEnd, subscriptionPaymentStatus: updated.subscriptionPaymentStatus },
        ip: req.ip,
      },
    });
    return { tenant: { id: updated.id, currentPeriodEnd: updated.currentPeriodEnd } };
  });

  /** Enter a tenant as support — only while the owner has granted support access. */
  app.post('/tenants/:id/support-session', async (req, reply) => {
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const t = await prisma.tenant.findUnique({ where: { id } });
    if (!t) throw notFound('Tenant');
    if (!t.supportAccessUntil || t.supportAccessUntil < new Date()) {
      throw new AppError(403, 'NO_SUPPORT_ACCESS', 'The shop owner has not granted support access');
    }
    const admin = requireSuperAdmin(req);
    await createSession(prisma, app.config, req, reply, admin.user.id, t.id, { supportMode: true, expiresAt: t.supportAccessUntil });
    await scopedDb(prisma, id).auditLog.create({
      data: { tenantId: id, userId: admin.user.id, userName: `${admin.user.name} (Ghassla)`, action: 'platform.support_session', entity: 'tenant', entityId: id, ip: req.ip },
    });
    return { ok: true };
  });

  // ───── Marketplace: approving laundry pages, reported reviews, account requests ─────

  app.get('/marketplace', async () => {
    const [listings, reviews, requests, closing] = await Promise.all([
      prisma.marketListing.findMany({ include: { tenant: true }, orderBy: [{ submittedAt: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }] }),
      prisma.review.findMany({
        where: { OR: [{ hidden: true }, { reportedBy: { isEmpty: false } }] },
        include: { tenant: { select: { name: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      prisma.signupRequest.findMany({ where: { handledAt: null }, orderBy: { createdAt: 'asc' }, take: 100 }),
      prisma.tenant.findMany({ where: { closeRequestedAt: { not: null } }, select: { id: true, name: true, phone: true, closeRequestedAt: true }, orderBy: { closeRequestedAt: 'asc' } }),
    ]);
    return {
      closing,
      listings: listings.map((l) => ({ tenantId: l.tenantId, name: l.tenant.name, nameAr: l.tenant.nameAr, code: l.tenant.customerCode, reviewedAt: l.reviewedAt, reviewedByName: l.reviewedByName, ...listingState(l, l.tenant) })),
      reviews: reviews.map((r) => ({ id: r.id, shop: r.tenant.name, rating: r.rating, comment: r.comment, hidden: r.hidden, reports: r.reportedBy.length, createdAt: r.createdAt })),
      requests,
    };
  });

  const tenantParam = z.object({ tenantId: z.string().min(1).max(64) });

  async function decide(req: FastifyRequest, tenantId: string, action: string, data: Prisma.MarketListingUpdateInput, note?: string) {
    const admin = req.auth!.user;
    await prisma.marketListing.update({ where: { tenantId }, data: { ...data, submittedAt: null, reviewedAt: new Date(), reviewedByName: admin.name } });
    await scopedDb(prisma, tenantId).auditLog.create({
      data: { tenantId, userId: admin.id, userName: `${admin.name} (Ghassla)`, action, entity: 'tenant', entityId: tenantId, note: note ?? null, ip: req.ip },
    });
    return { ok: true };
  }

  app.post('/marketplace/:tenantId/approve', async (req) => {
    const { tenantId } = parse(tenantParam, req.params);
    const { submittedAt } = parse(z.object({ submittedAt: z.coerce.date() }), req.body);
    const l = await prisma.marketListing.findUnique({ where: { tenantId } });
    if (!l) throw notFound('Listing');
    // Approve exactly the text that was read: an edit made since then must be looked at too.
    if (!l.enabled || l.submittedAt?.getTime() !== submittedAt.getTime()) {
      throw new AppError(409, 'CHANGED', 'The laundry changed this page since you opened it. Look at it again');
    }
    return decide(req, tenantId, 'platform.listing_approved', { live: l.draft as object, rejectReason: null });
  });

  /** Send a page back with a reason. `takeDown` also removes the approved copy customers see now. */
  app.post('/marketplace/:tenantId/reject', async (req) => {
    const { tenantId } = parse(tenantParam, req.params);
    const { reason, takeDown } = parse(z.object({ reason: z.string().trim().min(3).max(300), takeDown: z.boolean().default(false) }), req.body);
    if (!(await prisma.marketListing.findUnique({ where: { tenantId } }))) throw notFound('Listing');
    return decide(req, tenantId, takeDown ? 'platform.listing_removed' : 'platform.listing_rejected', { rejectReason: reason, ...(takeDown ? { live: Prisma.DbNull } : {}) }, reason);
  });

  /** Hide or show a review. Showing it clears its reports. */
  app.patch('/reviews/:id', async (req) => {
    const { id } = parse(z.object({ id: z.string().min(1).max(64) }), req.params);
    const { hidden } = parse(z.object({ hidden: z.boolean() }), req.body);
    await prisma.review.update({ where: { id }, data: { hidden, ...(hidden ? {} : { reportedBy: [] }) } });
    return { ok: true };
  });

  app.post('/signup-requests/:id/done', async (req) => {
    const { id } = parse(z.object({ id: z.string().min(1).max(64) }), req.params);
    await prisma.signupRequest.update({ where: { id }, data: { handledAt: new Date() } });
    return { ok: true };
  });

  // ───── Service: who is on time, and problems customers brought to Ghassla ─────

  app.get('/service', async () => {
    const since = new Date(Date.now() - 30 * 86400_000);
    const [judged, open, escalated, active] = await Promise.all([
      prisma.order.groupBy({ by: ['tenantId', 'late'], where: { late: { not: null }, createdAt: { gte: since } }, _count: true }),
      prisma.orderIssue.groupBy({ by: ['tenantId'], where: { resolvedAt: null }, _count: true }),
      prisma.orderIssue.findMany({
        where: { escalatedAt: { not: null }, resolvedAt: null },
        include: { tenant: { select: { name: true, phone: true } }, order: { select: { orderNo: true, appRef: true } }, customer: { select: { name: true, mobile: true } } },
        orderBy: { escalatedAt: 'asc' },
        take: 200,
      }),
      prisma.order.findMany({
        where: { source: 'APP', status: { in: ['RECEIVED', 'IN_PROCESS', 'IRONING', 'READY'] } },
        select: { tenantId: true, status: true, outbound: true, promisedAt: true, deliverySlot: true },
      }),
    ]);
    const now = new Date();
    const lateNow = new Map<string, number>();
    for (const o of active) {
      if ((o.status !== 'READY' || o.outbound === 'DELIVERY') && isLate(promiseOf(o), now)) lateNow.set(o.tenantId, (lateNow.get(o.tenantId) ?? 0) + 1);
    }
    const ids = [...new Set([...judged, ...open, ...active].map((r) => r.tenantId))];
    const names = new Map((await prisma.tenant.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((t) => [t.id, t.name]));
    const count = (id: string, late: boolean) => judged.find((j) => j.tenantId === id && j.late === late)?._count ?? 0;
    return {
      laundries: ids
        .map((id) => ({ tenantId: id, name: names.get(id) ?? '', orders: count(id, true) + count(id, false), late: count(id, true), lateNow: lateNow.get(id) ?? 0, openIssues: open.find((o) => o.tenantId === id)?._count ?? 0 }))
        .sort((a, b) => b.lateNow + b.openIssues - (a.lateNow + a.openIssues) || a.name.localeCompare(b.name)),
      escalated: escalated.map((i) => ({
        id: i.id,
        shop: i.tenant.name,
        shopPhone: i.tenant.phone,
        // The customer asked Ghassla to step in, so Ghassla may call them.
        customer: i.customer.name,
        customerPhone: i.customer.mobile,
        no: i.order.orderNo !== null ? String(i.order.orderNo) : (i.order.appRef ?? ''),
        kind: i.kind,
        text: i.text,
        reply: i.reply,
        createdAt: i.createdAt,
        escalatedAt: i.escalatedAt,
      })),
    };
  });

  app.post('/issues/:id/close', async (req) => {
    const { id } = parse(z.object({ id: z.string().min(1).max(64) }), req.params);
    const { note } = parse(z.object({ note: z.string().trim().min(2).max(500) }), req.body);
    const issue = await prisma.orderIssue.findFirst({ where: { id, escalatedAt: { not: null }, resolvedAt: null } });
    if (!issue) throw notFound('Problem');
    const now = new Date();
    await prisma.orderIssue.update({ where: { id }, data: { resolvedAt: now, reply: note, repliedAt: now, repliedBy: 'Ghassla' } });
    await sendOrderNotices(app, [{ tenantId: issue.tenantId, orderId: issue.orderId, kind: 'issue_reply' }]);
    return { ok: true };
  });

  // ───── Ghassla's fees ─────

  const monthParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

  /** What each laundry owes for a month: the fee and how many orders it is for, not the laundry's sales. */
  app.get('/fees', async (req) => {
    const { month } = parse(z.object({ month: monthParam }), req.query);
    const [rows, paid, terms] = await Promise.all([
      feesByMonth(prisma, null, month),
      prisma.feePayment.findMany({ where: { month } }),
      prisma.tenant.findMany({ select: { id: true, name: true, settings: true, commissionPercent: true, commissionOn: true }, orderBy: { name: 'asc' } }),
    ]);
    const list = terms
      .map((t) => {
        const r = rows.find((x) => x.tenantId === t.id);
        const p = paid.find((x) => x.tenantId === t.id);
        return { tenantId: t.id, name: t.name, currency: parseSettings(t.settings).currency, terms: feeTerms(t), orders: r?.orders ?? 0, fee: r?.fee ?? 0, paidAt: p?.createdAt ?? null, paidAmount: p ? num(p.amount) : null };
      })
      .filter((t) => t.fee > 0 || t.terms.percent > 0 || t.paidAt);
    // Each currency on its own: riyals and dinars don't add up.
    const totals = CURRENCY_CODES.flatMap((currency) => {
      const own = list.filter((t) => t.currency === currency);
      return own.length ? [{ currency, total: round3(own.reduce((s, t) => s + t.fee, 0)), paid: round3(own.reduce((s, t) => s + (t.paidAt ? t.fee : 0), 0)) }] : [];
    });
    return { month, ended: month < bhDate().slice(0, 7), laundries: list, totals };
  });

  app.put('/fees/:tenantId/:month', async (req) => {
    const { tenantId, month } = parse(tenantParam.extend({ month: monthParam }), req.params);
    const { paid } = parse(z.object({ paid: z.boolean() }), req.body);
    if (month >= bhDate().slice(0, 7)) throw new AppError(409, 'MONTH_OPEN', 'This month is not over yet');
    if (!paid) {
      await prisma.feePayment.deleteMany({ where: { tenantId, month } });
    } else {
      const amount = (await feesByMonth(prisma, tenantId, month))[0]?.fee ?? 0;
      if (amount <= 0) throw notFound('Fee');
      const data = { amount, byName: req.auth!.user.name };
      await prisma.feePayment.upsert({ where: { tenantId_month: { tenantId, month } }, create: { tenantId, month, ...data }, update: data });
    }
    await scopedDb(prisma, tenantId).auditLog.create({
      data: { tenantId, userId: req.auth!.user.id, userName: `${req.auth!.user.name} (Ghassla)`, action: paid ? 'platform.fee_paid' : 'platform.fee_unpaid', entity: 'tenant', entityId: tenantId, note: month, ip: req.ip },
    });
    return { ok: true };
  });

  // ───── Plans ─────
  const planSchema = z.object({
    code: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{2,30}$/),
    name: z.string().trim().min(2).max(60),
    priceMonthly: z.number().min(0),
    maxUsers: z.number().int().min(1).max(500),
    features: z.object({ customPermissions: z.boolean(), dataExport: z.boolean() }),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
  });

  app.get('/plans', async () => {
    const plans = await prisma.plan.findMany({ orderBy: { sortOrder: 'asc' }, include: { _count: { select: { tenants: true } } } });
    return { plans };
  });
  app.post('/plans', async (req) => {
    const body = parse(planSchema, req.body);
    return { plan: await prisma.plan.create({ data: body }) };
  });
  app.patch('/plans/:id', async (req) => {
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const body = parse(planSchema.partial(), req.body);
    return { plan: await prisma.plan.update({ where: { id }, data: body }) };
  });
}
