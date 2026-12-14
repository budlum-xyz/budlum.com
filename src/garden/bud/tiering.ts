/**
 * The Living Threshold: how warm each object is on this device.
 *
 * B.U.D. watches accesses and moves objects between hot, normal and cold
 * (`access_tiering`). A Garden lives for hours, not months, so the windows
 * are scaled to its life. A hot object is kept decoded in memory, so a
 * conversation people keep scrolling does not fetch the same symbols again;
 * a cold one is dropped from memory and lives only as the shares the
 * validators hold.
 */
import { count } from './parts.ts';

export type Tier = 'hot' | 'normal' | 'cold';
export const HOT_WINDOW_MS = 10 * 60 * 1000;
export const HOT_MIN_ACCESSES = 3;
export const COLD_WINDOW_MS = 60 * 60 * 1000;

export class Tiering {
  private accesses = new Map<string, number[]>();
  private tiers = new Map<string, Tier>();
  transitions = 0;
  /** Record one read of `id` at `now`; returns its tier after the read. */
  touch(id: string, now = Date.now()): Tier {
    count('livingThreshold');
    const list = (this.accesses.get(id) ?? []).filter((at) => now - at < COLD_WINDOW_MS);
    list.push(now);
    this.accesses.set(id, list.slice(-32));
    return this.settle(id, now);
  }
  tier(id: string, now = Date.now()) { return this.settle(id, now); }
  private settle(id: string, now: number): Tier {
    const list = this.accesses.get(id) ?? [];
    const hot = list.filter((at) => now - at < HOT_WINDOW_MS).length >= HOT_MIN_ACCESSES;
    const cold = list.filter((at) => now - at < COLD_WINDOW_MS).length <= 1 && (list.length === 0 || now - list[list.length - 1] > HOT_WINDOW_MS);
    const tier: Tier = hot ? 'hot' : cold ? 'cold' : 'normal';
    if (this.tiers.get(id) !== tier) { if (this.tiers.has(id)) this.transitions++; this.tiers.set(id, tier); }
    return tier;
  }
  forget(id: string) { this.accesses.delete(id); this.tiers.delete(id); }
}
