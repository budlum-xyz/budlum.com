/**
 * How many times each B.U.D. part ran on this device's production path.
 *
 * Linking a part proves nothing; the question is whether the content people
 * share actually travels through it. Every part bumps its counter where it
 * does its work for a real publication, a real read or a real repair, and
 * the status screen and the tests read the counts.
 */
export const PARTS = [
  'compression', 'qrVideo', 'recipe', 'contentAddressing', 'erasureCoding', 'placement',
  'encryption', 'codingAudit', 'repairTrigger', 'livingThreshold', 'textForm',
] as const;
export type Part = typeof PARTS[number];

const counts: Record<Part, number> = Object.fromEntries(PARTS.map((part) => [part, 0])) as Record<Part, number>;

export function count(part: Part, by = 1) { counts[part] += by; }
export function partCounts(): Record<Part, number> { return { ...counts }; }
