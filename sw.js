// daily habits — service worker
// Strategy:
//   - Network-first for HTML (always try to get latest app shell; fall back to cache offline)
//   - Cache-first for static assets (icons, manifest, fonts)
//   - Never intercept Firebase / Google API requests
// Bump CACHE_VERSION on each deploy to invalidate previously-cached assets.

const CACHE_VERSION = 'v3';
const CACHE = `daily-habits-${CACHE_VERSION}`;
const ASSETS = [
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

const isHTML = (req) =>
  req.mode === 'navigate' ||
  (req.headers.get('accept') || '').includes('text/html');

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      // Tolerate individual asset misses on install.
      Promise.all(ASSETS.map((u) => c.add(u).catch(() => null)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never intercept Firebase / Google API / font requests.
  if (
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('gstatic.com') ||
    url.hostname.includes('firebasedatabase.app') ||
    url.hostname.includes('cloudflare') ||
    url.hostname.includes('unpkg.com')
  ) {
    return;
  }

  // Cross-origin: network, fall back to cache (best-effort).
  if (url.origin !== self.location.origin) {
    e.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // HTML: network-first. Always try the network; fall back to cached shell offline.
  if (isHTML(req)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Stash a fresh copy for offline use.
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // Static assets: cache-first.
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});

// Allow the app to ask the new SW to take over immediately.
self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});
