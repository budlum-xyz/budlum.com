/**
 * What Budlum itself has to say: a newer app lies on the site. The page is
 * always the newest one and the app is not, so whoever has an older one is told
 * where they look anyway, and gets the file of the device they are on.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { pageHref } from '../metadata';
import { thisDevice } from './device';
import { fileFor, loadRelease, newer } from './release';
import { useSession } from './session';

export type Update = { version: string; file: string };
/** So often the site is asked while the page stays open: besides whenever somebody comes to where it is told. */
const AGAIN = 30 * 60_000;
let found: Update | null = null; let asks = false; const watchers = new Set<() => void>(); let ends: (() => void) | null = null;
async function ask() {
  if (document.hidden || asks) return; asks = true; const release = await loadRelease(pageHref()); asks = false; const mine = fileFor(release, thisDevice());
  // A site that does not answer has taken nothing back.
  if (!mine || found?.version === mine.version) return; found = { version: mine.version, file: pageHref(`garden/${mine.file}`) }; watchers.forEach((watch) => watch());
}
function watch(on: () => void) {
  watchers.add(on); if (!ends) { const comes = () => void ask(); const timer = window.setInterval(comes, AGAIN); document.addEventListener('visibilitychange', comes); ends = () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', comes); }; }
  return () => { watchers.delete(on); if (watchers.size) return; ends?.(); ends = null; };
}
/** The newer app for this device, where there is one. */
export function useUpdate(): Update | null {
  const { status } = useSession(); const one = useSyncExternalStore(watch, () => found, () => null); useEffect(() => { void ask(); }, []);
  return one && status?.version && newer(one.version, status.version) ? one : null;
}
