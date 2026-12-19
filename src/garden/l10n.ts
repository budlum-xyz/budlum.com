import en from './l10n/en/strings.json';
import tr from './l10n/tr-TR/strings.json';

export const LANGUAGES = ['en', 'tr-TR'] as const;
export type Language = (typeof LANGUAGES)[number];
export type Key = keyof typeof en;

const tables: Record<Language, Record<Key, string>> = { en, 'tr-TR': tr };

/** The string `key` in `language`, with `{name}` slots filled from `values`. */
export function translate(language: Language, key: Key, values: Record<string, string | number> = {}): string {
  const template = tables[language][key] ?? tables.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

/** Every string of every language, for the tests. */
export const allStrings = tables;
