/**
 * What stands under the first page of a stream. The app gives the newest
 * page, and what comes after any post; when something new is shared, the last
 * of the page belongs to the ones after it from then on.
 */
type Placed = { id: number; at: number };
/** The order the app has: the newest first. */
const later = (a: Placed, b: Placed) => b.at - a.at || b.id - a.id;

/** What comes after the page `first`, as far as it is known: of the page that was there before, and of the pages after it. What is newer than the page's end and not in it was taken back. */
export function behind<T extends Placed>(first: readonly T[], before: readonly T[], older: readonly T[]): T[] {
  const end = first.at(-1); if (!end) return [];
  const known = new Map<number, T>(); for (const one of [...before, ...older]) if (later(end, one) < 0) known.set(one.id, one);
  for (const one of first) known.delete(one.id);
  return [...known.values()].sort(later);
}

type Page<T> = { posts: T[]; more: boolean };
/** What was asked for `again` after `end`, and after it what came to the end of it meanwhile: there was `before`, and there is `now`. */
export function grown<T extends Placed>(end: T, again: Page<T>, before: Page<T>, now: Page<T>): Page<T> {
  if (!again.more || now.posts.length <= before.posts.length) return again;
  const last = again.posts.at(-1) ?? end; return { posts: [...again.posts, ...now.posts.filter((one) => later(last, one) < 0)], more: now.more };
}

/** Ask for so many again that came after `end`, a page at a time. */
export async function anew<T extends Placed>(end: T, many: number, ask: (after: number) => Promise<Page<T>>): Promise<Page<T>> {
  const posts: T[] = []; let more = true;
  while (more && posts.length < many) { const next = await ask((posts.at(-1) ?? end).id); posts.push(...next.posts); more = next.more && next.posts.length > 0; }
  return { posts, more };
}
