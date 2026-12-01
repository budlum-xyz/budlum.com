import { renderToString } from 'react-dom/server';
import { App } from './App';
import { getPageMetadata, publicPaths, renderPaths, site } from './metadata';

export { getPageMetadata, publicPaths, renderPaths, site };
export function render(path: string) {
  return renderToString(<App path={path} />);
}
