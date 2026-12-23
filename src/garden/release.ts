import { hello, loopbackPermissionState, type LoopbackPermission } from './local.ts';

/** The signed APK this site carries, as garden/release.json describes it. */
export type Release = { published: boolean; version?: string; file?: string; bytes?: number; sha256?: string; certificate?: string };
/** The app this page talks to: an older one does not know what it is asked. */
export const NEEDS = '1.1.0';
export type DownloadState = 'download' | 'unpublished' | 'installed' | 'update';

/** A release is offered only when every part of it is there and the file is the site's own. */
export async function loadRelease(base: string): Promise<Release> {
  try {
    const response = await fetch(`${base}garden/release.json`, { cache: 'no-store' });
    if (!response.ok) return { published: false };
    const body = await response.json() as Release;
    const whole = body.published === true && /^\d+(?:\.\d+){2}$/.test(body.version ?? '') && body.file === `budlum-garden-${body.version}.apk`
      && /^[0-9a-f]{64}$/.test(body.sha256 ?? '') && /^[0-9a-f]{64}$/.test(body.certificate ?? '') && Number.isSafeInteger(body.bytes) && (body.bytes ?? 0) > 0;
    return whole ? body : { published: false };
  } catch { return { published: false }; }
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
