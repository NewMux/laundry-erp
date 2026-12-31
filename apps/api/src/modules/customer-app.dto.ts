import type { CustomerAddress, CustomerPackage, Order, OrderEvent, OrderIssue, OrderItem, Payment, Prisma, Tenant, WalletTransaction } from '@prisma/client';
import {
  DEFAULT_WORKING_HOURS,
  ESCALATE_AFTER_MS,
  ISSUE_DAYS,
  WEEKDAYS,
  currencyInfo,
  parseSettings,
  toFils,
  waitingOutside,
  type AppSlot,
  type CurrencyCode,
  type CustomerAppSettings,
  type WorkingHours,
} from '@laundry/shared';
import { num } from '../lib/prisma';
import { deliveryCode } from './growth.service';
import type { TenantDb, TenantTx } from '../lib/tenant-db';

/**
 * The customer app's contract (laundry-customer-app, api/types.ts + lib/types.ts).
 * Money crosses this boundary as integer fils; names are { en, ar }.
 */

export interface Text {
  en: string;
  ar: string;
}
export const text = (en: string, ar?: string | null): Text => ({ en, ar: ar?.trim() || en });

/** Illustrations the app ships with (GarmentIconKey in laundry-customer-app); anything else shows as the generic hanger. */
const APP_ICONS = new Set([
  'thobe', 'ghutra', 'abaya', 'bisht', 'sheila',
  'shirt', 'tshirt', 'blouse', 'sweater', 'uniform', 'kids', 'tie',
  'trousers', 'jeans', 'skirt', 'dress', 'wedding_dress',
  'suit', 'jacket', 'coat',
  'blanket', 'duvet', 'bedsheet', 'pillow', 'towel', 'curtain', 'carpet',
  'polo', 'hoodie', 'shorts', 'pajamas', 'jumpsuit', 'vest', 'jalabiya', 'hijab', 'socks', 'gloves', 'hat', 'scarf',
  'shoes', 'bag', 'bathrobe', 'tablecloth', 'prayer_rug', 'mattress_cover', 'cushion', 'sofa_cover', 'leather_jacket', 'apron', 'swimwear',
  'other',
]);
/**
 * Where the app fetches an owner's uploaded photo of an item, relative to the API root like every other
 * path it calls. The photo needs the customer's session, so it can't be a bare file link; `v` is the file
 * id, so replacing the photo changes the URL and the app never shows a stale one.
 */
export const itemImagePath = (tenantId: string, itemId: string, fileId: string) =>
  `/v1/laundries/${tenantId}/items/${itemId}/image?v=${encodeURIComponent(fileId)}`;

export function appIcon(imageKey: string | null | undefined): string {
  return imageKey && APP_ICONS.has(imageKey) ? imageKey : 'other';
}

/**
 * The app's money is an integer number of the currency's minor unit: fils for the dinars and the
 * Omani rial (3 decimals), halalas, fils or dirhams for SAR, AED and QAR (2 decimals). `minorUnits`
 * converts a stored amount for one shop's currency; for BHD it is the same as thousandths.
 */
export function minorUnits(currency: CurrencyCode): (v: unknown) => number {
  const factor = 10 ** currencyInfo(currency).decimals;
  return (v) => Math.round(num(v as never) * factor);
}
/** The currency as the app describes it (code, decimals, symbol in English and Arabic). */
export function currencyDto(currency: CurrencyCode) {
  const c = currencyInfo(currency);
  return { code: c.code, decimals: c.decimals, symbol: c.symbol };
}

// ───────────────────────────── Laundry ─────────────────────────────

export function workingHoursOf(t: Pick<Tenant, 'workingHours'>): WorkingHours {
  const wh = t.workingHours as unknown as WorkingHours;
  return wh && typeof wh === 'object' && 'sun' in wh ? wh : DEFAULT_WORKING_HOURS;
}

const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** "Sun–Thu 08:00–22:00 · Fri 16:00–22:00 · Sat closed" from the shop's structured hours. */
function hoursText(wh: WorkingHours): Text {
  const groups: { from: number; to: number; label: string; closed: boolean }[] = [];
  WEEKDAYS.forEach((d, i) => {
    const day = wh[d];
    const label = day.closed ? '' : `${day.open}–${day.close}`;
    const last = groups[groups.length - 1];
    if (last && last.label === label && last.closed === day.closed) last.to = i;
    else groups.push({ from: i, to: i, label, closed: day.closed });
  });
  const fmt = (names: string[], closed: string) =>
    groups.map((g) => `${g.from === g.to ? names[g.from] : `${names[g.from]}–${names[g.to]}`} ${g.closed ? closed : g.label}`).join(' · ');
  return { en: fmt(DAY_EN, 'closed'), ar: fmt(DAY_AR, 'مغلق') };
}

export function openingHours(wh: WorkingHours, currency: CurrencyCode) {
  const rules: { days: number[]; open: string; close: string }[] = [];
  WEEKDAYS.forEach((d, i) => {
    const day = wh[d];
    if (day.closed) return;
    const same = rules.find((r) => r.open === day.open && r.close === day.close);
    if (same) same.days.push(i);
    else rules.push({ days: [i], open: day.open, close: day.close });
  });
  return { timeZone: currencyInfo(currency).country.timeZone, rules };
}

const slotOut = (s: AppSlot) => ({ id: s.id, label: text(s.label, s.labelAr), startHour: s.startHour, endHour: s.endHour });

export function appPayments(a: CustomerAppSettings): ('wallet' | 'card_counter' | 'cash_counter')[] {
  return [...(a.payWallet ? (['wallet'] as const) : []), ...(a.payCard ? (['card_counter'] as const) : []), ...(a.payCash ? (['cash_counter'] as const) : [])];
}

/** Category ids the app knows how to title; other shop categories pass through as written. */
const categoryId = (c: string | null) => (c?.trim() ? c.trim() : 'Other');

export async function laundryDto(db: TenantDb | TenantTx, t: Tenant) {
  const settings = parseSettings(t.settings);
  const minor = minorUnits(settings.currency);
  const a = settings.customerApp;
  const [items, services, prices] = await Promise.all([
    // Area-priced items (curtains, carpets) are measured at the counter, so they are not ordered in the app.
    db.itemType.findMany({ where: { isActive: true, unit: 'PIECE' }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    db.serviceType.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    db.priceListEntry.findMany({ where: { isActive: true } }),
  ]);
  const activeServices = new Set(services.map((s) => s.id));
  const garments = items
    .map((it) => {
      const own = prices.filter((p) => p.itemTypeId === it.id && activeServices.has(p.serviceTypeId));
      return {
        id: it.id,
        name: text(it.name, it.nameAr),
        category: categoryId(it.category),
        icon: appIcon(it.imageKey),
        ...(it.imageFileId ? { imageUrl: itemImagePath(t.id, it.id, it.imageFileId) } : {}),
        prices: Object.fromEntries(own.map((p) => [p.serviceTypeId, minor(p.price)])),
        expressPrices: Object.fromEntries(own.filter((p) => p.expressPrice !== null).map((p) => [p.serviceTypeId, minor(p.expressPrice)])),
      };
    })
    .filter((g) => Object.keys(g.prices).length > 0);
  const offered = services.filter((s) => garments.some((g) => s.id in g.prices));
  const wh = workingHoursOf(t);
  const anyExpressPrice = prices.some((p) => p.expressPrice !== null);
  const expressEnabled = settings.expressSurchargeValue > 0 || anyExpressPrice;
  const percent = settings.expressSurchargeType === 'PERCENT';
  return {
    id: t.id,
    code: t.customerCode ?? '',
    name: text(t.name, t.nameAr),
    contact: {
      phone: t.phone ?? '',
      whatsapp: (t.phone ?? '').replace(/\D/g, ''),
      address: text(t.address ?? ''),
      hours: hoursText(wh),
    },
    hours: openingHours(wh, settings.currency),
    // Conservative: the slowest service, so the app never offers a delivery the shop can't make.
    turnaroundHours: Math.max(24, ...offered.map((s) => s.turnaroundHours)),
    legal: { crNumber: t.crNumber ?? '', vatNumber: t.vatNumber ?? '' },
    currency: currencyDto(settings.currency),
    vatBps: Math.round(settings.vatRate * 100),
    pricesIncludeVat: settings.pricesIncludeVat,
    express: {
      enabled: expressEnabled,
      surchargeBps: percent ? Math.round(settings.expressSurchargeValue * 100) : 0,
      surchargeFixed: percent ? 0 : minor(settings.expressSurchargeValue),
      promiseHours: Math.max(1, ...offered.map((s) => s.expressTurnaroundHours)),
    },
    // What the laundry promises: credit when it is late, and something for bringing a friend.
    ...(a.lateCredit > 0 ? { lateCredit: minor(a.lateCredit) } : {}),
    ...(a.referral.enabled ? { referral: { friend: minor(a.referral.friend), reward: minor(a.referral.reward), minOrder: minor(a.referral.minOrder) } } : {}),
    services: offered.map((s) => s.id),
    serviceNames: Object.fromEntries(offered.map((s) => [s.id, text(s.name, s.nameAr)])),
    garments,
    payments: appPayments(a),
    fulfillment: {
      counter: a.counter,
      // Bringing an order out to the car is a way of collecting at the counter.
      curbside: a.counter && a.curbside,
      pickup: { enabled: a.pickup.enabled, fee: minor(a.pickup.fee) },
      delivery: { enabled: a.delivery.enabled, fee: minor(a.delivery.fee) },
      ...(a.roundTripFee !== null ? { roundTripFee: minor(a.roundTripFee) } : {}),
      ...(a.freeAbove !== null ? { freeAbove: minor(a.freeAbove) } : {}),
      slots: a.slots.map(slotOut),
    },
  };
}

// ───────────────────────────── Customer data ─────────────────────────────

export function addressDto(a: CustomerAddress) {
  return {
    id: a.id,
    label: a.label,
    area: a.area,
    block: a.block,
    road: a.road,
    building: a.building,
    ...(a.flat ? { flat: a.flat } : {}),
    ...(a.notes ? { notes: a.notes } : {}),
    ...(a.lat !== null && a.lng !== null ? { geo: { lat: a.lat, lng: a.lng } } : {}),
    isDefault: a.isDefault,
  };
}

/** Item-count packages, which pay for the garments they cover at checkout. */
export function packageDto(p: CustomerPackage, currency: CurrencyCode) {
  const minor = minorUnits(currency);
  return {
    id: p.id,
    name: text(p.name),
    covers: { garmentId: p.itemTypeId ?? '*', service: p.serviceTypeId ?? '*' },
    total: p.totalItems,
    remaining: p.status === 'ACTIVE' ? p.remainingItems : 0,
    // No expiry: shown as far in the future.
    expiresAt: (p.expiresAt ?? new Date('2099-12-31T00:00:00Z')).toISOString(),
  };
}

/**
 * Credit packages ("Pay BHD 20, get BHD 25"): what was paid and the bonus on top. Both are already
 * in the wallet balance; this says where the bonus came from, what's left of it and when it expires.
 */
export function creditPackageDto(p: CustomerPackage, currency: CurrencyCode, now = new Date()) {
  const minor = minorUnits(currency);
  const live = p.status === 'ACTIVE' && (!p.expiresAt || p.expiresAt > now);
  return {
    id: p.id,
    name: text(p.name),
    paid: minor(p.pricePaid),
    bonus: minor(p.bonusGranted),
    bonusLeft: live ? minor(p.bonusRemaining) : 0,
    ...(p.expiresAt ? { expiresAt: p.expiresAt.toISOString() } : {}),
    boughtAt: p.createdAt.toISOString(),
  };
}

const TXN_TITLE: Record<string, Text> = {
  TOPUP: { en: 'Top-up', ar: 'شحن الرصيد' },
  PACKAGE: { en: 'Package', ar: 'باقة' },
  ORDER_PAYMENT: { en: 'Order', ar: 'طلب' },
  ORDER_REFUND: { en: 'Refund', ar: 'استرداد' },
  REFUND: { en: 'Balance refunded', ar: 'إرجاع الرصيد' },
  ADJUSTMENT: { en: 'Adjustment', ar: 'تعديل' },
  EXPIRY: { en: 'Bonus expired', ar: 'انتهاء الرصيد الإضافي' },
  TOPUP_VOID: { en: 'Top-up cancelled', ar: 'إلغاء شحن الرصيد' },
  LATE_CREDIT: { en: 'Late order credit', ar: 'رصيد تعويض عن تأخير' },
  REFERRAL: { en: 'Friend’s first order', ar: 'أول طلب لصديقك' },
  GOODWILL: { en: 'Credit from the laundry', ar: 'رصيد من المغسلة' },
};
const METHOD_OUT: Record<string, string> = {
  CASH: 'cash_counter',
  CARD: 'card_counter',
  BENEFIT_PAY: 'benefitpay',
  BANK_TRANSFER: 'card_counter',
  WALLET: 'wallet',
  PACKAGE: 'wallet',
};

export function transactionDto(t: WalletTransaction, payment: Pick<Payment, 'method'> | undefined, orderNo: number | null | undefined, currency: CurrencyCode) {
  const minor = minorUnits(currency);
  const base = TXN_TITLE[t.type] ?? TXN_TITLE.ADJUSTMENT;
  const suffix = orderNo ? ` #${orderNo}` : '';
  const bonusOnly = toFils(num(t.paidDelta)) === 0 && toFils(num(t.bonusDelta)) !== 0;
  return {
    id: t.id,
    laundryId: t.tenantId,
    title: { en: `${base.en}${suffix}`, ar: `${base.ar}${suffix}` },
    at: t.createdAt.toISOString(),
    amount: minor(t.paidDelta) + minor(t.bonusDelta),
    method: payment ? (METHOD_OUT[payment.method] ?? 'wallet') : bonusOnly ? 'promo' : 'wallet',
    ...(t.orderId ? { orderId: t.orderId } : {}),
  };
}

// ───────────────────────────── Orders ─────────────────────────────

type OrderFull = Order & { items: OrderItem[]; issues: OrderIssue[]; events: Pick<OrderEvent, 'toStatus' | 'createdAt'>[] };
/** Item illustration and Arabic name by item type id (order lines keep only the name as sold). */
export type ItemLook = Map<string, { imageKey: string | null; imageFileId: string | null; nameAr: string | null }>;

export async function itemLooks(db: TenantDb | TenantTx, orders: { items: Pick<OrderItem, 'itemTypeId'>[] }[]): Promise<ItemLook> {
  const ids = [...new Set(orders.flatMap((o) => o.items.map((i) => i.itemTypeId)).filter((x): x is string => !!x))];
  const items = ids.length ? await db.itemType.findMany({ where: { id: { in: ids } }, select: { id: true, imageKey: true, imageFileId: true, nameAr: true } }) : [];
  return new Map(items.map((i) => [i.id, { imageKey: i.imageKey, imageFileId: i.imageFileId, nameAr: i.nameAr }]));
}

const STATUS_OUT: Record<string, string> = {
  RECEIVED: 'received',
  IN_PROCESS: 'processing',
  IRONING: 'ironing',
  READY: 'ready',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
};
const HANDOVER_OUT: Record<string, string> = {
  AWAITING_DROPOFF: 'awaiting_dropoff',
  AWAITING_PICKUP: 'awaiting_pickup',
  PICKUP_EN_ROUTE: 'pickup_en_route',
  // `collected` on the order tells newer apps the driver already has the clothes.
  PICKED_UP: 'pickup_en_route',
};

/** The app's status: the handover step while it applies, otherwise the workshop status. */
export function appStatus(o: Pick<Order, 'status' | 'handoverStatus'>): string {
  if (o.status === 'CANCELLED') return 'cancelled';
  if (o.status === 'DRAFT') return HANDOVER_OUT[o.handoverStatus ?? ''] ?? 'awaiting_dropoff';
  if (o.status === 'READY' && o.handoverStatus === 'OUT_FOR_DELIVERY') return 'out_for_delivery';
  return STATUS_OUT[o.status] ?? 'received';
}

interface SlotJson {
  date: string;
  slotId: string;
  label: Text;
  startHour?: number;
  endHour?: number;
}
const slotJson = (v: unknown) => {
  const s = v as SlotJson | null;
  return s ? { date: s.date, slotId: s.slotId, label: s.label } : undefined;
};

export function issueDto(i: OrderIssue, currency: CurrencyCode) {
  return {
    id: i.id,
    kind: i.kind,
    text: i.text,
    at: i.createdAt.toISOString(),
    ...(i.reply ? { reply: i.reply, repliedAt: i.repliedAt!.toISOString() } : {}),
    ...(num(i.credit) > 0 ? { credit: minorUnits(currency)(i.credit) } : {}),
    resolved: !!i.resolvedAt,
    escalated: !!i.escalatedAt,
    canEscalate: canEscalate(i),
  };
}

/** Ghassla steps in once the laundry has had a day, or has closed a problem that isn't settled for the customer. */
export const canEscalate = (i: Pick<OrderIssue, 'escalatedAt' | 'resolvedAt' | 'createdAt'>, now = Date.now()) =>
  !i.escalatedAt && (!!i.resolvedAt || now - i.createdAt.getTime() > ESCALATE_AFTER_MS);

/** Problems can be reported from the moment an order is placed until two weeks after it is handed back. */
export const canReport = (o: Pick<Order, 'status' | 'deliveredAt'>, open: boolean, now = Date.now()) =>
  !open && o.status !== 'CANCELLED' && (!o.deliveredAt || now - o.deliveredAt.getTime() < ISSUE_DAYS * 86400_000);

export function orderDto(o: OrderFull, payments: Pick<Payment, 'method' | 'kind' | 'amount'>[], looks: ItemLook, secret: string, currency: CurrencyCode) {
  const minor = minorUnits(currency);
  const firstAt = (to: string) => o.events.filter((e) => e.toStatus === to).sort((a, b) => +a.createdAt - +b.createdAt)[0]?.createdAt.toISOString();
  const timeline: Record<string, string> = {};
  if (o.source === 'APP') timeline[o.inbound === 'PICKUP' ? 'awaiting_pickup' : 'awaiting_dropoff'] = o.createdAt.toISOString();
  const enRoute = firstAt('PICKUP_EN_ROUTE');
  if (enRoute) timeline.pickup_en_route = enRoute;
  if (o.receivedAt) timeline.received = o.receivedAt.toISOString();
  const processing = firstAt('IN_PROCESS');
  if (processing) timeline.processing = processing;
  const ironing = firstAt('IRONING');
  if (ironing) timeline.ironing = ironing;
  if (o.readyAt) timeline.ready = o.readyAt.toISOString();
  const out = firstAt('OUT_FOR_DELIVERY');
  if (out) timeline.out_for_delivery = out;
  if (o.deliveredAt) timeline.delivered = o.deliveredAt.toISOString();
  if (o.cancelledAt) timeline.cancelled = o.cancelledAt.toISOString();

  const orderPayments = payments.filter((p) => p.kind === 'ORDER' && num(p.amount) > 0);
  const method = o.appPaymentMethod ?? orderPayments[0]?.method ?? 'CASH';
  const paid = o.paymentState === 'PAID' && toFils(num(o.total)) > 0;
  const subtotal = o.items.reduce((s, it) => s + minor(it.lineTotal), 0);
  return {
    id: o.id,
    laundryId: o.tenantId,
    number: o.orderNo !== null ? String(o.orderNo) : (o.appRef ?? ''),
    createdAt: o.createdAt.toISOString(),
    status: appStatus(o),
    ...(o.expectedAt ? { readyBy: o.expectedAt.toISOString() } : {}),
    timeline,
    currency: currencyDto(currency),
    lines: o.items.map((it) => ({
      garmentId: it.itemTypeId ?? '',
      name: text(it.itemName, it.itemTypeId ? looks.get(it.itemTypeId)?.nameAr : null),
      icon: appIcon(it.itemTypeId ? looks.get(it.itemTypeId)?.imageKey : null),
      ...(it.itemTypeId && looks.get(it.itemTypeId)?.imageFileId ? { imageUrl: itemImagePath(o.tenantId, it.itemTypeId, looks.get(it.itemTypeId)!.imageFileId!) } : {}),
      service: it.serviceTypeId ?? '',
      serviceName: text(it.serviceName),
      quantity: it.quantity,
      unitPrice: minor(it.unitPrice),
      coveredByPackage: it.customerPackageId ? it.quantity : 0,
      packageUse: it.customerPackageId ? [{ packageId: it.customerPackageId, count: it.quantity }] : [],
      lineTotal: minor(it.lineTotal),
      ...(it.notes ? { note: it.notes } : {}),
    })),
    totals: {
      subtotal,
      expressFee: minor(o.expressSurcharge),
      driverFee: minor(o.driverFee),
      discount: minor(o.discountTotal),
      taxable: minor(o.netAmount),
      vat: minor(o.vatAmount),
      total: minor(o.total),
    },
    vatBps: Math.round(num(o.vatRate) * 100),
    express: o.express,
    handover: { inbound: o.inbound === 'PICKUP' ? 'pickup' : 'dropoff', outbound: o.outbound === 'DELIVERY' ? 'delivery' : 'collect' },
    ...(o.address ? { address: o.address } : {}),
    ...(o.pickupSlot ? { pickupSlot: slotJson(o.pickupSlot) } : {}),
    ...(o.deliverySlot ? { deliverySlot: slotJson(o.deliverySlot) } : {}),
    notes: o.notes ?? '',
    payment: {
      method: METHOD_OUT[method] ?? 'cash_counter',
      status: paid ? 'paid' : o.status === 'DRAFT' && o.appPaymentMethod === 'WALLET' ? 'due_on_receipt' : 'pay_at_counter',
    },
    // What the shop scans: the receipt barcode once numbered, the app reference before that.
    pickupToken: o.orderNo !== null ? `O${o.orderNo}` : (o.appRef ?? ''),
    ...(o.promoCode ? { promoCode: o.promoCode } : {}),
    // Who is coming, and the code to read out when a delivery arrives.
    ...(o.driverName && (o.handoverStatus === 'PICKUP_EN_ROUTE' || o.handoverStatus === 'OUT_FOR_DELIVERY') ? { driver: o.driverName.trim().split(/\s+/)[0] } : {}),
    ...(o.handoverStatus === 'PICKED_UP' ? { collected: true } : {}),
    ...(o.source === 'APP' && o.outbound === 'DELIVERY' && o.status === 'READY' ? { deliveryCode: deliveryCode(secret, o.id) } : {}),
    ...(o.handedTo ? { handedTo: o.handedTo } : {}),
    ...(num(o.lateCredit) > 0 ? { lateCredit: minor(o.lateCredit) } : {}),
    ...(o.repeatOrderId ? { repeat: true } : {}),
    issues: o.issues.map((i) => issueDto(i, currency)),
    canReport: canReport(o, o.issues.some((i) => !i.resolvedAt)),
    // Only while the customer is still waiting with the order ready; staff stop seeing it at the same point.
    ...(waitingOutside(o) && o.curbsidePlate ? { arrival: { plate: o.curbsidePlate, at: o.curbsideAt!.toISOString() } } : {}),
  };
}

export const ORDER_INCLUDE = {
  items: { orderBy: { lineNo: 'asc' } },
  events: { where: { toStatus: { in: ['PICKUP_EN_ROUTE', 'IN_PROCESS', 'IRONING', 'OUT_FOR_DELIVERY'] } }, select: { toStatus: true, createdAt: true } },
  issues: { orderBy: { createdAt: 'desc' } },
  payments: { select: { method: true, kind: true, amount: true } },
} satisfies Prisma.OrderInclude;
