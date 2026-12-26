import en from './l10n/en/strings.json';
import tr from './l10n/tr-TR/strings.json';

export const LANGUAGES = ['en', 'tr-TR'] as const;
export type Language = (typeof LANGUAGES)[number];
export type Key = keyof typeof en;
/** How each writes a time and a number: English counts the hours to twenty-four as well. */
export const WRITTEN: Record<Language, string> = { en: 'en-GB', 'tr-TR': 'tr-TR' };

const tables: Record<Language, Record<Key, string>> = { en, 'tr-TR': tr };

/**
 * The string `key` in `language`, with `{name}` slots filled from `values`.
 * Where one thing is said another way than several, `key.one` says it.
 */
export function translate(language: Language, key: Key, values: Record<string, string | number> = {}): string {
  const one = `${key}.one` as Key;
  const said = values.count === 1 && one in tables.en ? one : key;
  const template = tables[language][said] ?? tables.en[said] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

/** Every string of every language, for the tests. */
export const allStrings = tables;
