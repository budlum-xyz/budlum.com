import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = {
    '/api': { target: env.API_TARGET || 'http://127.0.0.1:8787', changeOrigin: true },
  };
  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      fs: {
        strict: true,
        allow: [process.cwd()],
        deny: ['**/.runtime/**', '**/.git/**', '**/.env', '**/.env.*', '**/*.{crt,pem,key}'],
      },
      allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
      proxy,
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      strictPort: true,
      allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
      proxy,
    },
    build: { sourcemap: false },
  };
});
