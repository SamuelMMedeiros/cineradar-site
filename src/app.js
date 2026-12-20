import { SUPABASE_URL, SUPABASE_ANON_KEY, CATALOG_URL } from "./config.js";

const KEY_OV = "cineradar_ov_v3";
const KEY_META = "cineradar_meta_v1";
const PAGE = 60;
const STATUS = { quero_assistir:"Quero assistir", assistindo:"Assistindo", ja_assisti:"Já assisti", abandonado:"Abandonado" };
const norm = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "titulo";
const $ = id => document.getElementById(id);
const load = (k,d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

let items = [], user = null, supabase = null, shown = PAGE, filtered = [];
let overrides = load(KEY_OV, {});
let metaCache = load(KEY_META, {});

function banner(msg){ const el=$("banner"); el.textContent=msg; el.hidden=!msg; }
function saveLocal(){ localStorage.setItem(KEY_OV, JSON.stringify(overrides)); }
function saveMeta(){ try{ localStorage.setItem(KEY_META, JSON.stringify(metaCache)); }catch{} }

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
      generos:m.generos||[], sinopse:m.sinopse, poster:m.poster, custom:!!m.custom,
      atualizado_em:new Date().toISOString()
    }, { onConflict:"user_id,item_id" });
    if (error) banner("Salvo neste aparelho; sincronização falhou: "+error.message);
  }
}

/* ---------- APIs gratuitas sem chave ---------- */
const stripHtml = s => { const d=document.createElement("div"); d.innerHTML=s||""; return d.textContent.trim(); };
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
async function searchWikipedia(title){
  const q=new URLSearchParams({action:"query",format:"json",origin:"*",generator:"search",
    gsrsearch:title+" filme",gsrlimit:"5",prop:"pageimages|extracts",exintro:"1",explaintext:"1",pithumbsize:"600"});
  const r=await fetch("https://pt.wikipedia.org/w/api.php?"+q);
  const j=await r.json();
  return Object.values(j.query?.pages||{})
    .filter(p=>!/desambiguação/.test(p.title))
    .map(p=>({titulo:p.title.replace(/ \(filme\)$/,""),tipo:"filme",
      ano:Number((p.extract||"").match(/filme de (\d{4})/)?.[1])||null,generos:[],
      sinopse:p.extract||null,poster:p.thumbnail?.source||null,fonte:"Wikipedia"}));
}
async function searchApis(tipo,title){
  try{
    if(tipo==="anime"){ const a=await searchAniList(title); return a.length?a:await searchJikan(title); }
    if(tipo==="serie") return await searchTVMaze(title);
    if(tipo==="filme") return await searchWikipedia(title);
    const [a,b,c]=await Promise.allSettled([searchWikipedia(title),searchTVMaze(title),searchAniList(title)]);
    return [a,b,c].flatMap(x=>x.status==="fulfilled"?x.value:[]).slice(0,5);
  }catch{ return []; }
}

/* Enriquecimento lazy dos cards visíveis, com cache */
const enrichQueue = new Set();
const io = new IntersectionObserver(entries=>{
  for(const e of entries){ if(e.isIntersecting){ io.unobserve(e.target); enrichCard(e.target); } }
},{rootMargin:"200px"});
async function enrichCard(card){
  const id = card.dataset.id; if(!id || enrichQueue.has(id)) return; enrichQueue.add(id);
  const item = items.find(i=>i.id===id); if(!item) return;
  const m = merged(item); if(m.poster && m.sinopse) return;
  const res = await searchApis(m.tipo, m.titulo);
  const hit = res.find(r=>norm(r.titulo)===norm(m.titulo)) || res[0];
  if(!hit) return;
  metaCache[id] = { poster:hit.poster, sinopse:hit.sinopse, ano:hit.ano, generos:hit.generos };
  saveMeta();
  const thumb = card.querySelector(".thumb"), syn = card.querySelector(".syn");
  if(hit.poster && !thumb.querySelector("img")){ const img=document.createElement("img"); img.src=hit.poster; img.alt=m.titulo; img.loading="lazy"; thumb.prepend(img); }
  if(hit.sinopse && syn) syn.textContent = hit.sinopse;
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
    .sort((a,b)=> sort==="nota" ? (Number(b.nota)||0)-(Number(a.nota)||0)
      : sort==="ano" ? (Number(b.ano)||0)-(Number(a.ano)||0)
      : String(a.titulo).localeCompare(String(b.titulo),"pt-BR"));
}
function card(item){
  const el=document.createElement("article"); el.className="card"; el.dataset.id=item.id;
  const thumb=document.createElement("div"); thumb.className="thumb";
  if(item.poster && /^https:\/\//.test(item.poster)){ const img=document.createElement("img"); img.src=item.poster; img.alt=item.titulo; img.loading="lazy"; thumb.appendChild(img); }
  else { const ph=document.createElement("div"); ph.className="placeholder"; ph.textContent="🎬"; thumb.appendChild(ph); }
  const kind=document.createElement("span"); kind.className="tag kind"; kind.textContent=item.tipo;
  const sel=document.createElement("select"); sel.className="status-select"; sel.setAttribute("aria-label",`Status de ${item.titulo}`);
  for(const [v,label] of Object.entries(STATUS)){ const o=document.createElement("option"); o.value=v; o.textContent=label; o.selected=item.status===v; sel.appendChild(o); }
  sel.addEventListener("change",async()=>{ overrides[item.id]={...(overrides[item.id]||{}),status:sel.value}; await persist(item); render(false); });
  thumb.append(kind,sel);
  const body=document.createElement("div"); body.className="body";
  const h=document.createElement("h2"); h.textContent=item.titulo+(item.ano?` (${item.ano})`:"");
  const syn=document.createElement("p"); syn.className="syn"; syn.textContent=item.sinopse||"Buscando sinopse…";
  const gen=document.createElement("p"); gen.className="genres"; gen.textContent=(item.generos||[]).slice(0,3).join(" · ");
  const foot=document.createElement("div"); foot.className="foot";
  const stars=document.createElement("div"); stars.className="stars";
  for(let n=1;n<=5;n++){ const b=document.createElement("button"); b.type="button"; b.textContent="★";
    b.className=Number(item.nota)>=n?"on":""; b.setAttribute("aria-label",`Nota ${n} para ${item.titulo}`);
    b.addEventListener("click",async()=>{ overrides[item.id]={...(overrides[item.id]||{}),nota:n}; await persist(item); render(false); });
    stars.appendChild(b); }
  foot.appendChild(stars);
  if(item.tipo==="serie"||item.tipo==="anime"){
    const ep=document.createElement("button"); ep.type="button"; ep.className="ep-btn";
    ep.textContent=item.episodio?`Ep ${item.episodio} +1`:"+1 Ep";
    ep.addEventListener("click",async()=>{ overrides[item.id]={...(overrides[item.id]||{}),episodio:(Number(item.episodio)||0)+1,status:"assistindo"}; await persist(item); render(false); });
    foot.appendChild(ep);
  }
  body.append(h,gen,syn,foot); el.append(thumb,body);
  if(!item.poster||!item.sinopse) io.observe(el);
  return el;
}
function render(reset=true){
  if(reset) shown=PAGE;
  computeFiltered();
  const grid=$("grid"); grid.replaceChildren(...filtered.slice(0,shown).map(card));
  $("pager-label").textContent=`${Math.min(shown,filtered.length)} de ${filtered.length}`;
  $("btn-more").hidden = shown>=filtered.length;
}

/* ---------- Supabase Auth ---------- */
async function initSupabase(){
  if(!SUPABASE_URL||!SUPABASE_ANON_KEY){ $("auth-msg").textContent="Login ainda não configurado neste deploy (falta preencher src/config.js). Modo visitante ativo."; return; }
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data } = await supabase.auth.getSession();
  await setUser(data.session?.user||null);
  supabase.auth.onAuthStateChange(async(_e,session)=> setUser(session?.user||null));
}
async function setUser(u){
  user=u;
  $("btn-auth").textContent = u ? (u.email||"Minha conta") : "Entrar";
  $("btn-logout").hidden = !u;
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
$("btn-auth").addEventListener("click",()=>$("dlg-auth").showModal());
$("btn-google").addEventListener("click",async()=>{ if(needSupabase())return;
  const { error } = await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.href}});
  if(error) $("auth-msg").textContent="Google: "+error.message; });
$("btn-login").addEventListener("click",async()=>{ if(needSupabase())return;
  const { error } = await supabase.auth.signInWithPassword({email:$("auth-email").value,password:$("auth-pass").value});
  $("auth-msg").textContent = error ? error.message : "Login feito!"; if(!error) $("dlg-auth").close(); });
$("btn-signup").addEventListener("click",async()=>{ if(needSupabase())return;
  const { error } = await supabase.auth.signUp({email:$("auth-email").value,password:$("auth-pass").value});
  $("auth-msg").textContent = error ? error.message : "Conta criada! Se pedirmos confirmação, verifique seu e-mail e depois entre."; });
$("btn-logout").addEventListener("click",async()=>{ if(supabase) await supabase.auth.signOut(); $("dlg-auth").close(); });

/* ---------- Adicionar título ---------- */
$("btn-add").addEventListener("click",()=>$("dlg-add").showModal());
async function addTitle(data){
  const id = slug(data.titulo);
  if(items.some(i=>i.id===id)){ banner("Esse título já está no seu catálogo."); return; }
  const item={id,titulo:data.titulo,tipo:data.tipo,custom:true};
  items.unshift(item);
  overrides[id]={...data,custom:true,status:"quero_assistir"};
  await persist(item); render(); $("dlg-add").close();
  banner(`"${data.titulo}" adicionado ao seu catálogo.`);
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
    if(r.poster){ const img=document.createElement("img"); img.src=r.poster; img.alt=""; b.appendChild(img); }
    const span=document.createElement("span"); span.textContent=`${r.titulo}${r.ano?` (${r.ano})`:""} · ${r.fonte}`;
    b.appendChild(span); b.addEventListener("click",()=>addTitle(r)); box.appendChild(b);
  }
});
$("btn-add-manual").addEventListener("click",()=>{
  const title=$("add-title").value.trim(); if(!title) return;
  addTitle({titulo:title,tipo:$("add-type").value,ano:null,generos:[],sinopse:null,poster:null});
});

/* ---------- Boot ---------- */
for(const id of ["q","f-type","f-status","f-sort"])
  $(id).addEventListener(id==="q"?"input":"change",()=>render());
$("btn-more").addEventListener("click",()=>{ shown+=PAGE; render(false); });
$("btn-pick").addEventListener("click",()=>{
  const pool=items.map(merged).filter(i=>i.status==="quero_assistir");
  banner(pool.length?`🎲 Escolha de hoje: ${pool[Math.floor(Math.random()*pool.length)].titulo}`:"Nenhum título em 'Quero assistir'.");
});
(async()=>{
  try{
    const res=await fetch(CATALOG_URL,{cache:"no-store"});
    if(!res.ok) throw new Error("HTTP "+res.status);
    const data=await res.json();
    items=Array.isArray(data)?data:(data.itens||data.items||[]);
    for(const [id,ov] of Object.entries(overrides))
      if(ov.custom && !items.some(i=>i.id===id)) items.unshift({id,titulo:ov.titulo,tipo:ov.tipo,custom:true});
    $("sync-label").textContent=`Catálogo pra-assistir · ${items.length} títulos`;
  }catch(e){ banner("Não foi possível carregar o catálogo agora: "+e.message); }
  render();
  initSupabase().catch(e=>console.warn(e));
})();
