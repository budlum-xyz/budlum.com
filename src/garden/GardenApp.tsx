/**
 * The Garden section: the page of the Garden app on this phone. Before it is
 * connected it says what a garden is and hands over the app; after that it is
 * the garden. It stores nothing of either: how it looks and speaks is kept by
 * the app, and before that it is the browser's own language and light.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { putOn, readLook, writeLook, type Look } from '../look/look';
import { useSite } from '../lib/site';
import { Inside } from './Inside';
import { LANGUAGES, type Language } from './l10n';
import { askedBy, call, landOf, takeFragment, takesOf, walletOf, type Opened } from './local';
import { Outside } from './Outside';
import { readPlays, type Wish } from './plays';
import { begin, enter, refreshStatus, useSession } from './session';
import { WordsProvider } from './words';

/** How often the app is asked for the wallet before the page stays what it is. */
const TRIES = 4;
const isLanguage = (word: unknown): word is Language => LANGUAGES.includes(word as Language);

export function GardenApp() {
  const { phase, status } = useSession(); const { language: spoken, speak } = useSite();
  const [opened, setOpened] = useState<{ invite: string | null; chat: string | null }>({ invite: null, chat: null }); /** Whoever comes from the world at /soon/ wants back into it, with a layer open there and perhaps to somewhere on it. */ const [played, setPlayed] = useState(false); const came = useMemo<Wish | null>(() => readPlays(opened.invite), [opened.invite]); const plays = played ? null : came; const invite = came ? null : opened.invite;
  const inside = phase === 'inside' && status !== null; const kept = status?.settings; const [theme, language_] = [kept?.theme, kept?.language];
  // budlum.xyz asked for the wallet: it goes there, and nothing of the garden is shown on the way.
  const [asks, setAsks] = useState<string | null>(null); /** What was chosen there goes to the chain first. */ const takes = useRef<ReturnType<typeof takesOf>>(null); const goesOn = inside && asks !== null; const cameFor = useRef(false);
  useEffect(() => {
    if (!goesOn || !asks) return; let here = true; let timer = 0;
    const ask = (left: number) => {
      const fails = () => { if (!here) return; if (left > 1) timer = window.setTimeout(() => ask(left - 1), 700); else setAsks(null); };
      call<{ address: string; balance: number | null }>('wallet').then((wallet) => { if (!here) return; const to = landOf(asks, wallet); if (to) window.location.replace(to); else fails(); }, fails);
    };
    const wish = takes.current; takes.current = null; /** Where somebody stands there already, or the phone is not on the testnet, the wallet goes as it is: that page shows where it stands. */
    if (!wish) ask(TRIES); else if ('at' in wish) void call('land.take', wish).then(() => undefined, () => undefined).then(() => { if (here) ask(TRIES); });
    /** A wallet of that page is not this phone's: only what it signed is brought to the chain. */ else void call('land.pass', { places: [wish.claim] }).then(() => undefined, () => undefined).then(() => { if (here) window.location.replace(walletOf(wish.claim.whose)); });
    return () => { here = false; window.clearTimeout(timer); };
  }, [goesOn, asks]);
  // What was chosen just now counts before the app has said it back.
  const [chosen, setChosen] = useState<Language | null>(null); const language = chosen ?? (inside && isLanguage(language_) ? language_ : spoken);
  // What is chosen here goes to the app one after the other, and of many at once the last. Until that is there, what the app says of it is from before.
  const tells = useRef<{ next: Record<string, string> | null; goes: boolean }>({ next: null, goes: false }); const tell = async (what: Record<string, string>) => {
    const state = tells.current; state.next = { ...state.next, ...what }; if (state.goes) return; state.goes = true;
    while (state.next) { const now = state.next; state.next = null; await call('settings.set', now).catch(() => undefined); if (!state.next) await refreshStatus(); } state.goes = false;
  };
  useEffect(() => { const look = readLook(theme); if (inside && look && !tells.current.goes) putOn(look); }, [inside, theme]);
  useEffect(() => {
    const take = (found: Opened) => { const asked = askedBy(found.invite); if (found.paired) { setAsks(asked); takes.current = takesOf(found.invite); cameFor.current = asked !== null; } return asked ? { ...found, invite: null } : found; };
    const found = take(takeFragment(window.location, window.history)); if (found.invite || found.chat) setOpened(found);
    void begin(!found.chat && !cameFor.current);
    // The app or an invite may open the page again in the tab it is in.
    const again = () => { const next = take(takeFragment(window.location, window.history)); if (next.paired || next.invite) { setPlayed(false); setOpened(next); if (next.paired) void enter(); } };
    window.addEventListener('hashchange', again); return () => window.removeEventListener('hashchange', again);
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const looks = useMemo(() => ({
    putOn: (next: Partial<Look>) => { void tell({ theme: writeLook(putOn(next)) }); },
    language, setLanguage: (next: Language) => { setChosen(next); speak(next); void tell({ language: next }); },
  }), [language, speak]);
  return <WordsProvider language={language}><div className={`garden${inside && !goesOn ? ' is-inside' : ''}`}>
    {inside && !goesOn ? <Inside {...looks} invite={invite} plays={plays} chat={opened.chat} onInvite={() => { if (!plays) setOpened({ invite: null, chat: null }); }} onPlayed={() => setPlayed(true)} />
      : <Outside invite={invite} plays={plays ? opened.invite : null} />}
  </div></WordsProvider>;
}
