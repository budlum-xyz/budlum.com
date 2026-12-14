/*
 * The Garden service worker: Garden opens without a network once it was
 * opened once. It keeps the Garden page and the site's built files, and
 * nothing of any Garden: chains, symbols and keys live in IndexedDB, sealed.
 */
const CACHE = 'garden-shell-v1';
const scope = new URL(self.registration.scope);
const page = scope.pathname;
const assets = new URL('../assets/', scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(page)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith('garden-shell-') && name !== CACHE).map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  if (request.mode === 'navigate' && url.pathname.startsWith(page)) {
    // The page: the network first, so an update is never missed; the copy when offline.
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) { const copy = response.clone(); void caches.open(CACHE).then((cache) => cache.put(page, copy)); }
      return response;
    }).catch(() => caches.match(page).then((cached) => cached || Response.error())));
    return;
  }
  if (url.pathname.startsWith(assets)) {
    // Built files carry their hash in their name, so a kept copy is always right.
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok && response.type === 'basic') { const copy = response.clone(); void caches.open(CACHE).then((cache) => cache.put(request, copy)); }
      return response;
    })));
  }
});
