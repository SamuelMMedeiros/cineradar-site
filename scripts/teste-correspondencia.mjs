// Testes das funções puras de correspondência/validação de src/app.js.
// Extrai o bloco entre META-VALIDATION-PURE-START/END (sem DOM) e testa
// os casos problemáticos: título genérico, homônimo, ano diferente,
// resultado adulto simulado, desambiguação, tipo trocado, capa fora da
// allowlist. Rodar: node scripts/teste-correspondencia.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const appJs = readFileSync(join(here, "..", "src", "app.js"), "utf8");
const start = appJs.indexOf("/* ===== META-VALIDATION-PURE-START");
const end = appJs.indexOf("/* ===== META-VALIDATION-PURE-END");
if (start < 0 || end < 0 || end <= start) {
  console.error("FALHOU: bloco puro de validação não encontrado em src/app.js");
  process.exit(1);
}
const block = appJs.slice(appJs.indexOf("\n", start) + 1, end);
const sandbox = { URL }; /* URL existe no navegador; no vm precisa injetar */
vm.createContext(sandbox);
vm.runInContext(
  block + `\n;globalThis.__api={normalizeTitle,similarityTitles,levenshtein,
    isAdultCandidate,isDisambiguationCandidate,safeApiPoster,
    validateCandidate,pickBestMatch,SIM_THRESHOLD};`,
  sandbox
);
const { normalizeTitle, similarityTitles, isAdultCandidate, safeApiPoster,
  validateCandidate, pickBestMatch } = sandbox.__api;

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`ok   ${name}`); }
  else { failed++; console.log(`FALHA ${name} ${extra}`); }
}
const cand = (o) => ({ titulo: "", tipo: "filme", ano: null, generos: [], evidenciaTipo: true, ...o });

// --- Normalização / similaridade ---
check("acentos/caixa/pontuação normalizam igual",
  normalizeTitle("Homem-Aranha: Sem Volta!") === normalizeTitle("homem aranha sem volta"));
check("artigo inicial ignorado (The Matrix = Matrix)",
  similarityTitles("Matrix", "The Matrix") === 1);
check("desambiguador entre parênteses ignorado",
  similarityTitles("Duna", "Duna (filme de 2021)") === 1);
check("contenção NÃO é match (Matrix x Matrix Reloaded)",
  similarityTitles("Matrix", "Matrix Reloaded") < 0.85,
  `score=${similarityTitles("Matrix", "Matrix Reloaded").toFixed(2)}`);
check("título genérico contido NÃO casa (Amor x Amor Eterno)",
  similarityTitles("Amor", "Amor Eterno") < 0.85);
check("grafia quase igual casa (interestelar x Interestellar)",
  similarityTitles("Interestelar", "Interestellar") >= 0.85);

// --- Correspondência estrita ---
check("match exato com ano e tipo certos aceita",
  validateCandidate({ titulo: "Duna", ano: 2021, tipo: "filme" },
    cand({ titulo: "Duna", ano: 2021 })).ok);
check("ano ±1 aceita (estreia festival x lançamento)",
  validateCandidate({ titulo: "Duna", ano: 2021, tipo: "filme" },
    cand({ titulo: "Duna", ano: 2020 })).ok);
check("ano diferente rejeita (homônimo Duna 1984 p/ quem tem 2021)",
  !validateCandidate({ titulo: "Duna", ano: 2021, tipo: "filme" },
    cand({ titulo: "Duna", ano: 1984 })).ok);
check("tipo trocado rejeita (série p/ filme)",
  !validateCandidate({ titulo: "Dark", ano: 2017, tipo: "filme" },
    cand({ titulo: "Dark", ano: 2017, tipo: "serie" })).ok);
check("primeiro resultado qualquer rejeita (título sem relação)",
  !validateCandidate({ titulo: "Cidade de Deus", ano: 2002, tipo: "filme" },
    cand({ titulo: "Tropa de Elite", ano: 2007 })).ok);
check("título alternativo (romaji/english) casa anime",
  validateCandidate({ titulo: "Spirited Away", ano: 2001, tipo: "anime" },
    cand({ titulo: "A Viagem de Chihiro", altTitulos: ["Sen to Chihiro no Kamikakushi", "Spirited Away"], ano: 2001, tipo: "anime" })).ok);

// --- Título genérico / ambiguidade ---
check("genérico sem ano nem evidência rejeita",
  !validateCandidate({ titulo: "Amor", ano: null, tipo: "filme" },
    cand({ titulo: "Amor", ano: 2012, evidenciaTipo: false })).ok);
check("genérico com ano batendo aceita",
  validateCandidate({ titulo: "Amor", ano: 2012, tipo: "filme" },
    cand({ titulo: "Amor", ano: 2012, evidenciaTipo: false })).ok);
check("homônimos empatados sem ano -> ambíguo -> null (placeholder)",
  pickBestMatch({ titulo: "Duna", ano: null, tipo: "filme" }, [
    cand({ titulo: "Duna", ano: 1984, poster: "https://upload.wikimedia.org/a.jpg" }),
    cand({ titulo: "Duna", ano: 2021, poster: "https://upload.wikimedia.org/b.jpg" }),
  ]) === null);
check("homônimos com ano no catálogo -> escolhe o ano certo",
  pickBestMatch({ titulo: "Duna", ano: 2021, tipo: "filme" }, [
    cand({ titulo: "Duna", ano: 1984 }),
    cand({ titulo: "Duna", ano: 2021 }),
  ])?.ano === 2021);
check("duplicata da mesma obra (fontes diferentes) não é ambiguidade",
  pickBestMatch({ titulo: "Duna", ano: 2021, tipo: "filme" }, [
    cand({ titulo: "Duna", ano: 2021, poster: "https://upload.wikimedia.org/a.jpg" }),
    cand({ titulo: "Duna", ano: 2021, sinopse: "Paul Atreides..." }),
  ]) !== null);
check("nenhum candidato válido -> null, nunca o primeiro",
  pickBestMatch({ titulo: "Cidade de Deus", ano: 2002, tipo: "filme" }, [
    cand({ titulo: "Cidade dos Homens", ano: 2007 }),
    cand({ titulo: "Deus é Brasileiro", ano: 2003 }),
  ]) === null);

// --- Filtro adulto (simulado por fonte) ---
check("AniList isAdult=true rejeita",
  !validateCandidate({ titulo: "X", ano: null, tipo: "anime" },
    cand({ titulo: "X", tipo: "anime", isAdult: true })).ok);
check("gênero Hentai rejeita",
  isAdultCandidate(cand({ titulo: "X", tipo: "anime", generos: ["Hentai"] })));
check("tag Ecchi rejeita",
  isAdultCandidate(cand({ titulo: "X", tipo: "anime", tags: ["Ecchi"] })));
check("Jikan rating Rx rejeita",
  isAdultCandidate(cand({ titulo: "X", tipo: "anime", rating: "Rx - Hentai" })));
check("Jikan rating R+ rejeita",
  isAdultCandidate(cand({ titulo: "X", tipo: "anime", rating: "R+ - Mild Nudity" })));
check("Jikan rating R (violência) NÃO rejeita sozinho",
  !isAdultCandidate(cand({ titulo: "Berserk", tipo: "anime", rating: "R - 17+ (violence & profanity)", generos: ["Action"] })));
check("título com pornô rejeita",
  isAdultCandidate(cand({ titulo: "Filme Pornô Caseiro", tipo: "filme" })));
check("sinopse de drama citando adulto/sexo NÃO rejeita",
  !isAdultCandidate(cand({ titulo: "Drama", tipo: "filme",
    sinopse: "Um adulto lida com amor, sexo e perdas na cidade grande." })));

// --- Desambiguação / lista / pessoa ---
check("página de desambiguação rejeita",
  !validateCandidate({ titulo: "Mercúrio", ano: null, tipo: "filme" },
    cand({ titulo: "Mercúrio (desambiguação)", desambiguacao: true })).ok);
check("lista rejeita",
  !validateCandidate({ titulo: "Filmes de 2020", ano: null, tipo: "outro" },
    cand({ titulo: "Lista de filmes de 2020", tipo: "outro" })).ok);
check("texto 'pode referir-se a' rejeita",
  !validateCandidate({ titulo: "Avatar", ano: null, tipo: "filme" },
    cand({ titulo: "Avatar", sinopse: "Avatar pode referir-se a: filme de 2009; série animada." })).ok);

// --- Capa: só https de domínio esperado ---
check("capa upload.wikimedia.org aceita",
  safeApiPoster("https://upload.wikimedia.org/wikipedia/pt/a.jpg") !== null);
check("capa image.tmdb.org aceita",
  safeApiPoster("https://image.tmdb.org/t/p/w500/a.jpg") !== null);
check("capa de domínio qualquer rejeita",
  safeApiPoster("https://site-qualquer.example/capa.jpg") === null);
check("capa http (sem s) rejeita",
  safeApiPoster("http://upload.wikimedia.org/a.jpg") === null);
check("candidato com capa fora da allowlist rejeita na validação",
  !validateCandidate({ titulo: "Duna", ano: 2021, tipo: "filme" },
    cand({ titulo: "Duna", ano: 2021, poster: "https://evil.example/x.jpg" })).ok);

console.log(`\n${passed} passaram, ${failed} falharam`);
process.exit(failed ? 1 : 0);
