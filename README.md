# CineRadar

Site de acompanhamento de filmes, séries e animes. Catálogo vindo do repositório
`SamuelMMedeiros/pra-assistir` (1.962 títulos), hospedagem no Netlify, contas e
dados pessoais no Supabase.

- **Identidade visual:** `#36279C` base, `#5E5AFD`/`#38688A` suporte, `#BAF1BD` destaque, `#FFFFFF` texto.
- **Login:** Google ou e-mail/senha (Supabase Auth). Sem login, modo visitante com dados no aparelho.
- **Cadastro em etapas:** dados → tela de confirmação (senha mascarada) → sucesso com aviso de confirmação de e-mail.
- **Perfil:** logado, botão no cabeçalho abre "Meus dados" (nome, e-mail, senha, tema, sair).
- **Temas:** claro e escuro, alternador no cabeçalho, preferência salva no aparelho e na conta.
- **Adicionar título:** busca capa/sinopse em APIs gratuitas sem chave — AniList/Jikan (animes),
  TVMaze (séries), Wikipedia pt-BR (filmes).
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
