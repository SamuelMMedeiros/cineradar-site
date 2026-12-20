/* Define o tema antes da pintura (sem flash), compativel com a CSP (script externo 'self'). */
(function () {
  try {
    var saved = localStorage.getItem("cineradar_theme");
    var theme = saved === "claro" || saved === "escuro"
      ? saved
      : (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "escuro");
    document.documentElement.dataset.theme = theme;
  } catch (e) { document.documentElement.dataset.theme = "escuro"; }
})();
