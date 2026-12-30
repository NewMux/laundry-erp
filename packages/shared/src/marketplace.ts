import './zod-env';
import { z } from 'zod';

/** Areas of Bahrain a laundry can say it is in, or that its drivers cover. The app and the web page show these names. */
export const AREAS = [
  { id: 'adliya', en: 'Adliya', ar: 'العدلية' },
  { id: 'aali', en: "A'ali", ar: 'عالي' },
  { id: 'amwaj', en: 'Amwaj Islands', ar: 'جزر أمواج' },
  { id: 'arad', en: 'Arad', ar: 'عراد' },
  { id: 'askar', en: 'Askar', ar: 'عسكر' },
  { id: 'awali', en: 'Awali', ar: 'عوالي' },
  { id: 'budaiya', en: 'Budaiya', ar: 'البديع' },
  { id: 'busaiteen', en: 'Busaiteen', ar: 'البسيتين' },
  { id: 'diyar', en: 'Diyar Al Muharraq', ar: 'ديار المحرق' },
  { id: 'durrat', en: 'Durrat Al Bahrain', ar: 'درة البحرين' },
  { id: 'galali', en: 'Galali', ar: 'قلالي' },
  { id: 'gudaibiya', en: 'Gudaibiya', ar: 'القضيبية' },
  { id: 'hamad_town', en: 'Hamad Town', ar: 'مدينة حمد' },
  { id: 'hamala', en: 'Hamala', ar: 'الهملة' },
  { id: 'hidd', en: 'Hidd', ar: 'الحد' },
  { id: 'hoora', en: 'Hoora', ar: 'الحورة' },
  { id: 'isa_town', en: 'Isa Town', ar: 'مدينة عيسى' },
  { id: 'janabiya', en: 'Janabiya', ar: 'الجنبية' },
  { id: 'jidhafs', en: 'Jidhafs', ar: 'جدحفص' },
  { id: 'juffair', en: 'Juffair', ar: 'الجفير' },
  { id: 'malkiya', en: 'Malkiya', ar: 'المالكية' },
  { id: 'manama', en: 'Manama', ar: 'المنامة' },
  { id: 'muharraq', en: 'Muharraq', ar: 'المحرق' },
  { id: 'riffa', en: 'Riffa', ar: 'الرفاع' },
  { id: 'saar', en: 'Saar', ar: 'سار' },
  { id: 'salman_town', en: 'Salman Town', ar: 'مدينة سلمان' },
  { id: 'salmaniya', en: 'Salmaniya', ar: 'السلمانية' },
  { id: 'sanabis', en: 'Sanabis', ar: 'السنابس' },
  { id: 'seef', en: 'Seef', ar: 'السيف' },
  { id: 'sitra', en: 'Sitra', ar: 'سترة' },
  { id: 'tubli', en: 'Tubli', ar: 'توبلي' },
  { id: 'umm_al_hassam', en: 'Umm Al Hassam', ar: 'أم الحصم' },
  { id: 'zallaq', en: 'Zallaq', ar: 'الزلاق' },
  { id: 'zinj', en: 'Zinj', ar: 'الزنج' },
] as const;

const AREA_IDS = new Set<string>(AREAS.map((a) => a.id));
export const areaById = (id: string) => AREAS.find((a) => a.id === id) ?? null;
const zArea = z.string().refine((v) => AREA_IDS.has(v), 'Choose an area from the list');

/** What a laundry says about itself on its marketplace page. Shown to customers only once Ghassla has approved it. */
export const listingContentSchema = z.object({
  /** Where the shop is. */
  area: zArea,
  /** Other areas its drivers cover. */
  serves: z.array(zArea).max(AREAS.length).default([]).transform((v) => [...new Set(v)].sort()),
  tagline: z.string().trim().min(3).max(80),
  taglineAr: z.string().trim().max(80).default(''),
  about: z.string().trim().max(600).default(''),
  aboutAr: z.string().trim().max(600).default(''),
});
export type ListingContent = z.infer<typeof listingContentSchema>;

/** Stored content, or null when there is none (or it no longer parses). */
export function parseListing(raw: unknown): ListingContent | null {
  const r = listingContentSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * OFF: the owner hasn't turned it on. PENDING: waiting for Ghassla, not shown yet. LIVE: shown.
 * CHANGES_PENDING: shown as last approved while Ghassla looks at an edit. REJECTED: sent back with a reason.
 */
export type ListingStatus = 'OFF' | 'PENDING' | 'LIVE' | 'CHANGES_PENDING' | 'REJECTED';

export function listingStatus(l: { enabled: boolean; live: unknown; submittedAt: Date | null } | null): ListingStatus {
  if (!l?.enabled) return 'OFF';
  if (l.submittedAt) return l.live ? 'CHANGES_PENDING' : 'PENDING';
  return l.live ? 'LIVE' : 'REJECTED';
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-01-31');
export const offerSchema = z
  .object({
    title: z.string().trim().min(3).max(60),
    titleAr: z.string().trim().max(60).default(''),
    details: z.string().trim().max(200).default(''),
    detailsAr: z.string().trim().max(200).default(''),
    startsOn: day.nullable().default(null),
    endsOn: day.nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((o) => !o.startsOn || !o.endsOn || o.endsOn >= o.startsOn, { message: 'The offer must end after it starts', path: ['endsOn'] });
export type OfferInput = z.infer<typeof offerSchema>;

/** Is the offer running on this day (Bahrain date, yyyy-mm-dd)? */
export function offerRunning(o: { isActive: boolean; startsOn: string | null; endsOn: string | null }, today: string): boolean {
  return o.isActive && (!o.startsOn || o.startsOn <= today) && (!o.endsOn || o.endsOn >= today);
}

export const MAX_OFFERS = 10;
