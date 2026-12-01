import { useEffect } from 'react';
import { applyPageMetadata, normalizePath } from './metadata';
import { Home } from './pages/Home';
import { Docs } from './pages/Docs';
import { GardenPage } from './pages/GardenPage';
import { NotFound } from './pages/NotFound';

export function App({ path: requestedPath }: { path?: string } = {}) {
  const pathname = requestedPath ?? (typeof window === 'undefined' ? '/' : window.location.pathname);
  const path = normalizePath(pathname);
  useEffect(() => { applyPageMetadata(path); }, [path]);
  return <>
    <a href="#main-content" className="skip-link">Skip to content</a>
    {path === '/' ? <Home /> : path === '/docs' ? <Docs /> : path === '/garden' ? <GardenPage /> : <NotFound />}
  </>;
}
