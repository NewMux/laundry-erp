import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { FileObject } from '@prisma/client';
import { z } from 'zod';
import { COUNTRY_CODES, ISSUE_KINDS, REPEAT_DAYS, currencyInfo, normalizeMobile, isValidMobile } from '@laundry/shared';
import { createAppSession, issueOtp, requireAppUser, verifyOtp } from '../lib/app-auth';
import { scopedDb } from '../lib/context';
import { AppError } from '../lib/errors';
import { readFile } from '../lib/files';
import { isExpoPushToken } from '../lib/push';
import { parse } from '../lib/validate';
import { referralCodeOf } from './growth.service';
import { createRepeat, listRepeats } from './repeat.service';
import { notifyStaff } from './staff-notices';
import { ORDER_INCLUDE, addressDto, canEscalate, canReport, creditPackageDto, itemLooks, laundryDto, minorUnits, orderDto, packageDto, transactionDto } from './customer-app.dto';
import {
  announceArrival,
  assertWritable,
  cancelByCustomer,
  deleteAccount,
  deleteAddress,
  joinShop,
  memberOf,
  placeOrder,
  pricedDto,
  quote,
  saveAddress,
  tenantByCode,
  type Member,
} from './customer-app.service';
import { marketPage, myReview, publicListing, reportReview, saveReview, searchMarket } from './marketplace.service';

/** Phones per customer that get notifications. */
const MAX_PUSH_TOKENS = 10;

/**
 * The customer app's API (/api/v1). Bearer-token auth, JSON, errors as
 * { error: { code, message } } with the app's lower-case codes. Every call
 * after sign-in is scoped to one shop the customer has joined.
 */
export default async function customerAppRoutes(app: FastifyInstance) {
  const prisma = app.prisma;
  const member = async (req: FastifyRequest): Promise<Member> => {
    const user = await requireAppUser(prisma, req);
    const { id } = parse(z.object({ id: z.string().min(1).max(64) }), req.params);
    return memberOf(prisma, user, id);
  };
  const phoneOf = (raw: string) => {
    const phone = normalizeMobile(raw);
    if (!isValidMobile(phone)) throw new AppError(400, 'invalid_phone', 'Enter a valid mobile number');
    return phone;
  };

  /** Whether they found the shop in the marketplace or had its code (Ghassla's fee depends on it). */
  const joinedFrom = z.enum(['market', 'code']).default('code');

  async function membership(m: Member) {
    const [customer, packages, addresses] = await Promise.all([
      m.db.customer.findFirstOrThrow({ where: { id: m.customer.id } }),
      m.db.customerPackage.findMany({ where: { customerId: m.customer.id }, orderBy: { createdAt: 'desc' } }),
      m.db.customerAddress.findMany({ where: { customerId: m.customer.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }),
    ]);
    const currency = m.settings.currency;
    const minor = minorUnits(currency);
    return {
      laundryId: m.tenant.id,
      customerId: customer.id,
      walletBalance: minor(customer.walletPaid) + minor(customer.walletBonus),
      walletBonus: minor(customer.walletBonus),
      packages: packages.filter((p) => p.kind === 'ITEMS').map((p) => packageDto(p, currency)),
      // Older apps ignore this; their balance already includes the credit.
      creditPackages: packages.filter((p) => p.kind === 'CREDIT').map((p) => creditPackageDto(p, currency)),
      addresses: addresses.map(addressDto),
    };
  }

  async function loadOrder(m: Member, orderId: string) {
    const o = await m.db.order.findFirst({ where: { id: orderId, customerId: m.customer.id, status: { not: 'DRAFT' } }, include: ORDER_INCLUDE });
    const draft = o ? null : await m.db.order.findFirst({ where: { id: orderId, customerId: m.customer.id, source: 'APP' }, include: ORDER_INCLUDE });
    const found = o ?? draft;
    if (!found) throw new AppError(404, 'not_found', 'Order not found');
    return orderDto(found, found.payments, await itemLooks(m.db, [found]), app.config.appSecret, m.settings.currency);
  }

  // ── Public ──────────────────────────────────────────────

  app.get('/laundries/by-code/:code', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const { code } = parse(z.object({ code: z.string().min(1).max(20) }), req.params);
    const tenant = await tenantByCode(prisma, code);
    return laundryDto(scopedDb(prisma, tenant.id), tenant);
  });

  app.post('/auth/otp', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parse(z.object({ phone: z.string().min(6).max(20), laundryCode: z.string().min(1).max(20) }), req.body);
    await tenantByCode(prisma, body.laundryCode);
    return issueOtp(app, phoneOf(body.phone), req.ip);
  });

  app.post('/auth/verify', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const body = parse(z.object({ phone: z.string().min(6).max(20), laundryCode: z.string().min(1).max(20), otp: z.string().min(4).max(8), from: joinedFrom }), req.body);
    const phone = phoneOf(body.phone);
    const tenant = await tenantByCode(prisma, body.laundryCode);
    await verifyOtp(prisma, app.config.appSecret, phone, body.otp);
    const user = await prisma.appUser.upsert({ where: { phone }, update: {}, create: { phone } });
    const { customer } = await joinShop(prisma, user, tenant, body.from === 'market');
    // A shop that already knows this customer by name fills in the account's name.
    let name = user.name;
    if (!name && customer.name && customer.name !== `+${phone}` && !customer.name.startsWith('+')) {
      name = customer.name;
      await prisma.appUser.update({ where: { id: user.id }, data: { name } });
    }
    const token = await createAppSession(prisma, user.id);
    return {
      session: { token, phone: `+${phone}`, name },
      isNewCustomer: !name,
      laundry: await laundryDto(scopedDb(prisma, tenant.id), tenant),
    };
  });

  // ── Marketplace (public) ────────────────────────────────

  const browsing = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };
  const codeParam = z.object({ code: z.string().min(1).max(20) });
  async function sendPublicImage(reply: FastifyReply, file: FileObject | null) {
    const data = file ? await readFile(app, file) : null;
    if (!file || !data) throw new AppError(404, 'not_found', 'No picture');
    reply.header('Content-Type', file.mimeType);
    // Loaded by web pages on other origins too; the URL carries the file id, so it never goes stale.
    reply.header('Cross-Origin-Resource-Policy', 'cross-origin');
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(data);
  }

  app.get('/market', browsing, async (req) => {
    const q = parse(z.object({ q: z.string().max(80).optional(), area: z.string().max(40).optional(), country: z.enum(COUNTRY_CODES).optional() }), req.query);
    return searchMarket(prisma, q);
  });

  app.get('/market/:code', browsing, async (req) => marketPage(prisma, parse(codeParam, req.params).code));

  app.get('/market/:code/logo', async (req, reply) => {
    const { tenant } = await publicListing(prisma, parse(codeParam, req.params).code);
    const file = tenant.logoFileId ? await scopedDb(prisma, tenant.id).fileObject.findFirst({ where: { id: tenant.logoFileId, kind: 'LOGO' } }) : null;
    return sendPublicImage(reply, file);
  });

  app.get('/market/:code/items/:itemId/image', async (req, reply) => {
    const { code, itemId } = parse(codeParam.extend({ itemId: z.string().min(1).max(64) }), req.params);
    const { tenant } = await publicListing(prisma, code);
    const db = scopedDb(prisma, tenant.id);
    const item = await db.itemType.findFirst({ where: { id: itemId, isActive: true }, select: { imageFileId: true } });
    return sendPublicImage(reply, item?.imageFileId ? await db.fileObject.findFirst({ where: { id: item.imageFileId, kind: 'ITEM_IMAGE' } }) : null);
  });

  app.post('/market/reviews/:reviewId/report', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireAppUser(prisma, req);
    await reportReview(prisma, user.id, parse(z.object({ reviewId: z.string().min(1).max(64) }), req.params).reviewId);
    return reply.status(204).send();
  });

  app.get('/laundries/:id/review', async (req) => myReview(await member(req)));

  app.put('/laundries/:id/review', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const m = await member(req);
    return saveReview(m, parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).default('') }), req.body));
  });

  app.delete('/laundries/:id/review', async (req, reply) => {
    const m = await member(req);
    await m.db.review.deleteMany({ where: { customerId: m.customer.id } });
    return reply.status(204).send();
  });

  // ── Account ─────────────────────────────────────────────

  app.post('/laundries/join', async (req) => {
    const user = await requireAppUser(prisma, req);
    const { code, from } = parse(z.object({ code: z.string().min(1).max(20), from: joinedFrom }), req.body);
    const tenant = await tenantByCode(prisma, code);
    await joinShop(prisma, user, tenant, from === 'market');
    const m = await memberOf(prisma, user, tenant.id);
    return { laundry: await laundryDto(m.db, tenant), membership: await membership(m) };
  });

  app.patch('/laundries/:id/profile', async (req) => {
    const m = await member(req);
    const { name } = parse(z.object({ name: z.string().trim().min(2).max(60) }), req.body);
    await prisma.appUser.update({ where: { id: req.appUser!.id }, data: { name } });
    // The name is the customer's own; update it at every shop they joined.
    await prisma.customer.updateMany({ where: { appUserId: req.appUser!.id }, data: { name } });
    void m;
    return { ok: true };
  });

  app.delete('/account', async (req) => {
    const user = await requireAppUser(prisma, req);
    await deleteAccount(prisma, user);
    return { ok: true };
  });

  // ── Push notifications ──────────────────────────────────

  /** This phone gets order updates for the signed-in customer, in their language. A token moves to whoever signed in last. */
  app.post('/push-tokens', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const user = await requireAppUser(prisma, req);
    const body = parse(
      z.object({
        token: z.string().max(200).refine(isExpoPushToken, 'Not an Expo push token'),
        platform: z.enum(['ios', 'android']),
        lang: z.enum(['en', 'ar']).default('en'),
      }),
      req.body,
    );
    await prisma.appPushToken.upsert({
      where: { token: body.token },
      update: { appUserId: user.id, platform: body.platform, lang: body.lang },
      create: { appUserId: user.id, token: body.token, platform: body.platform, lang: body.lang },
    });
    // A customer has a handful of phones at most; drop the oldest beyond that.
    const stale = await prisma.appPushToken.findMany({ where: { appUserId: user.id }, orderBy: { updatedAt: 'desc' }, skip: MAX_PUSH_TOKENS, select: { id: true } });
    if (stale.length) await prisma.appPushToken.deleteMany({ where: { id: { in: stale.map((t) => t.id) } } });
    return { ok: true };
  });

  /** Signing out, or notifications turned off in the app: this phone gets no more updates. */
  app.delete('/push-tokens/:token', async (req, reply) => {
    const user = await requireAppUser(prisma, req);
    const { token } = parse(z.object({ token: z.string().min(1).max(200) }), req.params);
    await prisma.appPushToken.deleteMany({ where: { token, appUserId: user.id } });
    return reply.status(204).send();
  });

  // ── Shop ────────────────────────────────────────────────

  app.get('/laundries/:id', async (req) => {
    const m = await member(req);
    return laundryDto(m.db, m.tenant);
  });

  /** An owner's uploaded photo of an item. Any customer of the shop may see it; it needs their session, like everything else. */
  app.get('/laundries/:id/items/:itemId/image', async (req, reply) => {
    const m = await member(req);
    const { itemId } = parse(z.object({ itemId: z.string().min(1).max(64) }), req.params);
    const item = await m.db.itemType.findFirst({ where: { id: itemId }, select: { imageFileId: true } });
    const file = item?.imageFileId ? await m.db.fileObject.findFirst({ where: { id: item.imageFileId, kind: 'ITEM_IMAGE' } }) : null;
    const data = file ? await readFile(app, file) : null;
    if (!file || !data) throw new AppError(404, 'not_found', 'No photo for this item');
    reply.header('Content-Type', file.mimeType);
    // The URL carries the file id, so a replaced photo is a new URL and this one never goes stale.
    reply.header('Cache-Control', 'private, max-age=31536000, immutable');
    return reply.send(data);
  });

  app.get('/laundries/:id/membership', async (req) => membership(await member(req)));

  app.get('/laundries/:id/transactions', async (req) => {
    const m = await member(req);
    const txns = await m.db.walletTransaction.findMany({ where: { customerId: m.customer.id }, orderBy: { createdAt: 'desc' }, take: 200 });
    const paymentIds = txns.map((t) => t.paymentId).filter((x): x is string => !!x);
    const orderIds = txns.map((t) => t.orderId).filter((x): x is string => !!x);
    const [payments, orders] = await Promise.all([
      m.db.payment.findMany({ where: { id: { in: paymentIds } }, select: { id: true, method: true } }),
      m.db.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, orderNo: true } }),
    ]);
    const pay = new Map(payments.map((p) => [p.id, p]));
    const nos = new Map(orders.map((o) => [o.id, o.orderNo]));
    return txns.map((t) => transactionDto(t, t.paymentId ? pay.get(t.paymentId) : undefined, t.orderId ? nos.get(t.orderId) : null, m.settings.currency));
  });

  // Online top-ups need a payment gateway, which isn't connected: top up at the counter.
  app.post('/laundries/:id/wallet/top-ups', async (req) => {
    await member(req);
    throw new AppError(409, 'not_available', 'Online top-up is not available yet. Top up at the laundry counter.');
  });

  // ── Orders ──────────────────────────────────────────────

  const lineSchema = z.object({
    garmentId: z.string().min(1).max(64),
    service: z.string().min(1).max(64),
    quantity: z.number().int().min(1).max(200),
    note: z.string().max(140).nullish(),
  });
  const handoverSchema = z
    .object({ inbound: z.enum(['dropoff', 'pickup']), outbound: z.enum(['collect', 'delivery']) })
    .transform((h) => ({ inbound: h.inbound === 'pickup' ? ('PICKUP' as const) : ('DROPOFF' as const), outbound: h.outbound === 'delivery' ? ('DELIVERY' as const) : ('COLLECT' as const) }));
  const quoteSchema = z.object({
    lines: z.array(lineSchema).min(1).max(100),
    express: z.boolean().default(false),
    handover: handoverSchema,
    code: z.string().max(40).nullish(),
  });
  const slotSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), slotId: z.string().min(1).max(20) });

  app.get('/laundries/:id/orders', async (req) => {
    const m = await member(req);
    const orders = await m.db.order.findMany({
      where: { customerId: m.customer.id, OR: [{ status: { not: 'DRAFT' } }, { source: 'APP' }] },
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const looks = await itemLooks(m.db, orders);
    return orders.map((o) => orderDto(o, o.payments, looks, app.config.appSecret, m.settings.currency));
  });

  app.get('/laundries/:id/orders/:orderId', async (req) => {
    const m = await member(req);
    const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.params);
    return loadOrder(m, orderId);
  });

  app.post('/laundries/:id/quote', async (req) => {
    const m = await member(req);
    const body = parse(quoteSchema, req.body);
    return pricedDto(m, await quote(m, body), body.handover);
  });

  app.post('/laundries/:id/orders', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const m = await member(req);
    const body = parse(
      quoteSchema.extend({
        addressId: z.string().max(64).nullish(),
        pickupSlot: slotSchema.nullish(),
        deliverySlot: slotSchema.nullish(),
        notes: z.string().max(500).default(''),
        paymentMethod: z.enum(['wallet', 'card_counter', 'cash_counter', 'benefitpay']),
        idempotencyKey: z.string().min(8).max(100),
        expectedTotal: z.number().int().min(0).nullish(),
      }),
      req.body,
    );
    const id = await placeOrder(m, body);
    const o = await loadOrder(m, id);
    // A repeated request (same key) finds the order already placed; tell the shop once.
    if (Date.now() - Date.parse(o.createdAt) < 30_000) {
      await notifyStaff(app, m.tenant.id, 'new_order', { name: m.customer.name, no: o.number }, { any: [['pos', 'create'], ['tracking', 'edit']] }, { orderId: id });
    }
    return o;
  });

  app.post('/laundries/:id/orders/:orderId/cancel', async (req) => {
    const m = await member(req);
    assertWritable(m);
    const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.params);
    await cancelByCustomer(m, orderId);
    return loadOrder(m, orderId);
  });

  app.post('/laundries/:id/orders/:orderId/arrival', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const m = await member(req);
    assertWritable(m);
    const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.params);
    const { plate } = parse(z.object({ plate: z.string().trim().min(1).max(40) }), req.body);
    await announceArrival(m, orderId, plate);
    const o = await loadOrder(m, orderId);
    await notifyStaff(app, m.tenant.id, 'outside', { name: m.customer.name, no: o.number }, { any: [['delivery', 'create']] }, { orderId });
    return o;
  });

  // ── Problems with an order ──────────────────────────────

  app.post('/laundries/:id/orders/:orderId/issues', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const m = await member(req);
    const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.params);
    const body = parse(z.object({ kind: z.enum(ISSUE_KINDS), text: z.string().trim().max(500).default('') }), req.body);
    await m.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${orderId} AND "tenantId" = ${m.tenant.id} FOR UPDATE`;
      const o = await tx.order.findFirst({ where: { id: orderId, customerId: m.customer.id }, include: { issues: true } });
      if (!o) throw new AppError(404, 'not_found', 'Order not found');
      if (!canReport(o, o.issues.some((i) => !i.resolvedAt))) throw new AppError(409, 'invalid_order', 'You can’t report a problem with this order');
      await tx.orderIssue.create({ data: { tenantId: m.tenant.id, orderId, customerId: m.customer.id, kind: body.kind, text: body.text } });
    });
    const o = await loadOrder(m, orderId);
    await notifyStaff(app, m.tenant.id, 'issue', { name: m.customer.name, no: o.number }, { any: [['customers', 'edit']] }, { screen: 'issues' });
    return o;
  });

  /** The laundry didn't sort it out: Ghassla looks at it. */
  app.post('/laundries/:id/orders/:orderId/issues/:issueId/escalate', async (req) => {
    const m = await member(req);
    const { orderId, issueId } = parse(z.object({ orderId: z.string().min(1).max(64), issueId: z.string().min(1).max(64) }), req.params);
    const issue = await m.db.orderIssue.findFirst({ where: { id: issueId, orderId, customerId: m.customer.id } });
    if (!issue) throw new AppError(404, 'not_found', 'Problem not found');
    if (!canEscalate(issue)) throw new AppError(409, 'invalid_order', 'Give the laundry a day to answer first');
    // It is open again until Ghassla closes it.
    await m.db.orderIssue.update({ where: { id: issueId }, data: { escalatedAt: new Date(), resolvedAt: null } });
    return loadOrder(m, orderId);
  });

  // ── Bring a friend, repeat orders ───────────────────────

  app.get('/laundries/:id/referral', async (req) => {
    const m = await member(req);
    if (!m.settings.customerApp.referral.enabled) throw new AppError(404, 'not_found', 'This laundry has no friend offer');
    const friends = await m.db.order.count({ where: { referrerId: m.customer.id, status: 'DELIVERED' } });
    return { code: await referralCodeOf(m.db, m.customer), friends };
  });

  app.get('/laundries/:id/repeats', async (req) => listRepeats(await member(req)));

  app.post('/laundries/:id/repeats', async (req) => {
    const m = await member(req);
    assertWritable(m);
    const body = parse(z.object({ orderId: z.string().min(1).max(64), everyDays: z.number().refine((d) => (REPEAT_DAYS as readonly number[]).includes(d)) }), req.body);
    await createRepeat(m, body.orderId, body.everyDays);
    return listRepeats(m);
  });

  app.delete('/laundries/:id/repeats/:repeatId', async (req) => {
    const m = await member(req);
    const { repeatId } = parse(z.object({ repeatId: z.string().min(1).max(64) }), req.params);
    await m.db.repeatOrder.deleteMany({ where: { id: repeatId, customerId: m.customer.id } });
    return listRepeats(m);
  });

  // ── Addresses ───────────────────────────────────────────

  const addressSchema = z.object({
    label: z.string().trim().min(1).max(30),
    area: z.string().trim().min(1).max(80),
    /** Only Bahrain and Kuwait have numbered blocks. */
    block: z.string().trim().max(20).default(''),
    /** A road number in Bahrain, a street name or number elsewhere. */
    road: z.string().trim().min(1).max(80),
    building: z.string().trim().min(1).max(60),
    flat: z.string().trim().max(20).nullish(),
    notes: z.string().trim().max(200).nullish(),
    geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullish(),
    isDefault: z.boolean().optional(),
  });

  const readAddress = (m: Member, raw: unknown) => {
    const a = parse(addressSchema, raw);
    if (!a.block && currencyInfo(m.settings.currency).country.blocks) throw new AppError(400, 'validation', 'Enter the block');
    return a;
  };

  app.post('/laundries/:id/addresses', async (req) => {
    const m = await member(req);
    return addressDto(await saveAddress(m, readAddress(m, req.body)));
  });

  app.put('/laundries/:id/addresses/:addressId', async (req) => {
    const m = await member(req);
    const { addressId } = parse(z.object({ addressId: z.string().min(1).max(64) }), req.params);
    return addressDto(await saveAddress(m, { ...readAddress(m, req.body), id: addressId }));
  });

  app.delete('/laundries/:id/addresses/:addressId', async (req, reply) => {
    const m = await member(req);
    const { addressId } = parse(z.object({ addressId: z.string().min(1).max(64) }), req.params);
    await deleteAddress(m, addressId);
    return reply.status(204).send();
  });
}
