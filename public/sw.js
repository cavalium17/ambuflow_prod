const CACHE_NAME = 'ambuflow-v5-clean';

// Installation : active immédiatement le nouveau service worker
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

// Activation : purge tous les anciens caches corrompus et prend le contrôle
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          console.log('[SW] Purging cache:', cacheName);
          return caches.delete(cacheName);
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Stratégie de requête : ne jamais intercepter ni polluer les modules de dev Vite
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Laisser passer directement toutes les requêtes de dev, modules, API et Firebase
  if (
    request.method !== 'GET' ||
    url.pathname.startsWith('/@') ||
    url.pathname.includes('/node_modules/') ||
    url.pathname.endsWith('.ts') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.jsx') ||
    url.pathname === '/index.html' ||
    url.pathname === '/' ||
    url.search.includes('v=') ||
    url.search.includes('t=') ||
    request.url.includes('firestore.googleapis.com') ||
    request.url.includes('firebaselogging.googleapis.com') ||
    request.url.includes('identitytoolkit.googleapis.com') ||
    request.url.includes('securetoken.googleapis.com')
  ) {
    return;
  }

  // Network First avec fallback
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});

