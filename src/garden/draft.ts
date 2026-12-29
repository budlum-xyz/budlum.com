/**
 * What the user is writing. It is in this module's memory while the page is
 * open, so the tab it is written in may come and go, and it is gone with the
 * page. Whether it is on its way to a group is known here as well: whoever
 * opens the tab again cannot share it a second time.
 */
import { useSyncExternalStore } from 'react';
import { call, LocalError } from './local';
import { plant, tooLarge, type Seed } from './media';

export type Chosen = { id: number; file: File; url: string | null; seed: Seed | null; failed: string | null };
export type Draft = { /** The group it goes to. */ garden: string | null; text: string; chosen: Chosen[]; /** It is on its way there. */ goes: boolean; /** Why it did not go. */ wrong: string | null };
const EMPTY: Draft = { garden: null, text: '', chosen: [], goes: false, wrong: null };
/** What one post carries at most. */
const MOST = 10;

let draft = EMPTY; let numbered = 0;
const watchers = new Set<() => void>();
export function setDraft(change: Partial<Draft>) { draft = { ...draft, ...change }; watchers.forEach((watch) => watch()); }
export function useDraft(): Draft {
  return useSyncExternalStore((watch) => { watchers.add(watch); return () => watchers.delete(watch); }, () => draft, () => draft);
}

const change = (id: number, more: Partial<Chosen>) => setDraft({ chosen: draft.chosen.map((one) => (one.id === id ? { ...one, ...more } : one)) });

/** Take files: they go to the app while the user is still writing. */
export function take(files: Iterable<File>) {
  for (const file of [...files].slice(0, MOST - draft.chosen.length)) {
    const id = ++numbered; const seen = /^(?:image|video)\//.test(file.type);
    setDraft({ chosen: [...draft.chosen, { id, file, url: seen ? URL.createObjectURL(file) : null, seed: null, failed: tooLarge(file) ? 'too_large' : null }] });
    if (!tooLarge(file)) plant(file).then((seed) => change(id, { seed }), (reason) => change(id, { failed: reason instanceof LocalError ? reason.code : 'error' }));
  }
}
export function drop(id: number) {
  const one = draft.chosen.find((other) => other.id === id);
  if (one?.url) URL.revokeObjectURL(one.url);
  setDraft({ chosen: draft.chosen.filter((other) => other.id !== id) });
}

export const ready = (one: Draft) => !one.goes && one.chosen.every((other) => other.seed) && (one.text.trim() !== '' || one.chosen.length > 0);
/** Give it to the group: from here on the app carries it. What was written meanwhile is the next one, and it is said whether there is any. */
export async function share(garden: string): Promise<{ more: boolean }> {
  const { text, chosen } = draft; setDraft({ goes: true, wrong: null });
  try { await call('post', { garden, title: '', text: text.trim(), media: chosen.map((one) => one.seed) }); } catch (reason) { setDraft({ goes: false, wrong: reason instanceof LocalError ? reason.code : 'error' }); return { more: true }; }
  for (const { id } of chosen) drop(id); setDraft({ goes: false, ...(draft.text === text ? { text: '' } : {}) }); return { more: draft.text.trim() !== '' || draft.chosen.length > 0 };
}
