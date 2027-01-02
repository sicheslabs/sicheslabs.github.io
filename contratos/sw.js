const CACHE_SHELL = "contratos-shell-v20";
const CACHE_ASSETS = "contratos-assets-v20";

const RECURSOS_PRECACHE = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./js/decimal.js",
  "./js/indices-propios.js",
  "./js/contratos.js",
  "./js/xlsx-lector.js",
  "./js/importar-cronograma.js",
  "./js/ayuda.js",
  "./js/calendario.js",
  "./js/informe.js",
  "./js/repositorio.js",
  "./js/app.js",
  "./js/visitas.js",
  "./datos/indices-contratos.json",
];

// «?v=» cambia con cada ícono nuevo: así lo reciben también los navegadores y las apps ya instaladas.
const ASSETS_ESTATICOS = [
  "./fonts/inter.ttf",
  "./fonts/space_grotesk.ttf",
  "./icons/icon.svg?v=2",
  "./icons/apple-touch-icon.png?v=2",
  "./icons/icon-192.png?v=2",
  "./icons/icon-512.png?v=2",
  "./icons/icon-maskable-512.png?v=2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_SHELL).then((c) => c.addAll(RECURSOS_PRECACHE.map((u) => new Request(u, { cache: "reload" })))),
      caches.open(CACHE_ASSETS).then((c) => c.addAll(ASSETS_ESTATICOS.map((u) => new Request(u, { cache: "reload" })))),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("contratos-") && k !== CACHE_SHELL && k !== CACHE_ASSETS)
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

  // No interceptamos orígenes externos (ej. sicheslabs.com desde localhost):
  // así RepositorioWeb recibe el estado HTTP real y usa su propio respaldo/caché.
  if (url.origin !== self.location.origin) return;

  // Fuentes e íconos: cache-first (no cambian con frecuencia).
  if (url.pathname.includes("/fonts/") || url.pathname.includes("/icons/")) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copia = res.clone();
            caches.open(CACHE_ASSETS).then((c) => c.put(req, copia));
          }
          return res;
        });
      }),
    );
    return;
  }

  // HTML, CSS, JS y respaldo local: network-first para ver cambios al instante al recargar,
  // con fallback automático a caché cuando no hay conexión. «no-cache» consulta siempre al servidor:
  // sin eso, el navegador reutiliza durante 10 minutos los archivos de la versión anterior.
  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res && res.ok) {
          const copia = res.clone();
          caches.open(CACHE_SHELL).then((c) => c.put(req, copia));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        }),
      ),
  );
});
