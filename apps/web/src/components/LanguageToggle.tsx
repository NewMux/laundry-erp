import { useTranslation } from 'react-i18next';
import { Languages } from 'lucide-react';
import clsx from 'clsx';
import { currentLang, setLanguage } from '../i18n';

/**
 * Switch the screen between English and Arabic. It names the other language in that language
 * ("العربية" / "English"), so someone who can't read the current one still finds it. Before sign-in
 * it changes this device only; signed in, use the user menu, which also saves the user's choice.
 */
export function LanguageToggle({ className }: { className?: string }) {
  const { t } = useTranslation();
  const other = currentLang() === 'ar' ? 'en' : 'ar';
  return (
    <button
      type="button"
      onClick={() => setLanguage(other)}
      className={clsx('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium', className)}
      lang={other}
      title={t('shell.language')}
    >
      <Languages className="size-4" />
      {t(`shell.languages.${other}`)}
    </button>
  );
}
