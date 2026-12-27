import { useEffect, useMemo } from 'react';
import { translate } from './garden/l10n';
import { Site } from './lib/site';
import { useSpoken } from './look/spoken';
import { applyPageMetadata, normalizePath } from './metadata';
import { Home } from './pages/Home';
import { Docs } from './pages/Docs';
import { GardenPage } from './pages/GardenPage';
import { NotFound } from './pages/NotFound';
import { Scan } from './pages/Scan';

export function App({ path: requestedPath }: { path?: string } = {}) {
  const pathname = requestedPath ?? (typeof window === 'undefined' ? '/' : window.location.pathname);
  const path = normalizePath(pathname); const [language, speak] = useSpoken();
  const words = useMemo(() => ({ language, speak, t: (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) => translate(language, key, values) }), [language, speak]);
  useEffect(() => { applyPageMetadata(path); }, [path]);
  useEffect(() => { if (path !== '/garden' && path !== '/g') document.documentElement.lang = language; }, [language, path]);
  return <Site.Provider value={words}>
    <a href="#main-content" className="skip-link">{words.t('site.skip')}</a>
    {path === '/' ? <Home /> : path === '/docs' ? <Docs /> : path === '/garden' || path === '/g' ? <GardenPage /> : path === '/scan' ? <Scan /> : <NotFound />}
  </Site.Provider>;
}
