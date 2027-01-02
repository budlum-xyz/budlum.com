/**
 * The game of a group: its garden, to walk in. Whoever goes in tells the others
 * with a message, and the message is one like any other: five points in a cross
 * before their name. A page that knows them draws its own cross of cubes there,
 * lit as long as that friend is in the game, and a touch leads in as well.
 */
import { call, isLively } from './local';
import { use } from './session';
import { enterLand } from './tabs';

/** Five points in a cross. */
const GAME = '\u2059';
/** Whether a message says that somebody went into the game. */
export const isGame = (text: string) => text.startsWith(`${GAME} `) && text.length < 90;
export const gameWords = (words: string) => `${GAME} ${words}`;

/** Said once in a while, however often one goes in and out. */
const AGAIN = 45_000; const said = new Map<string, number>();
/** Go in, and say so where one was: to everybody of the group, or to the one friend one was writing with. Whoever speaks with somebody of the land goes out on it. */
export function play(garden: string, words: string, session: string | null = null, out = false) {
  const now = Date.now(); const place = session ?? garden; if (now - (said.get(place) ?? 0) > AGAIN) { said.set(place, now); void call('chat.send', { garden, ...(session ? { session } : { group: true }), text: gameWords(words) }).catch(() => { said.delete(place); }); } enterLand(out ? { group: '', garden: false, net: true } : { group: garden, garden: true, net: false });
}
/** Who of a group is in its game now, without those who are only heard of for something else. An app from before the game knows of nobody. */
export function usePlaying(garden: string, but: ReadonlySet<string> = new Set()): ReadonlySet<string> { const { data } = use<{ people: string[] }>(isLively() && garden ? 'land.who' : null, { garden }, (event) => event.type === 'land'); return new Set((data?.people ?? []).filter((one) => !but.has(one))); }
