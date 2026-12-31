import type { MarketListing, Offer, PrismaClient, Review, Tenant } from '@prisma/client';
import { GCC_COUNTRIES, areaById, bhDate, currencyInfo, listingStatus, offerRunning, parseListing, parseSettings, type CountryCode, type ListingContent } from '@laundry/shared';
import { scopedDb } from '../lib/context';
import { AppError } from '../lib/errors';
import { subscriptionInfo } from '../lib/subscription';
import { enterShop } from '../lib/request-context';
import { currencyDto, laundryDto, minorUnits, openingHours, text, workingHoursOf } from './customer-app.dto';
import type { Member } from './customer-app.service';

/** Most laundries a single search returns. */
const MAX_LISTED = 200;
const REVIEWS_SHOWN = 30;

type Listed = MarketListing & { tenant: Tenant };

/**
 * May customers see this laundry's page? The owner turned it on, Ghassla approved it, the customer app is on
 * and the account can take orders. A lapsed or suspended laundry disappears by itself and comes back by itself.
 */
export function isPublic(l: Pick<MarketListing, 'enabled' | 'live'>, t: Tenant): boolean {
  const sub = subscriptionInfo(t);
  return l.enabled && !t.closeRequestedAt && parseListing(l.live) !== null && !!t.customerCode && !sub.readOnly && parseSettings(t.settings).customerApp.enabled;
}

const areaOut = (id: string) => {
  const a = areaById(id);
  return { id, name: { en: a?.en ?? id, ar: a?.ar ?? id } };
};

export const offerOut = (o: Offer) => ({
  id: o.id,
  title: text(o.title, o.titleAr),
  ...(o.details || o.detailsAr ? { details: text(o.details || o.detailsAr, o.detailsAr) } : {}),
  ...(o.endsOn ? { endsOn: o.endsOn } : {}),
});

/** Only the first name: enough to look like a person, not enough to identify one. */
export function reviewerName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return /\p{L}/u.test(first) ? first.slice(0, 20) : '';
}

const reviewOut = (r: Review & { customer: { name: string } }) => ({
  id: r.id,
  name: reviewerName(r.customer.name),
  rating: r.rating,
  comment: r.comment,
  at: r.createdAt.toISOString(),
  ...(r.reply ? { reply: r.reply } : {}),
});

const round1 = (n: number) => Math.round(n * 10) / 10;

export async function ratingsOf(prisma: PrismaClient, tenantIds: string[]) {
  const rows = await prisma.review.groupBy({ by: ['tenantId'], where: { tenantId: { in: tenantIds }, hidden: false }, _avg: { rating: true }, _count: true });
  return new Map(rows.map((r) => [r.tenantId, { average: round1(r._avg.rating ?? 0), count: r._count }]));
}
const NO_RATING = { average: 0, count: 0 };

export const logoPath = (t: Pick<Tenant, 'customerCode' | 'logoFileId'>) =>
  t.logoFileId ? `/v1/market/${t.customerCode}/logo?v=${encodeURIComponent(t.logoFileId)}` : undefined;

function cardOf(t: Tenant, c: ListingContent, rating: { average: number; count: number }, fromPrice: number | null, offers: Offer[]) {
  const { customerApp: a, currency } = parseSettings(t.settings);
  const logo = logoPath(t);
  return {
    code: t.customerCode!,
    name: text(t.name, t.nameAr),
    tagline: text(c.tagline, c.taglineAr),
    country: currencyInfo(currency).country.iso,
    area: areaOut(c.area),
    serves: c.serves.filter((x) => x !== c.area).map(areaOut),
    rating,
    ...(fromPrice !== null ? { fromPrice } : {}),
    currency: currencyDto(currency),
    pickup: a.pickup.enabled,
    delivery: a.delivery.enabled,
    hours: openingHours(workingHoursOf(t), currency),
    ...(logo ? { logoUrl: logo } : {}),
    ...(offers[0] ? { offer: text(offers[0].title, offers[0].titleAr) } : {}),
  };
}

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').replace(/[أإآ]/g, 'ا').toLowerCase();

/** Search the marketplace by country, text (name, tagline, area, service or offer) and area. */
export async function searchMarket(prisma: PrismaClient, input: { q?: string; area?: string; country?: CountryCode }) {
  const everywhere: Listed[] = (await prisma.marketListing.findMany({ where: { enabled: true }, include: { tenant: true } })).filter((l) => isPublic(l, l.tenant));
  const currencyOfShop = new Map(everywhere.map((l) => [l.tenantId, currencyInfo(parseSettings(l.tenant.settings).currency)]));
  const at = (l: Listed) => currencyOfShop.get(l.tenantId)!;
  // Every country is offered, so people can see where Ghassla is and isn't yet.
  const countries = GCC_COUNTRIES.map((c) => ({ id: c.iso, name: c.name, count: everywhere.filter((l) => at(l).country.iso === c.iso).length }));
  const rows = input.country ? everywhere.filter((l) => at(l).country.iso === input.country) : everywhere;
  const ids = rows.map((l) => l.tenantId);
  const [ratings, prices, offers, services] = await Promise.all([
    ratingsOf(prisma, ids),
    prisma.priceListEntry.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: ids }, isActive: true, price: { gt: 0 }, itemType: { isActive: true, unit: 'PIECE' }, serviceType: { isActive: true } },
      _min: { price: true },
    }),
    prisma.offer.findMany({ where: { tenantId: { in: ids }, isActive: true }, orderBy: { createdAt: 'desc' } }),
    prisma.serviceType.findMany({ where: { tenantId: { in: ids }, isActive: true }, select: { tenantId: true, name: true, nameAr: true } }),
  ]);
  const from = new Map(prices.map((p) => [p.tenantId, p._min.price]));
  const words = fold(input.q ?? '').split(/\s+/).filter(Boolean);

  const all = rows.map((l) => {
    const c = parseListing(l.live)!;
    const own = offers.filter((o) => o.tenantId === l.tenantId && offerRunning(o, bhDate(new Date(), at(l).country.utcOffset)));
    const min = from.get(l.tenantId);
    const card = cardOf(l.tenant, c, ratings.get(l.tenantId) ?? NO_RATING, min === null || min === undefined ? null : minorUnits(at(l).code)(min), own);
    const areas = [card.area, ...card.serves];
    const haystack = fold(
      [
        card.name.en, card.name.ar, card.tagline.en, card.tagline.ar,
        ...areas.flatMap((a) => [a.name.en, a.name.ar]),
        ...own.flatMap((o) => [o.title, o.titleAr]),
        ...services.filter((s) => s.tenantId === l.tenantId).flatMap((s) => [s.name, s.nameAr ?? '']),
      ].join(' '),
    );
    return { card, areaIds: new Set(areas.map((a) => a.id)), haystack };
  });

  // Areas worth offering as a filter: the ones some laundry is in or drives to.
  const counts = new Map<string, number>();
  for (const x of all) for (const id of x.areaIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  const areas = [...counts].map(([id, count]) => ({ ...areaOut(id), count })).sort((a, b) => a.name.en.localeCompare(b.name.en));

  // A few ratings shouldn't outrank many: pull every average towards 4 until there are enough of them.
  const score = (r: { average: number; count: number }) => (r.average * r.count + 4 * 5) / (r.count + 5);
  const laundries = all
    .filter((x) => (!input.area || x.areaIds.has(input.area)) && words.every((w) => x.haystack.includes(w)))
    .map((x) => x.card)
    .sort((a, b) => {
      // In a chosen area, the laundries that are there come before the ones that only drive there.
      const here = Number(b.area.id === input.area) - Number(a.area.id === input.area);
      return here || score(b.rating) - score(a.rating) || a.name.en.localeCompare(b.name.en);
    })
    .slice(0, MAX_LISTED);
  return { laundries, areas, countries };
}

const notListed = () => new AppError(404, 'not_found', 'No laundry with that page');

export async function publicListing(prisma: PrismaClient, code: string): Promise<Listed & { content: ListingContent }> {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const l = clean ? await prisma.marketListing.findFirst({ where: { tenant: { customerCode: clean } }, include: { tenant: true } }) : null;
  if (!l || !isPublic(l, l.tenant)) throw notListed();
  return { ...l, content: parseListing(l.live)! };
}

/** Everything on a laundry's marketplace page: who they are, prices, offers and reviews. */
export async function marketPage(prisma: PrismaClient, code: string) {
  const l = await publicListing(prisma, code);
  const t = l.tenant;
  enterShop(parseSettings(t.settings).currency);
  const db = scopedDb(prisma, t.id);
  const today = bhDate();
  const [laundry, ratings, offers, reviews] = await Promise.all([
    laundryDto(db, t),
    ratingsOf(prisma, [t.id]),
    db.offer.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' } }),
    db.review.findMany({ where: { hidden: false }, include: { customer: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: REVIEWS_SHOWN }),
  ]);
  const logo = logoPath(t);
  const running = offers.filter((o) => offerRunning(o, today));
  const listedPrices = laundry.garments.flatMap((g) => Object.values(g.prices)).filter((p) => p > 0);
  return {
    card: cardOf(t, l.content, ratings.get(t.id) ?? NO_RATING, listedPrices.length ? Math.min(...listedPrices) : null, running),
    about: text(l.content.about, l.content.aboutAr),
    laundry: {
      ...laundry,
      ...(logo ? { logoUrl: logo } : {}),
      // Visitors have no session at this shop, so photos come from the public path.
      garments: laundry.garments.map((g) => (g.imageUrl ? { ...g, imageUrl: g.imageUrl.replace(`/v1/laundries/${t.id}/`, `/v1/market/${t.customerCode}/`) } : g)),
    },
    offers: running.map(offerOut),
    reviews: reviews.map(reviewOut),
  };
}

// ───────────────────────────── Reviews by customers ─────────────────────────────

export async function myReview(m: Member) {
  const [review, delivered] = await Promise.all([
    m.db.review.findFirst({ where: { customerId: m.customer.id } }),
    m.db.order.count({ where: { customerId: m.customer.id, status: 'DELIVERED' } }),
  ]);
  return { canReview: delivered > 0, review: review ? { rating: review.rating, comment: review.comment } : null };
}

/** One rating per customer, changeable, and only once the laundry has handed an order back to them. */
export async function saveReview(m: Member, input: { rating: number; comment: string }) {
  const delivered = await m.db.order.count({ where: { customerId: m.customer.id, status: 'DELIVERED' } });
  if (delivered === 0) throw new AppError(409, 'not_available', 'You can rate a laundry after you get your first order back');
  await m.db.review.upsert({
    where: { customerId: m.customer.id },
    create: { tenantId: m.tenant.id, customerId: m.customer.id, ...input },
    // A changed review is a new text: an old reply may no longer answer it. A hidden one stays hidden.
    update: { ...input, reply: null, repliedAt: null },
  });
  return myReview(m);
}

export async function reportReview(prisma: PrismaClient, userId: string, reviewId: string) {
  const r = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!r) throw new AppError(404, 'not_found', 'Review not found');
  if (!r.reportedBy.includes(userId)) await prisma.review.update({ where: { id: r.id }, data: { reportedBy: { push: userId } } });
}

// ───────────────────────────── Owner side ─────────────────────────────

export function listingState(l: MarketListing | null, t: Tenant) {
  return {
    enabled: l?.enabled ?? false,
    status: listingStatus(l),
    draft: parseListing(l?.draft),
    live: parseListing(l?.live),
    submittedAt: l?.submittedAt ?? null,
    rejectReason: l?.rejectReason ?? null,
    /** False while listed but hidden for another reason (customer app off, subscription lapsed). */
    visible: l ? isPublic(l, t) : false,
  };
}
