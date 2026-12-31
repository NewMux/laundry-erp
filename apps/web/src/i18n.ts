import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '@laundry/shared/locales/en.json';
import ar from '@laundry/shared/locales/ar.json';
import { dirOf, type Lang } from '@laundry/shared';

/**
 * The screen language: English, or Arabic laid out right to left. Every text is in
 * packages/shared/locales (en.json, ar.json), shared with the server's PDFs and receipts. A device
 * remembers its last choice; a signed-in user's own choice, saved on the server, wins (lib/auth).
 */
const KEY = 'ghassla.lang';

function stored(): Lang {
  try {
    return localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: stored(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

function applyDirection(lang: string) {
  document.documentElement.lang = lang;
  document.documentElement.dir = dirOf(lang);
}
applyDirection(i18n.language);
i18n.on('languageChanged', applyDirection);

export const currentLang = (): Lang => (i18n.language === 'ar' ? 'ar' : 'en');

/** Show the app in a language on this device, and remember it here. */
export function setLanguage(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private browsing: the choice lasts until the tab closes */
  }
  if (i18n.language !== lang) void i18n.changeLanguage(lang);
}

export default i18n;

/** BenefitPay is Bahrain's; in other countries the same button is whatever payment app people use there. */
export function namePaymentApp(bahrain: boolean) {
  for (const [lang, d] of [['en', en], ['ar', ar]] as const) {
    i18n.addResource(lang, 'translation', 'paymentMethod.BENEFIT_PAY', bahrain ? d.paymentMethod.BENEFIT_PAY : d.payment.otherApp, { silent: true });
    i18n.addResource(lang, 'translation', 'payment.benefit', bahrain ? d.payment.benefit : d.payment.otherApp, { silent: true });
  }
}
