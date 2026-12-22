import { hello, loopbackPermissionState, type LoopbackPermission } from './local';

/** Metadata for the canonical Garden APK GitHub release linked by the page. */
export type Release = { published: boolean; version?: string; sha256?: string; file?: string; url?: string; releaseUrl?: string; fingerprint?: string };
export type DownloadState = 'download' | 'unpublished' | 'installed' | 'update';

export async function loadRelease(base: string): Promise<Release> {
  try {
    const response = await fetch(`${base}garden/release.json`, { cache: 'no-store' });
    if (!response.ok) return { published: false };
    const body = await response.json() as Release;
    const validVersion = /^\d+(?:\.\d+){1,2}$/.test(body.version ?? '');
    const validDigest = /^[0-9a-f]{64}$/.test(body.sha256 ?? '');
    const validFile = body.file === `garden-${body.version}.apk`;
    const host = ['github', 'com'].join('.');
    const tag = `garden-apk-v${body.version}`;
    const expectedAssetPath = `/budlum-xyz/budlum/releases/download/${tag}/${body.file}`;
    const expectedReleasePath = `/budlum-xyz/budlum/releases/tag/${tag}`;
    const validUrl = (value: string | undefined, path: string) => {
      if (!value) return false;
      try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === host && url.pathname === path; }
      catch { return false; }
    };
    return body.published === true && validVersion && validDigest && validFile && validUrl(body.url, expectedAssetPath) && validUrl(body.releaseUrl, expectedReleasePath) ? body : { published: false };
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
  // Never make a loopback request on page load while Chrome still needs to
  // ask for permission. The first request belongs to the user's connect click.
  if (await permission() !== 'granted') return downloadState(release, null);
  const answer = await check(AbortSignal.timeout(1500));
  return downloadState(release, answer?.version ?? null);
}
