/* Registro do service worker do CineRadar (arquivo externo, sem script
   inline, para respeitar a CSP). Atualizações entram sozinhas: quando um
   service worker novo assume, a página recarrega uma única vez. */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}
