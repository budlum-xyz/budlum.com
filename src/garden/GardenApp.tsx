/**
 * The Garden section: the page of the Garden app on this phone. Before it is
 * connected it says what a garden is and hands over the app; after that it is
 * the garden. It stores nothing of either: how it looks and speaks is kept by
 * the app, and before that it is the browser's own language and light.
 */
import { useEffect, useState } from 'react';
import { scale, useWidth } from './columns';
import { Field } from './Field';
import { Inside } from './Inside';
import { LANGUAGES, type Language } from './l10n';
import { call, takeFragment } from './local';
import { Outside } from './Outside';
import { THEMES, type Theme } from './screens';
import { begin, enter, refreshStatus, useSession } from './session';
import { WordsProvider } from './words';

const isTheme = (word: unknown): word is Theme => THEMES.includes(word as Theme);
const isLanguage = (word: unknown): word is Language => LANGUAGES.includes(word as Language);

/** What the browser asks for, until the user has asked for something else. */
function useBrowser(): { dark: boolean; language: Language } {
  const [found, setFound] = useState<{ dark: boolean; language: Language }>({ dark: true, language: 'en' });
  useEffect(() => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const look = () => setFound({ dark: dark.matches, language: navigator.language.toLowerCase().startsWith('tr') ? 'tr-TR' : 'en' });
    look(); dark.addEventListener('change', look); return () => dark.removeEventListener('change', look);
  }, []);
  return found;
}

export function GardenApp() {
  const { phase, status } = useSession(); const browser = useBrowser(); const width = useWidth();
  // What was chosen just now counts before the app has said it back, and on the page before it.
  const [chosen, setChosen] = useState<{ theme?: Theme; language?: Language }>({});
  const [opened, setOpened] = useState<{ invite: string | null; chat: string | null }>({ invite: null, chat: null });
  const inside = phase === 'inside' && status !== null; const kept = status?.settings;
  const language = chosen.language ?? (isLanguage(kept?.language) ? kept.language : browser.language);
  const theme: Theme = !inside ? 'dark' : chosen.theme ?? (isTheme(kept?.theme) ? kept.theme : browser.dark ? 'dark' : 'light');
  useEffect(() => {
    const found = takeFragment(window.location, window.history); setOpened(found);
    void begin();
    // The app or an invite may open the page again in the tab it is in.
    const again = () => { const next = takeFragment(window.location, window.history); if (next.paired || next.invite) { setOpened(next); if (next.paired) void enter(); } };
    window.addEventListener('hashchange', again); return () => window.removeEventListener('hashchange', again);
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const choose = (what: { theme?: Theme; language?: Language }) => { setChosen((now) => ({ ...now, ...what })); if (inside) void call('settings.set', what).then(refreshStatus).catch(() => undefined); };
  return <WordsProvider language={language}><div className={`garden${inside ? ' is-inside' : ''}`} data-theme={theme} style={inside ? { zoom: scale(width) } : undefined}>
    {inside && <Field look={theme} />}
    {inside ? <Inside theme={theme} setTheme={(next) => choose({ theme: next })} language={language} setLanguage={(next) => choose({ language: next })} invite={opened.invite} chat={opened.chat} onInvite={() => { window.history.replaceState(null, '', window.location.pathname); setOpened({ invite: null, chat: null }); }} />
      : <Outside invite={opened.invite} language={language} setLanguage={(next) => choose({ language: next })} />}
  </div></WordsProvider>;
}
