/**
 * The ground with nothing over it: nobody lives anywhere, and nobody is to be
 * found. It is what the world has where somebody is alone, so that what lots
 * are and how people live on them comes only to where there are some.
 */
import type { Layers } from './layers.ts';
import type { Lies, Plots } from './plots.ts';

/** What the world asks of what lies over its ground. */
export type Lying = Pick<Layers, 'home' | 'garden' | 'net' | 'changed' | 'end' | 'alone' | 'out' | 'lays' | 'spot' | 'opens' | 'of' | 'goes' | 'waits' | 'news' | 'asksFor' | 'sites'>; export type Plotting = Pick<Plots, 'changed' | 'plan' | 'at' | 'clear' | 'set' | 'step'>;
const nothing = () => undefined;
/** The middle of the world goes along with whoever walks far, and that is all. */
export class Alone implements Lying { home: Lies = { i: 0, j: 0 }; readonly garden = null; readonly net = null; readonly alone = true; readonly out = 0; changed = nothing; end = nothing; asksFor = nothing; waits = nothing; news() { return false; } lays() { return []; } spot() { return null; } of() { return null; } opens() { return false; } goes(to: Lies) { this.home = { i: to.i, j: to.j }; } sites() { return { of: () => null, at: () => [] }; } }
export const nowhere = (): Plotting => ({ changed: nothing, plan: () => [], at: () => null, clear: nothing, set: nothing, step: nothing });
