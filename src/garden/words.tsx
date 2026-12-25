import { createContext, useContext, type ReactNode } from 'react';
import { translate, WRITTEN, type Key, type Language } from './l10n';

type Values = Record<string, string | number>;
export type Words = { language: Language; t: (key: Key, values?: Values) => string };
const Context = createContext<Words>({ language: 'en', t: (key, values) => translate('en', key, values) });

export function WordsProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <Context.Provider value={{ language, t: (key, values) => translate(language, key, values) }}>{children}</Context.Provider>;
}
export const useWords = () => useContext(Context);

/** What a code of the app means, in the user's words. */
export function useReason(): (code: string) => string {
  const { t } = useWords();
  return (code) => { const key = `error.${code}` as Key; const text = t(key); return text === key ? t('error.error') : text; };
}

const DAY = 86_400_000;
/** `14:05` today, `Tue 14:05` this week, `3 Nov` before that. */
export function moment(at: number, language: Language, now = Date.now()): string {
  const date = new Date(at); const age = now - at;
  const today = new Date(now).toDateString() === date.toDateString();
  const time = new Intl.DateTimeFormat(WRITTEN[language], { hour: '2-digit', minute: '2-digit' });
  if (today) return time.format(date);
  if (age < 6 * DAY) return new Intl.DateTimeFormat(WRITTEN[language], { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
  return new Intl.DateTimeFormat(WRITTEN[language], { day: 'numeric', month: 'short', ...(age > 300 * DAY ? { year: 'numeric' } : {}) }).format(date);
}
export const day = (at: number, language: Language) => new Intl.DateTimeFormat(WRITTEN[language], { day: 'numeric', month: 'long' }).format(new Date(at));

/** The start and the end of an address, enough to tell two apart. */
export const short = (address: string) => `${address.slice(0, 6)}\u2026${address.slice(-4)}`;
