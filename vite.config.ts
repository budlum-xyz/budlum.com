import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { SUBJECTS } from './src/lib/docs.ts';
import { spoken } from './src/lib/docs-words.ts';

function staticPreview(): Plugin {
  return {
    name: 'static-site-preview',
    configurePreviewServer(server) {
      server.middlewares.use((_request, response, next) => {
        response.setHeader('X-Robots-Tag', 'noindex, nofollow');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        next();
      });
      return () => {
        const directory = resolve(server.config.root, server.config.build.outDir);
        server.middlewares.use((request, response, next) => {
          if (request.method !== 'GET' && request.method !== 'HEAD') return next();
          try {
            const pathname = decodeURIComponent(new URL(request.url || '/', 'http://preview.local').pathname);
            const candidate = resolve(directory, '.' + pathname);
            if ((candidate === directory || candidate.startsWith(directory + sep)) && existsSync(candidate)) return next();
          } catch { /* Use the normal not-found document. */ }
          const notFound = resolve(directory, '404.html');
          if (!existsSync(notFound)) return next();
          const body = readFileSync(notFound);
          response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length });
          response.end(request.method === 'HEAD' ? undefined : body);
        });
      };
    },
  };
}

/** What the documents of the map speak of, by their files: read when the site is built, and a file of its own that the page asks for. */
function docsWords(): Plugin {
  const name = 'virtual:docs-words';
  return {
    name: 'docs-words',
    resolveId: (id) => (id === name ? `\0${name}` : undefined),
    load(id) {
      if (id !== `\0${name}`) return undefined;
      const files = new Set(SUBJECTS.flatMap(({ file, docs = [] }) => [file, ...docs.map((one) => (one.at ? undefined : one.file))]).filter((file) => file !== undefined));
      return `export default ${JSON.stringify(Object.fromEntries([...files].map((file) => [file, spoken(readFileSync(file.startsWith('/') ? resolve(`protocol${file}`) : resolve('protocol/docs', file), 'utf8'))])))}`;
    },
  };
}

/** What stands on every page: one script beside that of the page, and not a small one for each of them. */
const EVERY = ['components/Header.tsx', 'own/Ground.tsx', 'own/Pointers.tsx', 'own/Sign.tsx', 'own/land.ts', 'own/place.ts'].map((name) => `src/${name}`);

export default defineConfig(({ isPreview, isSsrBuild }) => {
  const path = (process.env.PAGES_BASE_PATH || '').replace(/^\/+|\/+$/g, '');
  return {
    base: path ? `/${path}/` : '/',
    appType: isPreview ? 'mpa' : 'spa',
    plugins: [react(), docsWords(), staticPreview()],
    server: {
      host: '0.0.0.0', port: 5173, strictPort: true,
      allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
      fs: { strict: true, allow: [process.cwd()], deny: ['**/.git/**', '**/.env*', '**/*.{crt,pem,key}'] },
    },
    preview: {
      host: '0.0.0.0', port: 8787, strictPort: true,
      allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
    },
    // The list of what belongs to which page is read by scripts/prerender.mjs, and not published.
    build: { sourcemap: false, manifest: true, rollupOptions: isSsrBuild ? {} : { output: { manualChunks: { every: EVERY } } } },
  };
});
