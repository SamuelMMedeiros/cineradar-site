/* Define modo (claro/escuro) e cor do tema antes da pintura (sem flash),
   compativel com a CSP (script externo 'self').
   Chaves localStorage:
     cineradar_theme       -> "claro" | "escuro"   (legado, mantido)
     cineradar_color_theme -> "coral" | "indigo" | "ambar" | "teal" (padrao: coral)
   Atributos no <html>: data-theme="claro|escuro", data-color-theme="coral|indigo|ambar|teal". */
(function () {
  var COLORS = { coral: 1, indigo: 1, ambar: 1, teal: 1 };
  /* Cor da barra do navegador por combinacao (fundo/surface de cada paleta). */
  var THEME_COLOR = {
    coral:  { escuro: "#201013", claro: "#FFF8F6" },
    indigo: { escuro: "#12101F", claro: "#F6F5FF" },
    ambar:  { escuro: "#1E1508", claro: "#FFFBF2" },
    teal:   { escuro: "#0B1A1C", claro: "#F2FAF9" }
  };
  var theme = "escuro";
  var color = "coral";
  try {
    var saved = localStorage.getItem("cineradar_theme");
    theme = saved === "claro" || saved === "escuro"
      ? saved
      : (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "escuro");
    var savedColor = localStorage.getItem("cineradar_color_theme");
    if (savedColor && COLORS[savedColor]) color = savedColor;
  } catch (e) { /* localStorage indisponivel: mantem escuro + coral */ }
  var root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.colorTheme = color;
  try {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLOR[color][theme]);
  } catch (e) { /* meta ausente (paginas legais): sem problema */ }
})();
