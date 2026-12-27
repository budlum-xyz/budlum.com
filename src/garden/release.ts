import { isSystem, type Device, type System } from './device.ts';
import { hello, loopbackPermissionState, type LoopbackPermission } from './local.ts';

/** The app for a computer: one file for each kind of it, all of one version. */
export type Kind = 'exe' | 'dmg' | 'AppImage' | 'deb' | 'rpm';
export type DesktopFile = { system: System; kind: Kind; file: string; bytes: number; sha256: string; /** Its system does not know who made it, and asks before it opens it. */ unsigned?: boolean };
export type Desktop = { version: string; files: DesktopFile[] };
/** The signed APK this site carries, as garden/release.json describes it, and the files for computers where there are any. */
export type Release = { published: boolean; version?: string; file?: string; bytes?: number; sha256?: string; certificate?: string; desktop?: Desktop };
/** The app this page talks to: an older one does not know what it is asked. */
export const NEEDS = '1.2.0';
export type DownloadState = 'download' | 'unpublished' | 'installed' | 'update';

/** What each file is called, and for which computer it is. The first of a system is the one its button gives. */
export const KINDS: Record<Kind, { system: System; end: string }> = { exe: { system: 'windows', end: 'windows-x64.exe' }, dmg: { system: 'macos', end: 'macos-universal.dmg' }, AppImage: { system: 'linux', end: 'linux-x64.AppImage' }, deb: { system: 'linux', end: 'linux-x64.deb' }, rpm: { system: 'linux', end: 'linux-x64.rpm' } };
/** Of the files for computers those that are whole: one that is not is not offered, and the others are. */
function wholeDesktop(said: Desktop | undefined): Desktop | undefined {
  if (!said || !/^\d+(?:\.\d+){2}$/.test(said.version ?? '') || !Array.isArray(said.files)) return undefined;
  const files = said.files.filter((one) => one.kind in KINDS && one.system === KINDS[one.kind].system && one.file === `budlum-garden-${said.version}-${KINDS[one.kind].end}` && /^[0-9a-f]{64}$/.test(one.sha256 ?? '') && Number.isSafeInteger(one.bytes) && one.bytes > 0);
  return files.length ? { version: said.version, files } : undefined;
}

/** A release is offered only when every part of it is there and the file is the site's own. */
export async function loadRelease(base: string): Promise<Release> {
  try {
    const response = await fetch(`${base}garden/release.json`, { cache: 'no-store' });
    if (!response.ok) return { published: false };
    const body = await response.json() as Release;
    const whole = body.published === true && /^\d+(?:\.\d+){2}$/.test(body.version ?? '') && body.file === `budlum-garden-${body.version}.apk`
      && /^[0-9a-f]{64}$/.test(body.sha256 ?? '') && /^[0-9a-f]{64}$/.test(body.certificate ?? '') && Number.isSafeInteger(body.bytes) && (body.bytes ?? 0) > 0;
    const desktop = wholeDesktop(body.desktop); if (!whole) return { published: false, ...(desktop && { desktop }) };
    const { desktop: _, ...apk } = body; return { ...apk, ...(desktop && { desktop }) };
  } catch { return { published: false }; }
}

/** The app this device runs, where the site has it: a computer's own file, and the APK everywhere else. */
export function fileFor(release: Release, device: Device): { version: string; file: string; bytes: number } | null {
  if (isSystem(device)) { const mine = release.desktop?.files.find((one) => one.system === device); return mine && release.desktop ? { version: release.desktop.version, file: mine.file, bytes: mine.bytes } : null; }
  return release.published && release.version && release.file ? { version: release.version, file: release.file, bytes: release.bytes ?? 0 } : null;
}

/** Compare dotted versions; a part that is not a number counts as zero. */
export function newer(a: string, b: string): boolean {
  const left = a.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const right = b.split('.').map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const x = left[i] ?? 0; const y = right[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** The button's state from the release and the app on this device, if any answers. */
export function downloadState(release: Release, installed: string | null): DownloadState {
  if (installed && release.published && release.version && newer(release.version, installed)) return 'update';
  if (installed) return 'installed';
  return release.published ? 'download' : 'unpublished';
}

export async function detect(
  release: Release,
  permission: () => Promise<LoopbackPermission> = loopbackPermissionState,
  check: typeof hello = hello,
): Promise<DownloadState> {
  // Never make a loopback request on page load while the browser still needs
  // to ask for permission. The first request belongs to the user's click.
  if (await permission() !== 'granted') return downloadState(release, null);
  const answer = await check(AbortSignal.timeout(1500));
  return downloadState(release, answer?.version ?? null);
}
