import site from '../site.config.json';

export { site };
export const publicPaths = ['/', '/docs/', '/garden/', '/scan/'];
/** An invite is `/g#` and its twelve letters: the garden's own page, at an address that can be read aloud. */
export const renderPaths = [...publicPaths, '/g/', '/404'];
export const basePath = import.meta.env.BASE_URL;

export function pageHref(path = '') {
  return basePath + path.replace(/^\/+/, '');
}

export function asset(name: string) {
  return pageHref('assets/' + name);
}

export function normalizePath(pathname: string) {
  const prefix = basePath.replace(/\/$/, '');
  const relative = prefix && (pathname === prefix || pathname.startsWith(prefix + '/'))
    ? pathname.slice(prefix.length) : pathname;
  return relative.replace(/\/index\.html$/, '/').replace(/\/+$/, '') || '/';
}

export type PageMetadata = { path: string; title: string; description: string; canonical: string; robots: string };

export function getPageMetadata(path: string): PageMetadata {
  const normalized = normalizePath(path);
  const pages: Record<string, { title: string; description: string; canonicalPath: string; indexable: boolean }> = {
    '/': { title: 'Budlum · Consensus of consensuses', description: site.description, canonicalPath: '/', indexable: true },
    '/docs': {
      title: 'Documentation · Budlum',
      description: 'What Budlum is made of, subject by subject: consensus, validators, networks, contracts and proofs.',
      canonicalPath: '/docs/', indexable: true,
    },
    '/garden': { title: 'Garden · Budlum', description: 'A garden for you and your friends, kept on your own devices. This page keeps nothing.', canonicalPath: '/garden/', indexable: true },
    '/scan': { title: 'Scan · Budlum', description: 'The testnet of Budlum, block by block, read from the node on your own device.', canonicalPath: '/scan/', indexable: true },
    '/g': { title: 'Garden · Budlum', description: 'You are invited.', canonicalPath: '/g/', indexable: false },
    '/404': { title: 'Page not found · Budlum', description: 'Find your way back to Budlum.', canonicalPath: '/404', indexable: false },
  };
  const route = Object.hasOwn(pages, normalized) ? normalized : '/404';
  const page = pages[route];
  return { path: route, title: page.title, description: page.description,
    canonical: site.url + page.canonicalPath, robots: page.indexable ? 'index, follow' : 'noindex, nofollow' };
}

export function applyPageMetadata(path: string) {
  const metadata = getPageMetadata(path);
  document.title = metadata.title;
  const values = [
    ['name', 'description', metadata.description], ['name', 'robots', metadata.robots],
    ['property', 'og:title', metadata.title], ['property', 'og:description', metadata.description],
    ['property', 'og:url', metadata.canonical], ['property', 'og:image', site.url + site.socialImage],
    ['name', 'twitter:title', metadata.title], ['name', 'twitter:description', metadata.description],
    ['name', 'twitter:image', site.url + site.socialImage],
  ];
  for (const [attribute, key, content] of values) {
    let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attribute, key);
      document.head.append(element);
    }
    element.content = content;
  }
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.append(canonical); }
  canonical.href = metadata.canonical;
}
