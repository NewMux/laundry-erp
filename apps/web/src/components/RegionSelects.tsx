import { useTranslation } from 'react-i18next';
import { CURRENCIES, CURRENCY_CODES, DOC_LANGUAGES, type CurrencyCode, type DocLanguage } from '@laundry/shared';
import { currentLang } from '../i18n';
import { Select } from './ui';

/** The six GCC currencies, named in the screen language: "Saudi riyal — SAR". */
export function CurrencySelect({ value, onChange, disabled }: { value: CurrencyCode; onChange: (c: CurrencyCode) => void; disabled?: boolean }) {
  const lang = currentLang();
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as CurrencyCode)} disabled={disabled}>
      {CURRENCY_CODES.map((c) => (
        <option key={c} value={c}>
          {CURRENCIES[c].name[lang]} — {c}
        </option>
      ))}
    </Select>
  );
}

/** English, Arabic, or both: the language of what customers get. */
export function DocumentLanguageSelect({ value, onChange, disabled }: { value: DocLanguage; onChange: (l: DocLanguage) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as DocLanguage)} disabled={disabled}>
      {DOC_LANGUAGES.map((l) => (
        <option key={l} value={l}>
          {t(`settings.documentLanguages.${l}`)}
        </option>
      ))}
    </Select>
  );
}
