import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MAX_OFFERS, areasOf, currencyInfo, listingContentSchema, offerSchema, parseListing, parseSettings } from '@laundry/shared';
import { audit, perm, requireTenant } from '../lib/context';
import { AppError, notFound } from '../lib/errors';
import { parse } from '../lib/validate';
import { listingState, ratingsOf, reviewerName } from './marketplace.service';

const idParam = z.object({ id: z.string().min(1).max(64) });

/** The laundry's own side of the marketplace: its page, offers and reviews (web settings and the owner's phone app). */
export default async function marketplaceRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: perm('settings', 'view') }, async (req) => {
    const a = requireTenant(req);
    const db = app.tdb(req);
    const [listing, offers, ratings, reviews] = await Promise.all([
      db.marketListing.findFirst(),
      db.offer.findMany({ orderBy: { createdAt: 'desc' } }),
      ratingsOf(app.prisma, [a.tenant.id]),
      db.review.findMany({ include: { customer: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return {
      listing: listingState(listing, a.tenant),
      appEnabled: a.settings.customerApp.enabled,
      code: a.tenant.customerCode,
      pageUrl: a.tenant.customerCode ? `${app.config.publicUrl}/l/${a.tenant.customerCode}` : null,
      offers,
      rating: ratings.get(a.tenant.id) ?? { average: 0, count: 0 },
      reviews: reviews.map((r) => ({ id: r.id, name: reviewerName(r.customer.name), rating: r.rating, comment: r.comment, reply: r.reply, hidden: r.hidden, createdAt: r.createdAt })),
      areas: areasOf(currencyInfo(a.settings.currency).country.iso),
    };
  });

  /** Save the page. New or changed text waits for Ghassla; meanwhile customers keep seeing the approved copy. */
  app.put('/listing', { preHandler: perm('settings', 'edit') }, async (req) => {
    const a = requireTenant(req);
    const body = parse(z.object({ enabled: z.boolean(), content: listingContentSchema }), req.body);
    if (body.enabled && !parseSettings(a.tenant.settings).customerApp.enabled) {
      throw new AppError(409, 'APP_OFF', 'Turn on the customer app first, so people who find you can order');
    }
    const here = new Set(areasOf(currencyInfo(a.settings.currency).country.iso).map((x) => x.id));
    if (![body.content.area, ...body.content.serves].every((x) => here.has(x))) throw new AppError(400, 'WRONG_AREA', 'Choose areas in your country');
    const db = app.tdb(req);
    const before = await db.marketListing.findFirst();
    const draft = JSON.stringify(body.content);
    const approved = !!before?.live && JSON.stringify(parseListing(before.live)) === draft;
    const alreadyWaiting = !!before?.submittedAt && JSON.stringify(parseListing(before.draft)) === draft;
    const data = {
      enabled: body.enabled,
      draft: body.content,
      submittedAt: !body.enabled || approved ? null : alreadyWaiting ? before!.submittedAt : new Date(),
      rejectReason: null,
    };
    const listing = await db.marketListing.upsert({ where: { tenantId: a.tenant.id }, create: { ...data, tenantId: a.tenant.id }, update: data });
    if ((before?.enabled ?? false) !== body.enabled) await audit(db, req, 'marketplace.listing', 'tenant', a.tenant.id, { enabled: before?.enabled ?? false }, { enabled: body.enabled });
    return { listing: listingState(listing, a.tenant) };
  });

  app.post('/offers', { preHandler: perm('settings', 'edit') }, async (req) => {
    const a = requireTenant(req);
    const body = parse(offerSchema, req.body);
    const db = app.tdb(req);
    if ((await db.offer.count()) >= MAX_OFFERS) throw new AppError(409, 'TOO_MANY', `You can have up to ${MAX_OFFERS} offers. Delete an old one first`, undefined, { key: 'TOO_MANY_OFFERS', params: { max: MAX_OFFERS } });
    return { offer: await db.offer.create({ data: { ...body, tenantId: a.tenant.id } }) };
  });

  app.put('/offers/:id', { preHandler: perm('settings', 'edit') }, async (req) => {
    const { id } = parse(idParam, req.params);
    const body = parse(offerSchema, req.body);
    const db = app.tdb(req);
    if (!(await db.offer.findFirst({ where: { id } }))) throw notFound('Offer');
    return { offer: await db.offer.update({ where: { id }, data: body }) };
  });

  app.delete('/offers/:id', { preHandler: perm('settings', 'edit') }, async (req) => {
    const { id } = parse(idParam, req.params);
    await app.tdb(req).offer.deleteMany({ where: { id } });
    return { ok: true };
  });

  /** Answer a review in public (empty removes the answer). Laundries can't hide reviews; Ghassla can. */
  app.put('/reviews/:id/reply', { preHandler: perm('settings', 'edit') }, async (req) => {
    const { id } = parse(idParam, req.params);
    const { reply } = parse(z.object({ reply: z.string().trim().max(400) }), req.body);
    const db = app.tdb(req);
    if (!(await db.review.findFirst({ where: { id } }))) throw notFound('Review');
    await db.review.update({ where: { id }, data: { reply: reply || null, repliedAt: reply ? new Date() : null } });
    return { ok: true };
  });
}
