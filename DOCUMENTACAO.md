# Documentação Completa — CineRadar

## 1. Visão Geral
O **CineRadar** é um painel web estático (HTML/CSS/JS) para acompanhamento pessoal de filmes, séries e animes, sincronizado com o repositório `SamuelMMedeiros/pra-assistir`.

## 2. Estrutura de Arquivos e Funcionamento
- `.github/workflows/enriquecer.yml`: GitHub Action agendada para rodar toda segunda-feira (`0 9 * * 1`, equivalente a 06:00 BRT). Faz checkout dos dados, executa `scripts/enriquecer.py` e envia o commit com os metadados atualizados.
- `scripts/enriquecer.py`: Consulta a API pública GraphQL do AniList para animes e a API REST do TMDb (em `pt-BR`, quando `TMDB_API_KEY` está configurada nos Secrets) para filmes e séries. Preenche `sinopse`, `generos`, `ano` e `poster` sem sobrescrever notas ou status manuais.
- `scripts/validar.py`: Validação estrutural de `data/catalogo.json` para garantir que o arquivo é uma lista JSON válida antes do commit.
- `src/index.html`: Estrutura semântica da página, meta tags de SEO, `Content-Security-Policy` e carregamento das fontes (`Plus Jakarta Sans` e `Inter`).
- `src/styles.css`: Estilização seguindo a regra **60-30-10** da identidade visual oficial (`#36279C` base, `#5E5AFD` e `#38688A` suporte, `#BAF1BD` destaque/CTA e `#FFFFFF` tipografia), sem cores neon, com suporte a `prefers-reduced-motion`.
- `src/app.js`: Carrega `catalogo.json` via `raw.githubusercontent.com`, aplica filtros em memória, persiste edições locais em `localStorage` e gera o download do JSON atualizado.
- `public/robots.txt` e `public/sitemap.xml`: Arquivos base para indexação e SEO técnico.

## 3. Equipe de 4 Agentes Utilizada no Projeto
1. **Agente de Banco de Dados / Catálogo:** Definiu o contrato de dados (`id`, `titulo`, `tipo`, `ano`, `generos`, `sinopse`, `status`, `progresso`, `nota`, `poster`) e a validação em `scripts/validar.py`.
2. **Agente de Backend / Automação:** Desenvolveu `scripts/enriquecer.py` e o workflow `.github/workflows/enriquecer.yml` com *rate limit* (`time.sleep`), *timeout* e escrita atômica via arquivo temporário.
3. **Agente de Frontend / UI-UX:** Construiu a interface responsiva em `src/index.html`, `src/styles.css` e `src/app.js` aplicando a paleta oficial `#36279C` / `#5E5AFD` / `#38688A` / `#BAF1BD` / `#FFFFFF`.
4. **Agente Integrador (Segurança, SEO e Performance):** Consolidou `Content-Security-Policy`, sanitização via `textContent` (prevenção de XSS), `loading="lazy"` em imagens, `robots.txt` e `sitemap.xml`.

## 4. Motivo e Função de Todos os Botões
- **O que assistir? (`#btn-pick`):** Sorteia aleatoriamente um título com status `vou assistir` e exibe no banner superior. Motivo: eliminar indecisão na escolha do que ver.
- **Exportar JSON (`#btn-export`):** Mescla os itens originais com as edições salvas no navegador (`localStorage`) e baixa o arquivo `catalogo-atualizado.json`. Motivo: permitir que você suba as alterações de volta ao repositório `pra-assistir` no GitHub sem precisar de servidor backend pago.
- **Estrelas de nota 1 a 5 (`.stars button`):** Define a nota pessoal do título de 1 a 5, salva imediatamente no `localStorage` e recalcula a média exibida nos cards do topo.
- **Progresso `+1 Ep` (`.ep-btn`):** Exibido para séries e animes (oculto para filmes). Incrementa o número do episódio assistido (`Ep 1`, `Ep 2`, ...) e salva localmente. Motivo: facilitar o acompanhamento rápido de obras em andamento.

## 5. Atualização 20/12/2026 — contas, banco e APIs sem chave
- Correções da auditoria: status alinhados ao catálogo (`quero_assistir`, `assistindo`,
  `ja_assisti`, `abandonado`), progresso como objeto temporada/episódio, paginação de 60
  cards (antes renderizava os 1.962 de uma vez), seletor de status em cada card, foco visível.
- Supabase: Auth Google + e-mail/senha; tabela `user_items` com RLS (cada usuário só vê os
  próprios dados); visitante usa localStorage e, ao logar, os dados passam a sincronizar.
- Adicionar título com busca em AniList/Jikan (animes), TVMaze (séries) e Wikipedia (filmes),
  todas gratuitas e sem chave; iTunes Search foi testado e não retornou filmes, por isso saiu.
  TMDb ficou fora por exigir chave (opcional futuro).
- Capas/sinopses dos títulos existentes: enriquecimento preguiçoso dos cards visíveis, com cache.
- Hospedagem: Netlify (publish `src/`). O workflow semanal antigo tentava empurrar para outro
  repositório com o token padrão (sem permissão) e foi desativado; o enriquecimento agora é no cliente.

## 6. Atualização 20/12/2026 — fluxo de telas, perfil e temas
- **Cadastro em etapas** (`#dlg-auth`, visões `login → signup → confirm → success`):
  formulário com nome de exibição, e-mail, senha e confirmação de senha (validação em
  pt-BR); **tela de confirmação** mostrando nome e e-mail digitados e a senha mascarada,
  com "Voltar e corrigir" (mantém os dados) e "Confirmar e criar conta" — só então chama
  `supabase.auth.signUp` com `display_name` e tema nos metadados. Sucesso avisa para
  confirmar o e-mail quando o Supabase exige (sem sessão imediata). Erros traduzidos e
  amigáveis (`authErrorPt`), sem expor detalhes internos.
- **Perfil / Meus dados** (`#dlg-profile`): visível só logado, pelo botão no cabeçalho com
  avatar de inicial + nome; visitante vê "Entrar". Permite trocar nome de exibição
  (`user_metadata.display_name`), trocar e-mail (`auth.updateUser({email})` — vale só após
  confirmar pelo link enviado ao novo e-mail), trocar senha (nova + confirmação), escolher
  o tema e sair da conta.
- **Tema claro/escuro**: alternador no cabeçalho (`#btn-theme`, `aria-pressed`) e seletor no
  perfil. Preferência em `localStorage` (`cineradar_theme`) e, logado, em
  `user_metadata.theme` (aplicada ao entrar). Primeira visita respeita `prefers-color-scheme`.
  `src/theme-init.js` (script externo, compatível com a CSP) define `data-theme` antes da
  pintura, sem flash. Tema claro derivado da identidade: fundo `#F2F0FF`, texto `#261A75`,
  cards brancos, mesmos `#5E5AFD`/`#38688A`/`#BAF1BD` de suporte/destaque; contraste dos
  textos principais acima de AA (≥ 6,6:1 medido).

## 7. Atualização 20/12/2026 — segurança, SEO e fluxo de conta completo
- **Referências consultadas no GitHub** (sem instalar código de terceiros): OWASP
  CheatSheetSeries (CSP, HTTP Headers, Authentication), skills públicas de Supabase/RLS
  (RLS como camada de autorização, políticas por operação, índices em `user_id`,
  `service_role` nunca no cliente), skills de SEO técnico (crawlability, canonical,
  sitemap/robots, JSON-LD) e skills/modelos LGPD (art. 9º e direitos do art. 18).
- **Headers/CSP** (`netlify.toml`): CSP restritiva liberando só catálogo
  (`raw.githubusercontent.com`), Supabase, AniList, Jikan, TVMaze, Wikipedia, fontes do
  Google e o CDN do Supabase JS; HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`,
  COOP/CORP e `frame-ancestors 'none'`.
- **XSS/dados externos:** `textContent` em toda renderização, HTML de sinopse convertido
  em texto via `DOMParser`, capas validadas (somente HTTPS), textos truncados e
  `referrerPolicy=no-referrer` nas capas.
- **Conta:** indicador de etapas no cadastro, validação inline, aceite de Termos/Privacidade,
  senha forte (8+ com letras e números) com medidor e mostrar/ocultar, erros genéricos que
  não revelam se o e-mail existe, esqueci minha senha (link de recuperação abre tela de nova
  senha), reenviar confirmação de cadastro, lembrar-me (sessão persistente ou só na aba),
  exportar meus dados (JSON) e excluir dados/conta no perfil. Logout apaga os dados
  pessoais locais do aparelho.
- **Banco:** `supabase/schema.sql` reforçado com índice em `user_id`, `default auth.uid()`,
  constraints de tamanho/progresso e capa HTTPS. A remoção definitiva do registro de login
  (auth) exige operação administrativa (service_role/Edge Function) e não é feita pelo cliente.
- **SEO/performance:** title/description, canonical, Open Graph/Twitter, JSON-LD
  `WebApplication`, `src/robots.txt` + `src/sitemap.xml` na raiz publicada, alt nas capas,
  lazy loading e enriquecimento com concorrência limitada (4) e cache persistente
  positivo/negativo (7 dias) para não repetir buscas.
- **Páginas legais:** `src/privacidade.html` e `src/termos.html` (URL de privacidade pronta
  para publicar o app OAuth do Google), linkadas no rodapé e no cadastro.


## Cards resumidos e detalhes (20/12/2026)
- Card compacto: capa, título, ano/gêneros, começo da sinopse (3 linhas), status, progresso e nota se houver. Grade mais densa (mais títulos por tela, inclusive no celular).
- Clique/toque ou Enter/Espaço no card abre o modal de detalhes: sinopse completa, status, nota 1–5 (clique de novo na mesma estrela remove), temporada/episódio com ajuste manual e botão +1 episódio, compartilhar.
- Extras: atalho "Continuar assistindo", limpar filtros, ordenação "Continuar assistindo primeiro", skeleton enquanto o catálogo carrega e atalho de teclado `/` para buscar.


## Barra de navegação e placeholder sem emoji (20/12/2026)
- Barra superior fixa (`sticky`, mobile-first): logo SVG + nome à esquerda; à direita, alternador de tema (ícone sol/lua em SVG) e Entrar ou perfil. No celular, rótulos secundários somem, mantendo ícones com `aria-label` e toque mínimo de 44px; `scroll-padding-top` evita conteúdo escondido atrás da barra.
- Capas ausentes usam placeholder com gradiente das cores oficiais, ícone SVG de claquete/play, inicial e título — nenhum emoji na interface (cards, modal de detalhes e resultados de busca).


## Sinopses pt-BR e adicionar já completo (20/12/2026)
- Ordem das fontes no enriquecimento e na busca: **filme** — Wikipedia pt-BR, depois TVMaze;
  **série** — TVMaze (capa/metadados) com sinopse substituída pela Wikipedia pt-BR quando o
  título casa bem; **anime** — AniList, depois Jikan, idem sinopse pt-BR da Wikipedia.
  Gêneros em inglês são traduzidos (ex.: Action → Ação). Sem fonte pt-BR, a sinopse original
  em inglês é mantida; nenhuma sinopse é inventada.
- **Adicionar já completo:** `addTitle` busca nas APIs e preenche capa, sinopse (pt-BR
  preferencial), ano e gêneros que faltarem — inclusive no cadastro manual só com o título —
  e abre o modal de detalhes para confirmar/ajustar. Sem resultado nas APIs, o título entra
  com placeholder desenhado (sem emoji).

## PWA e APK (20/12/2026)

- `src/manifest.webmanifest`: nome CineRadar, pt-BR, standalone, cores
  oficiais, ícones 192/512 e maskable (gerados no build do Netlify por
  `scripts/gerar_icones.py`, pois o push pelo conector só aceita UTF-8).
- `src/sw.js`: network-first para navegação/HTML/CSS/JS (cache só offline),
  cache-first para ícones do próprio site; APIs externas nunca cacheadas.
- `src/pwa.js`: registro do service worker sem script inline (CSP).
- APK TWA (Bubblewrap) assinado, pacote `com.samuelmmedeiros.cineradar`,
  com `src/.well-known/assetlinks.json` para verificação de domínio.
  Keystore e senha ficam fora do repositório público.

## Menu flutuante do perfil e correção da barra (20/12/2026)

- Causa do botão "Entrar" visível junto do avatar logado: `.nav-btn` usa
  `display:inline-flex`, que anulava o atributo `hidden`. Correção: regra
  global `[hidden]{display:none !important}` e os dois botões começam ocultos
  até a sessão Supabase resolver (sem flash do estado errado); falha de
  configuração/rede cai para visitante mostrando só "Entrar".
- Clique no avatar abre menu flutuante (`role=menu`, `aria-haspopup/expanded`)
  com nome/e-mail, Meus dados, Editar perfil, tema, exportar dados e Sair;
  fecha com clique fora, Esc ou após escolher; setas/Home/End navegam.
- CSS/JS versionados (`?v=4`) para não prender cache antigo.

## 9. Atualização 21/12/2026 — Material 3 Expressive, metadados seguros e TMDb opcional
- **Design M3 Expressive**: tema de cor padrão **Coral/Rubi Cinema**, com opções
  Índigo/Azul, Âmbar/Dourado e Teal/Verde-petróleo em Aparência (barra superior,
  sem precisar logar) e em Perfil > Preferências. Claro/escuro continua. Escolha
  salva no aparelho (`cineradar_color_theme`) e, logado, na conta
  (`user_metadata.color_theme`, aplicada ao entrar; conta vence o aparelho).
  Tokens M3 (surface/container/primary), cantos 12–28px, elevação tonal,
  animações spring com `prefers-reduced-motion` respeitado, contraste AA medido
  nas 8 combinações. Ícones SVG estilo Material (sem emoji, sem fonte de ícone).
- **Metadados com validação estrita** (correção de capas/sinopses erradas e de
  conteúdo adulto): fim do fallback "primeiro resultado"; correspondência por
  similaridade ≥ 0,85, ano ±1, mesmo tipo, homônimo ambíguo rejeitado (fica
  placeholder). Filtro adulto em AniList (`isAdult:false`), Jikan (`sfw`, rating
  Rx/R+), TVMaze/Wikipedia/Wikidata; capa de API só de domínios esperados.
  Wikipedia pt-BR estrita (título + tipo) e **Wikidata** como fonte gratuita
  complementar. Cache novo `cineradar_meta_v3_safe` (antigo apagado na carga);
  metadado de API não é mais copiado para progresso/Supabase.
- **Limpeza**: botão "Rebuscar capa/sinopse" no modal de detalhes e "Limpar
  capas/sinopses antigas" em lote — apaga só o cache de metadados, sem tocar
  status, notas ou episódios.
- **TMDb API padrão** (decisão de 21/12; conta criada e chave configurada como variável no Netlify pelo dono): `netlify/functions/tmdb.mjs` lê `TMDB_API_KEY` da variável
  de ambiente do Netlify; sem chave responde 501 e o site usa só as fontes
  gratuitas. Para ativar: criar a variável no Netlify e fazer novo deploy.
  Nenhuma chave no código. Testes: `node scripts/teste-correspondencia.mjs`
  (34 casos). Assets versionados `?v=5`, service worker `cineradar-shell-v2`.
- **Limites de API (agente api_limites, conferido 21/12/2026)**: TMDb documenta
  teto aproximado de ~40 requisições/segundo (pode mudar; respeitar 429),
  sem cota diária publicada no plano Developer gratuito. Consumo estimado:
  enriquecimento preguiçoso só dos cards visíveis sem capa/sinopse, concorrência
  4, cache local positivo 30 dias/negativo 24h, cache de borda da função
  1 dia (positivo) / 1h (negativo), deduplicação de buscas iguais e backoff
  com Retry-After em 429. Pior caso primeira abertura: ~60 chamadas em fila
  de 4 (≈15/s no pico teórico, abaixo do teto); depois, perto de zero pelo
  cache. Fallbacks gratuitos (Wikipedia/Wikidata/TVMaze/AniList/Jikan) só
  quando o TMDb não acha correspondência confiável.
