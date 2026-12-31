import type { FastifyInstance } from 'fastify';
import { MAX_REPEATS, addDays, bhDate, daysBetween, fmtDate, parseSettings } from '@laundry/shared';
import { inShop } from '../lib/request-context';
import { AppError } from '../lib/errors';
import { subscriptionInfo } from '../lib/subscription';
import { assertWritable, memberOf, placeOrder, type AppLine, type Member } from './customer-app.service';
import { sendOrderNotices } from './order-notices';
import { notifyStaff } from './staff-notices';

interface RepeatBody {
  lines: AppLine[];
  express: boolean;
  outbound: 'COLLECT' | 'DELIVERY';
  addressId: string;
  pickupSlotId: string;
  deliverySlotId: string | null;
  /** Days from pickup to delivery */
  gap: number;
  notes: string;
  paymentMethod: 'wallet' | 'card_counter' | 'cash_counter';
  /** The order this was made from */
  fromOrderId: string;
}

const PAY_OUT = { WALLET: 'wallet', CARD: 'card_counter', CASH: 'cash_counter' } as const;

export async function listRepeats(m: Member) {
  const rows = await m.db.repeatOrder.findMany({ where: { customerId: m.customer.id }, orderBy: { nextOn: 'asc' } });
  const slots = m.settings.customerApp.slots;
  return rows.map((r) => {
    const b = r.body as unknown as RepeatBody;
    const slot = slots.find((s) => s.id === b.pickupSlotId);
    return {
      id: r.id,
      everyDays: r.everyDays,
      nextOn: r.nextOn,
      slot: slot ? { en: slot.label, ar: slot.labelAr || slot.label } : null,
      pieces: b.lines.reduce((s, l) => s + l.quantity, 0),
      problem: !!r.problem,
    };
  });
}

/** Repeat an order that a driver collected. Orders brought to the counter need the customer to come anyway. */
export async function createRepeat(m: Member, orderId: string, everyDays: number) {
  const o = await m.db.order.findFirst({ where: { id: orderId, customerId: m.customer.id, source: 'APP' }, include: { items: { orderBy: { lineNo: 'asc' } } } });
  if (!o) throw new AppError(404, 'not_found', 'Order not found');
  const pickup = o.pickupSlot as { date: string; slotId: string } | null;
  const delivery = o.deliverySlot as { date: string; slotId: string } | null;
  if (o.status === 'CANCELLED' || o.inbound !== 'PICKUP' || !pickup || !o.addressId) throw new AppError(409, 'invalid_order', 'Only orders a driver collects can repeat');
  if ((await m.db.repeatOrder.count({ where: { customerId: m.customer.id } })) >= MAX_REPEATS) throw new AppError(409, 'invalid_order', `You can have up to ${MAX_REPEATS} repeat orders`);

  // A line split over a package comes back as one.
  const lines = new Map<string, AppLine>();
  for (const it of o.items) {
    if (!it.itemTypeId || !it.serviceTypeId) continue;
    const key = `${it.itemTypeId}|${it.serviceTypeId}|${it.notes ?? ''}`;
    const had = lines.get(key);
    if (had) had.quantity += it.quantity;
    else lines.set(key, { garmentId: it.itemTypeId, service: it.serviceTypeId, quantity: it.quantity, note: it.notes });
  }
  if (!lines.size) throw new AppError(409, 'invalid_order', 'This order has nothing to repeat');
  const body: RepeatBody = {
    lines: [...lines.values()],
    express: o.express,
    outbound: o.outbound,
    addressId: o.addressId,
    pickupSlotId: pickup.slotId,
    deliverySlotId: delivery?.slotId ?? null,
    gap: delivery ? Math.max(0, daysBetween(pickup.date, delivery.date)) : 0,
    notes: o.notes ?? '',
    paymentMethod: PAY_OUT[(o.appPaymentMethod ?? 'CASH') as keyof typeof PAY_OUT] ?? 'cash_counter',
    fromOrderId: o.id,
  };
  // It is booked the morning before, so the first one is at least two days away.
  let nextOn = addDays(pickup.date, everyDays);
  while (nextOn < addDays(bhDate(), 2)) nextOn = addDays(nextOn, everyDays);
  await m.db.repeatOrder.create({ data: { tenantId: m.tenant.id, customerId: m.customer.id, everyDays, nextOn, body: body as unknown as object } });
}

/** Book tomorrow's repeat orders. Each pickup day is tried once: booked, or the customer is told it wasn't. */
export async function runRepeatOrders(app: FastifyInstance, today = bhDate()): Promise<number> {
  const due = await app.prisma.repeatOrder.findMany({
    where: { nextOn: { lte: addDays(today, 1) } },
    include: { customer: { include: { appUser: true } }, tenant: true },
    orderBy: { nextOn: 'asc' },
    take: 2000,
  });
  let placed = 0;
  for (const r of due) {
    // A closed or lapsed shop, or a customer who left the app: leave it; it goes on when they are back.
    if (!r.customer.appUser || subscriptionInfo(r.tenant).readOnly) continue;
    const b = r.body as unknown as RepeatBody;
    let on = r.nextOn;
    while (on < today) on = addDays(on, r.everyDays);
    if (on > addDays(today, 1)) {
      await app.prisma.repeatOrder.update({ where: { id: r.id }, data: { nextOn: on } });
      continue;
    }
    const day = fmtDate(on);
    const user = r.customer.appUser;
    await inShop(parseSettings(r.tenant.settings).currency, async () => {
      try {
        const m = await memberOf(app.prisma, user, r.tenantId);
        assertWritable(m);
        const id = await placeWithDelivery(m, r.id, b, on);
        await app.prisma.repeatOrder.update({ where: { id: r.id }, data: { nextOn: addDays(on, r.everyDays), problem: null } });
        placed++;
        const o = await m.db.order.findFirstOrThrow({ where: { id }, select: { appRef: true } });
        await notifyStaff(app, r.tenantId, 'new_order', { name: r.customer.name, no: o.appRef ?? '' }, { any: [['pos', 'create'], ['tracking', 'edit']] }, { orderId: id });
        await sendOrderNotices(app, [{ tenantId: r.tenantId, orderId: id, kind: 'repeat_placed', extra: day }]);
      } catch (e) {
        if (!(e instanceof AppError) || e.statusCode >= 500) {
          app.log.error({ err: e, repeat: r.id }, 'repeat order failed');
          return; // Tried again on the next run.
        }
        await app.prisma.repeatOrder.update({ where: { id: r.id }, data: { nextOn: addDays(on, r.everyDays), problem: e.code } });
        await sendOrderNotices(app, [{ tenantId: r.tenantId, orderId: b.fromOrderId, kind: 'repeat_failed', extra: day }]);
      }
    });
  }
  return placed;
}

/** Deliver after the usual gap, or on the first later day that works (an item may take longer now). */
async function placeWithDelivery(m: Member, repeatId: string, b: RepeatBody, on: string): Promise<string> {
  for (let extra = 0; ; extra++) {
    try {
      return await placeOrder(m, {
        lines: b.lines,
        express: b.express,
        handover: { inbound: 'PICKUP', outbound: b.outbound },
        addressId: b.addressId,
        pickupSlot: { date: on, slotId: b.pickupSlotId },
        deliverySlot: b.outbound === 'DELIVERY' && b.deliverySlotId ? { date: addDays(on, b.gap + extra), slotId: b.deliverySlotId } : null,
        notes: b.notes,
        paymentMethod: b.paymentMethod,
        idempotencyKey: `repeat:${repeatId}:${on}`,
        repeatOrderId: repeatId,
      });
    } catch (e) {
      if (e instanceof AppError && e.code === 'slot_unavailable' && b.outbound === 'DELIVERY' && extra < 7) continue;
      throw e;
    }
  }
}
