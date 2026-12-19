import { LANGUAGES, type Language } from './l10n';
import { THEMES, type Theme } from './screens';

/**
 * The only two things the web keeps between visits: the theme and the
 * language. Nothing else is written to any browser storage.
 */
export const STORAGE_KEYS = { theme: 'garden.theme', language: 'garden.language' } as const;

function read(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* A private window may refuse; the choice lasts the visit. */ }
}

export function loadTheme(): Theme {
  const value = read(STORAGE_KEYS.theme);
  return (THEMES as readonly string[]).includes(value ?? '') ? (value as Theme) : 'dark';
}
export function saveTheme(theme: Theme) { write(STORAGE_KEYS.theme, theme); }

export function loadLanguage(): Language {
  const value = read(STORAGE_KEYS.language);
  if ((LANGUAGES as readonly string[]).includes(value ?? '')) return value as Language;
  const browser = typeof navigator === 'undefined' ? '' : navigator.language;
  return browser.toLowerCase().startsWith('tr') ? 'tr-TR' : 'en';
}
export function saveLanguage(language: Language) { write(STORAGE_KEYS.language, language); }
