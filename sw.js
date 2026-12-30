const cacheName = 'grevingeat-ux4-20261230';
const shell = ['./greving-ui.js','./greving-ui.css','./figtree.woff2','./','./index.html','./style.css','./app.js','./cloud.js','./collection.js','./updates.js','./shopping.js','./scheme.js','./supabase-config.js','./manifest.webmanifest','./icon.svg?v=opaque-20261129','./icon-180.png?v=opaque-20261129','./icon-192.png?v=opaque-20261129','./icon-512.png?v=opaque-20261129'];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell.map(path => new Request(new URL(path, self.registration.scope), {cache: 'reload'}))))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('grevingeat-') && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !shell.some(path => new URL(path, self.registration.scope).pathname === url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    // Each worker serves its own complete release until the user accepts an update.
    return await cache.match(event.request, {ignoreSearch: true}) || fetch(event.request);
  })());
});
