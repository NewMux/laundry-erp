import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { esc, nl2br } from '@laundry/shared';
import { AppError } from '../lib/errors';
import { parse } from '../lib/validate';
import { marketPage } from './marketplace.service';

type Lang = 'en' | 'ar';
type Page = Awaited<ReturnType<typeof marketPage>>;

const STR = {
  en: {
    currency: 'Currency', from: 'From', order: 'Order in the app', howTo: 'In the Ghassla app, search for this laundry or enter the code', call: 'Call', whatsapp: 'WhatsApp', map: 'Address', hours: 'Opening hours',
    offers: 'Offers', offerNote: 'The laundry applies offers when it receives your clothes.', until: 'Until', prices: 'Prices', item: 'Item', reviews: 'Reviews', noReviews: 'No reviews yet.',
    customer: 'Customer', reply: 'Reply from the laundry', about: 'About', vatIn: 'Prices include VAT.', vatOut: 'VAT is added to these prices.', pickup: 'Picks up from you', delivery: 'Delivers to you',
    serves: 'Drivers also cover', other: 'العربية', missing: 'This page is not available', missingText: 'The laundry may have taken it down, or the link may be wrong.', privacy: 'Privacy', stars: 'out of 5',
  },
  ar: {
    currency: 'العملة', from: 'من', order: 'اطلب من التطبيق', howTo: 'في تطبيق غسلة، ابحث عن هذه المغسلة أو أدخل الرمز', call: 'اتصال', whatsapp: 'واتساب', map: 'العنوان', hours: 'ساعات العمل',
    offers: 'العروض', offerNote: 'تطبّق المغسلة العروض عند استلام ملابسك.', until: 'حتى', prices: 'الأسعار', item: 'القطعة', reviews: 'التقييمات', noReviews: 'لا توجد تقييمات بعد.',
    customer: 'عميل', reply: 'رد المغسلة', about: 'نبذة', vatIn: 'الأسعار شاملة ضريبة القيمة المضافة.', vatOut: 'تُضاف ضريبة القيمة المضافة إلى هذه الأسعار.', pickup: 'استلام من عنوانك', delivery: 'توصيل إليك',
    serves: 'يغطي السائقون أيضًا', other: 'English', missing: 'هذه الصفحة غير متاحة', missingText: 'ربما أزالتها المغسلة أو أن الرابط غير صحيح.', privacy: 'الخصوصية', stars: 'من 5',
  },
} as const;

const CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1b1f24;--muted:#5b6570;--line:#e3e7ec;--card:#f5f7fa;--accent:#0a5fd6;--on:#fff;--star:#b06a00}
@media(prefers-color-scheme:dark){:root{--bg:#111418;--fg:#e8ebef;--muted:#9aa4af;--line:#2a3038;--card:#1a1f25;--accent:#6aa5ff;--on:#0b1220;--star:#f0b357}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic",sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 16px 48px}a{color:var(--accent)}
.top{display:flex;justify-content:space-between;align-items:center;font-size:14px;color:var(--muted);margin-bottom:24px}
.head{display:flex;gap:16px;align-items:center}.logo{width:72px;height:72px;border-radius:16px;object-fit:contain;background:#fff;border:1px solid var(--line)}
h1{font-size:28px;line-height:1.2;margin:0}h2{font-size:19px;margin:36px 0 10px}p{margin:0 0 8px}.muted{color:var(--muted)}.star{color:var(--star);font-weight:600}
.tag{font-size:18px;margin:16px 0 8px}.facts{display:flex;flex-wrap:wrap;gap:4px 16px;color:var(--muted)}
.btns{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0 8px}.btn{padding:11px 18px;border-radius:12px;border:1px solid var(--line);text-decoration:none;font-weight:600}.btn.main{background:var(--accent);border-color:var(--accent);color:var(--on)}
.code{font-family:ui-monospace,monospace;font-weight:700;letter-spacing:.1em}.box{background:var(--card);border-radius:12px;padding:12px 16px;margin:0 0 8px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{padding:9px 8px;border-bottom:1px solid var(--line);text-align:start}th{font-size:13px;color:var(--muted);font-weight:600}td.n,th.n{text-align:end;white-space:nowrap}
.rev{padding:12px 0;border-bottom:1px solid var(--line)}.reply{margin-top:8px;padding-inline-start:12px;border-inline-start:2px solid var(--line);color:var(--muted)}`;

function shell(lang: Lang, title: string, description: string, body: string, extraHead = '') {
  return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website">${extraHead}
<link rel="icon" href="/icon-32.png"><style>${CSS}</style></head><body><main>${body}</main></body></html>`;
}

function render(p: Page, lang: Lang, publicUrl: string): string {
  const s = STR[lang];
  const { card, laundry } = p;
  const { decimals, symbol } = card.currency;
  const price = (minor: number) => (minor / 10 ** decimals).toFixed(decimals);
  const name = card.name[lang];
  const services = laundry.services;
  const phone = laundry.contact.phone;
  const rating = card.rating.count ? `<span class="star">★ ${card.rating.average.toFixed(1)}</span> (${card.rating.count})` : '';
  const facts = [
    rating,
    esc(card.area.name[lang]),
    card.fromPrice !== undefined ? `${s.from} <bdi>${price(card.fromPrice)}</bdi> ${symbol[lang]}` : '',
    card.pickup ? s.pickup : '',
    card.delivery ? s.delivery : '',
  ].filter(Boolean);
  const url = `${publicUrl}/l/${card.code}`;
  const section = (title: string, html: string) => (html ? `<section><h2>${title}</h2>${html}</section>` : '');
  const priceRows = laundry.garments
    .map((g) => `<tr><td>${esc(g.name[lang])}</td>${services.map((id) => `<td class="n">${g.prices[id] !== undefined ? price(g.prices[id]) : '–'}</td>`).join('')}</tr>`)
    .join('');
  const body = `
<div class="top"><span>Ghassla</span><a href="?lang=${lang === 'ar' ? 'en' : 'ar'}" hreflang="${lang === 'ar' ? 'en' : 'ar'}">${s.other}</a></div>
<div class="head">${card.logoUrl ? `<img class="logo" src="/api${esc(card.logoUrl)}" alt="">` : ''}<h1>${esc(name)}</h1></div>
<p class="tag">${esc(card.tagline[lang])}</p>
<div class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</div>
<div class="btns"><a class="btn main" href="ghassla://join/${esc(card.code)}">${s.order}</a>${phone ? `<a class="btn" href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">${s.call}</a>` : ''}${laundry.contact.whatsapp ? `<a class="btn" href="https://wa.me/${esc(laundry.contact.whatsapp)}">${s.whatsapp}</a>` : ''}</div>
<p class="muted">${s.howTo} <span class="code" dir="ltr">${esc(card.code)}</span></p>
${section(s.offers, p.offers.length ? p.offers.map((o) => `<div class="box"><strong>${esc(o.title[lang])}</strong>${o.details ? `<br>${nl2br(o.details[lang])}` : ''}${o.endsOn ? `<br><span class="muted">${s.until} <bdi>${esc(o.endsOn)}</bdi></span>` : ''}</div>`).join('') + `<p class="muted">${s.offerNote}</p>` : '')}
${section(s.about, p.about[lang] ? `<p>${nl2br(p.about[lang])}</p>` : '')}
${section(s.prices, priceRows ? `<div class="scroll"><table><thead><tr><th>${s.item}</th>${services.map((id) => `<th class="n">${esc(laundry.serviceNames[id]?.[lang] ?? '')}</th>`).join('')}</tr></thead><tbody>${priceRows}</tbody></table></div><p class="muted">${s.currency}: ${symbol[lang]}. ${laundry.pricesIncludeVat ? s.vatIn : laundry.vatBps > 0 ? s.vatOut : ''}</p>` : '')}
${section(s.hours, `<p>${esc(laundry.contact.hours[lang])}</p>`)}
${section(s.map, `<p>${laundry.contact.address[lang] ? `${nl2br(laundry.contact.address[lang])}<br>` : ''}${esc(card.area.name[lang])}</p>${card.serves.length ? `<p class="muted">${s.serves}: ${card.serves.map((a) => esc(a.name[lang])).join(lang === 'ar' ? '، ' : ', ')}</p>` : ''}`)}
${section(s.reviews, p.reviews.length ? p.reviews.map((r) => `<div class="rev"><span class="star" role="img" aria-label="${r.rating} ${s.stars}">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span> <strong>${esc(r.name || s.customer)}</strong> <span class="muted"><bdi>${r.at.slice(0, 10)}</bdi></span>${r.comment ? `<p dir="auto">${nl2br(r.comment)}</p>` : ''}${r.reply ? `<div class="reply" dir="auto"><strong>${s.reply}</strong><br>${nl2br(r.reply)}</div>` : ''}</div>`).join('') : `<p class="muted">${s.noReviews}</p>`)}
<p class="muted" style="margin-top:40px"><a href="/privacy">${s.privacy}</a></p>`;
  const image = card.logoUrl ? `<meta property="og:image" content="${esc(`${publicUrl}/api${card.logoUrl}`)}">` : '';
  return shell(lang, `${name} · ${card.area.name[lang]}`, card.tagline[lang], body, `<meta property="og:url" content="${esc(url)}"><link rel="canonical" href="${esc(url)}">${image}`);
}

/** Each listed laundry's page on the web (/l/CODE): what the printed QR opens. Plain HTML, no scripts, no sign-in. */
export default async function publicPageRoutes(app: FastifyInstance) {
  app.get('/:code', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { code } = parse(z.object({ code: z.string().min(1).max(20) }), req.params);
    const asked = (req.query as { lang?: string }).lang;
    const lang: Lang = asked === 'ar' || (asked !== 'en' && /^ar\b/i.test(String(req.headers['accept-language'] ?? ''))) ? 'ar' : 'en';
    reply.header('Content-Type', 'text/html; charset=utf-8');
    reply.header('Vary', 'Accept-Language');
    try {
      const page = await marketPage(app.prisma, code);
      reply.header('Cache-Control', 'public, max-age=60');
      return render(page, lang, app.config.publicUrl);
    } catch (e) {
      if (!(e instanceof AppError) || e.statusCode !== 404) throw e;
      reply.status(404).header('Cache-Control', 'no-store');
      const s = STR[lang];
      return shell(lang, s.missing, s.missingText, `<h1>${s.missing}</h1><p>${s.missingText}</p>`, '<meta name="robots" content="noindex">');
    }
  });
}
