-- CineRadar: dados pessoais por usuário. Rode no SQL Editor do Supabase.
create table if not exists public.user_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null,
  titulo text not null,
  tipo text not null check (tipo in ('filme','serie','anime','outro')),
  status text not null default 'quero_assistir'
    check (status in ('quero_assistir','assistindo','ja_assisti','abandonado')),
  temporada int,
  episodio int,
  nota int check (nota between 1 and 5),
  ano int,
  generos text[] not null default '{}',
  sinopse text,
  poster text,
  custom boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, item_id)
);
alter table public.user_items enable row level security;
drop policy if exists "own rows select" on public.user_items;
drop policy if exists "own rows insert" on public.user_items;
drop policy if exists "own rows update" on public.user_items;
drop policy if exists "own rows delete" on public.user_items;
create policy "own rows select" on public.user_items for select using (auth.uid() = user_id);
create policy "own rows insert" on public.user_items for insert with check (auth.uid() = user_id);
create policy "own rows update" on public.user_items for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows delete" on public.user_items for delete using (auth.uid() = user_id);

-- Reforços 20/12/2026 (segurança/performance). Idempotente.
alter table public.user_items alter column user_id set default auth.uid();
create index if not exists user_items_user_id_idx on public.user_items (user_id);
create index if not exists user_items_user_status_idx on public.user_items (user_id, status);
-- Limites de tamanho e capa somente HTTPS (defesa em profundidade; cliente também valida).
do $$ begin
  alter table public.user_items add constraint user_items_titulo_len check (char_length(titulo) between 1 and 180);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.user_items add constraint user_items_sinopse_len check (sinopse is null or char_length(sinopse) <= 4000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.user_items add constraint user_items_poster_https check (poster is null or poster like 'https://%');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.user_items add constraint user_items_progresso check (
    (temporada is null or temporada between 0 and 1000) and
    (episodio is null or episodio between 0 and 100000));
exception when duplicate_object then null; end $$;
comment on table public.user_items is 'Dados pessoais do painel CineRadar. RLS obrigatório: cada usuário só acessa as próprias linhas. Nunca expor service_role no cliente.';
