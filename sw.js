// Service Worker: permite abrir y usar la app sin conexión a internet.
// Cambia la versión cuando actualices index.html para forzar la descarga de la nueva copia.
var CACHE = "opu-v9";
var ARCHIVOS = ["/", "/index.html", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(ARCHIVOS); })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  var url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // La sincronización entre dispositivos siempre va directo al servidor, nunca a la copia guardada.
  if (url.pathname.indexOf("/api/") === 0) return;

  // Páginas: intenta la red (para recibir actualizaciones) y, si no hay internet, usa la copia guardada.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(function (res) {
        var copia = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put("/index.html", copia); });
        return res;
      }).catch(function () {
        return caches.match("/index.html").then(function (r) { return r || caches.match("/"); });
      })
    );
    return;
  }

  // Resto de archivos: primero la copia guardada, luego la red.
  event.respondWith(
    caches.match(req).then(function (r) {
      return r || fetch(req).then(function (res) {
        var copia = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copia); });
        return res;
      });
    })
  );
});
