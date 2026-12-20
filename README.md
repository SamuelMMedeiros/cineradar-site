# CineRadar

Site de acompanhamento de filmes, séries e animes. Catálogo vindo do repositório
`SamuelMMedeiros/pra-assistir` (1.962 títulos), hospedagem no Netlify, contas e
dados pessoais no Supabase.

- **Identidade visual:** `#36279C` base, `#5E5AFD`/`#38688A` suporte, `#BAF1BD` destaque, `#FFFFFF` texto.
- **Login:** Google ou e-mail/senha (Supabase Auth). Sem login, modo visitante com dados no aparelho.
- **Adicionar título:** busca capa/sinopse em APIs gratuitas sem chave — AniList/Jikan (animes),
  TVMaze (séries), Wikipedia pt-BR (filmes).
- **Deploy:** Netlify conectado a este repositório, publish em `src/` (ver `netlify.toml`).
- **Banco:** rode `supabase/schema.sql` no SQL Editor e preencha `src/config.js`
  com a URL e a anon/publishable key do projeto (pública por design; RLS protege os dados).
