import { loadConfig } from '../config';
import { createPrisma } from '../lib/prisma';
import { DEMO_PUBLIC_PASSWORD_WARNING, demoShopUsesPublicPassword, ensureDemoShop } from './demo';
import { ensurePlans, ensureSuperAdmin } from './tenant-setup';

/**
 * `npm run db:seed`: plans, super admin and (with --demo) the demo shop. In production the demo shop
 * needs a strong DEMO_PASSWORD; see ensureDemoShop.
 */
async function main() {
  const config = loadConfig();
  const prisma = createPrisma();
  await ensurePlans(prisma);
  const admin = await ensureSuperAdmin(prisma, config.superAdminEmail, config.superAdminPassword);
  console.log(admin ? `Super admin: ${admin.email}` : 'Super admin: set SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD to create one');
  if (process.argv.includes('--demo')) console.log(await ensureDemoShop(prisma, process.env, config.isProduction));
  if (config.isProduction && (await demoShopUsesPublicPassword(prisma))) console.warn(DEMO_PUBLIC_PASSWORD_WARNING);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
