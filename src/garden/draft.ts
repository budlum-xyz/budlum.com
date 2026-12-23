/**
 * What the user is writing. It is in this module's memory while the page is
 * open, so the column it is written in and the one that shows how it will
 * look are always the same, and it is gone with the page.
 */
import { useSyncExternalStore } from 'react';
import { call, LocalError } from './local';
import { MAX_BYTES, plant, type Seed } from './media';

export type Chosen = { id: number; file: File; url: string | null; seed: Seed | null; failed: string | null };
export type Draft = { title: string; text: string; chosen: Chosen[] };
const EMPTY: Draft = { title: '', text: '', chosen: [] };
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
    setDraft({ chosen: [...draft.chosen, { id, file, url: seen ? URL.createObjectURL(file) : null, seed: null, failed: file.size > MAX_BYTES ? 'too_large' : null }] });
    if (file.size <= MAX_BYTES) plant(file).then((seed) => change(id, { seed }), (reason) => change(id, { failed: reason instanceof LocalError ? reason.code : 'error' }));
  }
}
export function drop(id: number) {
  const one = draft.chosen.find((other) => other.id === id);
  if (one?.url) URL.revokeObjectURL(one.url);
  setDraft({ chosen: draft.chosen.filter((other) => other.id !== id) });
}
function clear() { draft.chosen.forEach((one) => one.url && URL.revokeObjectURL(one.url)); setDraft(EMPTY); }

export const ready = (one: Draft) => one.chosen.every((other) => other.seed) && (one.title.trim() !== '' || one.text.trim() !== '' || one.chosen.length > 0);
/** Give it to the garden: from here on the app carries it. */
export async function share(): Promise<void> {
  await call('post', { title: draft.title.trim(), text: draft.text.trim(), media: draft.chosen.map((one) => one.seed) });
  clear();
}
