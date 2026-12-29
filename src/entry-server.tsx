import type { ComponentType } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './App';
import { files, PICTURES, SIZES } from './lib/hero';
import { getPageMetadata, normalizePath, publicPaths, renderPaths, site } from './metadata';
import { Docs } from './pages/Docs';
import { GardenPage } from './pages/GardenPage';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Scan } from './pages/Scan';
import { pageOf, type Name } from './pages/which';

export { files, getPageMetadata, normalizePath, pageOf, PICTURES, publicPaths, renderPaths, site, SIZES };
const PAGES: Record<Name, ComponentType> = { Home, Docs, GardenPage, Scan, NotFound };
export function render(address: string) {
  const path = normalizePath(address); const Page = PAGES[pageOf(path)];
  return renderToString(<App path={path}><Page /></App>);
}
