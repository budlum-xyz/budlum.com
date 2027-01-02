import React, { type ComponentType } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource/bricolage-grotesque/300.css';
import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/500.css';
import './look/look.css';
import './styles.css';
import './look/parts.css';
import './look/pointer.css';
// The styles of a page come with it, after those of all of them.
import { App } from './App';
import { normalizePath } from './metadata';
import { pageOf, type Name } from './pages/which';

// The page that was built names its files already: they come together with this one, and nothing waits here.
const PAGES: Record<Name, () => Promise<ComponentType>> = {
  Home: () => import('./pages/Home').then((page) => page.Home), Docs: () => import('./pages/Docs').then((page) => page.Docs), GardenPage: () => import('./pages/GardenPage').then((page) => page.GardenPage),
  Scan: () => import('./pages/Scan').then((page) => page.Scan), NotFound: () => import('./pages/NotFound').then((page) => page.NotFound),
};
const container = document.getElementById('root');
if (!container) throw new Error('The application root is missing.');
const path = normalizePath(window.location.pathname);
void PAGES[pageOf(path)]().then((Page) => {
  const application = <React.StrictMode><App path={path}><Page /></App></React.StrictMode>;
  if (container.hasChildNodes()) hydrateRoot(container, application);
  else createRoot(container).render(application);
});
