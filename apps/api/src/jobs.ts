import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { PrismaClient, Tenant } from '@prisma/client';
import { DEFAULT_WORKING_HOURS, bhDate, parseSettings, promiseOf, slotInstant, type WorkingHours } from '@laundry/shared';
import { inShop } from './lib/request-context';
import type { Ctx } from './lib/service-context';
import { tenantDb, type TenantDb } from './lib/tenant-db';
import { generateRecurringExpenses } from './modules/finance.service';
import { expirePackages } from './modules/wallet.service';
import { runRepeatOrders } from './modules/repeat.service';
import { notifyStaff } from './modules/staff-notices';
import { subscriptionInfo } from './lib/subscription';

/**
 * Housekeeping jobs. Docker runs all of them hourly in-process (scheduleJobs);
 * on Vercel each one is a cron endpoint (modules/cron.routes.ts). All are
 * idempotent and safe to run concurrently (Vercel may deliver a cron twice),
 * so running them late, twice at once, or from both places is harmless.
 */

function systemCtx(t: Tenant): Ctx {
  return {
    tenantId: t.id,
    userId: 'system',
    userName: 'System',
    settings: parseSettings(t.settings),
    perms: { modules: {}, caps: {}, maxDiscountPercent: 0 },
    workingHours: (t.workingHours as unknown as WorkingHours) ?? DEFAULT_WORKING_HOURS,
    roleKey: null,
  };
}

/** Run `fn` for every tenant that is not read-only; returns the total it reports. */
async function forEachActiveTenant(
  prisma: PrismaClient,
  job: string,
  fn: (db: TenantDb, ctx: Ctx) => Promise<number>,
  log?: FastifyBaseLogger,
): Promise<number> {
  const tenants = await prisma.tenant.findMany();
  let total = 0;
  for (const t of tenants) {
    if (subscriptionInfo(t).readOnly) continue;
    try {
      const ctx = systemCtx(t);
      const n = await inShop(ctx.settings.currency, () => fn(tenantDb(prisma, t.id), ctx));
      if (n) log?.info({ tenant: t.slug, job, count: n }, 'job ran');
      total += n;
    } catch (e) {
      log?.error({ err: e, tenant: t.slug, job }, 'job failed');
    }
  }
  return total;
}

/** Recurring expenses (rent, internet…) generated up to today. */
export function runRecurringExpenses(prisma: PrismaClient, log?: FastifyBaseLogger) {
  return forEachActiveTenant(prisma, 'recurring-expenses', (db, ctx) => generateRecurringExpenses(db, ctx), log);
}

/** Unused bonus credit of expired packages is written off. */
export function runPackageExpiry(prisma: PrismaClient, log?: FastifyBaseLogger) {
  return forEachActiveTenant(prisma, 'package-expiry', (db, ctx) => db.$transaction((tx) => expirePackages(tx, ctx)), log);
}

/** Expired sign-in sessions and spent rate-limit counters are deleted. */
export async function runSessionCleanup(prisma: PrismaClient) {
  const now = new Date();
  const r = await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } });
  return r.count;
}

/** Each morning, what has to be finished today and what is already late, on the phones of whoever runs the shop. */
export function runMorningAlerts(app: FastifyInstance) {
  return forEachActiveTenant(
    app.prisma,
    'morning-alerts',
    async (db, ctx) => {
      const now = new Date();
      const endOfDay = slotInstant(bhDate(), 24);
      const orders = await db.order.findMany({
        where: { source: 'APP', status: { in: ['RECEIVED', 'IN_PROCESS', 'IRONING', 'READY'] } },
        select: { status: true, outbound: true, promisedAt: true, deliverySlot: true },
      });
      const due = orders
        // A collected order is done once it is ready; it may wait at the counter for days.
        .filter((o) => o.status !== 'READY' || o.outbound === 'DELIVERY')
        .map((o) => promiseOf(o))
        .filter((p): p is Date => !!p && p <= endOfDay);
      if (!due.length) return 0;
      const late = due.filter((p) => p < now).length;
      await notifyStaff(app, ctx.tenantId, 'morning', { due: due.length - late, late }, { any: [['settings', 'edit'], ['delivery', 'edit']] }, { screen: 'orders' });
      return due.length;
    },
    app.log,
  );
}

/** All housekeeping jobs, in order. */
export async function runJobs(prisma: PrismaClient, log?: FastifyBaseLogger) {
  await runRecurringExpenses(prisma, log);
  await runPackageExpiry(prisma, log);
  await runSessionCleanup(prisma);
}

export function scheduleJobs(app: FastifyInstance) {
  const run = async () => {
    try {
      await runJobs(app.prisma, app.log);
      // These two reach people's phones, so they wait for the morning (UTC+3; an hour later in the UAE and Oman).
      const hour = (new Date().getUTCHours() + 3) % 24;
      if (hour === 7) await runMorningAlerts(app);
      if (hour >= 8) await runRepeatOrders(app);
    } catch (e) {
      app.log.error(e, 'jobs failed');
    }
  };
  setTimeout(run, 10_000);
  return setInterval(run, 60 * 60 * 1000);
}
