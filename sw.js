// Service Worker v6.1.0 - Actualización Inteligente (3 Capas: Código, Fotos Permanentes, Datos Protegidos)
const CACHE_VERSION = 'v8.3.0';
const CACHE_NAME = `pm-app-shell-${CACHE_VERSION}`;
const PHOTO_CACHE = 'pm-fotos-offline-permanent';
const LEGACY_PHOTO_CACHE = 'pm-fotos-offline-v5';

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './vales.html',
  './manifest.json',
  './styles.css?v=6.0.0',
  './app.js?v=6.0.0',
  './photo-pro.js?v=6.0.0',
  './direcciones-habana.js?v=6.0.0',
  './products.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon.png'
];

const CDN_LIBS_TO_CACHE = [
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://cdn.jsdelivr.net/npm/modern-normalize@3.0.1/modern-normalize.min.css',
  'https://cdn.jsdelivr.net/npm/hammerjs@2.0.8/hammer.min.js',
  'https://cdn.jsdelivr.net/npm/viewerjs@1.11.6/dist/viewer.min.css',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js',
  'https://cdn.jsdelivr.net/npm/@turf/turf@7.1.0/turf.min.js',
  'https://cdn.jsdelivr.net/npm/minisearch@7.1.1/dist/umd/index.min.js',
  'https://cdn.jsdelivr.net/npm/open-location-code@1.0.4/js/src/openlocationcode.min.js',
  'https://cdn.jsdelivr.net/npm/geolib@3.3.4/lib/index.min.js',
  'https://cdn.jsdelivr.net/npm/@orama/orama@3.1.2/+esm',
  'https://cdn.jsdelivr.net/npm/viewerjs@1.11.6/dist/viewer.min.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/file-saver@2.0.5/dist/FileSaver.min.js',
  'https://cdn.jsdelivr.net/npm/fuse.js@7.0.0/dist/fuse.min.js',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.all.min.js',
  'https://cdn.jsdelivr.net/npm/localforage@1.10.0/dist/localforage.min.js',
  'https://cdn.jsdelivr.net/npm/dexie@4.0.10/dist/dexie.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/browser-image-compression@2.0.2/dist/browser-image-compression.js',
  'https://cdn.jsdelivr.net/npm/compressorjs@1.2.1/dist/compressor.min.js',
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/decimal.js@10.4.3/decimal.min.js',
  'https://cdn.jsdelivr.net/npm/dayjs@1.11.13/dayjs.min.js',
  'https://cdn.jsdelivr.net/npm/lucide@0.460.0/dist/umd/lucide.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(ASSETS_TO_CACHE);
      await Promise.allSettled(
        CDN_LIBS_TO_CACHE.map((url) =>
          fetch(url, { mode: 'cors' }).then((res) => {
            if (res && res.ok) return cache.put(url, res);
          })
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          // NUNCA borrar las cachés de fotos del gestor; solo limpiar cachés viejas de código (app shell)
          if (key !== CACHE_NAME && key !== PHOTO_CACHE && key !== LEGACY_PHOTO_CACHE) {
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  const isSameOrigin = requestUrl.origin === self.location.origin;

  // 1. Cache-First para fotos del catálogo (instantáneas y 100% offline)
  if (/\.(webp|png|jpg|jpeg|gif)$/i.test(requestUrl.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((netRes) => {
          if (netRes && netRes.status === 200) {
            const clone = netRes.clone();
            caches.open(PHOTO_CACHE).then((c) => c.put(event.request, clone));
          }
          return netRes;
        });
      })
    );
    return;
  }

  // 2. NETWORK-FIRST (cache: 'no-store') para TODO el código local (HTML, CSS, JS, JSON)
  //    Garantiza que SIEMPRE se vean los últimos cambios cuando hay internet, y usa caché si no hay red.
  if (
    isSameOrigin &&
    (event.request.mode === 'navigate' ||
      /\.(html|css|js|json)$/i.test(requestUrl.pathname) ||
      requestUrl.pathname.endsWith('/'))
  ) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request).then((cachedResponse) => cachedResponse || caches.match('./index.html'))
        )
    );
    return;
  }

  // 3. Cache-First con actualización en fondo para bibliotecas CDN externas
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {});

      return cachedResponse || fetchPromise;
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.action === 'skipWaiting') {
    self.skipWaiting();
  }
});

// Sincronización suave en segundo plano (Periodic Background Sync)
// Actualiza products.json sin sobrecargar batería ni datos móviles
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'pm-gentle-sync') {
    event.waitUntil(
      fetch('./products.json', { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            return caches.open(CACHE_NAME).then((c) => c.put('./products.json', res));
          }
        })
        .catch(() => {})
    );
  }
});
