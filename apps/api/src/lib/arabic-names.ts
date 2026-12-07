import type { DocLanguage } from '@laundry/shared';
import type { TenantDb } from './tenant-db';

/**
 * Order lines keep the item and service names they were sold under (the shop's main names). An Arabic
 * screen shows the catalogue's Arabic name instead, where the shop has set one.
 */
export function arabicNameMap(rows: { name: string; nameAr: string | null }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of rows) if (r.nameAr?.trim() && !m.has(r.name)) m.set(r.name, r.nameAr.trim());
  return m;
}

/** Adds itemNameAr (the catalogue's Arabic name, or null) to every line of these orders. */
export async function withArabicItemNames<T extends { items: { itemName: string }[] }>(
  db: TenantDb,
  orders: T[],
): Promise<(Omit<T, 'items'> & { items: (T['items'][number] & { itemNameAr: string | null })[] })[]> {
  const names = [...new Set(orders.flatMap((o) => o.items.map((i) => i.itemName)))];
  const ar = names.length
    ? arabicNameMap(await db.itemType.findMany({ where: { name: { in: names } }, select: { name: true, nameAr: true } }))
    : new Map<string, string>();
  return orders.map((o) => ({ ...o, items: o.items.map((i) => ({ ...i, itemNameAr: ar.get(i.itemName) ?? null })) }));
}

type Line = { itemName: string; itemTypeId: string | null; serviceName: string; serviceTypeId: string | null };

/**
 * Line names as a document in this language prints them: the catalogue's Arabic names in an Arabic document, both names in
 * a bilingual one. A line whose item or service has no Arabic name keeps the name it was sold under.
 */
export async function documentLineNames(db: TenantDb, lines: Line[], language: DocLanguage): Promise<(line: Line) => { itemName: string; serviceName: string }> {
  const ar = new Map<string, string>();
  if (language !== 'en') {
    const itemIds = lines.map((l) => l.itemTypeId).filter((x): x is string => !!x);
    const serviceIds = lines.map((l) => l.serviceTypeId).filter((x): x is string => !!x);
    const [items, services] = await Promise.all([
      db.itemType.findMany({ where: { id: { in: itemIds } }, select: { id: true, nameAr: true } }),
      db.serviceType.findMany({ where: { id: { in: serviceIds } }, select: { id: true, nameAr: true } }),
    ]);
    for (const x of [...items, ...services]) if (x.nameAr?.trim()) ar.set(x.id, x.nameAr.trim());
  }
  const named = (name: string, id: string | null) => {
    const a = id ? ar.get(id) : undefined;
    if (!a || a === name) return name;
    return language === 'ar' ? a : `${name} / ${a}`;
  };
  return (l) => ({ itemName: named(l.itemName, l.itemTypeId), serviceName: named(l.serviceName, l.serviceTypeId) });
}
