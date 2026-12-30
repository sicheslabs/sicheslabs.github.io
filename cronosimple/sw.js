// Service worker: guarda la app en caché para que funcione sin conexión.
// Al publicar una versión nueva, cambiá CACHE.
const CACHE = 'cronosimple-1.10.0-web1';
const LECTOR = 'cronosimple-lector-mpp'; // aparte, para que una versión nueva no borre el lector de .mpp ya bajado
const ARCHIVOS = ['./', './index.html', './manifest.webmanifest', './icons/web-192.png', './icons/web-512.png', './icons/web-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(conservarLector().then(() => caches.keys()).then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== LECTOR).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.endsWith('/motor-mpp.js')) { e.respondWith(lector(e.request)); return; }
  e.respondWith(
    fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
// La 1.8.1 guardaba todo en su propia caché: si ahí quedó el lector, se pasa a la suya
async function conservarLector() {
  const c = await caches.open(LECTOR);
  for (const n of await caches.keys()) if (n !== LECTOR) {
    const v = await caches.open(n);
    for (const k of await v.keys()) if (k.url.includes('/motor-mpp.js')) await c.put(k, await v.match(k));
  }
}
// Con conexión, el lector de la versión en uso; sin conexión, el último que se bajó
async function lector(pedido) {
  const c = await caches.open(LECTOR), igual = await c.match(pedido);
  if (igual) return igual;
  try {
    const r = await fetch(pedido);
    if (r.ok) { const copia = r.clone(); await Promise.all((await c.keys()).map(k => c.delete(k))); await c.put(pedido, copia); }
    return r;
  } catch (x) { return (await c.match(pedido, { ignoreSearch: true })) || Response.error(); }
}
