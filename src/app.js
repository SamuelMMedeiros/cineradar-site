import { SUPABASE_URL, SUPABASE_ANON_KEY, CATALOG_URL } from "./config.js";

const KEY_OV = "cineradar_ov_v3";
const KEY_META = "cineradar_meta_v2_ptbr";
const PAGE = 60;
const STATUS = { quero_assistir:"Quero assistir", assistindo:"Assistindo", ja_assisti:"Já assisti", abandonado:"Abandonado" };
const norm = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "titulo";
const $ = id => document.getElementById(id);
const load = (k,d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const cleanText = (v,max=2000) => String(v??"").replace(/[\u0000-\u001F\u007F]/g," ").trim().slice(0,max);
const safePoster = v => { try { const u=new URL(String(v||"")); return u.protocol==="https:" ? u.href : null; } catch { return null; } };
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v||"").trim());
function passwordScore(v){ let n=0; if(v.length>=8)n++; if(v.length>=12)n++; if(/[a-z]/.test(v)&&/[A-Z]/.test(v))n++; if(/\d/.test(v))n++; if(/[^A-Za-z0-9]/.test(v))n++; return Math.min(n,5); }
function passwordOk(v){ return v.length>=8 && /[A-Za-z]/.test(v) && /\d/.test(v); }
function paintStrength(inputId,barId,labelId){ const v=$(inputId)?.value||"",score=passwordScore(v),bar=$(barId);
  if(bar){ bar.style.width=(score*20)+"%"; bar.dataset.score=String(score); }
  const label=labelId?$(labelId):null; if(label) label.textContent=v?`Força da senha: ${["muito fraca","fraca","razoável","boa","forte","excelente"][score]}. Use 8+ caracteres, com letras e números.`:"Use 8+ caracteres, com letras e números."; }

let items = [], user = null, supabase = null, shown = PAGE, filtered = [];
let overrides = load(KEY_OV, {});
let metaCache = load(KEY_META, {});

function banner(msg){ const el=$("banner"); el.textContent=msg; el.hidden=!msg; }
function saveLocal(){ localStorage.setItem(KEY_OV, JSON.stringify(overrides)); }
function saveMeta(){ try{ localStorage.setItem(KEY_META, JSON.stringify(metaCache)); }catch{} }

/* ---------- Tema claro/escuro ---------- */
const KEY_THEME = "cineradar_theme";

const ICON_SUN = '<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';
function currentTheme(){ return document.documentElement.dataset.theme === "claro" ? "claro" : "escuro"; }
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
  if (syncProfile && supabase && user && user.user_metadata?.theme !== t){
    supabase.auth.updateUser({ data: { theme: t } }).catch(()=>{});
  }
}


function merged(item){
  const ov = overrides[item.id] || {}, meta = metaCache[item.id] || {};
  return { ...item, ...meta, ...ov,
    status: ov.status ?? item.status ?? "quero_assistir",
    nota: ov.nota ?? item.nota ?? null,
    temporada: ov.temporada ?? item.progresso?.temporada ?? null,
    episodio: ov.episodio ?? item.progresso?.episodio ?? null,
    generos: ov.generos ?? meta.generos ?? item.generos ?? [],
    sinopse: ov.sinopse ?? meta.sinopse ?? item.sinopse ?? null,
    poster: ov.poster ?? meta.poster ?? item.poster ?? null,
    ano: ov.ano ?? meta.ano ?? item.ano ?? null };
}

async function persist(item){
  const m = merged(item);
  overrides[item.id] = { ...(overrides[item.id]||{}), titulo:m.titulo, tipo:m.tipo, status:m.status,
    nota:m.nota, temporada:m.temporada, episodio:m.episodio, ano:m.ano, generos:m.generos,
    sinopse:m.sinopse, poster:m.poster, custom: !!m.custom };
  saveLocal();
  if (supabase && user){
    const { error } = await supabase.from("user_items").upsert({
      user_id:user.id, item_id:item.id, titulo:m.titulo, tipo:m.tipo, status:m.status,
      temporada:m.temporada, episodio:m.episodio, nota:m.nota, ano:m.ano,
      generos:(m.generos||[]).slice(0,12).map(g=>cleanText(g,60)), sinopse:cleanText(m.sinopse,4000)||null, poster:safePoster(m.poster), custom:!!m.custom,
      atualizado_em:new Date().toISOString()
    }, { onConflict:"user_id,item_id" });
    if (error) banner("Salvo neste aparelho; a sincronização falhou. Verifique sua conexão e entre novamente se persistir.");
  }
}

/* ---------- APIs gratuitas sem chave ---------- */
const stripHtml = s => cleanText(new DOMParser().parseFromString(String(s||""),"text/html").body.textContent,4000);
async function searchAniList(title){
  const q = `query($s:String){Page(perPage:5){media(search:$s,type:ANIME){title{romaji english} description(asHtml:false) genres seasonYear coverImage{large}}}}`;
  const r = await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:q,variables:{s:title}})});
  const j = await r.json();
  return (j.data?.Page?.media||[]).map(m=>({titulo:m.title.english||m.title.romaji,tipo:"anime",ano:m.seasonYear||null,generos:m.genres||[],sinopse:stripHtml(m.description)||null,poster:m.coverImage?.large||null,fonte:"AniList"}));
}
async function searchJikan(title){
  const r = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=5`);
  const j = await r.json();
  return (j.data||[]).map(m=>({titulo:m.title_english||m.title,tipo:"anime",ano:m.year||null,generos:(m.genres||[]).map(g=>g.name),sinopse:m.synopsis||null,poster:m.images?.jpg?.large_image_url||null,fonte:"Jikan"}));
}
async function searchTVMaze(title){
  const r = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(title)}`);
  const j = await r.json();
  return (j||[]).slice(0,5).map(x=>x.show).map(m=>({titulo:m.name,tipo:"serie",ano:m.premiered?Number(m.premiered.slice(0,4)):null,generos:m.genres||[],sinopse:stripHtml(m.summary)||null,poster:m.image?.medium||null,fonte:"TVMaze"}));
}
const GENRE_PT={action:"Ação",adventure:"Aventura",comedy:"Comédia",drama:"Drama",fantasy:"Fantasia",
  horror:"Terror",mystery:"Mistério",romance:"Romance","sci-fi":"Ficção científica","science fiction":"Ficção científica",
  thriller:"Suspense",animation:"Animação",crime:"Crime",documentary:"Documentário",family:"Família",
  history:"História",music:"Música",war:"Guerra",western:"Faroeste",supernatural:"Sobrenatural",
  psychological:"Psicológico","slice of life":"Slice of life",sports:"Esporte",mecha:"Mecha",school:"Escolar"};
const genrePt=g=>GENRE_PT[norm(g).replace(/-/g," ")]||cleanText(g,60);
async function searchWikipedia(title,tipo="filme"){
  const suffix={filme:" filme",serie:" série de televisão",anime:" anime",outro:""}[tipo]??"";
  const q=new URLSearchParams({action:"query",format:"json",origin:"*",generator:"search",
    gsrsearch:title+suffix,gsrlimit:"5",prop:"pageimages|extracts",exintro:"1",explaintext:"1",pithumbsize:"600"});
  const r=await fetch("https://pt.wikipedia.org/w/api.php?"+q);
  const j=await r.json();
  return Object.values(j.query?.pages||{})
    .filter(p=>!/desambiguação/.test(p.title))
    .map(p=>({titulo:p.title.replace(/ \((filme|série de televisão|anime|mangá)\)$/,""),tipo,
      ano:Number((p.extract||"").match(/(?:filme|série|anime) de (\d{4})/)?.[1])||null,generos:[],
      sinopse:p.extract||null,poster:p.thumbnail?.source||null,fonte:"Wikipedia (pt-BR)"}));
}
/* Sinopse pt-BR preferencial: tenta Wikipedia pt e so troca se o titulo casar bem.
   Nunca inventa sinopse; sem fonte pt, mantem a original (ingles). */
function titleMatch(a,b){
  const x=norm(a).replace(/\(.*?\)/g,"").trim(), y=norm(b).replace(/\(.*?\)/g,"").trim();
  return !!x&&!!y&&(x===y||x.includes(y)||y.includes(x));
}
async function preferPtBr(result){
  if(!result||result.fonte?.includes("pt-BR")) return result;
  try{
    const wiki=await searchWikipedia(result.titulo,result.tipo);
    const hit=wiki.find(w=>w.sinopse&&w.sinopse.length>40&&titleMatch(w.titulo,result.titulo));
    if(hit) return {...result,sinopse:hit.sinopse,poster:result.poster||hit.poster,
      ano:result.ano||hit.ano,fonte:`${result.fonte} + Wikipedia (pt-BR)`};
  }catch{}
  return result;
}
function sanitizeResults(list,tipo){ return (list||[]).map(r=>({titulo:cleanText(r.titulo,180),tipo:["filme","serie","anime","outro"].includes(r.tipo)?r.tipo:tipo,ano:Number.isInteger(r.ano)&&r.ano>1800&&r.ano<2200?r.ano:null,generos:(r.generos||[]).slice(0,12).map(genrePt),sinopse:cleanText(r.sinopse,4000)||null,poster:safePoster(r.poster),fonte:cleanText(r.fonte,40)})).filter(r=>r.titulo); }
/* Ordem das fontes (sinopse pt-BR primeiro, sem inventar nada):
   filme: Wikipedia pt-BR -> TVMaze/AniList se nada achar
   serie: TVMaze (capa/metadados) com sinopse trocada pela Wikipedia pt-BR quando casa
   anime: AniList -> Jikan (capa/metadados) com sinopse pt-BR da Wikipedia quando casa
   Sem fonte pt-BR, mantem a sinopse original em ingles. Generos sao traduzidos. */
async function searchApis(tipo,title){
  try{
    if(tipo==="filme"){
      const wiki=sanitizeResults(await searchWikipedia(title,"filme"),tipo);
      if(wiki.length) return wiki;
      return sanitizeResults(await searchTVMaze(title),tipo);
    }
    if(tipo==="serie"){
      const tv=sanitizeResults(await searchTVMaze(title),tipo);
      if(!tv.length) return sanitizeResults(await searchWikipedia(title,"serie"),tipo);
      return Promise.all(tv.map(preferPtBr));
    }
    if(tipo==="anime"){
      const a=await searchAniList(title);
      const list=sanitizeResults(a.length?a:await searchJikan(title),tipo);
      if(!list.length) return sanitizeResults(await searchWikipedia(title,"anime"),tipo);
      return Promise.all(list.map(preferPtBr));
    }
    const [a,b,c]=await Promise.allSettled([searchWikipedia(title,"outro"),searchTVMaze(title),searchAniList(title)]);
    const mixed=sanitizeResults([a,b,c].flatMap(x=>x.status==="fulfilled"?x.value:[]).slice(0,5),tipo);
    return Promise.all(mixed.map(preferPtBr));
  }catch{ return []; }
}

/* Enriquecimento lazy: concorrência limitada + cache persistente (positivo e negativo) */
const enrichSeen = new Set();
const enrichPending = [];
let enrichActive = 0;
const ENRICH_CONCURRENCY = 4;
const ENRICH_TTL = 7*24*60*60*1000;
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
async function enrichCard(card){
  const id = card.dataset.id; if(!id) return;
  const item = items.find(i=>i.id===id); if(!item) return;
  const cached = metaCache[id];
  if(cached?.miss && Date.now()-(cached.checkedAt||0)<ENRICH_TTL) return;
  const m = merged(item); if(m.poster && m.sinopse) return;
  const res = await searchApis(m.tipo, m.titulo);
  const hit = res.find(r=>norm(r.titulo)===norm(m.titulo)) || res[0];
  if(!hit){ metaCache[id]={...(cached||{}),miss:true,checkedAt:Date.now()}; saveMeta(); return; }
  metaCache[id] = { poster:safePoster(hit.poster), sinopse:cleanText(hit.sinopse,4000)||null, ano:hit.ano, generos:hit.generos, checkedAt:Date.now() };
  saveMeta();
  const thumb = card.querySelector(".thumb"), syn = card.querySelector(".syn"), gen=card.querySelector(".genres");
  if(hit.poster && thumb && !thumb.querySelector("img")){ const img=document.createElement("img"); img.src=safePoster(hit.poster); img.alt=`Capa de ${m.titulo}`; img.loading="lazy"; img.decoding="async"; img.referrerPolicy="no-referrer"; thumb.prepend(img); thumb.querySelector(".poster-placeholder")?.remove(); }
  if(hit.sinopse && syn) syn.textContent = hit.sinopse;
  if(hit.generos?.length && gen && !gen.textContent.includes("·")) gen.textContent=[hit.ano||null,hit.generos.slice(0,2).join(" · ")].filter(Boolean).join(" · ");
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
function card(item){
  const el=document.createElement("article"); el.className="card"; el.dataset.id=item.id;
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
  if(reset) shown=PAGE;
  computeFiltered();
  const grid=$("grid"); grid.replaceChildren(...filtered.slice(0,shown).map(card));
  $("pager-label").textContent=`${Math.min(shown,filtered.length)} de ${filtered.length}`;
  $("btn-more").hidden = shown>=filtered.length;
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
    options: { data: { display_name: pendingSignup.name, theme: currentTheme() } }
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
    banner(`Buscando informações de "${data.titulo}" nas APIs gratuitas…`);
    const res=await searchApis(data.tipo,data.titulo);
    const hit=res.find(r=>titleMatch(r.titulo,data.titulo))||res[0];
    if(hit) full={...hit,...Object.fromEntries(Object.entries(full).filter(([,v])=>v!=null&&v!==""&&!(Array.isArray(v)&&!v.length))),
      titulo:data.titulo,tipo:data.tipo,
      sinopse:hit.fonte?.includes("pt-BR")?hit.sinopse:(full.sinopse||hit.sinopse),
      poster:full.poster||hit.poster,ano:full.ano||hit.ano,
      generos:(full.generos||[]).length?full.generos:hit.generos};
  }
  const item={id,titulo:full.titulo,tipo:full.tipo,custom:true};
  items.unshift(item);
  overrides[id]={titulo:full.titulo,tipo:full.tipo,ano:full.ano??null,generos:full.generos||[],
    sinopse:full.sinopse||null,poster:safePoster(full.poster),custom:true,status:"quero_assistir"};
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
  const res=await searchApis(tipo,title);
  box.replaceChildren();
  if(!res.length){ box.textContent="Nada encontrado nas APIs gratuitas. Adicione manualmente."; return; }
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

/* ---------- Boot ---------- */
for(const id of ["q","f-type","f-status","f-sort"])
  $(id).addEventListener(id==="q"?"input":"change",()=>render());
$("btn-more").addEventListener("click",()=>{ shown+=PAGE; render(false); });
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
  render();
  initSupabase().catch(e=>console.warn(e));
})();
