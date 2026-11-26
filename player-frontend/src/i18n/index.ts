import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ko from './locales/ko.json';
import ar from './locales/ar.json';
import fr from './locales/fr.json';

const LANGUAGE_STORAGE_KEY = 'neonplay_language';
const DEFAULT_LANGUAGE = 'fr';

const savedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY) || DEFAULT_LANGUAGE;

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      ko: { translation: ko },
      ar: { translation: ar },
      fr: { translation: fr },
    },
    lng: savedLanguage,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });

// Translate data-driven English text: looks up the text itself as a flat key, falls back to the text.
const LITERAL = { keySeparator: false, nsSeparator: false } as const;

export { LANGUAGE_STORAGE_KEY, DEFAULT_LANGUAGE, LITERAL };
export default i18n;
