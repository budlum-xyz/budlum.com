import { readFile, stat } from 'node:fs/promises';

const text = (value, max = 200) => typeof value === 'string' ? value.slice(0, max) : '';
const integer = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
const topology = 'Independent Linux network namespaces on one physical sandbox';

export function unavailable(reason) {
  return { available: false, stale: false, reason, updatedAt: null, topology, hosts: [], checks: [] };
}

export function publicSnapshot(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.hosts) || !Array.isArray(raw.checks)) {
    return unavailable('The lab observation is invalid. No success is being inferred.');
  }
  const timestamp = Date.parse(raw.updatedAt);
  if (!Number.isFinite(timestamp)) return unavailable('The lab observation has no valid timestamp.');
  const stale = now - timestamp > 20_000 || timestamp - now > 5_000;
  const hosts = raw.hosts.slice(0, 10).map((host) => ({
    name: text(host?.name, 60), role: text(host?.role, 40),
    namespace: text(host?.namespace, 80), address: text(host?.address, 100),
    reachable: host?.reachable === true, status: text(host?.status, 40),
    height: integer(host?.height), peers: integer(host?.peers), validators: integer(host?.validators),
  }));
  const checks = raw.checks.slice(0, 50).map((check) => ({
    name: text(check?.name, 120), passed: check?.passed === true, detail: text(check?.detail, 600),
  }));
  const available = raw.available === true && !stale && hosts.length === 3 && hosts.every((host) => host.reachable && host.status === 'Active');
  const result = {
    available, stale, updatedAt: new Date(timestamp).toISOString(), topology,
    sourceRevision: /^[a-f0-9]{40}$/.test(raw.sourceRevision) ? raw.sourceRevision : undefined,
    chainId: /^[a-f0-9]{1,64}$/.test(raw.chainId) ? raw.chainId : undefined,
    hosts, checks,
  };
  if (!available) result.reason = stale
    ? 'The last observation is stale. The lab may have stopped.'
    : text(raw.reason, 300) || 'Not all Garden hosts are currently active.';
  return result;
}

export async function readSnapshot(path, now = Date.now()) {
  try {
    const info = await stat(path);
    if (info.size > 1_000_000) return unavailable('The observation file exceeds the size limit.');
    const raw = JSON.parse(await readFile(path, 'utf8'));
    return publicSnapshot(raw, now);
  } catch (error) {
    return unavailable(error.code === 'ENOENT'
      ? 'The Garden lab has not produced an observation. Start it with npm run garden:lab.'
      : 'The lab observation could not be read. No success is being inferred.');
  }
}
