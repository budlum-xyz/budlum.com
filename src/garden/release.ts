import { hello } from './local';

/**
 * The published app, as the deploy step wrote it next to the page. When no
 * signed release exists the file says so and the button says so too; a
 * debug build is never offered.
 */
export type Release = { published: boolean; version?: string; sha256?: string; file?: string; fingerprint?: string };
export type DownloadState = 'download' | 'unpublished' | 'installed' | 'update';

export async function loadRelease(base: string): Promise<Release> {
  try {
    const response = await fetch(`${base}garden/release.json`, { cache: 'no-store' });
    if (!response.ok) return { published: false };
    const body = await response.json() as Release;
    const ok = body.published === true && typeof body.version === 'string' && /^[0-9a-f]{64}$/.test(body.sha256 ?? '') && body.file === 'budlum-garden.apk';
    return ok ? body : { published: false };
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

export async function detect(release: Release): Promise<DownloadState> {
  const answer = await hello(AbortSignal.timeout(1500));
  return downloadState(release, answer?.version ?? null);
}
