import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Customer, Order } from '@prisma/client';
import { z } from 'zod';
import { can, formatMoney, hasCap, isSlotPast } from '@laundry/shared';
import { anyPerm, audit, requireTenant } from '../lib/context';
import { AppError, forbidden, notFound } from '../lib/errors';
import { num } from '../lib/prisma';
import { ctxOf, type Ctx } from '../lib/service-context';
import type { TenantTx } from '../lib/tenant-db';
import { parse } from '../lib/validate';
import { deliveryCode } from './growth.service';
import { notifyOrder } from './order-notices';
import { deliverOrder, setHandoverStatus } from './orders.service';
import { notifyStaff } from './staff-notices';

type Stop = Order & { customer: Pick<Customer, 'name' | 'mobile'> | null };
interface Slot {
  date: string;
  slotId: string;
  label: { en: string; ar: string };
  startHour: number;
  endHour: number;
}

const OPEN_PICKUP = { status: 'DRAFT' as const, source: 'APP' as const, inbound: 'PICKUP' as const, handoverStatus: { in: ['AWAITING_PICKUP' as const, 'PICKUP_EN_ROUTE' as const, 'PICKED_UP' as const] } };
const OPEN_DELIVERY = { status: 'READY' as const, outbound: 'DELIVERY' as const, onHold: false };
const PAY = ['CASH', 'CARD', 'BENEFIT_PAY'] as const;

/**
 * Pickups and deliveries as the person driving sees them. A driver's role gives nothing but this: their own
 * stops and the ones nobody has taken yet. Everyone who may hand orders over sees them all and decides who drives.
 */
export default async function deliveriesRoutes(app: FastifyInstance) {
  const see = anyPerm(['driving', 'view'], ['delivery', 'view']);
  const drive = anyPerm(['driving', 'edit'], ['delivery', 'create']);
  const runs = (req: FastifyRequest) => can(requireTenant(req).perms, 'delivery', 'create') || can(requireTenant(req).perms, 'delivery', 'view');
  const idParam = z.object({ id: z.string().min(1).max(64) });
  const include = { customer: { select: { name: true, mobile: true } } };

  function stopDto(req: FastifyRequest, o: Stop, pieces: number) {
    const a = requireTenant(req);
    const pickup = o.status === 'DRAFT';
    const slot = (pickup ? o.pickupSlot : o.deliverySlot) as Slot | null;
    const moving = o.handoverStatus === 'PICKUP_EN_ROUTE' || o.handoverStatus === 'OUT_FOR_DELIVERY';
    const priced = hasCap(a.perms, 'viewPrices');
    return {
      id: o.id,
      kind: pickup ? ('PICKUP' as const) : ('DELIVERY' as const),
      no: o.orderNo !== null ? String(o.orderNo) : (o.appRef ?? ''),
      state: o.handoverStatus === 'PICKED_UP' ? ('COLLECTED' as const) : moving ? ('ON_THE_WAY' as const) : ('WAITING' as const),
      customer: o.customer?.name ?? '',
      phone: hasCap(a.perms, 'viewCustomerPhone') ? (o.customer?.mobile ?? null) : null,
      address: o.address,
      slot,
      late: !!slot && o.handoverStatus !== 'PICKED_UP' && isSlotPast(slot.date, slot),
      pieces,
      notes: o.notes,
      express: o.express,
      // What to collect at the door. A pickup is paid after it is counted, never to the driver.
      due: priced && !pickup && !o.onAccount ? num(o.balanceDue) : null,
      payWith: o.appPaymentMethod,
      driverId: o.driverId,
      driverName: o.driverName,
      mine: o.driverId === a.user.id,
      tries: o.driverTries,
    };
  }

  /** Load a stop this person may act on. */
  async function stopFor(req: FastifyRequest, tx: TenantTx, id: string): Promise<Order> {
    const o = await tx.order.findFirst({ where: { id, OR: [OPEN_PICKUP, OPEN_DELIVERY] } });
    if (!o) throw new AppError(409, 'STOP_CHANGED', 'This stop has changed. Refresh the list');
    if (!runs(req) && o.driverId && o.driverId !== requireTenant(req).user.id) throw forbidden('Another driver has this stop');
    return o;
  }

  /** Taking a step on a stop nobody has makes it yours. */
  async function take(tx: TenantTx, ctx: Ctx, o: Order) {
    if (!o.driverId) await tx.order.update({ where: { id: o.id }, data: { driverId: ctx.userId, driverName: ctx.userName } });
  }

  async function act(req: FastifyRequest, step: (tx: TenantTx, ctx: Ctx, o: Order) => Promise<void>) {
    const { id } = parse(idParam, req.params);
    const ctx = ctxOf(req);
    await app.tdb(req).$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${id} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
        await step(tx, ctx, await stopFor(req, tx, id));
      },
      { timeout: 20000 },
    );
    return { ok: true };
  }

  app.get('/', { preHandler: see }, async (req) => {
    const a = requireTenant(req);
    const db = app.tdb(req);
    const all = runs(req);
    const rows = await db.order.findMany({
      where: { AND: [{ OR: [OPEN_PICKUP, OPEN_DELIVERY] }, all ? {} : { OR: [{ driverId: a.user.id }, { driverId: null }] }] },
      include: { ...include, items: { select: { quantity: true } } },
      take: 300,
    });
    const key = (o: Order) => {
      const s = (o.status === 'DRAFT' ? o.pickupSlot : o.deliverySlot) as Slot | null;
      return `${s?.date ?? '9999'}-${String(s?.startHour ?? 99).padStart(2, '0')}`;
    };
    rows.sort((x, y) => key(x).localeCompare(key(y)) || +x.createdAt - +y.createdAt);
    const drivers = all
      ? (await db.user.findMany({ where: { isActive: true }, select: { id: true, name: true, role: { select: { key: true } } }, orderBy: { name: 'asc' } })).map((u) => ({ id: u.id, name: u.name, driver: u.role?.key === 'DRIVER' }))
      : [];
    drivers.sort((x, y) => Number(y.driver) - Number(x.driver));
    return { stops: rows.map((o) => stopDto(req, o, o.items.reduce((s, i) => s + i.quantity, 0))), canAssign: can(a.perms, 'delivery', 'create'), drivers };
  });

  app.post('/:id/assign', { preHandler: anyPerm(['delivery', 'create']) }, async (req) => {
    const { driverId } = parse(z.object({ driverId: z.string().max(64).nullable() }), req.body);
    const db = app.tdb(req);
    const driver = driverId ? await db.user.findFirst({ where: { id: driverId, isActive: true } }) : null;
    if (driverId && !driver) throw notFound('Driver');
    const r = await act(req, async (tx, ctx, o) => {
      await tx.order.update({ where: { id: o.id }, data: { driverId: driver?.id ?? null, driverName: driver?.name ?? null } });
      await tx.orderEvent.create({ data: { tenantId: ctx.tenantId, orderId: o.id, type: 'DRIVER', note: driver ? `Driver: ${driver.name}` : 'No driver', userId: ctx.userId, userName: ctx.userName } });
    });
    if (driver && driver.id !== requireTenant(req).user.id) {
      const o = await db.order.findFirstOrThrow({ where: { id: parse(idParam, req.params).id }, include });
      await notifyStaff(app, o.tenantId, 'assigned', { name: o.customer?.name ?? '', no: o.orderNo !== null ? String(o.orderNo) : (o.appRef ?? '') }, { userId: driver.id }, { screen: 'driver' });
    }
    return r;
  });

  /** On the way: the customer is told. */
  app.post('/:id/start', { preHandler: drive }, async (req) =>
    act(req, async (tx, ctx, o) => {
      await take(tx, ctx, o);
      await setHandoverStatus(tx, ctx, o.id, o.status === 'DRAFT' ? 'PICKUP_EN_ROUTE' : 'OUT_FOR_DELIVERY');
    }),
  );

  /** Not going after all, or marked by mistake. */
  app.post('/:id/back', { preHandler: drive }, async (req) =>
    act(req, async (tx, ctx, o) => {
      await setHandoverStatus(tx, ctx, o.id, o.status === 'DRAFT' ? 'AWAITING_PICKUP' : 'READY');
    }),
  );

  /** The driver has the clothes. The shop counts and numbers them when they arrive. */
  app.post('/:id/collected', { preHandler: drive }, async (req) =>
    act(req, async (tx, ctx, o) => {
      await take(tx, ctx, o);
      await setHandoverStatus(tx, ctx, o.id, 'PICKED_UP');
    }),
  );

  /** Nobody was there. The stop goes back on the list and the customer is told. */
  app.post('/:id/missed', { preHandler: drive }, async (req) =>
    act(req, async (tx, ctx, o) => {
      if (o.handoverStatus !== 'PICKUP_EN_ROUTE' && o.handoverStatus !== 'OUT_FOR_DELIVERY') throw new AppError(409, 'BAD_HANDOVER', 'Start this stop first');
      await tx.order.update({ where: { id: o.id }, data: { handoverStatus: o.status === 'DRAFT' ? 'AWAITING_PICKUP' : null, driverTries: { increment: 1 } } });
      await tx.orderEvent.create({ data: { tenantId: ctx.tenantId, orderId: o.id, type: 'HANDOVER', fromStatus: o.handoverStatus, note: 'Nobody was there', userId: ctx.userId, userName: ctx.userName } });
      notifyOrder(ctx, o.id, o.status === 'DRAFT' ? 'missed_pickup' : 'missed_delivery');
    }),
  );

  /** Handed over at the door: the customer's code or the name of whoever took it, and any money due. */
  app.post('/:id/delivered', { preHandler: drive }, async (req) => {
    const body = parse(
      z.object({ code: z.string().trim().max(10).nullish(), name: z.string().trim().max(60).nullish(), payWith: z.enum(PAY).nullish() }),
      req.body,
    );
    const r = await act(req, async (tx, ctx, o) => {
      if (o.status !== 'READY' || o.handoverStatus !== 'OUT_FOR_DELIVERY') throw new AppError(409, 'BAD_HANDOVER', 'Start this stop first');
      if (body.code && body.code !== deliveryCode(app.config.appSecret, o.id)) throw new AppError(400, 'BAD_CODE', 'That code is not right. Ask the customer to read it again');
      if (!body.code && (body.name?.length ?? 0) < 2) throw new AppError(400, 'PROOF_NEEDED', 'Enter the customer’s code or the name of the person who took the order');
      const due = o.onAccount ? 0 : num(o.balanceDue);
      if (due > 0 && !body.payWith) throw new AppError(409, 'BALANCE_DUE', `Collect ${formatMoney(due, ctx.settings.currency)} first`, undefined, { key: 'BALANCE_DUE', params: { amount: due } });
      await tx.order.update({ where: { id: o.id }, data: { handedTo: body.name || null, handedVerified: !!body.code, ...(o.driverId ? {} : { driverId: ctx.userId, driverName: ctx.userName }) } });
      await deliverOrder(tx, ctx, o.id, null, due > 0 ? [{ method: body.payWith!, amount: due }] : []);
    });
    await audit(app.tdb(req), req, 'order.delivered_by_driver', 'order', parse(idParam, req.params).id, null, { verified: !!body.code, name: body.name || null, payWith: body.payWith ?? null });
    return r;
  });
}
