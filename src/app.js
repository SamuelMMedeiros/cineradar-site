import { SUPABASE_URL, SUPABASE_ANON_KEY, CATALOG_URL } from "./config.js";

const KEY_OV = "cineradar_ov_v3";
/* Cache de metadados v3 "safe": só guarda resultado que passou na validação
   estrita abaixo. A chave antiga (v2) é apagada na carga — ela pode conter
   capa/sinopse erradas ou adultas aceitas pelo fallback antigo (res[0]). */
const KEY_META = "cineradar_meta_v3_safe";
const LEGACY_META_KEYS = ["cineradar_meta_v2_ptbr","cineradar_meta_v2","cineradar_meta_v1"];
/* Paginação (21/12): menos itens por tela no celular/tablet */
const pageSize = () => window.innerWidth <= 560 ? 12 : window.innerWidth <= 1024 ? 24 : 36;
const PAGE = 36;
const STATUS = { quero_assistir:"Quero assistir", assistindo:"Assistindo", ja_assisti:"Já assisti", abandonado:"Abandonado" };
const $ = id => document.getElementById(id);
const load = (k,d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const cleanText = (v,max=2000) => String(v??"").replace(/[\u0000-\u001F\u007F]/g," ").trim().slice(0,max);
/* Capa vinda do catálogo/progresso do próprio usuário: só exige https.
   Capa vinda de API passa por safeApiPoster (domínios esperados), abaixo. */
const safePoster = v => { try { const u=new URL(String(v||"")); return u.protocol==="https:" ? u.href : null; } catch { return null; } };

/* ===== META-VALIDATION-PURE-START ===== */
/* Funções puras de correspondência/validação (sem DOM/localStorage).
   scripts/teste-correspondencia.mjs extrai este bloco e testa direto.
   Regra de ouro: na dúvida, rejeita — placeholder sem capa é sempre
   melhor que capa/sinopse de outra obra (ou conteúdo adulto). */
const norm = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const ARTICLES = new Set(["the","a","an","o","os","as","um","uma","uns","umas","el","la","los","las","le","les","il","der","die","das"]);
/* Normaliza título p/ comparação: sem acento/caixa/pontuação, sem o
   desambiguador entre parênteses "(filme de 2020)" e sem artigo inicial. */
function normalizeTitle(s){
  let t = norm(s).replace(/\([^)]*\)/g," ").replace(/&/g," e ")
    .replace(/[^a-z0-9]+/g," ").replace(/\s+/g," ").trim();
  const parts = t.split(" ");
  if(parts.length>1 && ARTICLES.has(parts[0])) t = parts.slice(1).join(" ");
  return t;
}
const titleTokens = s => new Set(normalizeTitle(s).split(" ").filter(Boolean));
function levenshtein(a,b){
  if(a===b) return 0;
  if(!a.length) return b.length;
  if(!b.length) return a.length;
  let prev = Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const cur=[i];
    for(let j=1;j<=b.length;j++)
      cur[j]=Math.min(prev[j]+1, cur[j-1]+1, prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=cur;
  }
  return prev[b.length];
}
/* Similaridade 0..1: combina Jaccard de tokens (pega título genérico
   contido em outro: "Amor" x "Amor Eterno" = 0,5) com Levenshtein
   normalizado (pega grafia quase igual). Contenção NÃO é match. */
function similarityTitles(a,b){
  const x=normalizeTitle(a), y=normalizeTitle(b);
  if(!x||!y) return 0;
  if(x===y) return 1;
  const tx=titleTokens(x), ty=titleTokens(y);
  let inter=0; for(const t of tx) if(ty.has(t)) inter++;
  const jaccard = inter/(tx.size+ty.size-inter || 1);
  const lev = 1 - levenshtein(x,y)/Math.max(x.length,y.length);
  /* Palavra única: Levenshtein direto (typo/grafia). Várias palavras: o
     teto jaccard+0,25 impede "Matrix" casar com "Matrix Reloaded". */
  if(tx.size===1 && ty.size===1) return lev;
  return Math.max(jaccard, Math.min(lev, jaccard+0.25));
}
const SIM_THRESHOLD = 0.85;
/* Termos adultos: aplicados a título/gêneros/tags/categorias/classificação,
   nunca à sinopse inteira (drama legítimo cita "sexo"/"adulto"). Na sinopse
   só os termos inequívocos abaixo contam. */
const ADULT_TERMS = ["hentai","ecchi","porn","porno","pornografia","pornografico","xxx","erotic","erotico","erotica","adult","adulto","adulta","nudity","nudez","ahegao","futanari","18+"];
const ADULT_STRONG = ["hentai","pornografia","pornografico","porno ","xxx"];
function hasAdultTerm(text){
  const t = " "+norm(text).replace(/[^a-z0-9+]+/g," ")+" ";
  return ADULT_TERMS.some(term=>t.includes(" "+norm(term)+" ")||t.includes(" "+norm(term)+"s "));
}
function isAdultCandidate(c){
  if(!c) return true;
  if(c.isAdult===true || c.adult===true) return true;
  const rating = String(c.rating||c.classificacao||"").trim();
  if(/^rx\b/i.test(rating) || /^r\+/i.test(rating)) return true; /* Jikan: Rx - Hentai, R+ - Mild Nudity */
  const fields=[c.titulo,...(c.altTitulos||[]),...(c.generos||[]),...(c.tags||[]),
    ...(c.categorias||[]),c.descricao||""];
  if(fields.some(hasAdultTerm)) return true;
  const syn = " "+norm(c.sinopse||"")+" ";
  return ADULT_STRONG.some(term=>syn.includes(term));
}
function isDisambiguationCandidate(c){
  if(!c) return true;
  if(c.desambiguacao===true) return true;
  const t=norm(c.titulo);
  if(/\(desambiguacao\)$/.test(t) || /^(lista de|anexo:|categoria:|portal:)/.test(t)) return true;
  if((c.categorias||[]).some(cat=>/desambigua|paginas de listas|listas de/.test(norm(cat)))) return true;
  const syn=norm(c.sinopse||"");
  if(/pode referir-se a|pode se referir a|may refer to/.test(syn)) return true;
  return false;
}
/* Capa de API: só https dos domínios das fontes que usamos. */
const POSTER_HOSTS = new Set(["upload.wikimedia.org","commons.wikimedia.org",
  "s4.anilist.co","cdn.myanimelist.net","static.tvmaze.com","image.tmdb.org"]);
function safeApiPoster(v){
  try{
    const u=new URL(String(v||""));
    return (u.protocol==="https:" && POSTER_HOSTS.has(u.hostname)) ? u.href : null;
  }catch{ return null; }
}
/* Título genérico de 1 palavra comum: match exato sozinho não basta,
   exige ano batendo ou evidência de tipo da fonte (e unicidade). */
const GENERIC_TITLES = new Set(["amor","vida","casa","tempo","sonho","morte","guerra","cidade",
  "noite","dia","sol","lua","mar","terra","fogo","agua","ceu","rei","rainha","homem","mulher",
  "menino","menina","familia","mundo","historia","segredo","destino","origem","fim","inicio",
  "love","life","home","time","dream","death","war","city","night","day","king","queen","man",
  "woman","boy","girl","family","world","story","secret","fate","origin","end","beginning","it","up","us","her","him"]);
/* Valida um candidato contra o que o usuário tem no catálogo.
   query: {titulo, ano, tipo}  cand: {titulo, altTitulos, ano, tipo, ...}
   Retorna {ok, score, motivos[]} — motivos explica cada rejeição. */
function validateCandidate(query,cand){
  const motivos=[];
  if(!query?.titulo || !cand?.titulo) return {ok:false,score:0,motivos:["sem-titulo"]};
  if(isAdultCandidate(cand)) motivos.push("adulto");
  if(isDisambiguationCandidate(cand)) motivos.push("desambiguacao-ou-lista");
  const qTipo=query.tipo||"outro", cTipo=cand.tipo||"outro";
  if(qTipo!=="outro" && cTipo!=="outro" && qTipo!==cTipo) motivos.push("tipo-diferente");
  const qAno=Number(query.ano)||null, cAno=Number(cand.ano)||null;
  if(qAno && cAno && Math.abs(qAno-cAno)>1) motivos.push("ano-diferente");
  const names=[cand.titulo,...(cand.altTitulos||[])].filter(Boolean);
  const score=Math.max(...names.map(n=>similarityTitles(query.titulo,n)));
  if(score<SIM_THRESHOLD) motivos.push("titulo-nao-corresponde");
  const qNorm=normalizeTitle(query.titulo);
  if(GENERIC_TITLES.has(qNorm) && !(qAno&&cAno&&Math.abs(qAno-cAno)<=1) && !cand.evidenciaTipo)
    motivos.push("titulo-generico-sem-ano-ou-evidencia");
  if(cand.poster && !safeApiPoster(cand.poster)) motivos.push("capa-dominio-nao-esperado");
  return {ok:motivos.length===0,score,motivos};
}
/* Escolhe o melhor candidato válido; se dois candidatos distintos empatam
   no topo (homônimos sem ano p/ desempatar), rejeita tudo -> placeholder. */
function pickBestMatch(query,candidates){
  const valid=(candidates||[])
    .map(c=>({c,...validateCandidate(query,c)}))
    .filter(x=>x.ok)
    .sort((a,b)=> b.score-a.score
      || ((Number(b.c.ano)===Number(query.ano))-(Number(a.c.ano)===Number(query.ano)))
      || (!!b.c.poster-!!a.c.poster) || (!!b.c.sinopse-!!a.c.sinopse));
  if(!valid.length) return null;
  const [top,second]=valid;
  if(second && Math.abs(top.score-second.score)<=0.02){
    const sameWork = normalizeTitle(top.c.titulo)===normalizeTitle(second.c.titulo)
      && (Number(top.c.ano)||null)===(Number(second.c.ano)||null);
    const yearDecides = Number(query.ano)
      && Math.abs((Number(top.c.ano)||0)-Number(query.ano))<=1
      && Math.abs((Number(second.c.ano)||0)-Number(query.ano))>1;
    if(!sameWork && !yearDecides) return null; /* ambíguo: nunca chutar */
  }
  return top.c;
}
/* ===== META-VALIDATION-PURE-END ===== */
export { normalizeTitle, similarityTitles, levenshtein, isAdultCandidate,
  isDisambiguationCandidate, safeApiPoster, validateCandidate, pickBestMatch, SIM_THRESHOLD };
const slug = s => norm(s).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "titulo";
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v||"").trim());
function passwordScore(v){ let n=0; if(v.length>=8)n++; if(v.length>=12)n++; if(/[a-z]/.test(v)&&/[A-Z]/.test(v))n++; if(/\d/.test(v))n++; if(/[^A-Za-z0-9]/.test(v))n++; return Math.min(n,5); }
function passwordOk(v){ return v.length>=8 && /[A-Za-z]/.test(v) && /\d/.test(v); }
function paintStrength(inputId,barId,labelId){ const v=$(inputId)?.value||"",score=passwordScore(v),bar=$(barId);
  if(bar){ bar.style.width=(score*20)+"%"; bar.dataset.score=String(score); }
  const label=labelId?$(labelId):null; if(label) label.textContent=v?`Força da senha: ${["muito fraca","fraca","razoável","boa","forte","excelente"][score]}. Use 8+ caracteres, com letras e números.`:"Use 8+ caracteres, com letras e números."; }

let items = [], user = null, supabase = null, page = 1, filtered = [];
let overrides = load(KEY_OV, {});
for(const k of LEGACY_META_KEYS){ try{ localStorage.removeItem(k); }catch{} }
let metaCache = load(KEY_META, {});
if(!metaCache || typeof metaCache!=="object" || Array.isArray(metaCache)) metaCache = {};

function banner(msg){ const el=$("banner"); el.textContent=msg; el.hidden=!msg; }
function saveLocal(){ localStorage.setItem(KEY_OV, JSON.stringify(overrides)); }
function saveMeta(){ try{ localStorage.setItem(KEY_META, JSON.stringify(metaCache)); }catch{} }

/* ---------- Tema claro/escuro ---------- */
const KEY_THEME = "cineradar_theme";

const ICON_SUN = '<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';
function currentTheme(){ return document.documentElement.dataset.theme === "claro" ? "claro" : "escuro"; }
const COLOR_THEMES = ["coral","indigo","ambar","teal"];
const KEY_COLOR_THEME = "cineradar_color_theme";
const THEME_COLOR_META = { coral:{escuro:"#201013",claro:"#FFF8F6"}, indigo:{escuro:"#12101F",claro:"#F6F5FF"}, ambar:{escuro:"#1E1508",claro:"#FFFBF2"}, teal:{escuro:"#0B1A1C",claro:"#F2FAF9"} };
function currentColorTheme(){ const c=document.documentElement.dataset.colorTheme; return COLOR_THEMES.includes(c)?c:"coral"; }
function syncAppearanceUI(){
  const t=currentTheme(), c=currentColorTheme();
  document.querySelectorAll("[data-color-option]").forEach(b=>b.setAttribute("aria-checked", String(b.dataset.colorOption===c)));
  document.querySelectorAll("[data-mode-option]").forEach(b=>b.setAttribute("aria-pressed", String(b.dataset.modeOption===t)));
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute("content", THEME_COLOR_META[c][t]);
}
function applyColorTheme(color, { save=true, syncProfile=true } = {}){
  const c = COLOR_THEMES.includes(color) ? color : "coral";
  document.documentElement.dataset.colorTheme = c;
  if (save) { try { localStorage.setItem(KEY_COLOR_THEME, c); } catch {} }
  syncAppearanceUI();
  if (syncProfile && supabase && user && user.user_metadata?.color_theme !== c){
    supabase.auth.updateUser({ data: { color_theme: c } }).then(({error})=>{ if(!error&&user) user.user_metadata={...user.user_metadata,color_theme:c}; }).catch(()=>{});
  }
}
function applyTheme(theme, { save=true, syncProfile=true } = {}){
  const t = theme === "claro" ? "claro" : "escuro";
  document.documentElement.dataset.theme = t;
  if (save) { try { localStorage.setItem(KEY_THEME, t); } catch {} }
  const btn = $("btn-theme");
  if (btn){
    btn.innerHTML = (t === "claro" ? ICON_MOON : ICON_SUN) + `<span class="nav-label">${t === "claro" ? "Tema escuro" : "Tema claro"}</span>`;
    btn.setAttribute("aria-pressed", String(t === "claro"));
    btn.setAttribute("aria-label", t === "claro" ? "Alternar para tema escuro" : "Alternar para tema claro");
  }
  const sel = $("pf-theme"); if (sel) sel.value = t;
  const menuTheme = $("menu-theme"); if (menuTheme) menuTheme.textContent = t === "claro" ? "Tema escuro" : "Tema claro";
  syncAppearanceUI();
  if (syncProfile && supabase && user && user.user_metadata?.theme !== t){
    supabase.auth.updateUser({ data: { theme: t } }).then(({error})=>{ if(!error&&user) user.user_metadata={...user.user_metadata,theme:t}; }).catch(()=>{});
  }
}


function merged(item){
  const ov = overrides[item.id] || {}, meta = metaCache[item.id] || {};
  /* Metadado validado (cache v3) vence capa/sinopse antiga gravada no
     progresso; "suppress" (rebusca sem match) força placeholder em vez de
     mostrar a capa errada antiga. Status/nota/progresso: só do progresso. */
  const suppress = meta.suppress===true;
  return { ...item,
    titulo: ov.titulo ?? item.titulo, tipo: ov.tipo ?? item.tipo, custom: !!(ov.custom ?? item.custom),
    status: ov.status ?? item.status ?? "quero_assistir",
    nota: ov.nota ?? item.nota ?? null,
    temporada: ov.temporada ?? item.progresso?.temporada ?? null,
    episodio: ov.episodio ?? item.progresso?.episodio ?? null,
    generos: (meta.validated && meta.generos?.length) ? meta.generos : (ov.generos ?? item.generos ?? []),
    sinopse: suppress||meta.suppressSinopse ? (meta.sinopse ?? null)
      : (meta.validated && meta.sinopse) ? meta.sinopse : (ov.sinopse ?? item.sinopse ?? null),
    poster: suppress||meta.suppressPoster ? (meta.poster ?? null)
      : (meta.validated && meta.poster) ? meta.poster : (ov.poster ?? item.poster ?? null),
    ano: ov.ano ?? meta.ano ?? item.ano ?? null };
}

async function persist(item){
  const m = merged(item);
  const ov = overrides[item.id] || {};
  /* NÃO copiar capa/sinopse do cache de metadados para o progresso/Supabase:
     era assim que um retorno errado de API virava permanente ao salvar
     status/nota. Progresso guarda só o que veio do catálogo/usuário;
     capa/sinopse de API vivem no cache validado (descartável). */
  overrides[item.id] = { ...ov, titulo:m.titulo, tipo:m.tipo, status:m.status,
    nota:m.nota, temporada:m.temporada, episodio:m.episodio,
    ano: ov.ano ?? item.ano ?? null,
    generos: ov.generos ?? item.generos ?? [],
    sinopse: ov.sinopse ?? item.sinopse ?? null,
    poster: ov.poster ?? item.poster ?? null,
    custom: !!m.custom };
  saveLocal();
  if (supabase && user){
    const { error } = await supabase.from("user_items").upsert({
      user_id:user.id, item_id:item.id, titulo:m.titulo, tipo:m.tipo, status:m.status,
      temporada:m.temporada, episodio:m.episodio, nota:m.nota, ano:overrides[item.id].ano,
      generos:(overrides[item.id].generos||[]).slice(0,12).map(g=>cleanText(g,60)),
      sinopse:cleanText(overrides[item.id].sinopse,4000)||null, poster:safePoster(overrides[item.id].poster), custom:!!m.custom,
      atualizado_em:new Date().toISOString()
    }, { onConflict:"user_id,item_id" });
    if (error) banner("Salvo neste aparelho; a sincronização falhou. Verifique sua conexão e entre novamente se persistir.");
  }
}

/* ---------- APIs de metadados (validação estrita) ----------
   Fontes gratuitas sem chave + TMDb opcional via Netlify Function.
   TODO candidato passa por validateCandidate/pickBestMatch (título com
   similaridade >= 0,85, ano ±1 quando conhecido, mesmo tipo, sem adulto,
   sem desambiguação/lista, capa só de domínio esperado). Sem match
   confiável -> lista vazia -> placeholder. NUNCA "primeiro resultado". */
const stripHtml = s => cleanText(new DOMParser().parseFromString(String(s||""),"text/html").body.textContent,4000);
async function fetchJson(url,opts={},timeoutMs=9000){
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),timeoutMs);
  try{
    const r=await fetch(url,{...opts,signal:ctl.signal});
    if(!r.ok) throw new Error("HTTP "+r.status);
    return await r.json();
  }finally{ clearTimeout(t); }
}

/* AniList: isAdult=false na query E conferido no retorno; tags/gêneros
   adultos (Hentai/Ecchi/Erotic...) rejeitados na validação. Títulos
   alternativos (romaji/english/native/sinônimos) entram na correspondência. */
async function searchAniList(title){
  const q=`query($s:String){Page(perPage:8){media(search:$s,type:ANIME,isAdult:false,sort:SEARCH_MATCH){
    title{romaji english native} synonyms description(asHtml:false) genres
    tags{name} isAdult format seasonYear startDate{year} coverImage{large}}}}`;
  const j=await fetchJson("https://graphql.anilist.co",{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({query:q,variables:{s:title}})});
  return (j.data?.Page?.media||[]).filter(m=>m.isAdult!==true).map(m=>({
    titulo:m.title.english||m.title.romaji||m.title.native,
    altTitulos:[m.title.romaji,m.title.english,m.title.native,...(m.synonyms||[])].filter(Boolean),
    tipo:"anime", ano:m.seasonYear||m.startDate?.year||null, generos:m.genres||[],
    tags:(m.tags||[]).map(t=>t.name), isAdult:m.isAdult===true, evidenciaTipo:true,
    sinopse:stripHtml(m.description)||null, poster:m.coverImage?.large||null, fonte:"AniList"}));
}
/* Jikan (MyAnimeList): sfw=true na query; rating Rx/R+ e gêneros explícitos
   rejeitados na validação mesmo se a API devolver. */
async function searchJikan(title){
  const j=await fetchJson(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=8&sfw=true`);
  return (j.data||[]).map(m=>({
    titulo:m.title_english||m.title,
    altTitulos:[m.title,m.title_english,m.title_japanese,...(m.titles||[]).map(t=>t.title)].filter(Boolean),
    tipo:"anime", ano:m.year||(m.aired?.from?Number(String(m.aired.from).slice(0,4)):null),
    generos:(m.genres||[]).map(g=>g.name),
    tags:[...(m.explicit_genres||[]),...(m.themes||[]),...(m.demographics||[])].map(g=>g.name),
    rating:m.rating||null, evidenciaTipo:true,
    sinopse:m.synopsis||null, poster:m.images?.jpg?.large_image_url||null, fonte:"Jikan"}));
}
/* TVMaze: só série (nunca preenche filme). Gênero/título adulto rejeitado. */
async function searchTVMaze(title){
  const j=await fetchJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(title)}`);
  return (j||[]).slice(0,8).map(x=>x.show).filter(Boolean).map(m=>({
    titulo:m.name, altTitulos:[], tipo:"serie",
    ano:m.premiered?Number(m.premiered.slice(0,4)):null, generos:m.genres||[],
    tags:[m.type,m.language].filter(Boolean), evidenciaTipo:true,
    sinopse:stripHtml(m.summary)||null, poster:m.image?.original||m.image?.medium||null, fonte:"TVMaze"}));
}
const GENRE_PT={action:"Ação",adventure:"Aventura",comedy:"Comédia",drama:"Drama",fantasy:"Fantasia",
  horror:"Terror",mystery:"Mistério",romance:"Romance","sci-fi":"Ficção científica","science fiction":"Ficção científica",
  thriller:"Suspense",animation:"Animação",crime:"Crime",documentary:"Documentário",family:"Família",
  history:"História",music:"Música",war:"Guerra",western:"Faroeste",supernatural:"Sobrenatural",
  psychological:"Psicológico","slice of life":"Slice of life",sports:"Esporte",mecha:"Mecha",school:"Escolar"};
const genrePt=g=>GENRE_PT[norm(g).replace(/-/g," ")]||cleanText(g,60);

/* Wikipedia pt-BR ESTRITA: não basta ser o 1º resultado da busca — o título
   da página tem que corresponder E categorias/descrição/trecho têm que
   indicar filme/série/anime do tipo pedido. Desambiguação (pageprops),
   listas e páginas de pessoa são rejeitadas. */
const WIKI_TYPE_RE={
  filme:/\bfilmes?\b|\blonga-metragem\b|\bcurta-metragem\b/,
  serie:/\bseries? de televisao\b|\bseries? televisivas?\b|\btelenovelas?\b|\bminisseries?\b|\bsitcom\b/,
  anime:/\banimes?\b|\bmangas?\b|\banimacao japonesa\b/};
function wikiYear(p){
  const fromTitle=String(p.title||"").match(/\((?:filme|serie|anime)[^)]*?(\d{4})\)/i)?.[1];
  if(fromTitle) return Number(fromTitle);
  const ex=norm(p.extract||"");
  const m=ex.match(/\b(?:filme|serie|anime|telenovela|minisserie)\b[^.]{0,80}?\bde (\d{4})\b/)
       || ex.match(/\b(?:lancado|estreou|exibido|publicado)[^.]{0,60}?\b(?:em|de) (\d{4})\b/);
  return m?Number(m[1]):null;
}
async function searchWikipedia(title,tipo="filme"){
  const suffix={filme:" filme",serie:" série de televisão",anime:" anime",outro:""}[tipo]??"";
  const q=new URLSearchParams({action:"query",format:"json",origin:"*",generator:"search",
    gsrsearch:title+suffix,gsrlimit:"8",prop:"pageimages|extracts|pageprops|categories|description",
    exintro:"1",explaintext:"1",pithumbsize:"600",cllimit:"max",clshow:"!hidden",ppprop:"disambiguation"});
  const j=await fetchJson("https://pt.wikipedia.org/w/api.php?"+q);
  return Object.values(j.query?.pages||{}).map(p=>{
    const categorias=(p.categories||[]).map(c=>String(c.title||"").replace(/^Categoria:/,""));
    const evidenceText=norm(`${p.description||""} ${categorias.join(" ")} ${(p.extract||"").slice(0,400)}`);
    const re=WIKI_TYPE_RE[tipo];
    const evidenciaTipo = tipo==="outro"
      ? Object.values(WIKI_TYPE_RE).some(r=>r.test(evidenceText))
      : !!(re && re.test(evidenceText));
    const isPerson=/pessoas vivas|nascimentos em|mortes em/.test(norm(categorias.join(" ")));
    return {
      titulo:String(p.title||"").replace(/ \((filme|série de televisão|anime|mangá)( de \d{4})?\)$/,""),
      altTitulos:[p.title].filter(Boolean), tipo, ano:wikiYear(p), generos:[],
      categorias, descricao:p.description||"", evidenciaTipo,
      desambiguacao:!!p.pageprops?.disambiguation || (isPerson && !evidenciaTipo),
      sinopse:p.extract||null, poster:p.thumbnail?.source||null, fonte:"Wikipedia (pt-BR)"};
  }).filter(c=>c.evidenciaTipo || tipo==="outro");
}

/* Wikidata (gratuito, sem chave, CORS origin=*): fonte complementar p/
   capa (P18 via Commons) e ano (P577/P580). Mesma validação estrita:
   rótulo/alias tem que corresponder, descrição/instância (P31) tem que
   ser compatível com o tipo, desambiguação/lista/pessoa rejeitadas.
   A descrição curta NÃO vira sinopse (é só evidência de tipo). */
const WD_TYPE_QID={filme:new Set(["Q11424"]),serie:new Set(["Q5398426"]),anime:new Set(["Q1107"])};
const WD_REJECT_QID=new Set(["Q4167410","Q13406463","Q5"]); /* desambiguação, lista, pessoa */
async function searchWikidata(title,tipo="filme"){
  const s=new URLSearchParams({action:"wbsearchentities",format:"json",origin:"*",
    search:title,language:"pt",uselang:"pt",type:"item",limit:"6"});
  const found=await fetchJson("https://www.wikidata.org/w/api.php?"+s);
  const ids=(found.search||[]).map(x=>x.id).filter(id=>/^Q\d+$/.test(id));
  if(!ids.length) return [];
  const g=new URLSearchParams({action:"wbgetentities",format:"json",origin:"*",
    ids:ids.join("|"),props:"labels|aliases|descriptions|claims",languages:"pt|en"});
  const j=await fetchJson("https://www.wikidata.org/w/api.php?"+g);
  const claimVals=(e,p)=>((e.claims?.[p]||[]).map(c=>c.mainsnak?.datavalue?.value).filter(Boolean));
  return Object.values(j.entities||{}).filter(e=>e && !e.missing).map(e=>{
    const labels=[e.labels?.pt?.value,e.labels?.en?.value].filter(Boolean);
    const aliases=[...(e.aliases?.pt||[]),...(e.aliases?.en||[])].map(a=>a.value);
    const descricao=e.descriptions?.pt?.value||e.descriptions?.en?.value||"";
    const p31=claimVals(e,"P31").map(v=>v.id).filter(Boolean);
    const years=[...claimVals(e,"P577"),...claimVals(e,"P580")]
      .map(v=>Number(String(v.time||"").replace(/^\+/,"").slice(0,4))).filter(y=>y>1800&&y<2200);
    const img=claimVals(e,"P18")[0];
    const re=WIKI_TYPE_RE[tipo];
    const evidenciaTipo = p31.some(id=>WD_TYPE_QID[tipo]?.has(id))
      || (tipo==="outro" ? Object.values(WIKI_TYPE_RE).some(r=>r.test(norm(descricao)))
                         : !!(re && re.test(norm(descricao))));
    const wrongType = tipo!=="outro" && p31.some(id=>
      Object.entries(WD_TYPE_QID).some(([t,set])=>t!==tipo && set.has(id)))
      && !p31.some(id=>WD_TYPE_QID[tipo]?.has(id));
    return {
      titulo:labels[0]||title, altTitulos:[...labels,...aliases], tipo,
      ano:years.length?Math.min(...years):null, generos:[], descricao, evidenciaTipo,
      desambiguacao:p31.some(id=>WD_REJECT_QID.has(id)) || wrongType || !evidenciaTipo,
      sinopse:null,
      poster:typeof img==="string"&&img
        ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(img)}?width=600`
        : null,
      fonte:"Wikidata"};
  });
}

/* TMDb (API padrão) via Netlify Function (chave só no servidor, variável
   TMDB_API_KEY). Sem chave a função responde 501 e paramos de tentar
   nesta sessão, caindo para as fontes gratuitas. O retorno é revalidado
   aqui também — servidor não é fonte de confiança cega. */
let tmdbState="unknown"; /* unknown | on | off */
let tmdbCooldownUntil=0; /* backoff em 429 (limite TMDb ~40 req/s, doc oficial) */
const tmdbInflight=new Map(); /* deduplicação de buscas simultâneas iguais */
async function searchTmdb(tipo,title,ano){
  if(tmdbState==="off" || Date.now()<tmdbCooldownUntil) return [];
  const dedupKey=`${tipo}|${normalizeTitle(title)}|${ano||""}`;
  if(tmdbInflight.has(dedupKey)) return tmdbInflight.get(dedupKey);
  const promise=searchTmdbOnce(tipo,title,ano).finally(()=>tmdbInflight.delete(dedupKey));
  tmdbInflight.set(dedupKey,promise);
  return promise;
}
async function searchTmdbOnce(tipo,title,ano){
  const q=new URLSearchParams({titulo:title,tipo});
  if(ano) q.set("ano",String(ano));
  let r;
  try{ r=await fetch(`/.netlify/functions/tmdb?${q}`); }
  catch{ tmdbState="off"; return []; }
  if(r.status===501||r.status===204||r.status===404){ tmdbState="off"; return []; }
  if(r.status===429){ const ra=Number(r.headers.get("Retry-After"))||60; tmdbCooldownUntil=Date.now()+Math.min(ra,300)*1000; return []; }
  if(!r.ok) return [];
  tmdbState="on";
  const j=await r.json().catch(()=>null);
  return Array.isArray(j?.results)?j.results:[];
}

/* Sinopse pt-BR preferencial: só troca se a página da Wikipedia passar na
   mesma validação estrita (título + ano + tipo). Nunca inventa sinopse. */
async function preferPtBr(result){
  if(!result||result.fonte?.includes("pt-BR")) return result;
  try{
    const wiki=await searchWikipedia(result.titulo,result.tipo);
    const hit=pickBestMatch({titulo:result.titulo,ano:result.ano,tipo:result.tipo},
      wiki.filter(w=>w.sinopse&&w.sinopse.length>40));
    if(hit) return {...result,sinopse:hit.sinopse,poster:result.poster||safeApiPoster(hit.poster),
      ano:result.ano||hit.ano,fonte:`${result.fonte} + Wikipedia (pt-BR)`};
  }catch{}
  return result;
}
function sanitizeResults(list,tipo){
  return (list||[]).map(r=>({
    titulo:cleanText(r.titulo,180),
    altTitulos:(r.altTitulos||[]).slice(0,12).map(t=>cleanText(t,180)).filter(Boolean),
    tipo:["filme","serie","anime","outro"].includes(r.tipo)?r.tipo:tipo,
    ano:Number.isInteger(r.ano)&&r.ano>1800&&r.ano<2200?r.ano:null,
    generos:(r.generos||[]).slice(0,12).map(genrePt),
    tags:(r.tags||[]).slice(0,20).map(t=>cleanText(t,60)),
    categorias:(r.categorias||[]).slice(0,30).map(t=>cleanText(t,120)),
    descricao:cleanText(r.descricao,300), rating:r.rating||null,
    isAdult:r.isAdult===true, evidenciaTipo:r.evidenciaTipo===true,
    desambiguacao:r.desambiguacao===true,
    sinopse:cleanText(r.sinopse,4000)||null,
    poster:safeApiPoster(r.poster), /* capa de API: só domínio esperado */
    fonte:cleanText(r.fonte,40)
  })).filter(r=>r.titulo && !isAdultCandidate(r) && !isDisambiguationCandidate(r));
}
/* Busca com correspondência estrita (padrão): devolve só candidatos que
   passam em validateCandidate, ordenados; o chamador usa pickBestMatch.
   strict:false é só p/ a lista manual "Adicionar título", onde quem
   escolhe é o usuário — mesmo assim adulto/desambiguação/capa fora da
   allowlist já foram removidos em sanitizeResults.
   Ordem (decisão 21/12): TMDb é a API padrão (pt-BR, via função) -> fontes gratuitas por tipo como fallback, sem cruzar
   tipo (filme nunca vem do TVMaze, série nunca do AniList etc.). */
async function searchApis(tipo,title,opts={}){
  const strict=opts.strict!==false;
  const query={titulo:title,ano:Number(opts.ano)||null,tipo};
  const finish=list=>{
    const clean=sanitizeResults(list,tipo);
    if(!strict) return clean.sort((a,b)=>similarityTitles(title,b.titulo)-similarityTitles(title,a.titulo));
    return clean.filter(c=>validateCandidate(query,c).ok)
      .sort((a,b)=>similarityTitles(title,b.titulo)-similarityTitles(title,a.titulo));
  };
  const attempt=async fn=>{ try{ return finish(await fn()); }catch{ return []; } };
  try{
    const tmdb=await attempt(()=>searchTmdb(tipo,title,query.ano));
    if(tmdb.length) return strict?tmdb:tmdb;
    if(tipo==="filme"){
      const wiki=await attempt(()=>searchWikipedia(title,"filme"));
      if(wiki.length) return wiki;
      return attempt(()=>searchWikidata(title,"filme"));
    }
    if(tipo==="serie"){
      const tv=await attempt(()=>searchTVMaze(title));
      if(tv.length) return Promise.all(tv.map(preferPtBr));
      const wiki=await attempt(()=>searchWikipedia(title,"serie"));
      if(wiki.length) return wiki;
      return attempt(()=>searchWikidata(title,"serie"));
    }
    if(tipo==="anime"){
      const ani=await attempt(()=>searchAniList(title));
      if(ani.length) return Promise.all(ani.map(preferPtBr));
      const jikan=await attempt(()=>searchJikan(title));
      if(jikan.length) return Promise.all(jikan.map(preferPtBr));
      const wiki=await attempt(()=>searchWikipedia(title,"anime"));
      if(wiki.length) return wiki;
      return attempt(()=>searchWikidata(title,"anime"));
    }
    const [a,b,c,d]=await Promise.allSettled([searchWikipedia(title,"outro"),
      searchWikidata(title,"outro"),searchTVMaze(title),searchAniList(title)]);
    const mixed=finish([a,b,c,d].flatMap(x=>x.status==="fulfilled"?x.value:[]));
    return Promise.all(mixed.slice(0,8).map(preferPtBr));
  }catch{ return []; }
}

/* Enriquecimento lazy: concorrência limitada + cache v3 só com resultado
   validado. Negativo (sem match confiável) tem TTL curto p/ tentar de novo
   depois; positivo revalida após 30 dias. Sem match -> placeholder. */
const enrichSeen = new Set();
const enrichPending = [];
let enrichActive = 0;
const ENRICH_CONCURRENCY = 4;
const META_MISS_TTL = 24*60*60*1000;        /* negativo: 24 h */
const META_HIT_TTL = 30*24*60*60*1000;      /* positivo validado: 30 dias */
const io = new IntersectionObserver(entries=>{
  for(const e of entries){ if(e.isIntersecting){ io.unobserve(e.target); queueEnrich(e.target); } }
},{rootMargin:"300px"});
function queueEnrich(card){
  const id=card.dataset.id; if(!id||enrichSeen.has(id)) return; enrichSeen.add(id);
  enrichPending.push(card); pumpEnrich();
}
function pumpEnrich(){
  while(enrichActive<ENRICH_CONCURRENCY && enrichPending.length){
    const card=enrichPending.shift(); enrichActive++;
    enrichCard(card).catch(()=>{}).finally(()=>{ enrichActive--; pumpEnrich(); });
  }
}
/* Busca + valida + grava no cache. force=true é o "Rebuscar capa/sinopse":
   ignora cache/TTL e o que já está na tela; sem match, grava suppress p/
   a capa/sinopse antiga (possivelmente errada) sair e ficar placeholder. */
async function enrichItem(item,{force=false}={}){
  const id=item.id;
  const cached=metaCache[id];
  if(!force && cached){
    const age=Date.now()-(cached.checkedAt||0);
    if(cached.miss && age<META_MISS_TTL) return null;
    if(cached.validated && age<META_HIT_TTL) return cached;
  }
  const m=merged(item);
  if(!force && m.poster && m.sinopse) return null;
  const query={titulo:m.titulo, ano:Number(item.ano)||Number(m.ano)||null, tipo:m.tipo};
  const res=await searchApis(m.tipo,m.titulo,{ano:query.ano,strict:true});
  const hit=pickBestMatch(query,res); /* nunca res[0] sem correspondência */
  if(!hit){
    metaCache[id]={miss:true,suppress:force||cached?.suppress===true,checkedAt:Date.now()};
    saveMeta(); return null;
  }
  metaCache[id]={validated:true,poster:safeApiPoster(hit.poster),
    suppressPoster:force&&!hit.poster, suppressSinopse:force&&!hit.sinopse,
    sinopse:cleanText(hit.sinopse,4000)||null,ano:hit.ano,generos:hit.generos||[],
    fonte:hit.fonte||null,checkedAt:Date.now()};
  saveMeta();
  return metaCache[id];
}
async function enrichCard(card){
  const id = card.dataset.id; if(!id) return;
  const item = items.find(i=>i.id===id); if(!item) return;
  const before=merged(item);
  const hit=await enrichItem(item);
  if(!hit) return;
  const m=merged(item);
  const thumb = card.querySelector(".thumb"), syn = card.querySelector(".syn"), gen=card.querySelector(".genres");
  if(m.poster && thumb && !thumb.querySelector("img")){ const img=document.createElement("img"); img.src=safePoster(m.poster); img.alt=`Capa de ${m.titulo}`; img.loading="lazy"; img.decoding="async"; img.referrerPolicy="no-referrer"; thumb.prepend(img); thumb.querySelector(".poster-placeholder")?.remove(); }
  if(m.sinopse && syn && !before.sinopse) syn.textContent = m.sinopse;
  if(m.generos?.length && gen && !gen.textContent.includes("·")) gen.textContent=[m.ano||null,m.generos.slice(0,2).join(" · ")].filter(Boolean).join(" · ");
}
/* "Rebuscar capa/sinopse" (modal de detalhes, botão criado via JS):
   limpa o cache daquele item e refaz com validação estrita. Não toca
   status/nota/episódios nem o Supabase. */
async function rebuscarMeta(id){
  const item=items.find(i=>i.id===id); if(!item) return null;
  delete metaCache[id]; saveMeta(); enrichSeen.delete(id);
  const hit=await enrichItem(item,{force:true});
  render(false);
  if(detailId===id && $("dlg-detail")?.open) fillDetail();
  return hit;
}
/* "Limpar capas/sinopses antigas" (botão criado via JS): apaga SÓ o cache
   de metadados (chave nova + legadas). Progresso (status/notas/episódios),
   localStorage de progresso e Supabase ficam intocados. */
function limparCacheMetadados(){
  metaCache={};
  try{ localStorage.removeItem(KEY_META); }catch{}
  for(const k of LEGACY_META_KEYS){ try{ localStorage.removeItem(k); }catch{} }
  enrichSeen.clear();
  render(false);
  if(detailId && $("dlg-detail")?.open) fillDetail();
}

/* ---------- Render ---------- */
function computeFiltered(){
  const q=norm($("q").value), type=$("f-type").value, status=$("f-status").value, sort=$("f-sort").value;
  const all = items.map(merged);
  const rated = all.filter(i=>Number(i.nota)>0);
  $("s-total").textContent=all.length;
  $("s-watch").textContent=all.filter(i=>i.status==="assistindo").length;
  $("s-done").textContent=all.filter(i=>i.status==="ja_assisti").length;
  $("s-avg").textContent=rated.length?(rated.reduce((a,i)=>a+Number(i.nota),0)/rated.length).toFixed(1):"—";
  filtered = all
    .filter(i=>type==="todos"||i.tipo===type)
    .filter(i=>status==="todos"||i.status===status)
    .filter(i=>!q||norm(`${i.titulo} ${i.sinopse||""} ${(i.generos||[]).join(" ")}`).includes(q))
    .sort((a,b)=> sort==="assistindo" ? (b.status==="assistindo")-(a.status==="assistindo") || String(a.titulo).localeCompare(String(b.titulo),"pt-BR")
      : sort==="nota" ? (Number(b.nota)||0)-(Number(a.nota)||0)
      : sort==="ano" ? (Number(b.ano)||0)-(Number(a.ano)||0)
      : String(a.titulo).localeCompare(String(b.titulo),"pt-BR"));
}
let detailId=null;
function typeLabel(t){ return {filme:"Filme",serie:"Série",anime:"Anime",outro:"Outro"}[t]||t; }
function progressLabel(item){
  if(item.tipo!=="serie"&&item.tipo!=="anime") return "";
  if(item.temporada&&item.episodio) return `T${item.temporada} · Ep ${item.episodio}`;
  if(item.episodio) return `Ep ${item.episodio}`;
  return "";
}

/* Placeholder de capa sem emoji: gradiente da identidade + SVG + inicial/titulo. */
const ICON_CLAPPER = '<svg class="ph-icon" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 9.5 4.2 5a1.5 1.5 0 0 1 1.8-1.1L20 6.6a1.5 1.5 0 0 1 1.1 1.8L20.5 11"/><path d="m7.5 4.6 2.6 4M12.5 5.5l2.6 4M17.5 6.4l2.3 3.6"/><rect x="3" y="11" width="18" height="9" rx="1.5"/><path d="m10.5 13.8 4 1.7-4 1.7z" fill="currentColor" stroke="none"/></svg>';
function posterPlaceholder(item, variant="card"){
  const ph=document.createElement("div");
  ph.className="poster-placeholder"+(variant==="mini"?" mini":"");
  ph.setAttribute("aria-hidden","true");
  const title=cleanText(item?.titulo,120)||"Sem título";
  const initial=(title.replace(/^[^\p{L}\p{N}]+/u,"").charAt(0)||"C").toUpperCase();
  const icon=document.createElement("span"); icon.className="ph-icon-wrap"; icon.innerHTML=ICON_CLAPPER;
  const ini=document.createElement("span"); ini.className="ph-initial"; ini.textContent=initial;
  ph.append(icon,ini);
  if(variant!=="mini"){ const name=document.createElement("span"); name.className="ph-title"; name.textContent=title; ph.appendChild(name); }
  return ph;
}
let cardStagger=0; let animateCards=true;
function card(item){
  const el=document.createElement("article"); el.className="card"; el.dataset.id=item.id;
  if(animateCards){ el.classList.add("card-enter"); el.style.setProperty("--i", String(Math.min(cardStagger++, 14))); }
  el.tabIndex=0; el.setAttribute("role","button"); el.setAttribute("aria-haspopup","dialog");
  el.setAttribute("aria-label",`Ver detalhes de ${item.titulo}`);
  const thumb=document.createElement("div"); thumb.className="thumb";
  const poster=safePoster(item.poster); if(poster){ const img=document.createElement("img"); img.src=poster; img.alt=`Capa de ${item.titulo}`; img.loading="lazy"; img.decoding="async"; img.referrerPolicy="no-referrer"; thumb.appendChild(img); }
  else thumb.appendChild(posterPlaceholder(item));
  const kind=document.createElement("span"); kind.className="tag kind"; kind.textContent=typeLabel(item.tipo);
  thumb.append(kind);
  const body=document.createElement("div"); body.className="body";
  const h=document.createElement("h2"); h.textContent=item.titulo;
  const meta=document.createElement("p"); meta.className="meta-line";
  meta.textContent=[item.ano||null,(item.generos||[]).slice(0,2).join(" · ")||null].filter(Boolean).join(" · ")||typeLabel(item.tipo);
  meta.classList.add("genres");
  const syn=document.createElement("p"); syn.className="syn"; syn.textContent=cleanText(item.sinopse,600)||"Sinopse ainda não encontrada. Toque para detalhes.";
  const foot=document.createElement("div"); foot.className="card-foot";
  const chip=document.createElement("span"); chip.className="status-chip"; chip.textContent=STATUS[item.status]||item.status;
  foot.appendChild(chip);
  const right=document.createElement("span");
  const prog=progressLabel(item);
  if(prog){ const pc=document.createElement("span"); pc.className="progress-chip"; pc.textContent=prog; right.appendChild(pc); }
  if(Number(item.nota)>0){ const rc=document.createElement("span"); rc.className="rating-chip"; rc.textContent=` ★ ${item.nota}`; rc.setAttribute("aria-label",`Sua nota: ${item.nota} de 5`); right.appendChild(rc); }
  foot.appendChild(right);
  body.append(h,meta,syn,foot); el.append(thumb,body);
  el.addEventListener("click",()=>openDetail(item.id));
  el.addEventListener("keydown",e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); openDetail(item.id); } });
  if(!item.poster||!item.sinopse) io.observe(el);
  return el;
}
function currentDetail(){ const raw=items.find(i=>i.id===detailId); return raw?merged(raw):null; }
async function updateDetail(patch,msg){
  const raw=items.find(i=>i.id===detailId); if(!raw) return;
  overrides[detailId]={...(overrides[detailId]||{}),...patch};
  await persist(raw); render(false); fillDetail();
  if(msg) $("detail-msg").textContent=msg;
}
function fillDetail(){
  const item=currentDetail(); if(!item) return;
  $("detail-title").textContent=item.titulo;
  $("detail-kind").textContent=typeLabel(item.tipo);
  $("detail-sub").textContent=[item.ano||null,STATUS[item.status]||item.status,progressLabel(item)||null].filter(Boolean).join(" · ");
  $("detail-genres").textContent=(item.generos||[]).join(" · ");
  $("detail-syn").textContent=cleanText(item.sinopse,4000)||"Sinopse ainda não encontrada nas APIs gratuitas.";
  const thumb=$("detail-thumb"); thumb.replaceChildren();
  const poster=safePoster(item.poster);
  if(poster){ const img=document.createElement("img"); img.src=poster; img.alt=`Capa de ${item.titulo}`; img.decoding="async"; img.referrerPolicy="no-referrer"; thumb.appendChild(img); }
  else thumb.appendChild(posterPlaceholder(item));
  const sel=$("detail-status"); sel.replaceChildren();
  for(const [v,label] of Object.entries(STATUS)){ const o=document.createElement("option"); o.value=v; o.textContent=label; o.selected=item.status===v; sel.appendChild(o); }
  const stars=$("detail-stars"); stars.replaceChildren();
  for(let n=1;n<=5;n++){ const b=document.createElement("button"); b.type="button"; b.textContent="★";
    b.className=Number(item.nota)>=n?"on":""; b.setAttribute("aria-label",`Dar nota ${n} para ${item.titulo}`);
    b.setAttribute("aria-pressed",String(Number(item.nota)===n));
    b.addEventListener("click",()=>updateDetail({nota:Number(item.nota)===n?null:n},Number(item.nota)===n?"Nota removida.":`Nota ${n} salva.`));
    stars.appendChild(b); }
  const episodic=item.tipo==="serie"||item.tipo==="anime";
  $("detail-progress").hidden=!episodic;
  if(episodic){
    $("detail-season").value=item.temporada??"";
    $("detail-episode").value=item.episodio??"";
    $("detail-progress-label").textContent=progressLabel(item)?`Você parou em ${progressLabel(item)}.`:"Ainda sem episódio marcado.";
  }
}
function openDetail(id){
  detailId=id; $("detail-msg").textContent=""; fillDetail();
  const dlg=$("dlg-detail"); if(!dlg.open) dlg.showModal();
  const raw=items.find(i=>i.id===id);
  if(raw){ const m=merged(raw); if(!m.poster||!m.sinopse){ const fake=document.createElement("article"); fake.dataset.id=id;
    enrichCard(fake).then(()=>{ if(detailId===id&&dlg.open) fillDetail(); }).catch(()=>{}); } }
}
function render(reset=true){
  if(reset) page=1;
  computeFiltered();
  const size=pageSize(), pages=Math.max(1,Math.ceil(filtered.length/size));
  page=Math.min(Math.max(1,page),pages);
  const start=(page-1)*size;
  const grid=$("grid"); cardStagger=0;
  grid.replaceChildren(...filtered.slice(start,start+size).map(card)); animateCards=false;
  $("pager-label").textContent=`Página ${page} de ${pages} · ${filtered.length} títulos`;
  const watching=items.map(merged).filter(i=>i.status==="assistindo").slice(0,12);
  const strip=$("continue-strip");
  if(strip){ strip.hidden=!watching.length; if(watching.length) $("continue-row").replaceChildren(...watching.map(card)); }
  $("btn-prev").disabled = page<=1;
  $("btn-next").disabled = page>=pages;
}

/* ---------- Supabase Auth ---------- */
function displayName(u){
  return u?.user_metadata?.display_name || u?.user_metadata?.full_name || u?.user_metadata?.name
    || (u?.email ? u.email.split("@")[0] : "Minha conta");
}
function authErrorPt(error){
  const m = String(error?.message || error || "").toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos. Confira e tente de novo.";
  if (m.includes("email not confirmed")) return "Seu e-mail ainda não foi confirmado. Abra o link que enviamos para sua caixa de entrada e depois entre.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Não foi possível concluir o cadastro com esses dados. Se você já tem conta, tente entrar ou recuperar a senha.";
  if (m.includes("password should be") || m.includes("weak password")) return "Senha muito curta ou fraca. Use 8+ caracteres, com letras e números.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.";
  if (m.includes("provider is not enabled") || m.includes("unsupported provider")) return "Esse método de entrada ainda não está ativado. Use e-mail e senha por enquanto.";
  if (m.includes("invalid email") || m.includes("unable to validate email")) return "Esse e-mail não parece válido. Confira a digitação.";
  if (m.includes("network") || m.includes("failed to fetch")) return "Sem conexão com o servidor de contas. Verifique sua internet e tente de novo.";
  if (m.includes("same password")) return "A nova senha precisa ser diferente da atual.";
  return "Não foi possível concluir agora. Tente de novo em alguns instantes.";
}
function showAuthView(view){
  document.querySelectorAll("[data-auth-view]").forEach(s => { s.hidden = s.dataset.authView !== view; });
}
async function initSupabase(){
  if(!SUPABASE_URL||!SUPABASE_ANON_KEY){ $("auth-msg").textContent="Login ainda não configurado neste deploy (falta preencher src/config.js). Modo visitante ativo."; await setUser(null); return; }
  let createClient;
  try{ ({ createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm")); }
  catch{ await setUser(null); return; }
  const authStorage = {
    getItem: k => localStorage.getItem(k) ?? sessionStorage.getItem(k),
    setItem: (k,v) => { const remember=localStorage.getItem("cineradar_remember")!=="0";
      (remember?localStorage:sessionStorage).setItem(k,v); (remember?sessionStorage:localStorage).removeItem(k); },
    removeItem: k => { localStorage.removeItem(k); sessionStorage.removeItem(k); }
  };
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth:{ storage:authStorage, persistSession:true, autoRefreshToken:true, detectSessionInUrl:true } });
  const { data } = await supabase.auth.getSession();
  await setUser(data.session?.user||null);
  supabase.auth.onAuthStateChange(async(event,session)=>{
    if(event==="PASSWORD_RECOVERY"){ showAuthView("reset"); if(!$("dlg-auth").open) $("dlg-auth").showModal(); }
    if(event==="SIGNED_OUT") clearLocalUserData();
    await setUser(session?.user||null);
  });
  if(new URLSearchParams(location.hash.replace(/^#/,"")).get("type")==="recovery"){ showAuthView("reset"); $("dlg-auth").showModal(); }
}
function clearLocalUserData(){
  overrides={}; try{ localStorage.removeItem(KEY_OV); }catch{}
  items=items.filter(i=>!i.custom);
  render(false);
}
async function setUser(u){
  user=u;
  $("btn-auth").hidden = !!u;
  $("btn-profile").hidden = !u;
  if(!u) closeProfileMenu();
  if (u){
    const name = displayName(u);
    $("profile-name").textContent = name;
    $("profile-avatar").textContent = name.trim().charAt(0).toUpperCase() || "?";
    $("pf-avatar").textContent = name.trim().charAt(0).toUpperCase() || "?";
    $("pf-email-label").textContent = u.email || "";
    $("menu-avatar").textContent = name.trim().charAt(0).toUpperCase() || "?";
    $("menu-name").textContent = name;
    $("menu-email").textContent = u.email || "";
    $("pf-name").value = u.user_metadata?.display_name || name;
    $("pf-email").value = u.email || "";
    const savedTheme = u.user_metadata?.theme;
    if (savedTheme === "claro" || savedTheme === "escuro") applyTheme(savedTheme, { syncProfile:false });
    const savedColor = u.user_metadata?.color_theme;
    if (COLOR_THEMES.includes(savedColor)) applyColorTheme(savedColor, { syncProfile:false });
  }
  $("auth-msg").textContent = u ? `Logado como ${u.email}. Seus dados sincronizam nesta conta.` : "";
  if(u && supabase){
    const { data, error } = await supabase.from("user_items").select("*");
    if(!error && data){
      for(const row of data){
        overrides[row.item_id]={ titulo:row.titulo,tipo:row.tipo,status:row.status,nota:row.nota,
          temporada:row.temporada,episodio:row.episodio,ano:row.ano,generos:row.generos,
          sinopse:row.sinopse,poster:row.poster,custom:row.custom };
        if(row.custom && !items.some(i=>i.id===row.item_id))
          items.push({id:row.item_id,titulo:row.titulo,tipo:row.tipo,custom:true});
      }
      saveLocal(); render(false);
    }
  }
}
function needSupabase(){ if(!supabase){ banner("Login ainda não configurado neste deploy — modo visitante com dados neste aparelho."); return true; } return false; }
function profileMsg(msg){ $("profile-msg").textContent = msg; }

/* Abrir/fechar dialogos */
document.querySelectorAll("[data-close]").forEach(b =>
  b.addEventListener("click", () => b.closest("dialog")?.close()));
$("btn-auth").addEventListener("click",()=>{ showAuthView("login"); $("dlg-auth").showModal(); });
/* Menu flutuante do perfil */
function closeProfileMenu(){ const m=$("profile-menu"); if(m) m.hidden=true; $("btn-profile")?.setAttribute("aria-expanded","false"); }
function openProfileMenu(){ const m=$("profile-menu"); if(!m||!user) return; m.hidden=false; $("btn-profile").setAttribute("aria-expanded","true");
  m.querySelector(".profile-menu-item")?.focus(); }
$("btn-profile").addEventListener("click",(e)=>{ e.stopPropagation(); if(!user) return;
  $("profile-menu").hidden ? openProfileMenu() : closeProfileMenu(); });
document.addEventListener("click",(e)=>{ if(!$("profile-menu").hidden && !e.target.closest(".profile-menu-wrap")) closeProfileMenu(); });
document.addEventListener("keydown",(e)=>{ if(e.key==="Escape" && !$("profile-menu").hidden){ closeProfileMenu(); $("btn-profile").focus(); } });
$("profile-menu").addEventListener("keydown",(e)=>{
  const items=[...$("profile-menu").querySelectorAll(".profile-menu-item")];
  const i=items.indexOf(document.activeElement); if(i<0) return;
  if(e.key==="ArrowDown"){ e.preventDefault(); items[(i+1)%items.length].focus(); }
  if(e.key==="ArrowUp"){ e.preventDefault(); items[(i-1+items.length)%items.length].focus(); }
  if(e.key==="Home"){ e.preventDefault(); items[0].focus(); }
  if(e.key==="End"){ e.preventDefault(); items[items.length-1].focus(); }
});
document.querySelectorAll("[data-menu-action]").forEach(btn=>btn.addEventListener("click",()=>{
  const action=btn.dataset.menuAction; closeProfileMenu(); if(!user) return;
  if(action==="dados"){ profileMsg(""); $("dlg-profile").showModal(); }
  else if(action==="editar"){ profileMsg(""); $("dlg-profile").showModal(); setTimeout(()=>$("pf-name").focus(),50); }
  else if(action==="tema"){ applyTheme(currentTheme()==="claro" ? "escuro" : "claro"); $("btn-profile").focus(); }
  else if(action==="exportar"){ $("btn-export-data")?.click(); }
  else if(action==="sair"){ $("btn-logout")?.click(); }
}));
$("btn-theme").addEventListener("click",()=> applyTheme(currentTheme()==="claro" ? "escuro" : "claro"));
$("btn-appearance")?.addEventListener("click",()=>{ syncAppearanceUI(); $("dlg-appearance")?.showModal(); });
document.querySelectorAll("[data-color-option]").forEach(b=>b.addEventListener("click",()=>applyColorTheme(b.dataset.colorOption)));
document.querySelectorAll("[data-mode-option]").forEach(b=>b.addEventListener("click",()=>applyTheme(b.dataset.modeOption)));

/* Entrar */
$("btn-google").addEventListener("click",async()=>{ if(needSupabase())return;
  const { error } = await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.href}});
  if(error) $("auth-msg").textContent = authErrorPt(error); });
$("form-login").addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase())return;
  const email=$("auth-email").value.trim(), password=$("auth-pass").value;
  try{ localStorage.setItem("cineradar_remember",$("auth-remember").checked?"1":"0"); }catch{}
  if(!email || !password){ $("auth-msg").textContent="Preencha e-mail e senha para entrar."; return; }
  const { error } = await supabase.auth.signInWithPassword({email,password});
  $("auth-msg").textContent = error ? authErrorPt(error) : "Login feito!";
  if(!error) $("dlg-auth").close(); });

/* Cadastro em etapas: dados -> confirmacao -> sucesso */
let pendingSignup = null;
$("btn-go-signup").addEventListener("click",()=>{ $("signup-msg").textContent=""; showAuthView("signup"); $("su-name").focus(); });
$("btn-back-login").addEventListener("click",()=> showAuthView("login"));
$("form-signup").addEventListener("submit",(e)=>{
  e.preventDefault();
  const name=$("su-name").value.trim(), email=$("su-email").value.trim();
  const pass=$("su-pass").value, pass2=$("su-pass2").value;
  const fail = m => { $("signup-msg").textContent=m; };
  validateSignupField("su-name"); validateSignupField("su-email"); validateSignupField("su-pass"); validateSignupField("su-pass2"); validateSignupField("su-terms");
  if(name.length < 2) return fail("Confira o nome de exibição.");
  if(!emailOk(email)) return fail("Confira o e-mail informado.");
  if(!passwordOk(pass)) return fail("A senha precisa ter 8+ caracteres, com letras e números.");
  if(pass !== pass2) return fail("As senhas não conferem.");
  if(!$("su-terms").checked) return fail("Para criar a conta, aceite os Termos e a Política de privacidade.");
  pendingSignup = { name, email, password: pass };
  $("cf-name").textContent = name;
  $("cf-email").textContent = email;
  $("cf-pass").textContent = "•".repeat(Math.min(pass.length, 16));
  $("confirm-msg").textContent = "";
  showAuthView("confirm");
  $("btn-confirm-signup").focus();
});
$("btn-back-signup").addEventListener("click",()=> showAuthView("signup"));
$("btn-confirm-signup").addEventListener("click",async()=>{
  if(!pendingSignup) return showAuthView("signup");
  if(needSupabase()) return;
  const btn=$("btn-confirm-signup"); btn.disabled=true; btn.textContent="Criando conta…";
  const { data, error } = await supabase.auth.signUp({
    email: pendingSignup.email, password: pendingSignup.password,
    options: { data: { display_name: pendingSignup.name, theme: currentTheme(), color_theme: currentColorTheme() } }
  });
  btn.disabled=false; btn.textContent="Confirmar e criar conta";
  if(error){ $("confirm-msg").textContent = authErrorPt(error); return; }
  const needsConfirm = !data.session;
  $("success-msg").textContent = needsConfirm
    ? `Se o cadastro foi aceito, enviamos um link de confirmação para ${pendingSignup.email}. Abra o e-mail (confira também spam/lixo eletrônico), confirme e depois volte para entrar. Se já tinha conta, use Entrar ou Esqueci minha senha.`
    : `Bem-vindo(a), ${pendingSignup.name}! Sua conta já está ativa e você já entrou.`;
  $("btn-success-login").textContent = needsConfirm ? "Ir para entrar" : "Começar a usar";
  pendingSignup = null;
  showAuthView("success");
});
$("btn-success-login").addEventListener("click",()=>{
  if(user) $("dlg-auth").close(); else showAuthView("login");
});

/* Perfil: modificar os proprios dados */
$("form-profile-name").addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase()||!user)return;
  const name=$("pf-name").value.trim();
  if(name.length < 2) return profileMsg("Informe um nome com pelo menos 2 caracteres.");
  const { data, error } = await supabase.auth.updateUser({ data: { display_name: name } });
  if(error) return profileMsg(authErrorPt(error));
  await setUser(data.user); profileMsg("Nome atualizado!"); });
$("form-profile-email").addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase()||!user)return;
  const email=$("pf-email").value.trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return profileMsg("Informe um e-mail válido.");
  if(email === user.email) return profileMsg("Esse já é o e-mail atual da sua conta.");
  const { error } = await supabase.auth.updateUser({ email });
  profileMsg(error ? authErrorPt(error)
    : `Enviamos um link de confirmação para ${email}. O e-mail novo só passa a valer depois que você confirmar pelo link.`); });
$("form-profile-pass").addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase()||!user)return;
  const pass=$("pf-pass").value, pass2=$("pf-pass2").value;
  if(!passwordOk(pass)) return profileMsg("A nova senha precisa ter 8+ caracteres, com letras e números.");
  if(pass !== pass2) return profileMsg("As senhas não conferem. Digite a mesma senha nos dois campos.");
  const { error } = await supabase.auth.updateUser({ password: pass });
  if(error) return profileMsg(authErrorPt(error));
  $("pf-pass").value=""; $("pf-pass2").value="";
  profileMsg("Senha trocada com sucesso!"); });
$("pf-theme").addEventListener("change",()=> applyTheme($("pf-theme").value));
$("btn-logout").addEventListener("click",async()=>{
  if(supabase) await supabase.auth.signOut();
  clearLocalUserData(); await setUser(null);
  $("dlg-profile").close(); banner("Você saiu da conta e os dados pessoais foram removidos deste aparelho. Modo visitante ativo."); });


/* ---------- Fluxos completos de conta ---------- */
function validateSignupField(id){
  const el=$(id), err=$("err-"+id); if(!el||!err) return true;
  let msg="";
  if(id==="su-name" && el.value.trim().length<2) msg="Use pelo menos 2 caracteres.";
  if(id==="su-email" && el.value && !emailOk(el.value)) msg="E-mail inválido. Confira a digitação.";
  if(id==="su-pass" && el.value && !passwordOk(el.value)) msg="Use 8+ caracteres, com letras e números.";
  if(id==="su-pass2" && el.value && el.value!==$("su-pass").value) msg="As senhas não conferem.";
  if(id==="su-terms" && !el.checked) msg="Aceite os Termos e a Privacidade para continuar.";
  err.textContent=msg; el.setAttribute("aria-invalid",String(!!msg)); return !msg;
}
for(const id of ["su-name","su-email","su-pass","su-pass2","su-terms"]){
  $(id)?.addEventListener("input",()=>{ validateSignupField(id); if(id==="su-pass"){ paintStrength("su-pass","su-strength","su-pass-hint"); validateSignupField("su-pass2"); } });
  $(id)?.addEventListener("change",()=>validateSignupField(id));
}
$("pf-pass")?.addEventListener("input",()=>paintStrength("pf-pass","pf-strength","pf-strength-label"));
$("reset-pass")?.addEventListener("input",()=>paintStrength("reset-pass","reset-strength","reset-strength-label"));
document.querySelectorAll("[data-toggle-pass]").forEach(btn=>btn.addEventListener("click",()=>{
  const input=$(btn.dataset.togglePass); if(!input) return;
  const show=input.type==="password"; input.type=show?"text":"password";
  btn.textContent=show?"Ocultar":"Mostrar"; btn.setAttribute("aria-label",show?"Ocultar senha":"Mostrar senha"); input.focus();
}));
document.querySelectorAll("[data-go-login]").forEach(b=>b.addEventListener("click",()=>showAuthView("login")));
$("btn-go-forgot")?.addEventListener("click",()=>{ $("forgot-email").value=$("auth-email").value; showAuthView("forgot"); $("forgot-email").focus(); });
$("btn-go-resend")?.addEventListener("click",()=>{ $("resend-email").value=$("auth-email").value; showAuthView("resend"); $("resend-email").focus(); });
$("form-forgot")?.addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase())return;
  const email=$("forgot-email").value.trim();
  if(!emailOk(email)){ $("forgot-msg").textContent="Informe um e-mail válido."; return; }
  await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  $("forgot-msg").textContent="Se houver uma conta com esse e-mail, enviaremos um link de recuperação. Confira também spam/lixo eletrônico.";
});
$("form-resend")?.addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase())return;
  const email=$("resend-email").value.trim();
  if(!emailOk(email)){ $("resend-msg").textContent="Informe um e-mail válido."; return; }
  await supabase.auth.resend({type:"signup",email,options:{emailRedirectTo:location.origin+location.pathname}});
  $("resend-msg").textContent="Se a confirmação ainda for necessária, reenviamos o link. Confira também spam/lixo eletrônico.";
});
$("form-reset")?.addEventListener("submit",async(e)=>{ e.preventDefault(); if(needSupabase())return;
  const pass=$("reset-pass").value,pass2=$("reset-pass2").value;
  if(!passwordOk(pass)){ $("reset-msg").textContent="Use 8+ caracteres, com letras e números."; return; }
  if(pass!==pass2){ $("reset-msg").textContent="As senhas não conferem."; return; }
  const {error}=await supabase.auth.updateUser({password:pass});
  if(error){ $("reset-msg").textContent=authErrorPt(error); return; }
  $("reset-pass").value=""; $("reset-pass2").value="";
  history.replaceState(null,"",location.pathname);
  $("dlg-auth").close(); banner("Senha atualizada com sucesso. Você já está na sua conta.");
});
$("btn-export-data")?.addEventListener("click",async()=>{
  if(!user){ profileMsg("Entre na conta para exportar seus dados."); return; }
  let rows=Object.entries(overrides).map(([item_id,v])=>({item_id,...v}));
  if(supabase){ const {data,error}=await supabase.from("user_items").select("*").eq("user_id",user.id);
    if(!error&&data) rows=data; }
  const payload={exportado_em:new Date().toISOString(),conta:{nome:displayName(user),email:user.email},itens:rows};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="cineradar-meus-dados.json"; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000); profileMsg("Arquivo com seus dados gerado.");
});
$("btn-delete-account")?.addEventListener("click",async()=>{
  if(!user||needSupabase()) return;
  if($("delete-confirm").value.trim()!=="EXCLUIR"){ profileMsg("Digite EXCLUIR para confirmar a exclusão."); return; }
  const btn=$("btn-delete-account"); btn.disabled=true; btn.textContent="Excluindo…";
  const {error}=await supabase.from("user_items").delete().eq("user_id",user.id);
  if(error){ btn.disabled=false; btn.textContent="Excluir meus dados e conta"; profileMsg("Não foi possível excluir agora. Tente de novo em instantes."); return; }
  await supabase.auth.signOut(); clearLocalUserData(); await setUser(null);
  $("dlg-profile").close();
  banner("Seus dados do CineRadar foram apagados e a sessão encerrada. A remoção definitiva do registro de login é concluída pelo administrador do serviço.");
});

/* ---------- Adicionar título ---------- */
$("btn-add").addEventListener("click",()=>$("dlg-add").showModal());
async function addTitle(data){
  const id = slug(data.titulo);
  if(items.some(i=>i.id===id)){ banner("Esse título já está no seu catálogo."); return; }
  /* Adicionar ja completo: procura nas APIs e preenche capa, sinopse (pt-BR
     preferencial), ano e generos que faltarem, sem o usuario completar na mao. */
  let full={...data};
  const missing=!full.poster||!full.sinopse||!full.ano||!(full.generos||[]).length;
  if(missing){
    banner(`Buscando informações de "${data.titulo}" nas APIs…`);
    /* Preenchimento automático só com correspondência estrita e sem
       ambiguidade; sem match confiável fica placeholder (nunca res[0]). */
    const res=await searchApis(data.tipo,data.titulo,{ano:data.ano||null,strict:true});
    const hit=pickBestMatch({titulo:data.titulo,ano:data.ano||null,tipo:data.tipo},res);
    if(hit) full={...hit,...Object.fromEntries(Object.entries(full).filter(([,v])=>v!=null&&v!==""&&!(Array.isArray(v)&&!v.length))),
      titulo:data.titulo,tipo:data.tipo,
      sinopse:hit.fonte?.includes("pt-BR")?hit.sinopse:(full.sinopse||hit.sinopse),
      poster:full.poster||hit.poster,ano:full.ano||hit.ano,
      generos:(full.generos||[]).length?full.generos:hit.generos};
  }
  const item={id,titulo:full.titulo,tipo:full.tipo,custom:true};
  items.unshift(item);
  overrides[id]={titulo:full.titulo,tipo:full.tipo,ano:full.ano??null,generos:full.generos||[],
    sinopse:full.sinopse||null,poster:safeApiPoster(full.poster),custom:true,status:"quero_assistir"};
  await persist(item); render(); $("dlg-add").close();
  banner(full.poster||full.sinopse
    ? `"${full.titulo}" adicionado já completo. Confira e ajuste se quiser.`
    : `"${full.titulo}" adicionado. Não achei capa/sinopse nas APIs; ficou com placeholder.`);
  openDetail(id);
}
$("btn-search-api").addEventListener("click",async()=>{
  const title=$("add-title").value.trim(), tipo=$("add-type").value;
  const box=$("add-results"); box.replaceChildren();
  if(!title) return;
  box.textContent="Buscando…";
  /* Lista manual: quem escolhe é o usuário, então mostramos candidatos
     próximos — mas adulto/desambiguação/capa fora da allowlist já foram
     removidos, e nada é aplicado automaticamente sem o clique dele. */
  const res=await searchApis(tipo,title,{strict:false});
  box.replaceChildren();
  if(!res.length){ box.textContent="Nada encontrado nas APIs. Adicione manualmente."; return; }
  for(const r of res){
    const b=document.createElement("button"); b.type="button"; b.className="result";
    const rp=safePoster(r.poster); if(rp){ const img=document.createElement("img"); img.src=rp; img.alt=`Capa de ${r.titulo}`; img.loading="lazy"; img.decoding="async"; img.referrerPolicy="no-referrer"; b.appendChild(img); } else b.appendChild(posterPlaceholder(r,"mini"));
    const span=document.createElement("span"); span.textContent=`${r.titulo}${r.ano?` (${r.ano})`:""} · ${r.fonte}`;
    b.appendChild(span); b.addEventListener("click",()=>addTitle(r)); box.appendChild(b);
  }
});
$("btn-add-manual").addEventListener("click",()=>{
  const title=$("add-title").value.trim(); if(!title) return;
  addTitle({titulo:title,tipo:$("add-type").value,ano:null,generos:[],sinopse:null,poster:null});
});


/* ---------- Detalhes / atalhos ---------- */
$("detail-status").addEventListener("change",e=>updateDetail({status:e.target.value},"Status salvo."));
$("detail-plus").addEventListener("click",()=>{ const item=currentDetail(); if(!item)return;
  updateDetail({episodio:(Number(item.episodio)||0)+1,status:"assistindo"},`Episódio ${(Number(item.episodio)||0)+1} marcado.`); });
for(const [id,key] of [["detail-season","temporada"],["detail-episode","episodio"]]){
  $(id).addEventListener("change",e=>{ const v=e.target.value===""?null:Math.max(0,Math.floor(Number(e.target.value)||0));
    updateDetail({[key]:v},"Progresso salvo."); });
}
$("detail-share").addEventListener("click",async()=>{ const item=currentDetail(); if(!item)return;
  const text=`${item.titulo}${item.ano?` (${item.ano})`:""} — ${typeLabel(item.tipo)} no meu CineRadar`;
  try{ if(navigator.share) await navigator.share({title:item.titulo,text,url:location.href});
    else { await navigator.clipboard.writeText(`${text}: ${location.href}`); $("detail-msg").textContent="Link copiado para compartilhar."; } }
  catch{} });
$("btn-continue").addEventListener("click",()=>{ $("f-status").value="assistindo"; $("f-sort").value="assistindo"; render(); $("grid").scrollIntoView?.({behavior:"smooth",block:"start"}); });
$("btn-clear-filters").addEventListener("click",()=>{ $("q").value=""; $("f-type").value="todos"; $("f-status").value="todos"; $("f-sort").value="titulo"; render(); });
document.addEventListener("keydown",e=>{
  const tag=document.activeElement?.tagName;
  if(e.key==="/" && !["INPUT","SELECT","TEXTAREA"].includes(tag) && !document.querySelector("dialog[open]")){ e.preventDefault(); $("q").focus(); }
});
function showSkeleton(){ const grid=$("grid"); grid.replaceChildren(...Array.from({length:12},()=>{ const d=document.createElement("div"); d.className="skeleton"; d.setAttribute("aria-hidden","true"); return d; })); }

/* ---------- Botões de metadados (criados via JS; index.html é de outra frente) ----------
   HTML equivalente, se o coordenador preferir mover p/ index.html depois:
   <button id="detail-rebuscar" class="pill sec" type="button">Rebuscar capa/sinopse</button>
   <button id="btn-clear-meta" class="pill sec" type="button">Limpar capas/sinopses antigas</button> */
(function installMetaButtons(){
  const share=$("detail-share");
  if(share && !$("detail-rebuscar")){
    const b=document.createElement("button");
    b.id="detail-rebuscar"; b.type="button"; b.className="pill sec";
    b.textContent="Rebuscar capa/sinopse";
    b.addEventListener("click",async()=>{
      if(!detailId) return;
      b.disabled=true; const old=b.textContent; b.textContent="Rebuscando…";
      $("detail-msg").textContent="Rebuscando capa e sinopse com conferência de título, ano e tipo…";
      try{
        const hit=await rebuscarMeta(detailId);
        $("detail-msg").textContent=hit
          ? `Capa/sinopse atualizadas${hit.fonte?` (${hit.fonte})`:""} com correspondência conferida.`
          : "Não achei correspondência confiável. Ficou sem capa/sinopse em vez de mostrar a errada.";
      }catch{
        $("detail-msg").textContent="A rebusca falhou agora. Tente de novo em instantes.";
      }finally{ b.disabled=false; b.textContent=old; }
    });
    share.before(b);
  }
  const add=$("btn-add");
  if(add && !$("btn-clear-meta")){
    const b=document.createElement("button");
    b.id="btn-clear-meta"; b.type="button"; b.className="pill sec";
    b.textContent="Limpar capas/sinopses antigas";
    b.title="Apaga só o cache de capas/sinopses buscadas nas APIs. Status, notas e episódios não são tocados.";
    b.addEventListener("click",()=>{
      const ok=confirm("Limpar as capas e sinopses buscadas nas APIs?\n\n"
        +"Isso apaga só o cache de metadados deste aparelho; capas que faltarem "
        +"serão rebuscadas com conferência de título/ano/tipo. Se alguma capa "
        +"errada antiga continuar num título, use 'Rebuscar capa/sinopse' nos detalhes dele.\n"
        +"Status, notas e episódios NÃO são apagados.");
      if(!ok) return;
      limparCacheMetadados();
      banner("Cache de capas/sinopses limpo. Status, notas e episódios foram mantidos.");
    });
    add.after(b);
  }
})();

/* Ripple M3 Expressive: delegado, só transform/opacity, respeita reduced-motion */
document.addEventListener("pointerdown", (e)=>{
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const host=e.target.closest(".pill,.nav-btn,.color-option,.card");
  if(!host) return;
  host.classList.add("ripple-host");
  const r=host.getBoundingClientRect(), d=Math.max(r.width,r.height);
  const span=document.createElement("span"); span.className="ripple";
  span.style.width=span.style.height=d+"px";
  span.style.left=(e.clientX-r.left-d/2)+"px"; span.style.top=(e.clientY-r.top-d/2)+"px";
  host.appendChild(span); setTimeout(()=>span.remove(), 560);
});

/* ---------- Boot ---------- */
for(const id of ["q","f-type","f-status","f-sort"])
  $(id).addEventListener(id==="q"?"input":"change",()=>render());
const goPage=(d)=>{ page+=d; animateCards=true; render(false); $("grid").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"}); };
$("btn-prev").addEventListener("click",()=>goPage(-1));
$("btn-next").addEventListener("click",()=>goPage(1));
let resizeTimer; window.addEventListener("resize",()=>{ clearTimeout(resizeTimer); resizeTimer=setTimeout(()=>render(false),250); });
$("btn-pick").addEventListener("click",()=>{
  const pool=items.map(merged).filter(i=>i.status==="quero_assistir");
  banner(pool.length?`Escolha de hoje: ${pool[Math.floor(Math.random()*pool.length)].titulo}`:"Nenhum título em 'Quero assistir'.");
});
(async()=>{ showSkeleton();
  try{
    const res=await fetch(CATALOG_URL,{cache:"no-store"});
    if(!res.ok) throw new Error("HTTP "+res.status);
    const data=await res.json();
    items=Array.isArray(data)?data:(data.itens||data.items||[]);
    for(const [id,ov] of Object.entries(overrides))
      if(ov.custom && !items.some(i=>i.id===id)) items.unshift({id,titulo:ov.titulo,tipo:ov.tipo,custom:true});
    $("sync-label").textContent=`Catálogo pra-assistir · ${items.length} títulos`;
  }catch(e){ banner("Não foi possível carregar o catálogo agora. Verifique sua conexão e recarregue a página."); }
  applyTheme(currentTheme(), { save:false, syncProfile:false });
  applyColorTheme(currentColorTheme(), { save:false, syncProfile:false });
  render();
  initSupabase().catch(e=>console.warn(e));
})();
