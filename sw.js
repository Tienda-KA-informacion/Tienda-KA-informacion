// Service Worker v5.0.0 - Primera Mano Información + Vales PM (APK Web 100% Offline)
const CACHE_VERSION = 'v5.5.0';
const CACHE_NAME = `pm-informacion-gestores-${CACHE_VERSION}`;
const PHOTO_CACHE = 'pm-fotos-offline-v5';

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './vales.html',
  './manifest.json',
  './styles.css',
  './app.js',
  './photo-pro.js',
  './direcciones-habana.js',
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
  'https://cdn.jsdelivr.net/npm/viewerjs@1.11.6/dist/viewer.min.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/file-saver@2.0.5/dist/FileSaver.min.js',
  'https://cdn.jsdelivr.net/npm/fuse.js@7.0.0/dist/fuse.min.js',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.all.min.js',
  'https://cdn.jsdelivr.net/npm/localforage@1.10.0/dist/localforage.min.js',
  'https://cdn.jsdelivr.net/npm/dexie@4.0.10/dist/dexie.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/browser-image-compression@2.0.2/dist/browser-image-compression.js',
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/decimal.js@10.4.3/decimal.min.js',
  'https://cdn.jsdelivr.net/npm/dayjs@1.11.13/dayjs.min.js',
  'https://cdn.jsdelivr.net/npm/lucide@0.460.0/dist/umd/lucide.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(ASSETS_TO_CACHE);
      // Pre-cachear bibliotecas CDN sin fallar la instalación si alguna tarda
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
          if (key !== CACHE_NAME && key !== PHOTO_CACHE) {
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

  // Cache-First para fotos del catálogo (máxima velocidad y 100% offline)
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

  // Network-First para documentos y products.json con respaldo offline
  if (
    event.request.mode === 'navigate' ||
    event.request.destination === 'document' ||
    requestUrl.pathname.endsWith('products.json')
  ) {
    event.respondWith(
      fetch(event.request)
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

  // Stale-While-Revalidate para scripts, CSS y bibliotecas CDN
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
