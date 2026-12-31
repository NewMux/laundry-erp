import { AsyncLocalStorage } from 'node:async_hooks';
import type { FastifyRequest } from 'fastify';
import { DEFAULT_CURRENCY, currencyInfo, setUtcOffset, type CurrencyCode, type Lang } from '@laundry/shared';

/**
 * What code without the request at hand needs to know about it: the shop's currency (zMoney rounds
 * amounts to 2 decimals for the riyals and the dirham) and the language of messages (validation
 * errors in Arabic), and with the currency its country and time zone. A hook in app.ts sets it for
 * every request; the customer app's API and public pages learn the shop later and call enterShop();
 * jobs run each shop's work in inShop(). Anywhere else the defaults apply, BHD and English.
 */
export interface RequestContext {
  currency: CurrencyCode;
  lang: Lang;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export const currentCurrency = (): CurrencyCode => requestContext.getStore()?.currency ?? DEFAULT_CURRENCY;
export const currentLang = (): Lang => requestContext.getStore()?.lang ?? 'en';
/** From here on this request is about a shop with this currency. */
export function enterShop(currency: CurrencyCode): void {
  const store = requestContext.getStore();
  if (store) store.currency = currency;
}

/** Do some work for one shop outside a request (jobs). */
export const inShop = <T>(currency: CurrencyCode, work: () => T): T => requestContext.run({ currency, lang: 'en' }, work);

/** The shop's country (dialling code and mobile length), which follows its currency; Bahrain by default. */
export const currentCountry = () => currencyInfo(currentCurrency()).country;
setUtcOffset(() => currentCountry().utcOffset);

/**
 * The language the staff app asked for: the X-Lang header it sends with every call, or ?lang= on
 * links it opens in a new tab (PDFs). English otherwise; the browser's own language is ignored, so a
 * user's screen language decides, not their browser's.
 */
export function requestLang(req: FastifyRequest): Lang {
  const header = req.headers['x-lang'];
  const query = (req.query as Record<string, unknown> | undefined)?.lang;
  const v = (Array.isArray(header) ? header[0] : header) ?? (typeof query === 'string' ? query : '');
  return v === 'ar' ? 'ar' : 'en';
}

/** The currency of the signed-in user's shop (BHD without one). */
export function requestCurrency(req: FastifyRequest): CurrencyCode {
  return req.auth?.settings?.currency ?? DEFAULT_CURRENCY;
}
