import type { PrismaClient, Tenant, User } from '@prisma/client';
import { hashPassword, randomToken, sha256, verifyPassword } from './crypto';
import { AppError } from './errors';
import { cryptoId } from './ids';
import { subscriptionInfo } from './subscription';
import { APP_SESSION_MS, scopedDb } from './context';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

/** Compared against when the account doesn't exist, so "no such user" takes as long as "wrong password". */
let dummyHash: Promise<string> | null = null;
const timingDummy = () => (dummyHash ??= hashPassword('not-a-real-password'));

/** Check a staff password sign-in (email, or shop code + username), with lockout. Used by the web and the phone app. */
export async function checkPasswordLogin(
  prisma: PrismaClient,
  body: { shopCode?: string | null; identifier: string; password: string },
): Promise<User & { tenant: Tenant | null }> {
  const ident = body.identifier.toLowerCase();
  let user: (User & { tenant: Tenant | null }) | null = null;
  if (ident.includes('@')) {
    user = await prisma.user.findUnique({ where: { email: ident }, include: { tenant: true } });
  } else {
    if (!body.shopCode) throw new AppError(400, 'SHOP_REQUIRED', 'Enter your shop code to sign in with a username');
    const tenant = await prisma.tenant.findUnique({ where: { slug: body.shopCode } });
    if (tenant) {
      user = await prisma.user.findUnique({
        where: { tenantId_username: { tenantId: tenant.id, username: ident } },
        include: { tenant: true },
      });
    }
  }
  const invalid = new AppError(401, 'INVALID_LOGIN', 'Incorrect sign-in details');
  if (!user || !user.isActive) {
    await verifyPassword(body.password, await timingDummy());
    throw invalid;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(423, 'LOCKED', 'Too many failed attempts. Try again in a few minutes.');
  }
  if (!(await verifyPassword(body.password, user.passwordHash))) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: failed >= MAX_FAILED ? 0 : failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null },
    });
    throw invalid;
  }
  if (user.tenant && subscriptionInfo(user.tenant).state === 'SUSPENDED') {
    throw new AppError(403, 'TENANT_SUSPENDED', 'This account is suspended. Please contact Ghassla support.');
  }
  return user;
}

export async function recordLogin(prisma: PrismaClient, user: Pick<User, 'id' | 'name' | 'tenantId'>, ip: string, note?: string) {
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  if (user.tenantId) {
    await scopedDb(prisma, user.tenantId).auditLog.create({
      data: { tenantId: user.tenantId, userId: user.id, userName: user.name, action: 'auth.login', entity: 'user', entityId: user.id, note: note ?? null, ip },
    });
  }
}

/**
 * A staff session for the phone app: a bearer token kept in the phone's keychain. Unlike a counter
 * browser it isn't ended by the shop's idle timeout, only after 30 days without use.
 */
export async function createStaffAppSession(prisma: PrismaClient, input: { userId: string; tenantId: string; ip: string; userAgent: string }): Promise<string> {
  const token = randomToken();
  await prisma.session.create({
    data: {
      id: cryptoId(),
      tokenHash: sha256(token),
      userId: input.userId,
      tenantId: input.tenantId,
      isApp: true,
      ip: input.ip,
      userAgent: input.userAgent.slice(0, 300),
      expiresAt: new Date(Date.now() + APP_SESSION_MS),
    },
  });
  return token;
}
