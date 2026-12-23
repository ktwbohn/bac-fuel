// Network first, saved copy when there is no signal (including the last prices seen).
importScripts('version.js');
const VERSION = 'bacfuel-' + self.APP_VERSION;
const SHELL = ['./', 'index.html', 'version.js', 'app.css', 'app.js', 'config.json', 'prices.json', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Only this app's old caches: BAC Weather shares the same github.io address.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('bacfuel-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(8000) }).then(res => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(VERSION).then(c => c.put(e.request, copy))); }
      return res;
    }).catch(async err => {
      const hit = await (await caches.open(VERSION)).match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    })
  );
});
