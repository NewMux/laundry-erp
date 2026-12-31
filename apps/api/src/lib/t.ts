import { bilingualTranslator, createTranslator, type DocLanguage, type Lang, type TFn } from '@laundry/shared';
import en from '@laundry/shared/locales/en.json' with { type: 'json' };
import ar from '@laundry/shared/locales/ar.json' with { type: 'json' };
import { currentCurrency, currentLang } from './request-context';

const EN = createTranslator(en as Record<string, unknown>);
const AR = createTranslator(ar as Record<string, unknown>, en as Record<string, unknown>);
const BOTH = bilingualTranslator(EN, AR);

/** Server-side translator (PDFs, receipts) in English. */
export const t = EN;

/** Translator for a language, or for documents printed in both English and Arabic. */
export function translator(lang: Lang | DocLanguage): TFn {
  const dict = lang === 'ar' ? AR : lang === 'both' ? BOTH : EN;
  // BenefitPay is Bahrain's; elsewhere the same button is whatever payment app people use there.
  return (key, vars) => dict(/benefit(_?pay)?$/i.test(key) && currentCurrency() !== 'BHD' ? 'payment.otherApp' : key, vars);
}

/** Translator in the current request's language (X-Lang), for text built deep inside it, like reports. */
export const requestT: TFn = (key, vars) => translator(currentLang())(key, vars);
