/**
 * What the site itself says of every document: a sentence one sees at a
 * glance, and the little a visitor has to know. It is taken from the
 * protocol's documents and from nowhere else; the whole of it stays there, one
 * step away. `*word*` is the word in the colour, `\n` the end of a line,
 * `` `word` `` something to type, `[words](#settlement)` leads to another
 * document of the map, and `[words](/path)` to a page of the protocol's
 * repository.
 */
import type { Language } from '../garden/l10n.ts';
import type { Spoken } from './docs.ts';
import { EMPTY, plain } from './docs.ts';
import { EN } from '../garden/l10n/en/told.ts';

export type Told = { say: string; text: readonly string[]; /** What is better read in rows than in sentences. */ rows?: readonly (readonly [string, string])[]; /** Where the whole of it is, where the protocol says it in this language as well. */ whole?: string };
type All = Readonly<Record<string, Told>>;
export const TOLD: { en: All } & Partial<Record<Language, All>> = { en: EN };
/** The page is sent in English. The other language comes when somebody reads it, or looks for a word in it. */
let asked: Promise<void> | null = null; export const brings = (language: Language): Promise<void> => (TOLD[language] ? Promise.resolve() : asked ??= import('../garden/l10n/tr-TR/told.ts').then(({ TR }) => { TOLD['tr-TR'] = TR; }, () => { asked = null; }));

/** A piece of a sentence: words as they are, something to type, or a way to somewhere. */
export type Part = { text: string; code?: true; to?: string };
export const partsOf = (text: string): Part[] => text.split(/(`[^`]+`|\[[^\]]+\]\([^)]+\))/).filter(Boolean).map((one) => {
  if (one.startsWith('`')) return { text: one.slice(1, -1), code: true }; const way = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(one); return way ? { text: way[1], to: way[2] } : { text: one };
});
/** The same without its marks, the way it is read out. */
export const bare = (text: string) => partsOf(text.replaceAll('*', '').replaceAll('\n', ' ')).map((part) => part.text).join('');

/** What is said of each of them, for somebody who looks for a word: its sentence first, then the rest, in every language there is. */
export function saidOf(ids: readonly string[]): Record<string, Spoken> {
  const words = (text: string) => plain(bare(text)).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !EMPTY.has(word)); const all = Object.values(TOLD);
  return Object.fromEntries(ids.map((id) => { const told = all.map((one) => one[id]); return [id, { heads: told.map(({ say }) => words(say).join('-')).join('-'), words: ['', [...new Set(told.flatMap(({ text, rows = [] }) => [...text, ...rows.flat()].flatMap(words)))].join(' ')] }]; }));
}
