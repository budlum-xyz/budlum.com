import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The world at /soon/ is a page of its own: it is built after the site, next to it, and shares nothing with it. */
export default defineConfig(() => {
  const path = (process.env.PAGES_BASE_PATH || '').replace(/^\/+|\/+$/g, '');
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: `${path ? `/${path}` : ''}/soon/`,
    publicDir: false as const,
    server: { host: '0.0.0.0', port: 5174, strictPort: true, fs: { allow: [process.cwd()] } },
    build: { outDir: fileURLToPath(new URL('../../dist/soon/', import.meta.url)), emptyOutDir: true, assetsInlineLimit: 0, sourcemap: false },
  };
});
