import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The desktop app's window: the page's own drawings (src/own, src/look) in a bundle of their own. */
const here = fileURLToPath(new URL('./', import.meta.url));
export default defineConfig({
  root: here, base: './', publicDir: false, plugins: [react()],
  server: { port: 5174, strictPort: true, fs: { allow: [fileURLToPath(new URL('../../../', import.meta.url))] } },
  preview: { port: 8788, strictPort: true },
  // Nothing is written into the page itself: its policy lets only files of its own run.
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
