# Política de segurança — CineRadar

## Como reportar uma vulnerabilidade
Se você encontrar uma falha de segurança, não a explore nem acesse dados de outras pessoas. Avise o mantenedor pelo GitHub (https://github.com/SamuelMMedeiros) com uma descrição do problema e passos para reproduzir, sem incluir dados pessoais de terceiros. Daremos retorno assim que possível e corrigiremos antes de qualquer divulgação pública.

## Medidas aplicadas
- HTTPS em todo o site e HSTS no Netlify.
- Content-Security-Policy restritiva (scripts só do próprio site e do CDN do Supabase JS; conexões só com catálogo, Supabase e APIs de capas/sinopses), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`.
- Cabeçalhos: `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` restritiva, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`.
- Renderização segura: dados externos entram via `textContent`, URLs de capa só são aceitas em HTTPS e HTML de sinopses é convertido em texto.
- Autenticação pelo Supabase Auth (e-mail/senha com confirmação ou Google). Senhas nunca são guardadas pelo site; mensagens de erro não revelam se um e-mail tem conta.
- Banco com Row Level Security: cada usuário só lê e altera as próprias linhas (`user_items`). A chave pública (publishable/anon) é pública por design; a chave secreta (service_role) nunca vai para o repositório nem para o navegador.
- Ao sair da conta, os dados pessoais locais são apagados do aparelho.
- `.gitignore` bloqueia arquivos de segredo (`.env`, chaves) de entrarem no repositório.

## Escopo
Site estático no Netlify, catálogo público no repositório `pra-assistir`, contas e dados pessoais no Supabase. Fora de escopo: ataques de negação de serviço volumétricos e engenharia social contra usuários.
