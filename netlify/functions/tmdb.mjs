// Netlify Function opcional: busca no TMDb sem expor a chave no navegador.
//
// Ativação (depois, pelo dono): no painel do Netlify, em
// Site configuration -> Environment variables, criar TMDB_API_KEY com a
// chave v3 (ou o token de leitura v4) da conta TMDb e fazer um novo deploy.
// Sem a variável, esta função responde 501 {configured:false} e o app cai
// automaticamente para as fontes gratuitas (Wikipedia/Wikidata/AniList/
// Jikan/TVMaze). Nenhuma chave fica no código nem no repositório.
//
// Garantias: language=pt-BR, include_adult=false, resultado adulto
// descartado, e validação de similaridade de título (>= 0,85) + ano (±1)
// também no servidor — o cliente revalida tudo de novo.

const SIM_THRESHOLD = 0.85;
const ARTICLES = new Set(["the", "a", "an", "o", "os", "as", "um", "uma", "uns", "umas"]);

function normalizeTitle(s) {
  let t = String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\([^)]*\)/g, " ").replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  const parts = t.split(" ");
  if (parts.length > 1 && ARTICLES.has(parts[0])) t = parts.slice(1).join(" ");
  return t;
}
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
function similarityTitles(a, b) {
  const x = normalizeTitle(a), y = normalizeTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const tx = new Set(x.split(" ")), ty = new Set(y.split(" "));
  let inter = 0;
  for (const t of tx) if (ty.has(t)) inter++;
  const jaccard = inter / (tx.size + ty.size - inter || 1);
  const lev = 1 - levenshtein(x, y) / Math.max(x.length, y.length);
  if (tx.size === 1 && ty.size === 1) return lev;
  return Math.max(jaccard, Math.min(lev, jaccard + 0.25));
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

export default async (req) => {
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

  const key = process.env.TMDB_API_KEY;
  if (!key) return json({ configured: false, error: "tmdb_not_configured", results: [] }, 501);

  const url = new URL(req.url);
  const titulo = String(url.searchParams.get("titulo") || "").trim().slice(0, 180);
  const tipo = ["filme", "serie", "anime", "outro"].includes(url.searchParams.get("tipo"))
    ? url.searchParams.get("tipo") : "outro";
  const ano = Number(url.searchParams.get("ano")) || null;
  if (!titulo) return json({ configured: true, error: "titulo_obrigatorio", results: [] }, 400);

  const endpoint = tipo === "filme" ? "search/movie"
    : tipo === "serie" ? "search/tv"
    : "search/multi"; // anime/outro: multi, filtrando movie/tv abaixo
  const params = new URLSearchParams({
    query: titulo, language: "pt-BR", include_adult: "false", page: "1",
  });
  if (ano && tipo === "filme") params.set("primary_release_year", String(ano));
  if (ano && tipo === "serie") params.set("first_air_date_year", String(ano));

  // Token v4 (JWT) vai no header; chave v3 vai como api_key — só no servidor.
  const headers = { Accept: "application/json" };
  if (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) headers.Authorization = `Bearer ${key}`;
  else params.set("api_key", key);

  let data;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(`https://api.themoviedb.org/3/${endpoint}?${params}`, {
        headers, signal: ctl.signal,
      });
      if (r.status === 429) return json({ configured: true, error: "tmdb_rate_limited", results: [] }, 429,
          { "Retry-After": r.headers.get("Retry-After") || "60" });
        if (!r.ok) return json({ configured: true, error: "tmdb_upstream", status: r.status, results: [] }, 502);
      data = await r.json();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return json({ configured: true, error: "tmdb_unreachable", results: [] }, 502);
  }

  const results = (data.results || [])
    .filter((m) => m && m.adult !== true)
    .map((m) => {
      const mediaType = m.media_type || (tipo === "filme" ? "movie" : "tv");
      const candTipo = mediaType === "movie" ? "filme" : mediaType === "tv" ? "serie" : "outro";
      const date = m.release_date || m.first_air_date || "";
      return {
        titulo: m.title || m.name || "",
        altTitulos: [m.original_title, m.original_name].filter(Boolean),
        // Para anime, o TMDb classifica como tv/movie; devolvemos o tipo
        // pedido para a validação de tipo do cliente não rejeitar à toa,
        // mas só quando o gênero é Animação (16) ou o tipo é "outro".
        tipo: tipo === "anime" && (m.genre_ids || []).includes(16) ? "anime" : candTipo,
        ano: date ? Number(date.slice(0, 4)) || null : null,
        generos: [],
        sinopse: m.overview || null,
        poster: typeof m.poster_path === "string" && /^\/[\w./-]+$/.test(m.poster_path)
          ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
        evidenciaTipo: true,
        fonte: "TMDb (pt-BR)",
        _genreIds: m.genre_ids || [],
      };
    })
    .filter((c) => {
      if (!c.titulo) return false;
      if (tipo !== "outro" && c.tipo !== tipo) return false;
      if (ano && c.ano && Math.abs(ano - c.ano) > 1) return false;
      const score = Math.max(similarityTitles(titulo, c.titulo),
        ...c.altTitulos.map((t) => similarityTitles(titulo, t)));
      return score >= SIM_THRESHOLD;
    })
    .map(({ _genreIds, ...c }) => c);

  return json({ configured: true, results }, 200, {
    "Cache-Control": results.length ? "public, s-maxage=86400, stale-while-revalidate=604800" : "public, s-maxage=3600, stale-while-revalidate=86400",
  });
};
