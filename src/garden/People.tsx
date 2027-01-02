/**
 * Who is who. Everybody of every garden this phone is in, asked for once and
 * known to every tab: what they are called, which flower they are, and the
 * face they have where there is no room for a flower.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { kindOf, type Somebody } from '../own/living.ts';
import { numberOf } from '../own/shapes.ts';
import { useAgain } from './Coming';
import { content, LocalError, objectPath } from './local';
import { useEach, useEvents, useSession } from './session';
import type { GardenLine, Media, Member, Party } from './types';
import { short } from './words';

/** What somebody is called here: this user's own name for them before the one they gave. */
export const called = (who: Party) => who.nick || who.name || short(who.address);

type Known = { gardens: Map<string, Map<string, Member>>; anywhere: Map<string, Member>; /** Those of this user's own groups, and nobody who is only near on the land. */ friends: Map<string, Member>; me: string | null };
const Members = createContext<Known>({ gardens: new Map(), anywhere: new Map(), friends: new Map(), me: null });
const RUNS = (line: GardenLine) => line.runs !== false && line.state === 'open';
/** The gardens that can be asked for something now. */
export function useRunning(): string[] { const { status } = useSession(); const names = (status?.gardens ?? []).filter(RUNS).map((line) => line.chain_id).join(' '); return useMemo(() => (names ? names.split(' ') : []), [names]); }

const none = new Map<string, Member>();
export function Everybody({ children }: { children: ReactNode }) {
  const { status } = useSession(); const gardens_ = useRunning(); /* Those who are near on the land, and those one speaks with there. */ const land = status?.land?.chain_id; const running = useMemo(() => (land ? [...gardens_, land] : gardens_), [gardens_, land]); const { data } = useEach<{ members: Member[] }>('members', running, {}, (event) => event.type === 'members' || event.type === 'status' || /* Out on the land somebody is called as their character is, and that is another one from the next block on. */ event.type === 'lots'); const me = status?.address ?? null;
  // The answers themselves say whether something changed, not the map around them.
  const kept = useRef<{ said: unknown[]; known: Known } | null>(null); const said: unknown[] = [me, land, ...data.keys(), ...data.values()];
  if (!kept.current || kept.current.said.length !== said.length || said.some((one, i) => one !== kept.current?.said[i])) {
    const gardens = new Map([...data].map(([garden, { members }]) => [garden, new Map(members.map((one) => [one.address, one]))])); const friends = new Map<string, Member>();
    for (const [garden, members] of gardens) if (garden !== land) for (const [address, one] of members) { const had = friends.get(address); if (!had || (!had.here && one.here) || (!had.name && one.name)) friends.set(address, one); }
    /* A friend is called what they are called among friends, whatever their character out there is. */ const anywhere = new Map(friends); for (const [address, one] of (land && gardens.get(land)) || none) if (!anywhere.has(address)) anywhere.set(address, one);
    kept.current = { said, known: { gardens, anywhere, friends, me } };
  }
  return <Members.Provider value={kept.current.known}>{children}</Members.Provider>;
}
/** Everybody of one garden. */
export const useMembers = (garden: string) => useContext(Members).gardens.get(garden) ?? none;
/** Somebody, wherever they are known from. */
export const usePerson = (address: string | undefined): Member | undefined => { const { anywhere } = useContext(Members); return address ? anywhere.get(address) : undefined; };
export const useMe = () => useContext(Members).me;
export const useKnown = () => useContext(Members).anywhere;
export const useFriends = () => useContext(Members).friends;
/** The garden of this phone with this number. */
export function useGarden(id: string): GardenLine | undefined { const { status } = useSession(); return status?.gardens.find((line) => line.chain_id === id); }

/** Which flower somebody is. */
export const flowerOf = (who: { address: string; here?: boolean }): Somebody => ({ id: who.address, kind: kindOf(numberOf(who.address)), here: who.here ?? true });

const NOTHING = { error: null };
/** The address of something that is read from the app, or why it cannot be. `object` is what the app calls it, where the path does not say so. */
export function useContent(path: string | null, object?: string | null): { url: string | null; error: string | null } {
  const [found, setFound] = useState<{ path: string | null; url: string | null; error: string | null }>({ path: null, url: null, error: null }); const [turn, setTurn] = useState(0);
  useEffect(() => { if (!path) return; let here = true; content(path).then((url) => { if (here) setFound({ path, url, error: null }); }, (error) => { if (here) setFound({ path, url: null, error: error instanceof LocalError ? error.code : 'away' }); }); return () => { here = false; }; }, [path, turn]);
  // What was away is there when its member is back; what was taken back is not shown any longer.
  useAgain(found.path === path ? found : NOTHING, object ?? path?.split('/').at(-1), () => setTurn((n) => n + 1)); useEvents((event) => { if (event.type === 'gone' && event.object && path === objectPath(event.object)) setFound({ path, url: null, error: 'gone' }); });
  return found.path === path ? found : { url: null, error: null };
}

const letterOf = (name: string) => { const [first = ''] = [...name.replace(/^0x/, '').trim()]; return first.toLocaleLowerCase('tr'); };
/** A letter in his own font on one of the colours of the page: somebody is round, and a group is a cube. */
function Letter({ name, of, size, group = false, picture = null, className = '' }: { name: string; of: string; size: number; group?: boolean; picture?: Media | null; className?: string }) {
  const { url } = useContent(picture ? objectPath(picture.object) : null); const tone = (numberOf(of) % 6) + 1;
  return <span className={`face is-${tone}${group ? ' is-group' : ''} ${className}`} style={{ width: size, height: size, fontSize: size * 0.816 }} aria-hidden="true">{url ? <img src={url} alt="" /> : <span>{letterOf(name)}</span>}</span>;
}
export function Face({ who, size = 36, className }: { who: Party; size?: number; className?: string }) { const known = usePerson(who.address); return <Letter name={called({ ...known, ...who, name: who.name ?? known?.name, nick: who.nick ?? known?.nick })} of={who.address} size={size} picture={who.avatar ?? known?.avatar} className={className} />; }
export function GroupFace({ garden, size = 36, className }: { garden: { chain_id: string; name: string }; size?: number; className?: string }) { return <Letter name={garden.name} of={garden.chain_id} size={size} group className={className} />; }
