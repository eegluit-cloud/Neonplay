import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGE_STORAGE_KEY, DEFAULT_LANGUAGE } from '@/i18n';

export type Language = 'en' | 'ko' | 'ar' | 'fr';

const RTL_LANGUAGES: Language[] = ['ar'];

function isLanguage(value: string | null): value is Language {
  return value === 'en' || value === 'ko' || value === 'ar' || value === 'fr';
}

function applyDocumentDirection(lang: Language) {
  if (typeof document === 'undefined') return;
  document.documentElement.dir = RTL_LANGUAGES.includes(lang) ? 'rtl' : 'ltr';
  document.documentElement.lang = lang;
}

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const [language, setLanguageState] = useState<Language>(() => {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(stored) ? stored : (DEFAULT_LANGUAGE as Language);
  });

  // Apply dir/lang on initial load (covers the case where 'ar' is already the stored language)
  useEffect(() => {
    applyDocumentDirection(language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    i18n.changeLanguage(lang);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    applyDocumentDirection(lang);
  }, [i18n]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
