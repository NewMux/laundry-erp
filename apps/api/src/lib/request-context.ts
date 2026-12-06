import { AsyncLocalStorage } from 'node:async_hooks';
import type { FastifyRequest } from 'fastify';
import { DEFAULT_CURRENCY, currencyInfo, type CurrencyCode, type Lang } from '@laundry/shared';

/**
 * What code without the request at hand needs to know about it: the shop's currency (zMoney rounds
 * amounts to 2 decimals for the riyals and the dirham) and the language of messages (validation
 * errors in Arabic). A hook in app.ts sets it for every staff API request; anywhere else (jobs,
 * scripts, the customer app's API) the defaults apply, BHD and English.
 */
export interface RequestContext {
  currency: CurrencyCode;
  lang: Lang;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export const currentCurrency = (): CurrencyCode => requestContext.getStore()?.currency ?? DEFAULT_CURRENCY;
export const currentLang = (): Lang => requestContext.getStore()?.lang ?? 'en';
/** The shop's country (dialling code and mobile length), which follows its currency; Bahrain by default. */
export const currentCountry = () => currencyInfo(currentCurrency()).country;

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
