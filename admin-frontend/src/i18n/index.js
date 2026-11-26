import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ko from './locales/ko.json';
import ar from './locales/ar.json';
import fr from './locales/fr.json';

export const DEFAULT_LANGUAGE = 'fr';
// Translate data-driven English text: looks up the text itself as a flat key, falls back to the text.
export const LITERAL = { keySeparator: false, nsSeparator: false };

const savedLang = localStorage.getItem('admin_language') || DEFAULT_LANGUAGE;

i18n
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, ko: { translation: ko }, ar: { translation: ar }, fr: { translation: fr } },
    lng: savedLang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });

document.documentElement.dir = savedLang === 'ar' ? 'rtl' : 'ltr';
document.documentElement.lang = savedLang;

i18n.on('languageChanged', (lng) => {
  document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = lng;
});

export default i18n;
