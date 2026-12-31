import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AREAS, COUNTRY_CODES, GCC_COUNTRIES, currencyInfo, currencyOf, isValidMobile, normalizeMobile } from '@laundry/shared';
import { issueOtp, verifyOtp } from '../lib/app-auth';
import { audit, loadAppAuth, requireTenant } from '../lib/context';
import { AppError, forbidden } from '../lib/errors';
import { isExpoPushToken } from '../lib/push';
import { checkPasswordLogin, createStaffAppSession, recordLogin } from '../lib/staff-login';
import { parse } from '../lib/validate';
import { createTenant } from '../seed/tenant-setup';
import { meDto } from './auth.routes';
import catalogRoutes from './catalog.routes';
import deliveriesRoutes from './deliveries.routes';
import growthRoutes from './growth.routes';
import customersRoutes from './customers.routes';
import dashboardRoutes from './dashboard.routes';
import filesRoutes from './files.routes';
import financeRoutes from './finance.routes';
import marketplaceRoutes from './marketplace.routes';
import ordersRoutes from './orders.routes';
import settingsRoutes, { assignCustomerCode } from './settings.routes';
import trackingRoutes from './tracking.routes';
import walletRoutes from './wallet.routes';

/** "Al Noor Laundry" → "al-noor-laundry-4821": a free shop code nobody had to think of. */
async function freeSlug(app: FastifyInstance, name: string): Promise<string> {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'laundry';
  for (let i = 0; i < 20; i++) {
    const slug = `${base}-${crypto.randomInt(1000, 10000)}`;
    if (!(await app.prisma.tenant.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  throw new Error('Could not allocate a shop code');
}

/**
 * The laundry side of the phone app (/api/v1/business): the same routes, permissions and services as the
 * staff web app, signed in with a bearer token instead of a cookie. Nothing here may do more than the web app.
 */
export default async function businessAppRoutes(app: FastifyInstance) {
  const { prisma, config } = app;

  app.addHook('onRequest', async (req) => {
    req.auth = await loadAppAuth(prisma, req);
  });

  const phoneOf = (raw: string) => {
    const phone = normalizeMobile(raw);
    if (!isValidMobile(phone)) throw new AppError(400, 'invalid_phone', 'Enter a valid mobile number');
    return phone;
  };

  // ── Signing in ──────────────────────────────────────────

  app.post('/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const body = parse(
      z.object({ shopCode: z.string().trim().toLowerCase().max(60).nullish(), identifier: z.string().trim().min(1).max(200), password: z.string().min(1).max(200) }),
      req.body,
    );
    const user = await checkPasswordLogin(prisma, body);
    // Ghassla's own admin works on the web; its account must not be usable from a phone token.
    if (!user.tenantId) throw new AppError(403, 'WEB_ONLY', 'Sign in to this account on the web');
    await recordLogin(prisma, user, req.ip, 'Phone app');
    return { token: await createStaffAppSession(prisma, { userId: user.id, tenantId: user.tenantId, ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '') }) };
  });

  app.post('/auth/logout', async (req) => {
    // The phone's alerts stop with the sign-out, in the same request: afterwards the token can't ask for it.
    const { pushToken } = parse(z.object({ pushToken: z.string().max(200).nullish() }).nullish(), req.body) ?? {};
    if (req.auth) {
      if (pushToken) await prisma.staffPushToken.deleteMany({ where: { token: pushToken, userId: req.auth.user.id } });
      await prisma.session.delete({ where: { id: req.auth.sessionId } }).catch(() => undefined);
    }
    return { ok: true };
  });

  app.get('/me', async (req) => {
    const a = requireTenant(req);
    return { ...meDto(a), closeRequestedAt: a.tenant.closeRequestedAt };
  });

  // ── Alerts on this phone ────────────────────────────────

  app.post('/push-tokens', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const a = requireTenant(req);
    const body = parse(z.object({ token: z.string().max(200).refine(isExpoPushToken, 'Not an Expo push token'), platform: z.enum(['ios', 'android']), lang: z.enum(['en', 'ar']).default('en') }), req.body);
    const mine = { tenantId: a.tenant.id, userId: a.user.id, platform: body.platform, lang: body.lang };
    await prisma.staffPushToken.upsert({ where: { token: body.token }, update: mine, create: { ...mine, token: body.token } });
    return { ok: true };
  });

  app.delete('/push-tokens/:token', async (req) => {
    const a = requireTenant(req);
    const { token } = parse(z.object({ token: z.string().min(1).max(200) }), req.params);
    await prisma.staffPushToken.deleteMany({ where: { token, userId: a.user.id } });
    return { ok: true };
  });

  /**
   * The owner asks for the account to be closed (or changes their mind). The marketplace page goes down at once;
   * Ghassla closes the account itself, because invoices have to be handed over and kept for the tax authority.
   */
  app.post('/auth/close', async (req) => {
    const a = requireTenant(req);
    if (a.roleKey !== 'OWNER') throw forbidden('Only the owner can close the account');
    const { close } = parse(z.object({ close: z.boolean() }), req.body);
    await prisma.tenant.update({ where: { id: a.tenant.id }, data: { closeRequestedAt: close ? (a.tenant.closeRequestedAt ?? new Date()) : null } });
    await audit(app.tdb(req), req, close ? 'account.close_requested' : 'account.close_cancelled', 'tenant', a.tenant.id);
    return { ok: true };
  });

  // ── Opening an account from the app ─────────────────────

  /** `open`: the account is created on the spot. Otherwise Ghassla gets a request and calls the owner. */
  app.get('/signup', async () => ({ open: config.publicSignup, areas: AREAS.map((a) => ({ id: a.id, country: a.country, name: { en: a.en, ar: a.ar } })) }));

  app.post('/signup/code', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const { phone } = parse(z.object({ phone: z.string().min(6).max(20) }), req.body);
    return issueOtp(app, phoneOf(phone), req.ip);
  });

  const signupSchema = z.object({
    shopName: z.string().trim().min(2).max(120),
    ownerName: z.string().trim().min(2).max(120),
    /** Where the laundry is; without it, where the phone number is from. */
    country: z.enum(COUNTRY_CODES).nullish(),
    area: z.string().max(40).nullish(),
    phone: z.string().min(6).max(20),
    otp: z.string().min(4).max(8),
    /** Needed only when accounts are created on the spot. */
    email: z.string().trim().toLowerCase().email().nullish(),
    password: z.string().min(8).max(200).nullish(),
  });

  /** The one-time code takes the place of the web form's bot check, so an account always has a working phone behind it. */
  app.post('/signup', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const body = parse(signupSchema, req.body);
    const phone = phoneOf(body.phone);
    const country = body.country ?? GCC_COUNTRIES.find((c) => phone.startsWith(c.dial))?.iso ?? 'BH';
    const area = AREAS.find((a) => a.id === body.area && a.country === country) ?? null;
    if (config.publicSignup && (!body.email || !body.password)) throw new AppError(400, 'VALIDATION', 'Enter an email and a password');
    await verifyOtp(prisma, config.appSecret, phone, body.otp);

    if (!config.publicSignup) {
      const data = { shopName: body.shopName, ownerName: body.ownerName, country, area: area?.id ?? null, handledAt: null };
      await prisma.signupRequest.upsert({ where: { phone }, create: { ...data, phone }, update: data });
      return { status: 'requested' as const };
    }

    if (await prisma.user.findUnique({ where: { email: body.email! } })) throw new AppError(409, 'EMAIL_TAKEN', 'This email is already registered');
    const { tenant, owner } = await createTenant(prisma, {
      slug: await freeSlug(app, body.shopName),
      name: body.shopName,
      phone: `+${phone}`,
      address: area ? `${area.en}, ${currencyInfo(currencyOf(country)).country.name.en}` : null,
      currency: currencyOf(country),
      email: body.email!,
      owner: { name: body.ownerName, username: 'owner', email: body.email!, password: body.password! },
      // They came from the app, so their customers can use it from the start.
      settings: { customerApp: { enabled: true } },
    });
    await assignCustomerCode(prisma, tenant.id);
    await recordLogin(prisma, { id: owner.id, name: owner.name, tenantId: tenant.id }, req.ip, 'Phone app');
    return { status: 'created' as const, token: await createStaffAppSession(prisma, { userId: owner.id, tenantId: tenant.id, ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '') }) };
  });

  // ── Running the shop: the staff web app's own routes ────

  await app.register(dashboardRoutes, { prefix: '/dashboard' });
  await app.register(ordersRoutes, { prefix: '/orders' });
  await app.register(trackingRoutes, { prefix: '/tracking' });
  await app.register(customersRoutes, { prefix: '/customers' });
  await app.register(walletRoutes, { prefix: '/wallet' });
  await app.register(financeRoutes, { prefix: '/finance' });
  await app.register(catalogRoutes, { prefix: '/catalog' });
  await app.register(settingsRoutes, { prefix: '/settings' });
  await app.register(marketplaceRoutes, { prefix: '/marketplace' });
  await app.register(filesRoutes, { prefix: '/files' });
  await app.register(deliveriesRoutes, { prefix: '/deliveries' });
  await app.register(growthRoutes, { prefix: '/growth' });
}
