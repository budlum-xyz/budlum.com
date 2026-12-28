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

/** How long something took or is gone, in its largest whole measure. */
export function spanOf(seconds: number, t: Words['t']): string {
  if (seconds < 90) return t('time.seconds', { count: seconds }); const minutes = Math.round(seconds / 60); if (minutes < 90) return t('time.minutes', { count: minutes });
  const hours = Math.round(minutes / 60); return hours < 36 ? t('time.hours', { count: hours }) : t('time.days', { count: Math.round(hours / 24) });
}

const DAY = 86_400_000;
/** Which day it was, seen from today: 0 for today, 1 for yesterday. */
const ago = (at: number, now: number) => Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
/** `09:02` in either language: with a point between them it would be read as a day. */
const hour = (date: Date, language: Language) => new Intl.DateTimeFormat(WRITTEN[language], { hour: '2-digit', minute: '2-digit' }).format(date);
/** In a list: `14:05` today, `Yesterday`, `Tue` this week, `3 Nov` before that. */
export function moment(at: number, language: Language, t: Words['t'], now = Date.now()): string {
  const date = new Date(at); const days = ago(at, now); if (days <= 0) return hour(date, language); if (days === 1) return t('day.yesterday');
  if (days < 7) return new Intl.DateTimeFormat(WRITTEN[language], { weekday: 'short' }).format(date); return new Intl.DateTimeFormat(WRITTEN[language], { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) }).format(date);
}
const two = (value: number) => String(value % 100).padStart(2, '0');
/** The day something was shared on, as short as it can be: `09.02.27`. */
export const dateOf = (at: number) => { const date = new Date(at); return `${two(date.getDate())}.${two(date.getMonth() + 1)}.${two(date.getFullYear())}`; };
/** The same with everything one could ask about it. */
export const wholeDate = (at: number, language: Language) => new Intl.DateTimeFormat(WRITTEN[language], { dateStyle: 'long', timeStyle: 'short' }).format(new Date(at));
/** Over what was said on one day. */
export function dayOf(at: number, language: Language, t: Words['t'], now = Date.now()): string {
  const days = ago(at, now); if (days <= 0) return t('day.today'); if (days === 1) return t('day.yesterday');
  return new Intl.DateTimeFormat(WRITTEN[language], days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long', ...(days > 300 ? { year: 'numeric' } : {}) }).format(new Date(at));
}
export const clockOf = (at: number, language: Language) => hour(new Date(at), language);
export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
export const count = (value: number, language: Language) => new Intl.NumberFormat(WRITTEN[language]).format(value);
/** The same where there is little room: `12K`. */
export const brief = (value: number, language: Language) => (value < 10_000 ? count(value, language) : new Intl.NumberFormat(WRITTEN[language], { notation: 'compact' }).format(value));

/** What was given on the whole, out of four: `4`, `3.5`. */
export const average = (value: number, language: Language) => new Intl.NumberFormat(WRITTEN[language], { maximumFractionDigits: 2 }).format(value);

/** The start and the end of an address, enough to tell two apart. */
export const short = (address: string) => `${address.slice(0, 6)}\u2026${address.slice(-4)}`;
