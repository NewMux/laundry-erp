import crypto from 'node:crypto';
import type { Order, Tenant } from '@prisma/client';
import { CURRENCIES, CURRENCY_CODES, bhDate, cleanCode, commissionOf, isLate, promiseOf, toFils, type DiscountType } from '@laundry/shared';
import { num } from '../lib/prisma';
import type { Ctx } from '../lib/service-context';
import type { TenantDb, TenantTx } from '../lib/tenant-db';
import { notifyOrder } from './order-notices';
import { applyWalletDelta } from './wallet.service';

/** What follows from an order moving on: the on-time promise, Ghassla's fee and the reward for bringing a friend. */
export async function settleOrder(tx: TenantTx, ctx: Ctx, before: Pick<Order, 'status'>, o: Order): Promise<void> {
  const becameReady = o.status === 'READY' && before.status !== 'READY';
  const delivered = o.status === 'DELIVERED' && before.status !== 'DELIVERED';
  if (o.source !== 'APP' || (!becameReady && !delivered)) return;

  if (o.late === null && (delivered || o.outbound === 'COLLECT')) {
    const at = (o.outbound === 'COLLECT' ? o.readyAt : o.deliveredAt) ?? new Date();
    // Nobody home, or put on hold to ask the customer something: not the laundry's delay.
    const excused = o.driverTries > 0 || (await tx.orderEvent.count({ where: { orderId: o.id, type: 'HOLD' } })) > 0;
    const late = !excused && isLate(promiseOf(o), at);
    const credit = late && o.customerId ? ctx.settings.customerApp.lateCredit : 0;
    await tx.order.update({ where: { id: o.id }, data: { late, lateCredit: credit } });
    if (credit > 0) {
      await applyWalletDelta(tx, ctx, o.customerId!, { paidDelta: 0, bonusDelta: credit, type: 'LATE_CREDIT', orderId: o.id, reason: `Order #${o.orderNo} was late` });
      notifyOrder(ctx, o.id, 'late_credit', { amount: credit });
    }
  }
  if (!delivered) return;

  const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId }, select: { commissionPercent: true, commissionOn: true } });
  const percent = num(tenant.commissionPercent);
  const customer = o.customerId ? await tx.customer.findFirst({ where: { id: o.customerId }, select: { fromMarket: true } }) : null;
  if (percent > 0 && (tenant.commissionOn === 'APP' || customer?.fromMarket)) {
    const commission = commissionOf(
      { netAmount: num(o.netAmount), driverFee: num(o.driverFee), vatRate: num(o.vatRate), vatIncluded: ctx.settings.pricesIncludeVat },
      percent,
      ctx.settings.currency,
    );
    await tx.order.update({ where: { id: o.id }, data: { commission } });
  }

  const reward = ctx.settings.customerApp.referral.reward;
  if (o.referrerId && reward > 0 && (await tx.customer.count({ where: { id: o.referrerId } }))) {
    await applyWalletDelta(tx, ctx, o.referrerId, { paidDelta: 0, bonusDelta: reward, type: 'REFERRAL', reason: 'A friend’s first order' });
    notifyOrder(ctx, o.id, 'referral', { amount: reward, customerId: o.referrerId });
  }
}

// ───────────────────────────── Promo and referral codes ─────────────────────────────

export type CodeProblem = 'unknown' | 'ended' | 'used' | 'min_order' | 'first_only' | 'own';
export type CodeResult =
  | { ok: true; code: string; promoCodeId: string | null; referrerId: string | null; type: DiscountType; value: number }
  | { ok: false; code: string; reason: CodeProblem; minOrder?: number };

/** Check a code for this customer and an order worth `value` (items before discount, VAT and drivers). */
export async function checkCode(db: TenantDb | TenantTx, ctx: Ctx, customerId: string, raw: string, value: number): Promise<CodeResult> {
  const code = cleanCode(raw);
  const no = (reason: CodeProblem, minOrder?: number): CodeResult => ({ ok: false, code, reason, ...(minOrder !== undefined ? { minOrder } : {}) });
  if (!code) return no('unknown');
  const earlier = () => db.order.count({ where: { customerId, status: { not: 'CANCELLED' }, OR: [{ status: { not: 'DRAFT' } }, { source: 'APP' }] } });

  const p = await db.promoCode.findFirst({ where: { code } });
  if (p) {
    if (!p.isActive || (p.endsOn && p.endsOn < bhDate())) return no('ended');
    const live = { promoCodeId: p.id, status: { not: 'CANCELLED' as const } };
    if (await db.order.count({ where: { ...live, customerId } })) return no('used');
    if (p.maxUses !== null && (await db.order.count({ where: live })) >= p.maxUses) return no('ended');
    if (p.firstOrderOnly && (await earlier())) return no('first_only');
    if (toFils(value) < toFils(num(p.minOrder))) return no('min_order', num(p.minOrder));
    const cap = p.maxDiscount === null ? null : num(p.maxDiscount);
    const capped = p.kind === 'PERCENT' && cap !== null && (value * num(p.value)) / 100 > cap;
    return { ok: true, code, promoCodeId: p.id, referrerId: null, type: capped ? 'AMOUNT' : p.kind, value: capped ? cap! : num(p.value) };
  }

  const r = ctx.settings.customerApp.referral;
  const friend = r.enabled ? await db.customer.findFirst({ where: { referralCode: code }, select: { id: true } }) : null;
  if (!friend) return no('unknown');
  if (friend.id === customerId) return no('own');
  if (await earlier()) return no('first_only');
  if (toFils(value) < toFils(r.minOrder)) return no('min_order', r.minOrder);
  return { ok: true, code, promoCodeId: null, referrerId: friend.id, type: 'AMOUNT', value: r.friend };
}

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** The customer's own code to give to friends. */
export async function referralCodeOf(db: TenantDb, customer: { id: string; referralCode: string | null }): Promise<string> {
  if (customer.referralCode) return customer.referralCode;
  for (let i = 0; ; i++) {
    const code = Array.from({ length: 7 }, () => CHARS[crypto.randomInt(CHARS.length)]).join('');
    try {
      if (await db.promoCode.count({ where: { code } })) continue;
      await db.customer.updateMany({ where: { id: customer.id, referralCode: null }, data: { referralCode: code } });
      return (await db.customer.findFirstOrThrow({ where: { id: customer.id }, select: { referralCode: true } })).referralCode!;
    } catch (e) {
      if (i < 4 && (e as { code?: string }).code === 'P2002') continue;
      throw e;
    }
  }
}

// ───────────────────────────── Ghassla's fees ─────────────────────────────

/** Currencies of the countries an hour ahead (the UAE and Oman). */
const LATER = CURRENCY_CODES.filter((c) => CURRENCIES[c].country.utcOffset === 4);

/** Fees by month of delivery (in the laundry's own time), newest first. */
export async function feesByMonth(prisma: { $queryRaw: TenantTx['$queryRaw'] }, tenantId: string | null, month?: string) {
  const rows = await prisma.$queryRaw<{ tenantId: string; month: string; orders: bigint; sales: unknown; fee: unknown }[]>`
    WITH fees AS (
      SELECT o."tenantId", o."netAmount", o."commission",
        to_char(o."deliveredAt" + CASE WHEN t."settings"->>'currency' = ANY(${LATER}) THEN interval '4 hours' ELSE interval '3 hours' END, 'YYYY-MM') AS month
      FROM "Order" o JOIN "Tenant" t ON t."id" = o."tenantId"
      WHERE o."status" = 'DELIVERED' AND o."commission" > 0 AND o."deliveredAt" IS NOT NULL
        AND (${tenantId}::text IS NULL OR o."tenantId" = ${tenantId})
    )
    SELECT "tenantId", month, count(*) AS orders, sum("netAmount") AS sales, sum("commission") AS fee
    FROM fees WHERE ${month ?? null}::text IS NULL OR month = ${month ?? null}
    GROUP BY 1, 2 ORDER BY 2 DESC`;
  return rows.map((r) => ({ tenantId: r.tenantId, month: r.month, orders: Number(r.orders), sales: Number(r.sales), fee: Number(r.fee) }));
}

export const feeTerms = (t: Pick<Tenant, 'commissionPercent' | 'commissionOn'>) => ({ percent: num(t.commissionPercent), on: t.commissionOn === 'APP' ? ('APP' as const) : ('MARKET' as const) });

// ───────────────────────────── Delivery code ─────────────────────────────

/** Four digits the customer reads to the driver, so the shop knows the right person got the order. */
export function deliveryCode(secret: string, orderId: string): string {
  return String(crypto.createHmac('sha256', secret).update(`delivery:${orderId}`).digest().readUInt32BE(0) % 10000).padStart(4, '0');
}
