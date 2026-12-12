const CACHE_NAME = 'mapit-v3';
const ASSETS = [
  '/map_it/',
  '/map_it/index.html',
  '/map_it/manifest.json',
  '/map_it/icon-192.png',
  '/map_it/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((res) => res || fetch(e.request))
  );
});
