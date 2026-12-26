/** What was begun and not sent yet stays while the page is open, wherever its tab went. */
const kept = new Map<string, string>();
export const draftOf = (key: string) => kept.get(key) ?? '';
export function keepDraft(key: string, text: string) { if (text) kept.set(key, text); else kept.delete(key); }
