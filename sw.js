const CACHE_NAME = 'ambuflow-v6-clean';

// Installation : active immédiatement le nouveau Service Worker
self.addEventListener('install', () => {
  self.skipWaiting();
});

// Activation : purge les anciens caches et prend le contrôle des onglets
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((cacheName) => cacheName !== CACHE_NAME)
            .map((cacheName) => caches.delete(cacheName))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Interception des requêtes : bypass complet pour le dev, l'API, le manifeste,
// les origines externes (ex. SSO Vercel) et Firebase
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  const isBypassed =
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/sw.js' ||
    url.pathname.includes('/node_modules/') ||
    /\.(ts|tsx|jsx)$/.test(url.pathname) ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.searchParams.has('v') ||
    url.searchParams.has('t') ||
    url.hostname.endsWith('googleapis.com') ||
    url.hostname.endsWith('firebaseapp.com') ||
    url.hostname.endsWith('web.app');

  if (isBypassed) {
    return;
  }

  // Network First avec mise en cache des assets statiques valides et fallback sûr
  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(request);

        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === 'basic'
        ) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, networkResponse.clone());
        }

        return networkResponse;
      } catch {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }

        return new Response('Hors ligne', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    })()
  );
});
