/** Where one's own flower stands: beside the tabs, under them, or nowhere. In cubes. */
import type { Hole } from '../own/ground.ts';
import type { Kind, Plan } from './tabs.ts';

export type Spot = readonly [column: number, row: number] | null;
/** Beside each tab it stands at a height of its own, in rows of thirty-six. */
const BESIDE: Partial<Record<Kind, number>> = { wallet: 18, search: 15, mix: 16, me: 18, edit: 16, chats: 15, group: 16, chat: 17 };
/** How far under a tab its foot is: the flower, and a row to see over it. And how many columns it needs. */
const UNDER = 7; const WIDE = 7;

/** A cube there is always room on. `null` leaves the page to what is on it, and without an answer it is looked for under the tabs. */
export function spotOf(plan: Plan, tabs: readonly { kind: Kind }[]): Spot | undefined {
  if (!tabs.length) return plan.phone ? [8, 20] : [Math.floor(plan.columns / 2) + 1, Math.floor(plan.rows / 2) + 1]; if (tabs.at(-1)?.kind === 'begin') return null;
  // A phone's page belongs to its tab: the flower falls out of it below, and jumps in again when the tab is gone.
  if (plan.phone) return [8, plan.rows + UNDER]; return plan.one || tabs.length > 1 ? undefined : [Math.floor((plan.right + 4) / 2) + 4, Math.round((plan.rows * (BESIDE[tabs[0].kind] ?? 16)) / 36)];
}
/**
 * Under the tab on the left, as in the film of the tabs; where that one is too
 * long under the other; and where both are, on the ground beside them. It stays
 * where it stands as long as there is room, so that a tab which grows by a line
 * does not make it jump.
 */
export function underOf(plan: Plan, tabs: readonly Hole[], now: Spot | undefined = null): Spot {
  const last = plan.rows - 3;
  for (const [column, row, wide, rows] of tabs) {
    const at = column + Math.floor(wide / 2); const foot = row + rows + UNDER; if (foot > last) continue;
    return now && now[0] === at && now[1] >= foot && now[1] - foot < 3 ? now : [at, foot];
  }
  if (!tabs.length) return null; const end = Math.max(...tabs.map(([column, , wide]) => column + wide)); const free = plan.columns - end;
  return free >= WIDE ? [end + Math.floor(free / 2), last] : null;
}
