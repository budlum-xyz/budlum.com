/**
 * The Garden section: the page of the Garden app on this phone. Before it is
 * connected it says what a garden is and hands over the app; after that it is
 * the garden. It stores nothing of either.
 */
import { useEffect, useState } from 'react';
import { asset, pageHref } from '../metadata';
import { Inside } from './Inside';
import { LANGUAGES, type Language } from './l10n';
import { takeFragment } from './local';
import { Outside } from './Outside';
import { loadLanguage, loadTheme, saveLanguage, saveTheme } from './preferences';
import { THEMES, type Theme } from './screens';
import { begin, enter, useSession } from './session';
import { useWords, WordsProvider } from './words';

export function GardenApp() {
  const { phase, status } = useSession();
  const [theme, setTheme] = useState<Theme>('dark'); const [language, setLanguage] = useState<Language>('en');
  const [opened, setOpened] = useState<{ invite: string | null; chat: string | null }>({ invite: null, chat: null });
  useEffect(() => {
    setTheme(loadTheme()); setLanguage(loadLanguage());
    const found = takeFragment(window.location, window.history); setOpened(found);
    void begin();
    // The app or an invite may open the page again in the tab it is in.
    const again = () => { const next = takeFragment(window.location, window.history); if (next.paired || next.invite) { setOpened(next); if (next.paired) void enter(); } };
    window.addEventListener('hashchange', again); return () => window.removeEventListener('hashchange', again);
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const chooseTheme = (next: Theme) => { setTheme(next); saveTheme(next); }; const chooseLanguage = (next: Language) => { setLanguage(next); saveLanguage(next); };
  const inside = phase === 'inside' && status !== null;
  return <WordsProvider language={language}><div className={`garden${inside ? ' is-inside' : ''}`} data-theme={theme}>
    {!inside && <Top theme={theme} setTheme={chooseTheme} language={language} setLanguage={chooseLanguage} />}
    {inside ? <Inside theme={theme} setTheme={chooseTheme} language={language} setLanguage={chooseLanguage} invite={opened.invite} chat={opened.chat} onInvite={() => { window.history.replaceState(null, '', window.location.pathname); setOpened({ invite: null, chat: null }); }} /> : <Outside invite={opened.invite} />}
    {!inside && <footer className="garden-foot"><a href={pageHref()}>budlum.com</a><a href={pageHref('docs/')}>Docs</a></footer>}
  </div></WordsProvider>;
}

function Top({ theme, setTheme, language, setLanguage }: { theme: Theme; setTheme: (theme: Theme) => void; language: Language; setLanguage: (language: Language) => void }) {
  const { t } = useWords(); const other = LANGUAGES.find((one) => one !== language) ?? 'en';
  return <header className="garden-top"><a className="top-mark" href={pageHref()} aria-label="Budlum"><img src={asset('emblem.webp')} width="260" height="106" alt="" /></a><a className="top-word" href={pageHref()} aria-label="Budlum"><img src={asset('wordmark.svg')} width="462" height="56" alt="" /></a>
    <div className="top-end"><button type="button" className="link" lang={other} onClick={() => setLanguage(other)}>{t(`language.${other}`)}</button>
      <span className="cubes" role="radiogroup" aria-label={t('settings.theme')}>{THEMES.map((one) => <button key={one} type="button" role="radio" aria-checked={theme === one} aria-label={t(`theme.${one}`)} title={t(`theme.${one}`)} className={`cube is-${one}`} onClick={() => setTheme(one)} />)}</span></div></header>;
}
