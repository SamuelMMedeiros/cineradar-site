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
