import type { PrismaClient } from '@prisma/client';
import {
  DEFAULT_CURRENCY,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_WORKING_HOURS,
  ROLE_KEYS,
  SALARIES_CATEGORY,
  currencyInfo,
  referralDefaults,
  tenantSettingsSchema,
  type CurrencyCode,
  type DocLanguage,
  type WorkingHours,
} from '@laundry/shared';
import { adminPasswordProblem } from '../config';
import { hashPassword } from '../lib/crypto';
import { tenantDb } from '../lib/tenant-db';
import { DEFAULT_PLANS, PRICE_TEMPLATES, SERVICES, TRIAL_DAYS, defaultPackages, templatePrice, type PriceTemplateKey } from './templates';

const ROLE_NAMES: Record<string, string> = { OWNER: 'Owner', MANAGER: 'Manager', CASHIER: 'Cashier', WORKER: 'Worker', DRIVER: 'Driver' };

export async function ensurePlans(prisma: PrismaClient) {
  for (const p of DEFAULT_PLANS) {
    await prisma.plan.upsert({
      where: { code: p.code },
      update: {},
      create: { code: p.code, name: p.name, priceMonthly: p.priceMonthly, maxUsers: p.maxUsers, features: p.features, sortOrder: p.sortOrder },
    });
  }
}

export async function ensureSuperAdmin(prisma: PrismaClient, email?: string, password?: string) {
  const existing = await prisma.user.findFirst({ where: { isSuperAdmin: true } });
  if (existing || !email || !password) return existing;
  // Local development and the tests may use a throwaway password; a production admin may not.
  const production = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
  const weak = production ? adminPasswordProblem(password) : null;
  if (weak) throw new Error(`SUPERADMIN_PASSWORD ${weak}. Set a strong, unique password before the super admin is created.`);
  return prisma.user.create({
    data: {
      tenantId: null,
      isSuperAdmin: true,
      name: 'Ghassla Admin',
      username: email.toLowerCase(),
      email: email.toLowerCase(),
      passwordHash: await hashPassword(password),
    },
  });
}

export interface CreateTenantInput {
  slug: string;
  name: string;
  crNumber?: string | null;
  vatNumber?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  workingHours?: WorkingHours;
  template?: PriceTemplateKey;
  planCode?: string;
  trialDays?: number;
  owner: { name: string; username: string; email?: string | null; password: string; pin?: string | null };
  /** The shop's currency (BHD by default): also sets the VAT rate to its country's standard rate. */
  currency?: CurrencyCode;
  /** Language of the shop's receipts and documents (English by default). */
  documentLanguage?: DocLanguage;
  /** Further settings; these win over the defaults above (e.g. a VAT rate typed at signup). */
  settings?: Record<string, unknown>;
}

/** Create a new laundry account with roles, owner, expense categories and a starter price list. */
export async function createTenant(prisma: PrismaClient, input: CreateTenantInput) {
  const plan = await prisma.plan.findUnique({ where: { code: input.planCode ?? 'business' } });
  const trialDays = input.trialDays ?? TRIAL_DAYS;
  const currency = input.currency ?? DEFAULT_CURRENCY;
  const settings = tenantSettingsSchema.parse({
    currency,
    vatRate: currencyInfo(currency).country.vatRate,
    ...(input.documentLanguage ? { documentLanguage: input.documentLanguage } : {}),
    ...(input.settings ?? {}),
  });
  if (!settings.customerApp.referral.enabled) Object.assign(settings.customerApp.referral, referralDefaults(currency));

  const tenant = await prisma.tenant.create({
    data: {
      slug: input.slug,
      name: input.name,
      crNumber: input.crNumber ?? null,
      vatNumber: input.vatNumber ?? null,
      address: input.address ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      workingHours: (input.workingHours ?? DEFAULT_WORKING_HOURS) as object,
      settings: settings as object,
      status: 'TRIAL',
      planId: plan?.id ?? null,
      trialEndsAt: new Date(Date.now() + trialDays * 86400_000),
    },
  });
  const db = tenantDb(prisma, tenant.id);

  const roles: Record<string, string> = {};
  for (const key of ROLE_KEYS) {
    const r = await db.role.create({
      data: { tenantId: tenant.id, key, name: ROLE_NAMES[key], permissions: DEFAULT_ROLE_PERMISSIONS[key] as object, isSystem: true },
    });
    roles[key] = r.id;
  }

  const owner = await db.user.create({
    data: {
      tenantId: tenant.id,
      name: input.owner.name,
      username: input.owner.username.toLowerCase(),
      email: input.owner.email ? input.owner.email.toLowerCase() : null,
      passwordHash: await hashPassword(input.owner.password),
      pinHash: input.owner.pin ? await hashPassword(input.owner.pin) : null,
      roleId: roles.OWNER,
    },
  });

  await db.expenseCategory.createMany({
    data: DEFAULT_EXPENSE_CATEGORIES.map((name, i) => ({ tenantId: tenant.id, name, isSystem: name === SALARIES_CATEGORY, sortOrder: i })),
  });

  await applyPriceTemplate(prisma, tenant.id, input.template ?? 'standard', settings.currency, settings.documentLanguage === 'ar');
  return { tenant, owner, roles };
}

/**
 * The starter price list: services, items with their prices, and packages. Names are stored in
 * English and Arabic; prices and packages are in the shop's currency, and package names in Arabic
 * for a shop whose documents are in Arabic.
 */
export async function applyPriceTemplate(prisma: PrismaClient, tenantId: string, template: PriceTemplateKey, currency: CurrencyCode = DEFAULT_CURRENCY, arabic = false) {
  const db = tenantDb(prisma, tenantId);
  const services: Record<string, string> = {};
  let i = 0;
  for (const s of SERVICES) {
    const created = await db.serviceType.create({
      data: {
        tenantId,
        name: s.name,
        nameAr: s.nameAr,
        iconKey: s.iconKey,
        requiresProcessing: s.requiresProcessing,
        requiresIroning: s.requiresIroning,
        turnaroundHours: s.turnaroundHours,
        expressTurnaroundHours: s.expressTurnaroundHours,
        sortOrder: i++,
      },
    });
    services[s.key] = created.id;
  }
  const items: Record<string, string> = {};
  let order = 0;
  for (const it of PRICE_TEMPLATES[template].items) {
    const item = await db.itemType.create({
      data: { tenantId, name: it.name, nameAr: it.nameAr, imageKey: it.imageKey, category: it.category, unit: it.unit ?? 'PIECE', sortOrder: order++ },
    });
    items[it.imageKey] = item.id;
    const rows = Object.entries(it.prices)
      .filter(([, price]) => price !== null && price !== undefined)
      .map(([key, price]) => ({ tenantId, itemTypeId: item.id, serviceTypeId: services[key], price: templatePrice(price as number, currency) }));
    if (rows.length) await db.priceListEntry.createMany({ data: rows });
  }
  if (template !== 'empty') {
    for (const p of defaultPackages(currency, arabic)) {
      if (p.kind === 'ITEMS' && (!items[p.itemKey] || !services[p.serviceKey])) continue;
      await db.package.create({
        data: {
          tenantId,
          name: p.name,
          kind: p.kind,
          price: p.price,
          creditValue: p.kind === 'CREDIT' ? p.creditValue : null,
          itemCount: p.kind === 'ITEMS' ? p.itemCount : null,
          itemTypeId: p.kind === 'ITEMS' ? items[p.itemKey] : null,
          serviceTypeId: p.kind === 'ITEMS' ? services[p.serviceKey] : null,
          validityDays: p.validityDays,
          sortOrder: p.sortOrder,
        },
      });
    }
  }
  return { services, items };
}
