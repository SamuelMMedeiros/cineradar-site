<div align="center">

![CineRadar](docs/screenshots/banner.svg)

# 🎬 CineRadar

**Seu radar pessoal de filmes, séries e animes.**
Organize o que você quer assistir, está assistindo e já assistiu — com capas,
sinopses em português, notas, progresso de episódios e sincronização na sua conta.

[![Site no ar](https://img.shields.io/badge/site-no%20ar-BAF1BD?style=flat-square&logo=netlify&logoColor=36279C)](https://cineradar-site.netlify.app)
[![APK Android](https://img.shields.io/badge/APK-Android-36279C?style=flat-square&logo=android&logoColor=white)](https://github.com/SamuelMMedeiros/cineradar-site/releases/latest)
[![Catálogo](https://img.shields.io/badge/cat%C3%A1logo-1.962%20t%C3%ADtulos-5E5AFD?style=flat-square)](https://github.com/SamuelMMedeiros/pra-assistir)
[![Netlify](https://img.shields.io/badge/deploy-Netlify-38688A?style=flat-square&logo=netlify&logoColor=white)](https://cineradar-site.netlify.app)
[![Supabase](https://img.shields.io/badge/conta%20e%20dados-Supabase-38688A?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com)
[![PWA](https://img.shields.io/badge/PWA-instal%C3%A1vel-36279C?style=flat-square&logo=pwa&logoColor=white)](https://cineradar-site.netlify.app)

### [▶ Abrir o CineRadar](https://cineradar-site.netlify.app) &nbsp;·&nbsp; [📱 Baixar o APK Android](https://github.com/SamuelMMedeiros/cineradar-site/releases/latest)

</div>

---

## ✨ O que é o CineRadar?

Sabe aquela lista gigante de filmes, séries e animes salvos que você nunca
organiza? O CineRadar transforma isso num painel bonito e prático: um catálogo
com **1.962 títulos** já carregado, onde cada obra tem capa, sinopse, ano e
gêneros — e você marca o status, dá nota e acompanha em qual episódio parou.

Funciona no navegador, instala como **PWA** e tem **APK Android** próprio.
Sem login, você usa como visitante e os dados ficam no seu aparelho; com conta,
tudo sincroniza entre dispositivos. E o melhor: **não transmite conteúdo** —
é só organização, gratuita e sem anúncios.

## 🚀 Funcionalidades

| | Recurso | Como funciona |
|---|---|---|
| 🗂️ | **Catálogo pronto** | 1.962 filmes, séries, animes e outros títulos vindos do repositório [`pra-assistir`](https://github.com/SamuelMMedeiros/pra-assistir) |
| 🔖 | **Status de cada título** | *Quero assistir*, *Assistindo*, *Já assisti* ou *Abandonado*, trocável direto no card |
| 📺 | **Progresso de episódios** | Temporada e episódio com ajuste manual e botão **+1 episódio** |
| ⭐ | **Nota pessoal** | Avaliação de 1 a 5 estrelas (clique de novo na mesma estrela para remover) |
| 🎲 | **"O que assistir?"** | Sorteia um título da sua lista *Quero assistir* e acaba com a indecisão |
| ▶️ | **Continuar assistindo** | Atalho e ordenação que colocam o que está em andamento na frente |
| 🔎 | **Busca e filtros** | Busque por título, gênero ou sinopse; filtre por tipo e status; ordene por A–Z, nota ou ano (atalho de teclado `/`) |
| 🪟 | **Detalhes completos** | Clique num card e veja sinopse inteira, status, nota, progresso e compartilhe o título |
| ➕ | **Adicionar título já completo** | Buscou ou digitou só o nome? Capa, sinopse, ano e gêneros são preenchidos automaticamente |
| 🇧🇷 | **Sinopse em português** | Preferência por sinopse da Wikipedia pt-BR e gêneros traduzidos — sem inventar texto |
| 🌗 | **Tema claro e escuro + 4 cores** | Material 3 Expressive: Coral/Rubi (padrão), Índigo, Âmbar ou Teal, em Aparência; preferência salva no aparelho e na conta |
| 🛡️ | **Capa/sinopse confiável** | Validação estrita de título/ano/tipo e filtro adulto: na dúvida, placeholder — nunca capa de outra obra. Botão "Rebuscar capa/sinopse" nos detalhes |
| 👤 | **Conta sincronizada** | Login com Google ou e-mail/senha; visitante usa sem conta, com dados só no aparelho |
| 📱 | **PWA + APK Android** | Instale na tela inicial ou baixe o APK e abra em tela cheia, como app |
| 🎨 | **Sem capa, sem problema** | Placeholder desenhado com a identidade visual, inicial e título da obra |

## 📸 Como ele é

![CineRadar no computador, tema escuro](docs/screenshots/desktop-escuro.svg)

<p align="center"><em>No computador, tema escuro: grade de cards com capa, sinopse resumida, status e nota.</em></p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/mobile-claro.svg" alt="CineRadar no celular, tema claro" width="100%">
      <br><em>No celular, tema claro: barra compacta e cards densos, pensados para o toque.</em>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/detalhes.svg" alt="Modal de detalhes de um título" width="100%">
      <br><em>Detalhes do título: sinopse completa, status, nota e progresso de episódios.</em>
    </td>
  </tr>
</table>

## 📖 Como usar

### 🌐 Pelo site (mais rápido)

1. Abra **[cineradar-site.netlify.app](https://cineradar-site.netlify.app)**.
2. Navegue pelo catálogo, busque (`/`) e filtre por tipo ou status.
3. Clique num card para ver detalhes, mudar o status, dar nota e marcar o episódio.
4. Não sabe o que ver? Toque em **"O que assistir?"** e deixe o sorteio decidir.

Você já pode usar assim, como visitante. Para sincronizar entre aparelhos,
crie uma conta (veja [Conta e login](#-conta-e-login)).

### 📱 Pelo APK Android

1. Baixe o APK na página da **[versão mais recente](https://github.com/SamuelMMedeiros/cineradar-site/releases/latest)**
   (arquivo `.apk` nos *assets* da release). Requer **Android 7 ou superior**.
2. Abra o arquivo baixado. Na primeira vez, o Android pede permissão para
   instalar apps de fora da Play Store: toque em **Configurações** e ative
   **"Permitir desta fonte"** (ou "Instalar apps desconhecidos") para o
   navegador/gerenciador de arquivos que você usou.
3. Volte e toque em **Instalar**. Se o Play Protect perguntar, confirme que
   quer instalar mesmo assim — baixe sempre da release oficial deste repositório.
4. Abra o **CineRadar** na gaveta de apps: ele roda em tela cheia, sem barra
   de endereço (pacote `com.samuelmmedeiros.cineradar`, verificado por
   Digital Asset Links).

### 📲 Como PWA (sem baixar APK)

- **Android (Chrome):** abra o site → menu **⋮** → **Instalar app** (ou
  "Adicionar à tela inicial").
- **Computador (Chrome/Edge):** abra o site e clique no ícone de instalar na
  barra de endereço.

O PWA usa service worker *network-first* para HTML/CSS/JS: você sempre recebe
a versão mais nova, sem ficar preso numa versão velha em cache.

## 👤 Conta e login

- **Entrar com Google** ou **e-mail e senha**, via Supabase Auth.
- **Cadastro em etapas:** dados → tela de confirmação (senha mascarada) →
  sucesso, com aviso para confirmar o e-mail quando exigido.
- Senha forte (8+ caracteres, letras e números) com medidor de força,
  mostrar/ocultar senha, **lembrar-me**, **esqueci minha senha** e reenvio da
  confirmação de cadastro.
- **Menu do perfil:** logado, a barra mostra só o seu avatar (sem botão
  Entrar); tocar nele abre um menu flutuante com Meus dados, Editar perfil,
  tema claro/escuro, exportar dados e Sair.
- **Meu perfil:** troque nome de exibição, e-mail, senha e tema; exporte seus
  dados em JSON ou exclua dados/conta quando quiser.
- **Visitante:** sem login, status, notas e progresso ficam só no seu aparelho
  (`localStorage`); ao entrar na conta, passam a sincronizar. Ao sair, os
  dados pessoais locais são apagados do aparelho.

## ➕ Adicionar um título novo

Não achou no catálogo? Toque em **+ Adicionar título**, busque pelo nome ou
cadastre só com o título — o CineRadar completa capa, sinopse, ano e gêneros
sozinho e abre os detalhes para você confirmar ou ajustar. As fontes são
**APIs públicas e gratuitas, sem chave**:

| Tipo | Fonte principal | Sinopse em português |
|---|---|---|
| 🎞️ Filme | Wikipedia pt-BR (depois TVMaze) | Wikipedia pt-BR |
| 📺 Série | [TVMaze](https://www.tvmaze.com/api) (capa e metadados) | Wikipedia pt-BR, quando o título casa |
| 🌸 Anime | [AniList](https://anilist.co) e [Jikan](https://jikan.moe) | Wikipedia pt-BR, quando o título casa |

Os gêneros em inglês são traduzidos (ex.: *Action* → *Ação*). Se não houver
fonte em português, a sinopse original é mantida — **nenhuma sinopse é
inventada**. Sem resultado nas APIs, o título entra com placeholder desenhado.

## 🏗️ Arquitetura

```mermaid
flowchart LR
    A[📦 GitHub<br/>cineradar-site] -->|deploy automático| B[🌐 Netlify<br/>site estático em src/]
    C[📚 GitHub<br/>pra-assistir<br/>1.962 títulos] -->|catalogo.json| B
    B <-->|login Google / e-mail| D[🔐 Supabase Auth]
    B <-->|status, notas, progresso| E[(🗄️ Supabase Postgres<br/>user_items + RLS)]
    B -->|capa e sinopse| F[🎞️ AniList · Jikan<br/>TVMaze · Wikipedia pt-BR]
```

- **Front-end:** HTML/CSS/JS puro (sem framework), mobile-first, identidade
  visual `#36279C` (base), `#5E5AFD`/`#38688A` (suporte), `#BAF1BD` (destaque)
  e `#FFFFFF` (texto). Publicado pelo **Netlify** a partir deste repositório
  (publish em `src/`, ver [`netlify.toml`](netlify.toml)).
- **Catálogo:** JSON público do repositório
  [`SamuelMMedeiros/pra-assistir`](https://github.com/SamuelMMedeiros/pra-assistir),
  carregado direto do GitHub.
- **Conta e dados pessoais:** **Supabase** (Auth + Postgres). Cada usuário só
  acessa as próprias linhas da tabela `user_items`, garantido por
  **Row Level Security (RLS)** — ver [`supabase/schema.sql`](supabase/schema.sql).
- **APK Android:** TWA (Trusted Web Activity) assinado, que abre o site
  publicado em tela cheia; a keystore fica fora deste repositório.

## 🔒 Segurança e privacidade

- HTTPS com HSTS, **Content-Security-Policy** restritiva e cabeçalhos de
  segurança no Netlify; renderização via `textContent` (sem XSS) e capas só
  em HTTPS.
- Senhas tratadas pelo Supabase Auth (nunca em texto puro); a chave pública do
  Supabase é pública por design e a chave secreta nunca vai para o navegador.
- Sem cookies de publicidade e sem venda de dados. Coletamos só o necessário
  para a conta e a sincronização, conforme a **LGPD**.

Leia os documentos completos:

- 🛡️ [Política de segurança](SECURITY.md)
- 🔐 [Política de privacidade](PRIVACIDADE.md) · versão pública: [/privacidade.html](https://cineradar-site.netlify.app/privacidade.html)
- 📜 [Termos de uso](TERMOS.md) · versão pública: [/termos.html](https://cineradar-site.netlify.app/termos.html)
- 📚 [Documentação completa do projeto](DOCUMENTACAO.md)

## 💻 Rodar localmente

É um site estático: basta servir a pasta `src/`.

```bash
git clone https://github.com/SamuelMMedeiros/cineradar-site.git
cd cineradar-site
python3 -m http.server 8000 --directory src
# abra http://localhost:8000
```

Para usar **sua própria** conta/banco: crie um projeto no Supabase, rode
[`supabase/schema.sql`](supabase/schema.sql) no SQL Editor e preencha
`src/config.js` com a URL e a chave pública (anon/publishable) do seu projeto.
Os ícones PNG do PWA são gerados no build por `scripts/gerar_icones.py`
(comando configurado no `netlify.toml`).

## 🗂️ Estrutura do repositório

```text
cineradar-site/
├── src/                    # site publicado (Netlify publish)
│   ├── index.html          # página principal + SEO/Open Graph/JSON-LD
│   ├── app.js              # catálogo, filtros, conta, APIs de capa/sinopse
│   ├── styles.css          # identidade visual, temas claro/escuro
│   ├── config.js           # URL e chave pública do Supabase + URL do catálogo
│   ├── manifest.webmanifest# PWA instalável
│   ├── sw.js / pwa.js      # service worker (network-first) e registro
│   ├── privacidade.html    # política de privacidade pública
│   ├── termos.html         # termos de uso públicos
│   └── .well-known/        # Digital Asset Links do APK Android
├── supabase/schema.sql     # tabela user_items com RLS
├── scripts/                # gerar ícones do PWA, validar/enriquecer dados
├── docs/screenshots/       # banner e capturas deste README
├── netlify.toml            # build, CSP e cabeçalhos de segurança
├── DOCUMENTACAO.md         # documentação completa do projeto
├── SECURITY.md · PRIVACIDADE.md · TERMOS.md
└── README.md               # você está aqui :)
```

## 🙏 Créditos

Feito por **[Samuel Medeiros](https://github.com/SamuelMMedeiros)** —
catálogo pessoal de filmes, séries e animes que virou produto.
Capas e sinopses: [AniList](https://anilist.co), [Jikan](https://jikan.moe),
[TVMaze](https://www.tvmaze.com) e [Wikipedia](https://pt.wikipedia.org).
Hospedagem: [Netlify](https://www.netlify.com) · Conta e banco:
[Supabase](https://supabase.com).

<div align="center">

**[▶ Abrir o CineRadar](https://cineradar-site.netlify.app)** &nbsp;·&nbsp;
**[📱 Baixar o APK](https://github.com/SamuelMMedeiros/cineradar-site/releases/latest)** &nbsp;·&nbsp;
**[📚 Catálogo pra-assistir](https://github.com/SamuelMMedeiros/pra-assistir)**

*O que você vai assistir hoje?* 🍿

</div>
