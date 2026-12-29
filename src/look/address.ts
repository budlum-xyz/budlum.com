/**
 * What the page says of itself in its address, for the next page and the way
 * back: its look and its language. A browser hears that only so often, a
 * hundred times in half a minute, and throws after that, while a ring that is
 * turned has thirty steps. So it is said at once, where that is refused it is
 * said again a little later, and nothing is ever broken off by it.
 */
const waits = new Map<string, string | null>(); let again: ReturnType<typeof setTimeout> | undefined;
/** What the address says of `name`, or is still to say. */
export const inAddress = (name: string): string | null => waits.get(name) ?? (waits.has(name) ? null : new URLSearchParams(window.location.search).get(name));
/** Says `what` in the address, or takes it out of it again. */
export function toAddress(name: string, what: string | null): void { waits.set(name, what); tell(); }
function tell(): void {
  clearTimeout(again); const address = new URL(window.location.href);
  for (const [name, what] of waits) if (what === null) address.searchParams.delete(name); else address.searchParams.set(name, what);
  try { window.history.replaceState(window.history.state, '', address); waits.clear(); } catch { again = setTimeout(tell, 1000); }
}
/** Goes to another place of the page. Where the address is not heard any more, the page goes there without it. */
export function goTo(address: string): void { try { window.history.pushState(null, '', address); } catch { /* It says so the next time. */ } }
