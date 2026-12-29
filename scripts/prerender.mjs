import { mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { files, getPageMetadata, normalizePath, pageOf, PICTURES, publicPaths, render, renderPaths, site, SIZES } from '../.build/ssr/entry-server.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const template = await readFile(resolve(dist, 'index.html'), 'utf8');
const bodyMarker = '<div id="root"></div>';
const headMarker = '<!--site-metadata-->'; const firstScript = /<script src="([^"]*)assets\/look\.js"><\/script>/;
if (!template.includes(bodyMarker) || !template.includes(headMarker) || !firstScript.test(template) || !/<meta charset="UTF-8" \/>/i.test(template)) throw new Error('Missing HTML template markers.');
/**
 * What a page is made of, by the list the build has written: it has its own
 * script and styles beside those that every page has. A browser that reads a
 * policy in the page does not look past a script it waits for, so what the
 * first picture needs is named before the first script, and the rest after it.
 */
const list = JSON.parse(await readFile(resolve(dist, '.vite/manifest.json'), 'utf8')); await rm(resolve(dist, '.vite'), { recursive: true });
const base = firstScript.exec(template)[1];
const found = (keys, of, seen = new Set()) => [...new Set(keys.flatMap((key) => { if (seen.has(key)) return []; seen.add(key); return [...found(list[key].imports ?? [], of, seen), ...of(list[key])]; }))];
const letters = [`${base}fonts/Budlum-Regular.woff2`, ...(list['index.html'].assets ?? []).filter((file) => /-latin-400-normal-[\w-]+\.woff2$/.test(file)).map((file) => base + file)]; if (letters.length !== 2) throw new Error('The letters of the site are not in the list of the build.');
function belongs(path) {
  const name = pageOf(normalizePath(path)); const page = Object.keys(list).find((key) => list[key].isDynamicEntry && list[key].name === name); if (!page) throw new Error(`${name} is not in the list of the build.`);
  const both = ['index.html', page]; const styles = found(both, (one) => one.css ?? []); const every = found(['index.html'], (one) => one.css ?? []);
  return {
    before: [
      `<link rel="preload" as="script" href="${base}assets/look.js" />`,
      ...styles.map((file) => `<link rel="preload" as="style" crossorigin href="${base}${file}" />`),
      ...letters.map((file) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${file}" />`),
      // The first script makes one of these count: the picture for the ground that is there.
      ...(name === 'Home' ? Object.entries(PICTURES) : []).map(([picture, on]) => `<link data-on="${on}" as="image" type="image/avif" imagesrcset="${files(picture, 'avif')}" imagesizes="${SIZES}" fetchpriority="high" />`),
    ],
    after: found(both, (one) => [one.file]).map((file) => `<link rel="modulepreload" crossorigin href="${base}${file}" />`),
    // The styles of a page come after those of all of them.
    last: styles.filter((file) => !every.includes(file)).map((file) => `<link rel="stylesheet" crossorigin href="${base}${file}" />`),
  };
}
/**
 * The content security policy of every page. Scripts come only from the site;
 * a page connects only to the site and to the Garden app's listener on this
 * device's loopback address; nothing may post forms to or rebase it. Who may
 * frame it cannot be said here: a browser hears that from a server alone, and
 * complains of it in a page.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob: http://127.0.0.1:47613",
  "font-src 'self'", "connect-src 'self' http://127.0.0.1:47613 ws://127.0.0.1:47613", "worker-src 'none'", "manifest-src 'self'", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'",
].join('; ');
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

for (const path of renderPaths) {
  const metadata = getPageMetadata(path); const { before, after, last } = belongs(path); const lines = (tags) => tags.join('\n    ');
  const schema = { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: site.url + '/', description: site.description, inLanguage: site.language };
  const tags = [
    `<meta name="description" content="${escape(metadata.description)}" />`,
    `<meta name="robots" content="${escape(metadata.robots)}" />`,
    `<link rel="canonical" href="${escape(metadata.canonical)}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escape(site.name)}" />`,
    `<meta property="og:title" content="${escape(metadata.title)}" />`,
    `<meta property="og:description" content="${escape(metadata.description)}" />`,
    `<meta property="og:url" content="${escape(metadata.canonical)}" />`,
    `<meta property="og:image" content="${escape(site.url + site.socialImage)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Budlum. Consensus of consensuses." />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escape(metadata.title)}" />`,
    `<meta name="twitter:description" content="${escape(metadata.description)}" />`,
    `<meta name="twitter:image" content="${escape(site.url + site.socialImage)}" />`,
    `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`,
  ].join('\n    ');
  // The policy comes first in the head, so it covers every script and style after it.
  const html = template.replace(/<meta charset="UTF-8" \/>/i, (charset) => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${escape(CONTENT_SECURITY_POLICY)}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(metadata.title)}</title>`)
    .replace(headMarker, () => tags).replace(firstScript, (first) => lines([...before, first, ...after])).replace('  </head>', () => `${last.length ? `    ${lines(last)}\n` : ''}  </head>`).replace(bodyMarker, () => `<div id="root">${render(path)}</div>`);
  const destination = path === '/' ? resolve(dist, 'index.html') : path === '/404' ? resolve(dist, '404.html') : resolve(dist, path.slice(1), 'index.html');
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, html);
  console.log(`Built ${path}`);
}
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + publicPaths.map((path) => `  <url><loc>${escape(site.url + path)}</loc></url>`).join('\n') + '\n</urlset>\n';
await writeFile(resolve(dist, 'sitemap.xml'), sitemap);
await writeFile(resolve(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
await writeFile(resolve(dist, '.nojekyll'), '');
await copyFile(resolve(root, 'CNAME'), resolve(dist, 'CNAME'));
