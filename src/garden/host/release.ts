/**
 * Garden Web release state for the page (Garden Protocol v4, section 5.18).
 * The service worker verifies releases with the core; this module tells the
 * page what is true: whether this build is signed, whether the running
 * release was verified, and whether an update was refused.
 */
import { RELEASE_KEYS, RELEASE_THRESHOLD } from './release-keys.ts';

export type ReleaseStatus =
  | { kind: 'unsigned'; text: string }
  | { kind: 'verified'; version: string; text: string }
  | { kind: 'refused'; version: string; text: string }
  | { kind: 'unknown'; text: string };

export const UNSIGNED_TEXT = 'This Garden Web build is not signed.';
export const REFUSED_TEXT = 'An update was refused because it was not signed by the Garden release keys.';
export const FIRST_USE_TEXT = 'The first installation trusts this site; every later update must carry the release keys\' signatures.';

/** Whether this build carries release keys at all. */
export const releaseSigned = () => RELEASE_KEYS.length >= RELEASE_THRESHOLD;

/** Ask the service worker what it verified; answers without one say so. */
export async function releaseStatus(): Promise<ReleaseStatus> {
  if (!releaseSigned()) return { kind: 'unsigned', text: UNSIGNED_TEXT };
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return { kind: 'unknown', text: 'No Garden service worker controls this page yet.' };
  const channel = new MessageChannel();
  const answer = new Promise<ReleaseStatus>((resolve) => {
    const timer = setTimeout(() => resolve({ kind: 'unknown', text: 'The Garden service worker did not answer.' }), 3000);
    channel.port1.onmessage = (event: MessageEvent<{ verified?: string; refused?: string }>) => {
      clearTimeout(timer);
      if (event.data.refused) resolve({ kind: 'refused', version: event.data.refused, text: REFUSED_TEXT });
      else if (event.data.verified) resolve({ kind: 'verified', version: event.data.verified, text: `Release ${event.data.verified}, verified with the Garden release keys.` });
      else resolve({ kind: 'unknown', text: 'The Garden service worker has not verified a release yet.' });
    };
  });
  worker.postMessage({ type: 'garden-release-status' }, [channel.port2]);
  return answer;
}
