import './zod-env';
import { z } from 'zod';
import type { CountryCode } from './currency';

export interface Area {
  id: string;
  country: CountryCode;
  en: string;
  ar: string;
}

type Row = readonly [id: string, en: string, ar: string];
const inCountry = (country: CountryCode, rows: Row[]): Area[] => rows.map(([id, en, ar]) => ({ id, country, en, ar }));

/**
 * Areas a laundry can say it is in, or that its drivers cover, by country. The app and the web page show these
 * names. Bahrain's ids came first and have no prefix; stored pages use them, so ids never change.
 */
export const AREAS: Area[] = [
  ...inCountry('BH', [
    ['adliya', 'Adliya', 'العدلية'],
    ['aali', "A'ali", 'عالي'],
    ['amwaj', 'Amwaj Islands', 'جزر أمواج'],
    ['arad', 'Arad', 'عراد'],
    ['askar', 'Askar', 'عسكر'],
    ['awali', 'Awali', 'عوالي'],
    ['budaiya', 'Budaiya', 'البديع'],
    ['busaiteen', 'Busaiteen', 'البسيتين'],
    ['diyar', 'Diyar Al Muharraq', 'ديار المحرق'],
    ['durrat', 'Durrat Al Bahrain', 'درة البحرين'],
    ['galali', 'Galali', 'قلالي'],
    ['gudaibiya', 'Gudaibiya', 'القضيبية'],
    ['hamad_town', 'Hamad Town', 'مدينة حمد'],
    ['hamala', 'Hamala', 'الهملة'],
    ['hidd', 'Hidd', 'الحد'],
    ['hoora', 'Hoora', 'الحورة'],
    ['isa_town', 'Isa Town', 'مدينة عيسى'],
    ['janabiya', 'Janabiya', 'الجنبية'],
    ['jidhafs', 'Jidhafs', 'جدحفص'],
    ['juffair', 'Juffair', 'الجفير'],
    ['malkiya', 'Malkiya', 'المالكية'],
    ['manama', 'Manama', 'المنامة'],
    ['muharraq', 'Muharraq', 'المحرق'],
    ['riffa', 'Riffa', 'الرفاع'],
    ['saar', 'Saar', 'سار'],
    ['salman_town', 'Salman Town', 'مدينة سلمان'],
    ['salmaniya', 'Salmaniya', 'السلمانية'],
    ['sanabis', 'Sanabis', 'السنابس'],
    ['seef', 'Seef', 'السيف'],
    ['sitra', 'Sitra', 'سترة'],
    ['tubli', 'Tubli', 'توبلي'],
    ['umm_al_hassam', 'Umm Al Hassam', 'أم الحصم'],
    ['zallaq', 'Zallaq', 'الزلاق'],
    ['zinj', 'Zinj', 'الزنج'],
  ]),
  ...inCountry('SA', [
    ['sa_riyadh_north', 'North Riyadh', 'شمال الرياض'],
    ['sa_riyadh_south', 'South Riyadh', 'جنوب الرياض'],
    ['sa_riyadh_east', 'East Riyadh', 'شرق الرياض'],
    ['sa_riyadh_west', 'West Riyadh', 'غرب الرياض'],
    ['sa_riyadh_central', 'Central Riyadh', 'وسط الرياض'],
    ['sa_diriyah', 'Diriyah', 'الدرعية'],
    ['sa_kharj', 'Al Kharj', 'الخرج'],
    ['sa_jeddah_north', 'North Jeddah', 'شمال جدة'],
    ['sa_jeddah_south', 'South Jeddah', 'جنوب جدة'],
    ['sa_jeddah_east', 'East Jeddah', 'شرق جدة'],
    ['sa_jeddah_central', 'Central Jeddah', 'وسط جدة'],
    ['sa_makkah', 'Makkah', 'مكة المكرمة'],
    ['sa_madinah', 'Madinah', 'المدينة المنورة'],
    ['sa_taif', 'Taif', 'الطائف'],
    ['sa_yanbu', 'Yanbu', 'ينبع'],
    ['sa_rabigh', 'Rabigh', 'رابغ'],
    ['sa_dammam', 'Dammam', 'الدمام'],
    ['sa_khobar', 'Al Khobar', 'الخبر'],
    ['sa_dhahran', 'Dhahran', 'الظهران'],
    ['sa_qatif', 'Qatif', 'القطيف'],
    ['sa_jubail', 'Jubail', 'الجبيل'],
    ['sa_ahsa', 'Al Ahsa', 'الأحساء'],
    ['sa_hafar_al_batin', 'Hafar Al Batin', 'حفر الباطن'],
    ['sa_khafji', 'Khafji', 'الخفجي'],
    ['sa_buraidah', 'Buraidah', 'بريدة'],
    ['sa_unaizah', 'Unaizah', 'عنيزة'],
    ['sa_hail', 'Hail', 'حائل'],
    ['sa_tabuk', 'Tabuk', 'تبوك'],
    ['sa_arar', 'Arar', 'عرعر'],
    ['sa_sakaka', 'Sakaka', 'سكاكا'],
    ['sa_abha', 'Abha', 'أبها'],
    ['sa_khamis_mushait', 'Khamis Mushait', 'خميس مشيط'],
    ['sa_jazan', 'Jazan', 'جازان'],
    ['sa_najran', 'Najran', 'نجران'],
    ['sa_bahah', 'Al Bahah', 'الباحة'],
  ]),
  ...inCountry('AE', [
    ['ae_deira', 'Deira, Dubai', 'ديرة، دبي'],
    ['ae_bur_dubai', 'Bur Dubai', 'بر دبي'],
    ['ae_downtown', 'Downtown & Business Bay, Dubai', 'وسط المدينة والخليج التجاري، دبي'],
    ['ae_jumeirah', 'Jumeirah, Dubai', 'جميرا، دبي'],
    ['ae_al_barsha', 'Al Barsha, Dubai', 'البرشاء، دبي'],
    ['ae_al_quoz', 'Al Quoz, Dubai', 'القوز، دبي'],
    ['ae_dubai_marina', 'Dubai Marina & JLT', 'مرسى دبي وأبراج بحيرات جميرا'],
    ['ae_palm_jumeirah', 'Palm Jumeirah, Dubai', 'نخلة جميرا، دبي'],
    ['ae_jvc', 'Jumeirah Village, Dubai', 'قرية جميرا، دبي'],
    ['ae_arabian_ranches', 'Arabian Ranches & Dubailand', 'المرابع العربية ودبي لاند'],
    ['ae_mirdif', 'Mirdif, Dubai', 'مردف، دبي'],
    ['ae_silicon_oasis', 'Dubai Silicon Oasis', 'واحة دبي للسيليكون'],
    ['ae_international_city', 'International City, Dubai', 'المدينة العالمية، دبي'],
    ['ae_dubai_south', 'Dubai South', 'دبي الجنوب'],
    ['ae_abu_dhabi_island', 'Abu Dhabi Island', 'جزيرة أبوظبي'],
    ['ae_al_reem', 'Al Reem Island, Abu Dhabi', 'جزيرة الريم، أبوظبي'],
    ['ae_yas_saadiyat', 'Yas & Saadiyat, Abu Dhabi', 'ياس والسعديات، أبوظبي'],
    ['ae_khalifa_city', 'Khalifa City, Abu Dhabi', 'مدينة خليفة، أبوظبي'],
    ['ae_mbz_city', 'Mohamed bin Zayed City, Abu Dhabi', 'مدينة محمد بن زايد، أبوظبي'],
    ['ae_mussafah', 'Mussafah, Abu Dhabi', 'مصفح، أبوظبي'],
    ['ae_al_ain', 'Al Ain', 'العين'],
    ['ae_al_dhafra', 'Al Dhafra', 'الظفرة'],
    ['ae_sharjah', 'Sharjah', 'الشارقة'],
    ['ae_ajman', 'Ajman', 'عجمان'],
    ['ae_umm_al_quwain', 'Umm Al Quwain', 'أم القيوين'],
    ['ae_ras_al_khaimah', 'Ras Al Khaimah', 'رأس الخيمة'],
    ['ae_fujairah', 'Fujairah', 'الفجيرة'],
    ['ae_khor_fakkan', 'Khor Fakkan', 'خورفكان'],
  ]),
  ...inCountry('KW', [
    ['kw_kuwait_city', 'Kuwait City', 'مدينة الكويت'],
    ['kw_sharq', 'Sharq', 'شرق'],
    ['kw_dasman', 'Dasman', 'دسمان'],
    ['kw_shuwaikh', 'Shuwaikh', 'الشويخ'],
    ['kw_shamiya', 'Shamiya', 'الشامية'],
    ['kw_kaifan', 'Kaifan', 'كيفان'],
    ['kw_qadsiya', 'Qadsiya', 'القادسية'],
    ['kw_sulaibikhat', 'Sulaibikhat & Doha', 'الصليبخات والدوحة'],
    ['kw_hawally', 'Hawally', 'حولي'],
    ['kw_salmiya', 'Salmiya', 'السالمية'],
    ['kw_rumaithiya', 'Rumaithiya', 'الرميثية'],
    ['kw_jabriya', 'Jabriya', 'الجابرية'],
    ['kw_bayan', 'Bayan', 'بيان'],
    ['kw_mishref', 'Mishref', 'مشرف'],
    ['kw_salwa', 'Salwa', 'سلوى'],
    ['kw_south_surra', 'South Surra', 'جنوب السرة'],
    ['kw_farwaniya', 'Farwaniya', 'الفروانية'],
    ['kw_khaitan', 'Khaitan', 'خيطان'],
    ['kw_jleeb', 'Jleeb Al Shuyoukh', 'جليب الشيوخ'],
    ['kw_ardiya', 'Ardiya', 'العارضية'],
    ['kw_sabah_al_nasser', 'Sabah Al Nasser', 'صباح الناصر'],
    ['kw_mubarak_al_kabeer', 'Mubarak Al Kabeer', 'مبارك الكبير'],
    ['kw_sabah_al_salem', 'Sabah Al Salem', 'صباح السالم'],
    ['kw_ahmadi', 'Ahmadi', 'الأحمدي'],
    ['kw_fahaheel', 'Fahaheel', 'الفحيحيل'],
    ['kw_mangaf', 'Mangaf', 'المنقف'],
    ['kw_mahboula', 'Mahboula', 'المهبولة'],
    ['kw_abu_halifa', 'Abu Halifa', 'أبو حليفة'],
    ['kw_fintas', 'Fintas', 'الفنطاس'],
    ['kw_sabah_al_ahmad', 'Sabah Al Ahmad', 'صباح الأحمد'],
    ['kw_jahra', 'Jahra', 'الجهراء'],
    ['kw_saad_al_abdullah', 'Saad Al Abdullah', 'سعد العبد الله'],
  ]),
  ...inCountry('QA', [
    ['qa_doha_centre', 'Central Doha', 'وسط الدوحة'],
    ['qa_west_bay', 'West Bay, Doha', 'الخليج الغربي، الدوحة'],
    ['qa_pearl', 'The Pearl, Doha', 'اللؤلؤة، الدوحة'],
    ['qa_al_sadd', 'Al Sadd, Doha', 'السد، الدوحة'],
    ['qa_old_airport', 'Old Airport, Doha', 'المطار القديم، الدوحة'],
    ['qa_najma', 'Najma & Al Mansoura, Doha', 'نجمة والمنصورة، الدوحة'],
    ['qa_al_waab', 'Al Waab, Doha', 'الوعب، الدوحة'],
    ['qa_ain_khaled', 'Ain Khaled, Doha', 'عين خالد، الدوحة'],
    ['qa_al_gharrafa', 'Al Gharrafa', 'الغرافة'],
    ['qa_al_duhail', 'Al Duhail', 'الدحيل'],
    ['qa_lusail', 'Lusail', 'لوسيل'],
    ['qa_al_rayyan', 'Al Rayyan', 'الريان'],
    ['qa_education_city', 'Education City', 'المدينة التعليمية'],
    ['qa_muaither', 'Muaither', 'معيذر'],
    ['qa_industrial_area', 'Industrial Area', 'المنطقة الصناعية'],
    ['qa_al_wakrah', 'Al Wakrah', 'الوكرة'],
    ['qa_al_wukair', 'Al Wukair', 'الوكير'],
    ['qa_mesaieed', 'Mesaieed', 'مسيعيد'],
    ['qa_umm_salal', 'Umm Salal', 'أم صلال'],
    ['qa_al_khor', 'Al Khor', 'الخور'],
    ['qa_al_shamal', 'Al Shamal', 'الشمال'],
    ['qa_al_shahaniya', 'Al Shahaniya', 'الشحانية'],
    ['qa_dukhan', 'Dukhan', 'دخان'],
  ]),
  ...inCountry('OM', [
    ['om_muscat', 'Muscat', 'مسقط'],
    ['om_muttrah', 'Muttrah', 'مطرح'],
    ['om_ruwi', 'Ruwi', 'روي'],
    ['om_qurum', 'Qurum', 'القرم'],
    ['om_bausher', 'Bausher', 'بوشر'],
    ['om_al_khuwair', 'Al Khuwair', 'الخوير'],
    ['om_ghubra', 'Al Ghubra', 'الغبرة'],
    ['om_azaiba', 'Azaiba', 'العذيبة'],
    ['om_al_mouj', 'Al Mouj', 'الموج'],
    ['om_seeb', 'Seeb', 'السيب'],
    ['om_mawaleh', 'Al Mawaleh', 'الموالح'],
    ['om_al_khoudh', 'Al Khoudh', 'الخوض'],
    ['om_mabela', 'Mabela', 'المعبيلة'],
    ['om_al_amerat', 'Al Amerat', 'العامرات'],
    ['om_quriyat', 'Quriyat', 'قريات'],
    ['om_barka', 'Barka', 'بركاء'],
    ['om_sohar', 'Sohar', 'صحار'],
    ['om_rustaq', 'Rustaq', 'الرستاق'],
    ['om_nizwa', 'Nizwa', 'نزوى'],
    ['om_bahla', 'Bahla', 'بهلاء'],
    ['om_sur', 'Sur', 'صور'],
    ['om_ibra', 'Ibra', 'إبراء'],
    ['om_ibri', 'Ibri', 'عبري'],
    ['om_buraimi', 'Al Buraimi', 'البريمي'],
    ['om_khasab', 'Khasab', 'خصب'],
    ['om_duqm', 'Duqm', 'الدقم'],
    ['om_salalah', 'Salalah', 'صلالة'],
  ]),
];

const AREA_IDS = new Set<string>(AREAS.map((a) => a.id));
export const areaById = (id: string) => AREAS.find((a) => a.id === id) ?? null;
export const areasOf = (country: CountryCode) => AREAS.filter((a) => a.country === country);
const zArea = z.string().refine((v) => AREA_IDS.has(v), 'Choose an area from the list');

/** What a laundry says about itself on its marketplace page. Shown to customers only once Ghassla has approved it. */
export const listingContentSchema = z.object({
  /** Where the shop is. */
  area: zArea,
  /** Other areas its drivers cover. */
  serves: z.array(zArea).max(60).default([]).transform((v) => [...new Set(v)].sort()),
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

/** Is the offer running on this day (the shop's date, yyyy-mm-dd)? */
export function offerRunning(o: { isActive: boolean; startsOn: string | null; endsOn: string | null }, today: string): boolean {
  return o.isActive && (!o.startsOn || o.startsOn <= today) && (!o.endsOn || o.endsOn >= today);
}

export const MAX_OFFERS = 10;
