import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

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

export default defineConfig(({ isPreview }) => {
  const path = (process.env.PAGES_BASE_PATH || '').replace(/^\/+|\/+$/g, '');
  return {
    base: path ? `/${path}/` : '/',
    appType: isPreview ? 'mpa' : 'spa',
    plugins: [react(), staticPreview()],
    server: {
      host: '0.0.0.0', port: 5173, strictPort: true,
      allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
      fs: { strict: true, allow: [process.cwd()], deny: ['**/.git/**', '**/.env*', '**/*.{crt,pem,key}'] },
    },
    preview: {
      host: '0.0.0.0', port: 8787, strictPort: true,
      allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
    },
    build: { sourcemap: false },
  };
});
