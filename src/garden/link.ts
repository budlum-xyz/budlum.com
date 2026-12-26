/**
 * The link of an invite. An app that knows short codes gives one with the
 * invite, and the link is that alone: the phone that opens it finds the phone
 * that made it by the code, and gets the invite from there. From an older app
 * the link carries the whole invite, and only its ends are shown.
 */
import type { Invite } from './types';

const SITE = 'budlum.com/g';
export type Link = { whole: string; shown: string };
export function linkOf({ invite, code }: Pick<Invite, 'invite' | 'code'>): Link {
  if (code) return { whole: `https://${SITE}#${code}`, shown: `${SITE}#${code}` };
  return { whole: `https://${SITE}#invite=${invite}`, shown: `${SITE}#${invite.slice(0, 4)}\u2026${invite.slice(-4)}` };
}

/** What an invite says by itself, before any app has read it: the garden's name. A short code says none. */
export function gardenName(invite: string): string | null {
  try {
    // The form is that of garden/ffi/src/link.rs: its version, flags, the
    // garden's number, when it was founded, and its name.
    const raw = Uint8Array.from(atob(invite.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    if (raw[0] !== 1) return null;
    let at = 10;
    const count = () => { let n = 0; for (let place = 1; ; place *= 128) { const byte = raw[at++]; if (byte === undefined || place > 2 ** 49) throw new Error('cut'); n += (byte & 127) * place; if (byte < 128) return n; } };
    count();
    const length = count(); const name = raw.subarray(at, at + length);
    if (length === 0 || length > 64 || name.length !== length) return null;
    return new TextDecoder('utf-8', { fatal: true }).decode(name).trim() || null;
  } catch { return null; }
}
