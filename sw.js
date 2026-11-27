const cacheName = 'grevingeat-v5';
const shell = ['./','./index.html','./style.css','./app.js','./cloud.js','./supabase-config.js','./manifest.webmanifest','./icon.svg','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('grevingeat-') && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !shell.some(path => new URL(path, self.registration.scope).pathname === url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(event.request);
      if (response.ok) {
        const path = shell.find(path => new URL(path, self.registration.scope).pathname === url.pathname);
        await cache.put(new URL(path, self.registration.scope), response.clone());
      }
      return response;
    } catch {
      return await cache.match(event.request, {ignoreSearch: true}) || Response.error();
    }
  })());
});
