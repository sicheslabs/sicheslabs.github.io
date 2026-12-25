// Service worker: guarda la app en caché para que funcione sin conexión.
// Al publicar una versión nueva, cambiá CACHE.
const CACHE = 'cronosimple-1.6.1-web2';
const ARCHIVOS = ['./', './index.html', './manifest.webmanifest', './icons/web-192.png', './icons/web-512.png', './icons/web-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
