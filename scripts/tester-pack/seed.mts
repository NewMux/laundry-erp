/**
 * A demo laundry with a believable month behind it, for the tester-pack screenshots.
 * Local databases only: it refuses anything that isn't on localhost.
 *   DATABASE_URL=postgresql://laundry:laundry@localhost:5432/laundry_pack npx tsx scripts/tester-pack/seed.mts
 */
import { DEFAULT_ROLE_PERMISSIONS, DEFAULT_WORKING_HOURS, addDays, bhDate, parseSettings } from '@laundry/shared';
import { createPrisma } from '../../apps/api/src/lib/prisma';
import type { Ctx } from '../../apps/api/src/lib/service-context';
import { tenantDb } from '../../apps/api/src/lib/tenant-db';
import { advanceOrder, applyOrderPayments, createOrder, deliverOrder, refreshPaymentState } from '../../apps/api/src/modules/orders.service';
import { seedDemo } from '../../apps/api/src/seed/demo';
import { ensurePlans } from '../../apps/api/src/seed/tenant-setup';

const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Screenshots only: point DATABASE_URL at a local database');

const prisma = createPrisma();
await ensurePlans(prisma);
const tenant = await seedDemo(prisma, 'demo');
if (!tenant) {
  console.log('Demo laundry already there');
  process.exit(0);
}
const tenantId = tenant.id;
const db = tenantDb(prisma, tenantId);
const today = bhDate();
const at = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, '0')}:20:00+03:00`);

const settings = parseSettings({
  ...(tenant.settings as object),
  defaultOpeningFloat: 60,
  customerApp: { enabled: true, counter: true, curbside: true, pickup: { enabled: true, fee: 0.5 }, delivery: { enabled: true, fee: 0.5 }, roundTripFee: 0.8, freeAbove: 10 },
});
await prisma.tenant.update({ where: { id: tenantId }, data: { settings: settings as object, customerCode: 'CLEAN7', nameAr: 'مغسلة كلين آند برس' } });

const cashier = await db.user.findFirstOrThrow({ where: { username: 'cashier' } });
const ctx: Ctx = { tenantId, userId: cashier.id, userName: cashier.name, settings, perms: DEFAULT_ROLE_PERMISSIONS.OWNER, workingHours: DEFAULT_WORKING_HOURS, roleKey: 'OWNER' };
const items = await db.itemType.findMany();
const services = await db.serviceType.findMany();
const line = (i: string, s: string, quantity: number, notes?: string) => ({
  itemTypeId: items.find((x) => x.imageKey === i)!.id,
  serviceTypeId: services.find((x) => x.name === s)!.id,
  quantity,
  notes,
});

const names = ['Huda Salman', 'Khalid Yusuf', 'Noora Ali', 'Salman Isa', 'Layla Mahdi', 'Omar Faisal', 'Reem Jaffar', 'Hassan Abbas'];
const customers = [];
for (const [i, name] of names.entries())
  customers.push(await db.customer.create({ data: { tenantId, name, mobile: `9733450${String(1100 + i * 137)}`, addrArea: ['Riffa', 'Isa Town', 'Saar', 'Hamad Town'][i % 4] } }));

// The month so far: collected and paid orders on every past day.
const baskets = [
  [line('thobe', 'Wash & Iron', 14), line('ghutra', 'Wash & Iron', 8)],
  [line('abaya', 'Dry Clean', 6), line('shirt', 'Wash & Iron', 10)],
  [line('suit', 'Dry Clean', 4), line('shirt', 'Iron Only', 12)],
  [line('blanket', 'Wash & Iron', 4), line('bedsheet', 'Wash & Iron', 9)],
  [line('trousers', 'Wash & Iron', 10), line('thobe', 'Wash & Iron', 16)],
];
let n = 0;
for (let d = `${today.slice(0, 7)}-01`; d < today; d = addDays(d, 1)) {
  for (let k = 0; k < 3 + (n % 3); k++, n++) {
    await db.$transaction(
      async (tx) => {
        const o = await createOrder(tx, ctx, { customerId: customers[n % customers.length].id, express: n % 6 === 0, items: baskets[n % baskets.length] }, { payments: [] });
        await applyOrderPayments(tx, ctx, o, [{ method: (['CASH', 'CARD', 'BENEFIT_PAY'] as const)[n % 3], amount: Number(o.total) }]);
        await refreshPaymentState(tx, o.id);
        for (let s = 0; s < 3; s++) await advanceOrder(tx, ctx, o.id);
        await deliverOrder(tx, ctx, o.id, null, []);
        const when = at(d, 9 + (n % 10));
        await tx.order.update({ where: { id: o.id }, data: { businessDate: d, createdAt: when, receivedAt: when, readyAt: at(d, 20), deliveredAt: at(d, 21) } });
        await tx.payment.updateMany({ where: { orderId: o.id }, data: { businessDate: d, createdAt: when } });
        await tx.orderEvent.updateMany({ where: { orderId: o.id }, data: { createdAt: when } });
      },
      { timeout: 30000 },
    );
  }
}

// App orders: one to receive at the counter, one for the driver, one customer waiting outside.
const slot = { date: addDays(today, 1), slotId: 'evening', label: { en: 'Evening', ar: 'مساءً' }, startHour: 16, endHour: 20 };
const address = { label: 'Home', area: 'Saar', block: '525', road: '2541', building: '18', flat: null, notes: 'White gate, call on arrival', lat: null, lng: null };
const app = async (c: number, ref: string, lines: ReturnType<typeof line>[], extra: object) => {
  const o = await db.$transaction((tx) => createOrder(tx, ctx, { customerId: customers[c].id, express: false, items: lines }, { park: true }));
  await db.order.update({ where: { id: o.id }, data: { source: 'APP', appRef: ref, appPaymentMethod: 'CASH', ...extra } });
};
await app(0, 'A-7K2Q9F', [line('thobe', 'Wash & Iron', 4, 'Light starch, please'), line('ghutra', 'Wash & Iron', 2)], { inbound: 'DROPOFF', outbound: 'COLLECT', handoverStatus: 'AWAITING_DROPOFF' });
await app(2, 'A-3M8T4X', [line('abaya', 'Dry Clean', 2), line('dress', 'Dry Clean', 1)], { inbound: 'PICKUP', outbound: 'DELIVERY', handoverStatus: 'AWAITING_PICKUP', address, pickupSlot: slot, deliverySlot: { ...slot, date: addDays(today, 3) } });
await db.$transaction(
  async (tx) => {
    const o = await createOrder(tx, ctx, { customerId: customers[4].id, express: false, items: [line('shirt', 'Wash & Iron', 6), line('trousers', 'Iron Only', 2)] }, { payments: [] });
    await applyOrderPayments(tx, ctx, o, [{ method: 'CARD', amount: Number(o.total) }]);
    await refreshPaymentState(tx, o.id);
    for (let s = 0; s < 3; s++) await advanceOrder(tx, ctx, o.id);
    await tx.order.update({ where: { id: o.id }, data: { source: 'APP', appRef: 'A-9P5R2C', outbound: 'COLLECT', curbsidePlate: '456 123', curbsideAt: new Date() } });
  },
  { timeout: 30000 },
);

console.log(`Demo laundry ready: ${n} past orders, shop code "demo"`);
await prisma.$disconnect();
