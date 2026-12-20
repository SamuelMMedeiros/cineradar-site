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
