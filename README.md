# CineRadar

Site de acompanhamento de filmes, séries e animes. Catálogo vindo do repositório
`SamuelMMedeiros/pra-assistir` (1.962 títulos), hospedagem no Netlify, contas e
dados pessoais no Supabase.

- **Identidade visual:** `#36279C` base, `#5E5AFD`/`#38688A` suporte, `#BAF1BD` destaque, `#FFFFFF` texto.
- **Login:** Google ou e-mail/senha (Supabase Auth). Sem login, modo visitante com dados no aparelho.
- **Cadastro em etapas:** dados → tela de confirmação (senha mascarada) → sucesso com aviso de confirmação de e-mail.
- **Barra de navegação:** fixa no topo (sticky), mobile-first — logo CineRadar à esquerda e, à direita, tema claro/escuro e Entrar ou perfil/"Meus dados" (nome, e-mail, senha, tema, sair). No celular fica compacta, com ícones SVG e área de toque de 44px.
- **Temas:** claro e escuro, alternador na barra superior, preferência salva no aparelho e na conta.
- **Sem capa, sem emoji:** placeholder desenhado com gradiente da identidade, ícone SVG, inicial e título da obra (cards, detalhes e busca).
- **Adicionar título já completo:** ao adicionar (busca ou manual), o site procura nas APIs
  gratuitas sem chave e preenche capa, sinopse, ano e gêneros sozinho; você só confirma/ajusta
  no modal de detalhes que abre em seguida. Sem resultado, entra manual com placeholder desenhado.
- **Sinopses em português (preferência):** filme usa Wikipedia pt-BR primeiro; série (TVMaze) e
  anime (AniList/Jikan) trocam a sinopse pela da Wikipedia pt-BR quando o título casa, e os
  gêneros são traduzidos. Sem fonte pt-BR, mantém a sinopse original — nunca inventa texto.
- **Deploy:** Netlify conectado a este repositório, publish em `src/` (ver `netlify.toml`).
- **Banco:** rode `supabase/schema.sql` no SQL Editor e preencha `src/config.js`
  com a URL e a anon/publishable key do projeto (pública por design; RLS protege os dados).
- **Segurança:** CSP e cabeçalhos no `netlify.toml`, RLS no Supabase, renderização via
  `textContent`, capas só em HTTPS, logout apaga dados pessoais do aparelho. Ver `SECURITY.md`.
- **Conta completa:** cadastro com confirmação de dados e aceite de termos, login Google/e-mail,
  lembrar-me, mostrar/ocultar senha, medidor de força, esqueci minha senha, reenviar confirmação,
  perfil com exportação de dados (JSON) e exclusão de dados/conta.
- **Privacidade/termos:** páginas públicas em `/privacidade.html` e `/termos.html`
  (resumos em `PRIVACIDADE.md` e `TERMOS.md`), conforme LGPD.
- **SEO:** canonical, Open Graph/Twitter, JSON-LD `WebApplication`, `robots.txt` e
  `sitemap.xml` servidos da raiz do site publicado.


## Cards resumidos e detalhes (20/12/2026)
- Card compacto: capa, título, ano/gêneros, começo da sinopse (3 linhas), status, progresso e nota se houver. Grade mais densa (mais títulos por tela, inclusive no celular).
- Clique/toque ou Enter/Espaço no card abre o modal de detalhes: sinopse completa, status, nota 1–5 (clique de novo na mesma estrela remove), temporada/episódio com ajuste manual e botão +1 episódio, compartilhar.
- Extras: atalho "Continuar assistindo", limpar filtros, ordenação "Continuar assistindo primeiro", skeleton enquanto o catálogo carrega e atalho de teclado `/` para buscar.

## PWA e APK Android

O CineRadar é um PWA instalável (`manifest.webmanifest` + service worker
network-first para HTML/CSS/JS, para nunca prender versão velha) e tem um
APK Android (TWA) que abre o site publicado em tela cheia:

- Pacote: `com.samuelmmedeiros.cineradar`, versão 1
- Digital Asset Links em `/.well-known/assetlinks.json` (abre sem barra de URL)
- O APK é assinado com keystore própria guardada fora deste repositório
  (nunca commitar keystore, senha ou o `.apk` — já estão no `.gitignore`)
- Ícones PNG do PWA são gerados no build por `scripts/gerar_icones.py`
