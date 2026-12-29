import { useEffect, useMemo, type ReactNode } from 'react';
import { translate } from './garden/l10n';
import { Site } from './lib/site';
import { useSpoken } from './look/spoken';
import { applyPageMetadata } from './metadata';

/** What every page of the site has: its words, its name in the browser, and the way past its head. */
export function App({ path, children }: { path: string; children: ReactNode }) {
  const [language, speak] = useSpoken();
  const words = useMemo(() => ({ language, speak, t: (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) => translate(language, key, values) }), [language, speak]);
  useEffect(() => { applyPageMetadata(path); }, [path]);
  useEffect(() => { if (path !== '/garden' && path !== '/g') document.documentElement.lang = language; }, [language, path]);
  return <Site.Provider value={words}>
    <a href="#main-content" className="skip-link">{words.t('site.skip')}</a>
    {children}
  </Site.Provider>;
}
