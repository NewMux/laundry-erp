/**
 * Seeds a filming database for the promo video: the standard demo shop, renamed and given six weeks
 * of realistic history so the dashboard, reports and boards have real numbers in them.
 *
 *   cd apps/api && DATABASE_URL=postgresql://…/laundry_video npx tsx ../../marketing/promo-video/scripts/seed-video-shop.ts
 *
 * Never point this at a real shop's database: it writes demo customers and orders.
 */
import { DEFAULT_ROLE_PERMISSIONS, DEFAULT_WORKING_HOURS, addDays, bhDate, parseSettings } from '@laundry/shared';
import { createPrisma } from '../../../apps/api/src/lib/prisma';
import type { Ctx } from '../../../apps/api/src/lib/service-context';
import { tenantDb } from '../../../apps/api/src/lib/tenant-db';
import { advanceOrder, applyOrderPayments, createOrder, deliverOrder, refreshPaymentState } from '../../../apps/api/src/modules/orders.service';
import { seedDemo } from '../../../apps/api/src/seed/demo';
import { ensurePlans, ensureSuperAdmin } from '../../../apps/api/src/seed/tenant-setup';

const SHOP_NAME = 'Pearl Fresh Laundry';

// A small deterministic generator, so a re-seed films the same numbers.
let seed = 20261206;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;
const between = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const CUSTOMERS: { name: string; mobile: string; area: string; company?: boolean }[] = [
  { name: 'Mohamed Al-Sayed', mobile: '97339001234', area: 'Riffa' },
  { name: 'Ahmed Al-Khalifa', mobile: '97333112233', area: 'Riffa' },
  { name: 'Mariam Hassan', mobile: '97336554433', area: 'Saar' },
  { name: 'Fatima Al-Mahmood', mobile: '97336221144', area: 'Isa Town' },
  { name: 'Yousif Jaffar', mobile: '97339445566', area: 'Sitra' },
  { name: 'Noora Al-Ansari', mobile: '97333778899', area: 'Hamad Town' },
  { name: 'Ali Abdulla', mobile: '97334112200', area: 'Muharraq' },
  { name: 'Hussain Ebrahim', mobile: '97335667788', area: 'Budaiya' },
  { name: 'Sara Al-Zayani', mobile: '97336990011', area: 'Juffair' },
  { name: 'Khalid Al-Doseri', mobile: '97333221100', area: 'Zallaq' },
  { name: 'Layla Mansoor', mobile: '97339887700', area: 'Adliya' },
  { name: 'Abdulrahman Bucheeri', mobile: '97334556677', area: 'Seef' },
  { name: 'Zainab Al-Aali', mobile: '97336334455', area: 'Aali' },
  { name: 'Rashid Al-Binali', mobile: '97333009988', area: 'Hidd' },
  { name: 'Huda Al-Qassab', mobile: '97339112277', area: 'Tubli' },
  { name: 'Omar Farooq', mobile: '97335443322', area: 'Gudaibiya' },
  { name: 'Priya Nair', mobile: '97336558811', area: 'Juffair' },
  { name: 'James Wilson', mobile: '97333661122', area: 'Amwaj' },
  { name: 'Salman Al-Musallam', mobile: '97334778800', area: 'Riffa' },
  { name: 'Amina Yusuf', mobile: '97339554411', area: 'Arad' },
  { name: 'Hamad Al-Rumaihi', mobile: '97333447799', area: 'Janabiya' },
  { name: 'Dana Al-Sulaiti', mobile: '97336772233', area: 'Saar' },
  { name: 'Ravi Kumar', mobile: '97335338844', area: 'Manama' },
  { name: 'Jassim Al-Shirawi', mobile: '97334669955', area: 'Busaiteen' },
  { name: 'Reem Al-Kooheji', mobile: '97339226688', area: 'Seef' },
  { name: 'Mahmood Taqi', mobile: '97333885522', area: 'Sanabis' },
  { name: 'Gulf Pearl Hotel', mobile: '97317223344', area: 'Seef', company: true },
  { name: 'Marina Clinic', mobile: '97317556677', area: 'Juffair', company: true },
];

type Line = { i: string; s: string; q: [number, number] };
const BASKETS: Line[][] = [
  [{ i: 'thobe', s: 'Wash & Iron', q: [3, 8] }, { i: 'ghutra', s: 'Wash & Iron', q: [1, 4] }],
  [{ i: 'thobe', s: 'Wash & Iron', q: [4, 10] }],
  [{ i: 'thobe', s: 'Iron Only', q: [3, 7] }],
  [{ i: 'shirt', s: 'Wash & Iron', q: [3, 7] }, { i: 'trousers', s: 'Wash & Iron', q: [1, 3] }],
  [{ i: 'abaya', s: 'Dry Clean', q: [1, 3] }, { i: 'sheila', s: 'Wash & Iron', q: [1, 3] }],
  [{ i: 'suit', s: 'Dry Clean', q: [1, 2] }, { i: 'shirt', s: 'Wash & Iron', q: [2, 5] }],
  [{ i: 'dress', s: 'Dry Clean', q: [1, 2] }, { i: 'blouse', s: 'Wash & Iron', q: [1, 3] }],
  [{ i: 'bedsheet', s: 'Wash & Iron', q: [2, 6] }, { i: 'towel', s: 'Wash Only', q: [2, 8] }],
  [{ i: 'blanket', s: 'Wash & Iron', q: [1, 2] }],
  [{ i: 'kids', s: 'Wash & Iron', q: [3, 8] }, { i: 'tshirt', s: 'Wash & Iron', q: [2, 5] }],
  [{ i: 'jeans', s: 'Wash & Iron', q: [2, 4] }, { i: 'tshirt', s: 'Wash & Iron', q: [2, 6] }],
  [{ i: 'bisht', s: 'Dry Clean', q: [1, 1] }, { i: 'thobe', s: 'Wash & Iron', q: [2, 5] }],
  [{ i: 'uniform', s: 'Wash & Iron', q: [4, 10] }],
];
const COMPANY_BASKETS: Line[][] = [
  [{ i: 'bedsheet', s: 'Wash & Iron', q: [20, 40] }, { i: 'towel', s: 'Wash Only', q: [30, 60] }],
  [{ i: 'uniform', s: 'Wash & Iron', q: [12, 24] }, { i: 'towel', s: 'Wash Only', q: [10, 20] }],
];

async function main() {
  const prisma = createPrisma();
  await ensurePlans(prisma);
  await ensureSuperAdmin(prisma, process.env.SUPERADMIN_EMAIL, process.env.SUPERADMIN_PASSWORD);
  const tenant = (await seedDemo(prisma, 'demo')) ?? (await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } }));
  await prisma.tenant.update({
    where: { id: tenant.id },
    data: { name: SHOP_NAME, email: 'hello@pearlfresh.bh', address: 'Shop 4, Road 2913, Block 929\nRiffa, Bahrain' },
  });
  const db = tenantDb(prisma, tenant.id);
  const fresh = await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
  // The demo seed books this month's rent and electricity on the 1st. Filmed in the first days of a month
  // they outweigh a week of sales, so date them to the last day of the month before, as if paid early.
  const today = bhDate();
  if (Number(today.slice(8, 10)) <= 10) {
    await db.expense.updateMany({ where: { date: `${today.slice(0, 7)}-01`, vendor: { in: ['Landlord', 'EWA'] } }, data: { date: addDays(`${today.slice(0, 7)}-01`, -1) } });
  }
  const users = await db.user.findMany({ include: { role: true } });
  const userOf = (key: string) => users.find((u) => u.role?.key === key)!;
  const base: Ctx = {
    tenantId: tenant.id,
    userId: userOf('CASHIER').id,
    userName: userOf('CASHIER').name,
    settings: parseSettings(fresh.settings),
    perms: DEFAULT_ROLE_PERMISSIONS.CASHIER,
    workingHours: DEFAULT_WORKING_HOURS,
    roleKey: 'CASHIER',
  };
  const worker: Ctx = { ...base, userId: userOf('WORKER').id, userName: userOf('WORKER').name, perms: DEFAULT_ROLE_PERMISSIONS.WORKER, roleKey: 'WORKER' };

  // Customers (the demo seed made five; add the rest, skipping mobiles it already has).
  const have = new Set((await db.customer.findMany({ select: { mobile: true } })).map((c) => c.mobile));
  for (const c of CUSTOMERS) {
    if (have.has(c.mobile)) continue;
    await db.customer.create({
      data: {
        tenantId: tenant.id,
        name: c.name,
        mobile: c.mobile,
        addrArea: c.area,
        ...(c.company ? { type: 'COMPANY' as const, creditEnabled: true, creditLimit: 800 } : {}),
      },
    });
  }
  // Hotels and clinics run up six weeks on account; give them room so the history never hits the limit.
  await db.customer.updateMany({ where: { type: 'COMPANY' }, data: { creditEnabled: true, creditLimit: 5000 } });
  const customers = await db.customer.findMany();
  const people = customers.filter((c) => c.type !== 'COMPANY');
  const companies = customers.filter((c) => c.type === 'COMPANY');

  const items = await db.itemType.findMany();
  const services = await db.serviceType.findMany();
  const itemId = (key: string) => items.find((i) => i.imageKey === key)?.id;
  const svcId = (name: string) => services.find((s) => s.name === name)?.id;

  let made = 0;
  for (let back = 42; back >= 0; back--) {
    const day = addDays(today, -back);
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    const growth = 0.75 + 0.25 * ((42 - back) / 42); // business picks up over the six weeks
    const count = back === 0 ? 14 : Math.round((weekday === 5 ? between(7, 10) : between(16, 26)) * growth);
    for (let n = 0; n < count; n++) {
      const company = rnd() < 0.06 && companies.length > 0;
      const customer = company ? pick(companies) : pick(people);
      const basket = company ? pick(COMPANY_BASKETS) : pick(BASKETS);
      const lines = basket
        .map((l) => ({ itemTypeId: itemId(l.i), serviceTypeId: svcId(l.s), quantity: between(l.q[0], l.q[1]) }))
        .filter((l): l is { itemTypeId: string; serviceTypeId: string; quantity: number } => !!l.itemTypeId && !!l.serviceTypeId);
      if (!lines.length) continue;
      const express = !company && rnd() < 0.14;
      const hour = 8 + Math.floor(rnd() * 13);
      const minute = Math.floor(rnd() * 60);
      const at = new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+03:00`);
      if (back === 0 && at > new Date()) at.setTime(Date.now() - (count - n) * 9 * 60 * 1000);
      const pay = company ? 'ACCOUNT' : rnd() < 0.08 ? 'LATER' : pick(['CASH', 'CASH', 'CASH', 'CARD', 'CARD', 'BENEFIT_PAY'] as const);

      await db.$transaction(
        async (tx) => {
          const order = await createOrder(tx, base, { customerId: customer.id, express, items: lines }, { onAccount: pay === 'ACCOUNT', payments: [] });
          if (pay !== 'ACCOUNT' && pay !== 'LATER') {
            const o = await tx.order.findFirstOrThrow({ where: { id: order.id } });
            await applyOrderPayments(tx, base, o, [{ method: pay, amount: Number(o.total) }]);
            await refreshPaymentState(tx, o.id);
          }
          // How far along: old orders are collected; recent ones are still moving through the shop.
          const steps = back >= 3 ? 9 : back === 2 ? (rnd() < 0.5 ? 9 : 3) : back === 1 ? between(1, 3) : between(0, 3);
          for (let s = 0; s < steps; s++) {
            try {
              await advanceOrder(tx, worker, order.id);
            } catch {
              break;
            }
          }
          if (back >= 3 || (back === 2 && steps === 9 && rnd() < 0.6)) {
            const o = await tx.order.findFirstOrThrow({ where: { id: order.id } });
            const due = Number(o.balanceDue);
            await deliverOrder(tx, base, order.id, null, due > 0 && !o.onAccount ? [{ method: 'CASH', amount: due }] : []);
          }
          // Move the whole order back to the day it happened.
          const created = at;
          const ready = new Date(created.getTime() + (express ? 20 : 40) * 3600 * 1000);
          const delivered = new Date(created.getTime() + (express ? 26 : 52) * 3600 * 1000);
          const o = await tx.order.findFirstOrThrow({ where: { id: order.id } });
          await tx.order.update({
            where: { id: order.id },
            data: {
              businessDate: day,
              createdAt: created,
              receivedAt: created,
              expectedAt: ready,
              readyAt: o.readyAt ? ready : null,
              deliveredAt: o.deliveredAt ? delivered : null,
            },
          });
          await tx.payment.updateMany({ where: { orderId: order.id }, data: { businessDate: day, createdAt: created } });
          const events = await tx.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } });
          for (let k = 0; k < events.length; k++) {
            const step = events.length > 1 ? ((o.deliveredAt ? delivered : ready).getTime() - created.getTime()) / (events.length - 1) : 0;
            await tx.orderEvent.update({ where: { id: events[k]!.id }, data: { createdAt: new Date(created.getTime() + step * k) } });
          }
        },
        { timeout: 60000 },
      );
      made++;
    }
  }
  // This month's attendance so far: Fridays off, the odd day of leave, everyone in today.
  const staff = await db.employee.findMany({ orderBy: { name: 'asc' } });
  const at = (d: string, hh: number, mm: number) => new Date(`${d}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+03:00`);
  for (let d = `${today.slice(0, 7)}-01`; d <= today; d = addDays(d, 1)) {
    const friday = new Date(`${d}T12:00:00+03:00`).getUTCDay() === 5;
    for (const e of staff) {
      const status = friday ? 'OFF' : d !== today && rnd() < 0.08 ? 'LEAVE' : 'PRESENT';
      let checkIn = status === 'PRESENT' ? at(d, 7, between(38, 58)) : null;
      if (checkIn && checkIn > new Date()) checkIn = new Date(Date.now() - between(15, 40) * 60_000);
      const checkOut = status === 'PRESENT' && d !== today ? at(d, 16, between(0, 25)) : null;
      await db.attendance.upsert({
        where: { employeeId_date: { employeeId: e.id, date: d } },
        create: { tenantId: tenant.id, employeeId: e.id, date: d, status, checkIn, checkOut, source: 'SELF' },
        update: {},
      });
    }
  }
  console.log(`${SHOP_NAME}: ${customers.length} customers, ${made} orders over six weeks.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
