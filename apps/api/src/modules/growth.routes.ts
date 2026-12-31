import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MAX_PROMOS, can, currencyInfo, promoSchema } from '@laundry/shared';
import { audit, perm, requireTenant } from '../lib/context';
import { AppError, forbidden, notFound } from '../lib/errors';
import { num } from '../lib/prisma';
import { ctxOf } from '../lib/service-context';
import { parse, zMoney } from '../lib/validate';
import { feeTerms, feesByMonth } from './growth.service';
import { notifyOrder } from './order-notices';
import { applyWalletDelta } from './wallet.service';

const idParam = z.object({ id: z.string().min(1).max(64) });

/** Problems customers report, the laundry's promo codes, and what it owes Ghassla (web and the owner's phone app). */
export default async function growthRoutes(app: FastifyInstance) {
  // ── Reported problems ──

  app.get('/issues', { preHandler: perm('customers', 'view') }, async (req) => {
    const db = app.tdb(req);
    const include = { customer: { select: { name: true } }, order: { select: { orderNo: true, appRef: true } } };
    const [open, done] = await Promise.all([
      db.orderIssue.findMany({ where: { resolvedAt: null }, include, orderBy: { createdAt: 'asc' }, take: 200 }),
      db.orderIssue.findMany({ where: { resolvedAt: { not: null } }, include, orderBy: { resolvedAt: 'desc' }, take: 50 }),
    ]);
    const out = (i: (typeof open)[number]) => ({
      id: i.id,
      orderId: i.orderId,
      no: i.order.orderNo !== null ? String(i.order.orderNo) : (i.order.appRef ?? ''),
      customer: i.customer.name,
      kind: i.kind,
      text: i.text,
      reply: i.reply,
      repliedBy: i.repliedBy,
      credit: num(i.credit),
      escalated: !!i.escalatedAt,
      resolvedAt: i.resolvedAt,
      createdAt: i.createdAt,
    });
    return { open: open.map(out), done: done.map(out) };
  });

  /** Answer the customer, with wallet credit if the shop wants to make up for it. Closing it is part of the answer or not. */
  app.post('/issues/:id/answer', { preHandler: perm('customers', 'edit') }, async (req) => {
    const a = requireTenant(req);
    const { id } = parse(idParam, req.params);
    const body = parse(z.object({ reply: z.string().trim().min(2).max(500), credit: zMoney.default(0), resolve: z.boolean().default(true) }), req.body);
    // About 100 dinars: more than that is a typing mistake.
    if (body.credit > 100 * currencyInfo(a.settings.currency).scale) throw new AppError(400, 'CREDIT_TOO_HIGH', 'That is too much credit for one answer');
    if (body.credit > 0 && !can(a.perms, 'wallet', 'edit')) throw forbidden('You may not give wallet credit');
    const ctx = ctxOf(req);
    const db = app.tdb(req);
    const issue = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "OrderIssue" WHERE id = ${id} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
      const i = await tx.orderIssue.findFirst({ where: { id } });
      if (!i) throw notFound('Problem');
      if (i.resolvedAt) throw new AppError(409, 'ALREADY_DONE', 'This problem is already closed');
      if (body.credit > 0) {
        await applyWalletDelta(tx, ctx, i.customerId, { paidDelta: 0, bonusDelta: body.credit, type: 'GOODWILL', orderId: i.orderId, reason: `Reported problem: ${body.reply}`.slice(0, 200) });
      }
      const now = new Date();
      return tx.orderIssue.update({
        where: { id },
        data: {
          reply: body.reply,
          repliedAt: now,
          repliedBy: ctx.userName,
          credit: num(i.credit) + body.credit,
          // Once the customer asked Ghassla to step in, only Ghassla closes it.
          ...(body.resolve && !i.escalatedAt ? { resolvedAt: now } : {}),
        },
      });
    });
    await audit(db, req, 'issue.answered', 'order', issue.orderId, null, body);
    notifyOrder(ctx, issue.orderId, 'issue_reply', body.credit > 0 ? { amount: body.credit } : {});
    return { ok: true };
  });

  // ── Promo codes ──

  app.get('/promos', { preHandler: perm('settings', 'view') }, async (req) => {
    const db = app.tdb(req);
    const [promos, uses] = await Promise.all([
      db.promoCode.findMany({ orderBy: { createdAt: 'desc' } }),
      db.order.groupBy({ by: ['promoCodeId'], where: { promoCodeId: { not: null }, status: { not: 'CANCELLED' } }, _count: true, _sum: { orderDiscount: true } }),
    ]);
    const by = new Map(uses.map((u) => [u.promoCodeId, u]));
    return {
      promos: promos.map((p) => ({
        id: p.id,
        code: p.code,
        kind: p.kind,
        value: num(p.value),
        maxDiscount: p.maxDiscount === null ? null : num(p.maxDiscount),
        minOrder: num(p.minOrder),
        firstOrderOnly: p.firstOrderOnly,
        maxUses: p.maxUses,
        endsOn: p.endsOn,
        isActive: p.isActive,
        uses: by.get(p.id)?._count ?? 0,
        given: num(by.get(p.id)?._sum.orderDiscount ?? 0),
      })),
    };
  });

  const taken = async (db: ReturnType<typeof app.tdb>, code: string) => {
    if (await db.customer.count({ where: { referralCode: code } })) throw new AppError(409, 'DUPLICATE', 'That code is already in use. Choose another');
  };

  app.post('/promos', { preHandler: perm('settings', 'edit') }, async (req) => {
    const a = requireTenant(req);
    const body = parse(promoSchema, req.body);
    const db = app.tdb(req);
    if ((await db.promoCode.count()) >= MAX_PROMOS) throw new AppError(409, 'TOO_MANY', `You can have up to ${MAX_PROMOS} codes. Delete an old one first`, undefined, { key: 'TOO_MANY_CODES', params: { max: MAX_PROMOS } });
    await taken(db, body.code);
    const p = await db.promoCode.create({ data: { ...body, tenantId: a.tenant.id } });
    await audit(db, req, 'promo.created', 'promo', p.id, null, body);
    return { id: p.id };
  });

  app.put('/promos/:id', { preHandler: perm('settings', 'edit') }, async (req) => {
    const { id } = parse(idParam, req.params);
    const body = parse(promoSchema, req.body);
    const db = app.tdb(req);
    if (!(await db.promoCode.findFirst({ where: { id } }))) throw notFound('Code');
    await taken(db, body.code);
    await db.promoCode.update({ where: { id }, data: body });
    await audit(db, req, 'promo.updated', 'promo', id, null, body);
    return { id };
  });

  /** Orders that used it keep their discount. */
  app.delete('/promos/:id', { preHandler: perm('settings', 'edit') }, async (req) => {
    const { id } = parse(idParam, req.params);
    const db = app.tdb(req);
    await db.promoCode.deleteMany({ where: { id } });
    await audit(db, req, 'promo.deleted', 'promo', id);
    return { ok: true };
  });

  // ── What the laundry owes Ghassla ──

  app.get('/fees', { preHandler: perm('finance_reports', 'view') }, async (req) => {
    const a = requireTenant(req);
    const [months, paid] = await Promise.all([feesByMonth(app.prisma, a.tenant.id), app.tdb(req).feePayment.findMany()]);
    const paidBy = new Map(paid.map((p) => [p.month, p]));
    return {
      terms: feeTerms(a.tenant),
      months: months.map(({ month, orders, sales, fee }) => ({ month, orders, sales, fee, paidAt: paidBy.get(month)?.createdAt ?? null })),
    };
  });
}
