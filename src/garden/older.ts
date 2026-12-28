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

/** Ask for so many again that came after `end`, a page at a time. */
export async function anew<T extends Placed>(end: T, many: number, ask: (after: number) => Promise<{ posts: T[]; more: boolean }>): Promise<{ posts: T[]; more: boolean }> {
  const posts: T[] = []; let more = true;
  while (more && posts.length < many) { const next = await ask((posts.at(-1) ?? end).id); posts.push(...next.posts); more = next.more && next.posts.length > 0; }
  return { posts, more };
}
