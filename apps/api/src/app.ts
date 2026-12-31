import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { AppConfig } from './config';
import { loadAuth, requireTenant, scopedDb } from './lib/context';
import { CSP_DIRECTIVES } from './lib/csp';
import { AppError, localizeError } from './lib/errors';
import { pgRateLimitStore } from './lib/rate-limit-store';
import { requestContext, requestCurrency, requestLang } from './lib/request-context';
import { createStorage, type FileStorage } from './lib/storage';
import type { TenantDb } from './lib/tenant-db';
import { closePdf } from './pdf/render';

import authRoutes from './modules/auth.routes';
import platformRoutes from './modules/platform.routes';
import onboardingRoutes from './modules/onboarding.routes';
import settingsRoutes from './modules/settings.routes';
import usersRoutes from './modules/users.routes';
import catalogRoutes from './modules/catalog.routes';
import customersRoutes from './modules/customers.routes';
import walletRoutes from './modules/wallet.routes';
import ordersRoutes from './modules/orders.routes';
import trackingRoutes from './modules/tracking.routes';
import financeRoutes from './modules/finance.routes';
import reportsRoutes from './modules/reports.routes';
import staffRoutes from './modules/staff.routes';
import payrollRoutes from './modules/payroll.routes';
import dashboardRoutes from './modules/dashboard.routes';
import documentsRoutes from './modules/documents.routes';
import filesRoutes from './modules/files.routes';
import exportRoutes from './modules/export.routes';
import auditRoutes from './modules/audit.routes';
import cronRoutes from './modules/cron.routes';
import businessAppRoutes from './modules/business-app.routes';
import customerAppRoutes from './modules/customer-app.routes';
import marketplaceRoutes from './modules/marketplace.routes';
import deliveriesRoutes from './modules/deliveries.routes';
import growthRoutes from './modules/growth.routes';
import publicPageRoutes from './modules/public-page.routes';
import { sendOrderNotices } from './modules/order-notices';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
    config: AppConfig;
    /** Uploaded files: local directory (Docker) or Supabase Storage (Vercel). */
    storage: FileStorage;
    /** Tenant-scoped Prisma client for the signed-in user's shop. */
    tdb: (req: FastifyRequest) => TenantDb;
  }
}

/** Mutations still allowed while a tenant is read-only (expired subscription). */
const READ_ONLY_ALLOW = [/^\/api\/auth\//, /^\/api\/v1\/business\/auth\//];

/** Public pages linked from the customer app and the app stores; static files in apps/web/public. */
const LEGAL_PAGES = new Set(['privacy', 'terms', 'support']);

export async function buildApp(prisma: PrismaClient, config: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.isTest ? false : { level: process.env.LOG_LEVEL ?? 'info' },
    trustProxy: true,
    bodyLimit: 5 * 1024 * 1024,
  });

  if (config.otpPilot) {
    app.log.warn(`Customer app pilot sign-in is ON for ${config.otpPilot.numbers.size} phone number(s): they sign in with the fixed pilot code and no SMS is sent`);
  } else if (process.env.CUSTOMER_OTP_PILOT_NUMBERS || process.env.CUSTOMER_OTP_PILOT_CODE) {
    app.log.warn('Customer app pilot sign-in is OFF: it needs CUSTOMER_OTP_PILOT_NUMBERS and a 6-digit CUSTOMER_OTP_PILOT_CODE');
  }
  if (config.customerOtpDevCode && !config.isTest) {
    app.log.warn('CUSTOMER_OTP_DEV_CODE is set: every customer-app sign-in code (except for pilot numbers) is that fixed value and nothing is sent. Never leave it set in production.');
  }
  app.decorate('prisma', prisma);
  app.decorate('config', config);
  app.decorate('storage', createStorage(config));
  app.decorate('tdb', (req: FastifyRequest) => scopedDb(prisma, requireTenant(req).tenant.id));
  app.decorateRequest('auth', null);
  app.decorateRequest('orderNotices', null);
  // Tell customers about the order changes a successful staff request made (sent before replying, so a
  // serverless function isn't frozen mid-send; Expo answers in well under a second).
  app.addHook('onSend', async (req, reply, payload) => {
    const notices = req.orderNotices;
    if (notices?.length && reply.statusCode < 400) {
      req.orderNotices = null;
      await sendOrderNotices(app, notices);
    }
    return payload;
  });

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: { useDefaults: false, directives: CSP_DIRECTIVES },
    crossOriginEmbedderPolicy: false,
  });
  // Counters live in Postgres so every serverless instance shares them. If the store ever fails the
  // request goes through (login is also protected by its own account lockout), and the failure is logged.
  await app.register(rateLimit, {
    global: false,
    allowList: config.isTest ? () => true : undefined,
    store: pgRateLimitStore(prisma, app.log),
    skipOnError: true,
  });
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 5 } });

  // The customer app (/api/v1) authenticates with bearer tokens, never cookies,
  // so it may be called from any origin.
  const isCustomerApi = (url: string) => url.startsWith('/api/v1/');
  app.addHook('onRequest', async (req, reply) => {
    if (!isCustomerApi(req.url)) return;
    reply.header('Access-Control-Allow-Origin', '*');
    reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept');
    reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    reply.header('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') return reply.status(204).send();
  });

  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/') || isCustomerApi(req.url)) return;
    req.auth = await loadAuth(prisma, req);
  });

  // CSRF protection: state-changing API calls must come from our own origin.
  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/') || req.method === 'GET' || req.method === 'HEAD' || isCustomerApi(req.url)) return;
    const origin = req.headers.origin;
    if (origin) {
      const host = req.headers['x-forwarded-host'] ?? req.headers.host;
      try {
        const o = new URL(origin);
        const allowed = new URL(config.publicUrl);
        if (o.host !== host && o.host !== allowed.host) {
          throw new AppError(403, 'BAD_ORIGIN', 'Cross-site request blocked');
        }
      } catch (e) {
        if (e instanceof AppError) throw e;
        throw new AppError(403, 'BAD_ORIGIN', 'Cross-site request blocked');
      }
    }
  });

  // Expired subscriptions → read-only mode.
  app.addHook('preHandler', async (req) => {
    if (!req.url.startsWith('/api/') || req.method === 'GET' || req.method === 'HEAD') return;
    const a = req.auth;
    if (!a?.tenant || a.supportMode) return;
    if (a.subscription?.readOnly && !READ_ONLY_ALLOW.some((r) => r.test(req.url))) {
      throw new AppError(402, 'READ_ONLY', 'Your subscription has expired. The account is read-only until it is renewed.');
    }
  });

  // The shop's currency and the language of messages, for code that has no request at hand (zMoney,
  // validation messages). Set in the last hook before the handler, once the body is parsed, so it
  // carries through the handler.
  app.addHook('preHandler', (req, _reply, done) => {
    requestContext.run({ currency: requestCurrency(req), lang: requestLang(req) }, () => done());
  });

  app.setErrorHandler((err, req, reply) => {
    // Messages are in the language the staff app asked for (X-Lang); codes never change.
    const lang = requestLang(req);
    const currency = requestCurrency(req);
    const fail = (status: number, code: string, message: string, extra: { details?: unknown; text?: AppError['text'] } = {}) =>
      reply.status(status).send({ error: { code, message: localizeError(lang, currency, code, message, extra.text), details: extra.details } });
    if (err instanceof AppError) return fail(err.statusCode, err.code, err.message, { details: err.details, text: err.text });
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') return fail(409, 'DUPLICATE', 'A record with the same value already exists');
      if (err.code === 'P2025') return fail(404, 'NOT_FOUND', 'Record not found');
    }
    const e = err as { statusCode?: number; code?: string; message?: string };
    if (e.statusCode === 429) return fail(429, 'RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.');
    if (e.statusCode && e.statusCode < 500) return fail(e.statusCode, e.code ?? 'BAD_REQUEST', e.message ?? 'Bad request');
    req.log.error(err);
    return fail(500, 'INTERNAL', 'Something went wrong. Please try again.');
  });

  app.get('/api/health', async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, time: new Date().toISOString() };
  });

  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(onboardingRoutes, { prefix: '/api/onboarding' });
  await app.register(platformRoutes, { prefix: '/api/platform' });
  await app.register(settingsRoutes, { prefix: '/api/settings' });
  await app.register(usersRoutes, { prefix: '/api/users' });
  await app.register(catalogRoutes, { prefix: '/api/catalog' });
  await app.register(customersRoutes, { prefix: '/api/customers' });
  await app.register(walletRoutes, { prefix: '/api/wallet' });
  await app.register(ordersRoutes, { prefix: '/api/orders' });
  await app.register(trackingRoutes, { prefix: '/api/tracking' });
  await app.register(financeRoutes, { prefix: '/api/finance' });
  await app.register(reportsRoutes, { prefix: '/api/reports' });
  await app.register(staffRoutes, { prefix: '/api/staff' });
  await app.register(payrollRoutes, { prefix: '/api/payroll' });
  await app.register(dashboardRoutes, { prefix: '/api/dashboard' });
  await app.register(documentsRoutes, { prefix: '/api/documents' });
  await app.register(filesRoutes, { prefix: '/api/files' });
  await app.register(exportRoutes, { prefix: '/api/export' });
  await app.register(auditRoutes, { prefix: '/api/audit' });
  await app.register(cronRoutes, { prefix: '/api/cron' });
  await app.register(marketplaceRoutes, { prefix: '/api/marketplace' });
  await app.register(deliveriesRoutes, { prefix: '/api/deliveries' });
  await app.register(growthRoutes, { prefix: '/api/growth' });
  await app.register(customerAppRoutes, { prefix: '/api/v1' });
  await app.register(businessAppRoutes, { prefix: '/api/v1/business' });
  await app.register(publicPageRoutes, { prefix: '/l' });

  // Serve the built web app (single-page app) when available: Docker only. On
  // Vercel the "web" service serves it, and @fastify/static is never loaded
  // there (it require()s an ESM-only package, which Vercel's launcher rejects).
  if (!config.onVercel && config.webDist && fs.existsSync(config.webDist)) {
    const root = path.resolve(config.webDist);
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, {
      root,
      wildcard: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('sw.js') || filePath.endsWith('index.html') || filePath.endsWith('.webmanifest')) {
          res.header('Cache-Control', 'no-cache');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.header('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    });
    app.get('/*', (req, reply) => {
      const rel = decodeURIComponent((req.params as { '*': string })['*'] ?? '');
      if (rel === 'api' || rel.startsWith('api/')) {
        return reply.status(404).send({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.url} not found` } });
      }
      const file = path.join(root, rel);
      if (rel && file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return reply.sendFile(rel);
      }
      // The public legal pages (privacy, terms, support) are static files served at clean URLs, like on Vercel.
      if (LEGAL_PAGES.has(rel) && fs.existsSync(`${file}.html`)) {
        return reply.sendFile(`${rel}.html`);
      }
      reply.header('Cache-Control', 'no-cache');
      return reply.sendFile('index.html');
    });
  }

  app.setNotFoundHandler((req, reply) => {
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.url} not found` } });
  });

  app.addHook('onClose', async () => {
    await closePdf();
  });

  return app;
}
