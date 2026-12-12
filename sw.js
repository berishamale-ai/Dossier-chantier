// Service worker : met l'application en cache pour l'utiliser hors connexion.
// Changer VERSION à chaque mise à jour des fichiers pour que les appareils la reçoivent.
const VERSION = 'chantier-v1.2.2';
const FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './config.js',
  './lib/msal-browser.min.js',
  './manifest.webmanifest',
  './lib/jspdf.umd.min.js',
  './lib/pdfjs/pdf.min.js',
  './lib/pdfjs/pdf.worker.min.js',
  './fonts/mulish-latin-400-normal.woff2',
  './fonts/mulish-latin-600-normal.woff2',
  './fonts/mulish-latin-700-normal.woff2',
  './fonts/roboto-slab-latin-600-normal.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
