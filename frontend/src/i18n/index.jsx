import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import ar from './ar.js';
import en from './en.js';

const DICTIONARIES = { ar, en };
const STORAGE_KEY = 'bs_lang';

const I18nContext = createContext(null);

/** Walk a dotted key path: t('staff.commissionHistory') */
function lookup(dict, path) {
  return path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), dict);
}

/** Replace {{placeholders}} with values. */
function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) =>
    vars[key] === undefined ? match : String(vars[key]),
  );
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => sessionStorage.getItem(STORAGE_KEY) || 'ar');

  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const t = useCallback(
    (key, vars) => {
      const value = lookup(DICTIONARIES[lang], key) ?? lookup(DICTIONARIES.en, key);
      if (value === undefined) {
        // Surfacing the raw key beats rendering nothing.
        return key;
      }
      return typeof value === 'string' ? interpolate(value, vars) : value;
    },
    [lang],
  );

  /** Pick the right field from a bilingual record (name / nameAr). */
  const pick = useCallback(
    (record, field = 'name') => {
      if (!record) return '';
      const arField = `${field}Ar`;
      if (lang === 'ar') return record[arField] || record[field] || '';
      return record[field] || record[arField] || '';
    },
    [lang],
  );

  const setLang = useCallback((next) => setLangState(next), []);
  const toggleLang = useCallback(() => setLangState((l) => (l === 'ar' ? 'en' : 'ar')), []);

  const value = useMemo(
    () => ({ lang, dir, isRtl: dir === 'rtl', t, pick, setLang, toggleLang }),
    [lang, dir, t, pick, setLang, toggleLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
