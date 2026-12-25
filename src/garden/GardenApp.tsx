/**
 * The Garden section: the page of the Garden app on this phone. Before it is
 * connected it says what a garden is and hands over the app; after that it is
 * the garden. It stores nothing of either: how it looks and speaks is kept by
 * the app, and before that it is the browser's own language and light.
 */
import { useEffect, useMemo, useState } from 'react';
import { putOn, readLook, writeLook, type Look } from '../look/look';
import { useSite } from '../lib/site';
import { Inside } from './Inside';
import { LANGUAGES, type Language } from './l10n';
import { call, takeFragment } from './local';
import { Outside } from './Outside';
import { begin, enter, refreshStatus, useSession } from './session';
import { WordsProvider } from './words';

const isLanguage = (word: unknown): word is Language => LANGUAGES.includes(word as Language);

export function GardenApp() {
  const { phase, status } = useSession(); const { language: spoken, speak } = useSite();
  const [opened, setOpened] = useState<{ invite: string | null; chat: string | null }>({ invite: null, chat: null });
  const inside = phase === 'inside' && status !== null; const kept = status?.settings; const [theme, language_] = [kept?.theme, kept?.language];
  // What was chosen just now counts before the app has said it back.
  const [chosen, setChosen] = useState<Language | null>(null); const language = chosen ?? (inside && isLanguage(language_) ? language_ : spoken);
  useEffect(() => { const look = readLook(theme); if (inside && look) putOn(look); }, [inside, theme]);
  useEffect(() => {
    const found = takeFragment(window.location, window.history); setOpened(found);
    void begin();
    // The app or an invite may open the page again in the tab it is in.
    const again = () => { const next = takeFragment(window.location, window.history); if (next.paired || next.invite) { setOpened(next); if (next.paired) void enter(); } };
    window.addEventListener('hashchange', again); return () => window.removeEventListener('hashchange', again);
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const looks = useMemo(() => ({
    putOn: (next: Partial<Look>) => { const look = putOn(next); void call('settings.set', { theme: writeLook(look) }).catch(() => undefined); },
    language, setLanguage: (next: Language) => { setChosen(next); speak(next); void call('settings.set', { language: next }).then(refreshStatus).catch(() => undefined); },
  }), [language, speak]);
  return <WordsProvider language={language}><div className={`garden${inside ? ' is-inside' : ''}`} data-bare="">
    {inside ? <Inside {...looks} invite={opened.invite} chat={opened.chat} onInvite={() => { window.history.replaceState(null, '', window.location.pathname + window.location.search); setOpened({ invite: null, chat: null }); }} />
      : <Outside invite={opened.invite} />}
  </div></WordsProvider>;
}
