const CACHE_SHELL = "contratos-shell-v2";
const CACHE_DATOS = "contratos-datos-v2";

const RECURSOS_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./js/decimal.js",
  "./js/contratos.js",
  "./js/informe.js",
  "./js/repositorio.js",
  "./js/app.js",
  "./js/visitas.js",
  "./fonts/inter.ttf",
  "./fonts/space_grotesk.ttf",
  "./icons/icon.svg",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./datos/indices-contratos.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_SHELL).then((cache) => cache.addAll(RECURSOS_SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_SHELL && k !== CACHE_DATOS)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Para indices-contratos.json (remoto o local): red primero y caché del último válido para uso offline.
  if (url.pathname.endsWith("/indices-contratos.json")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copia = res.clone();
            caches.open(CACHE_DATOS).then((c) => c.put(req, copia));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("./datos/indices-contratos.json"))),
    );
    return;
  }

  // Solo cacheamos recursos del mismo origen (shell estático).
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copia = res.clone();
            caches.open(CACHE_SHELL).then((c) => c.put(req, copia));
          }
          return res;
        })
        .catch(() => {
          if (req.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        });
    }),
  );
});
