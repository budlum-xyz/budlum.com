import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, getPageMetadata, publicPaths, renderPaths, site } from '../.build/ssr/entry-server.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const template = await readFile(resolve(dist, 'index.html'), 'utf8');
const bodyMarker = '<div id="root"></div>';
const headMarker = '<!--site-metadata-->';
if (!template.includes(bodyMarker) || !template.includes(headMarker) || !/<meta charset="UTF-8" \/>/i.test(template)) throw new Error('Missing HTML template markers.');
/**
 * The content security policy of every page. Scripts come only from the site,
 * and the one extra source, 'wasm-unsafe-eval', lets the site's own Garden
 * core (WebAssembly from the site) compile; JavaScript eval stays refused.
 * Garden may open WebRTC, a rendezvous socket and a Budlum RPC the members
 * name, and nothing may frame, post forms to or rebase the page.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob:",
  "font-src 'self' data:", "connect-src 'self' https: wss:", "worker-src 'self'", "manifest-src 'self'", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'",
].join('; ');
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

for (const path of renderPaths) {
  const metadata = getPageMetadata(path);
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
    .replace(headMarker, tags).replace(bodyMarker, `<div id="root">${render(path)}</div>`);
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
