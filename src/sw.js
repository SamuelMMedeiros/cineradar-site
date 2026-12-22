/* CineRadar service worker.
   Estratégia pensada para nunca prender versão velha (lição do cache que
   quebrou a barra de navegação): HTML/CSS/JS e navegação são network-first
   com fallback para o cache só quando estiver offline. Ícones e imagens do
   próprio site usam cache-first. APIs e dados externos nunca são cacheados. */
const CACHE = "cineradar-shell-v2";
const SHELL = [
  "/",
  "/index.html",
  "/styles.css?v=8",
  "/app.js?v=8",
  "/config.js",
  "/theme-init.js?v=8",
  "/pwa.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/og.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Só o próprio site entra no cache; APIs (catálogo, Supabase, AniList etc.)
  // vão sempre para a rede, sem cache.
  if (url.origin !== self.location.origin) return;

  const isShellCode =
    req.mode === "navigate" ||
    /\.(?:html|css|js|webmanifest)$/.test(url.pathname) ||
    url.pathname === "/";

  if (isShellCode) {
    // Network-first: versão nova aparece na hora; cache só salva offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: req.mode === "navigate" })
            .then((hit) => hit || caches.match("/index.html"))
        )
    );
    return;
  }

  // Ícones/imagens do próprio site: cache-first com atualização em segundo plano.
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
