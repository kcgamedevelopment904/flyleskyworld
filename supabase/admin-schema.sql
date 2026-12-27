-- FLYLE secure management center — Supabase production schema.
-- Creates no users, passwords, or secret API keys.

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.flyle_admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('admin','viewer')),
  created_at timestamptz not null default now()
);
create table if not exists public.flyle_file_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 48),
  created_at timestamptz not null default now()
);
create table if not exists public.flyle_game_files (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  object_path text not null unique,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  mime_type text,
  category_id uuid not null references public.flyle_file_categories(id) on delete restrict,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

-- Keep the privileged helper in a non-exposed schema, not public.
create or replace function private.is_flyle_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.flyle_admin_profiles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;
revoke all on function private.is_flyle_admin() from public, anon;
grant execute on function private.is_flyle_admin() to authenticated;

alter table public.flyle_admin_profiles enable row level security;
alter table public.flyle_file_categories enable row level security;
alter table public.flyle_game_files enable row level security;

drop policy if exists "flyle users read own admin profile" on public.flyle_admin_profiles;
create policy "flyle users read own admin profile"
on public.flyle_admin_profiles for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "flyle admins manage categories" on public.flyle_file_categories;
create policy "flyle admins manage categories"
on public.flyle_file_categories for all to authenticated
using (private.is_flyle_admin()) with check (private.is_flyle_admin());

drop policy if exists "flyle admins manage game files" on public.flyle_game_files;
create policy "flyle admins manage game files"
on public.flyle_game_files for all to authenticated
using (private.is_flyle_admin()) with check (private.is_flyle_admin());

revoke all on public.flyle_admin_profiles from anon;
revoke all on public.flyle_file_categories from anon;
revoke all on public.flyle_game_files from anon;
grant select on public.flyle_admin_profiles to authenticated;
grant select, insert, update, delete on public.flyle_file_categories to authenticated;
grant select, insert, update, delete on public.flyle_game_files to authenticated;

insert into public.flyle_file_categories(name) values
 ('地圖資料'),('建築模型'),('道路與交通'),('人物與車輛'),
 ('音效'),('UI／介面'),('程式模組'),('備份與更新')
on conflict (name) do nothing;

insert into storage.buckets (id, name, public)
values ('flyle-private', 'flyle-private', false)
on conflict (id) do update set public = false;

drop policy if exists "FLYLE admins access private game files" on storage.objects;
create policy "FLYLE admins access private game files"
on storage.objects for all to authenticated
using (bucket_id = 'flyle-private' and private.is_flyle_admin())
with check (bucket_id = 'flyle-private' and private.is_flyle_admin());

-- After an owner creates the first Auth user, grant admin by that user's UUID
-- in the Supabase SQL editor. Never commit a password or service_role key.
-- insert into public.flyle_admin_profiles(user_id, role)
-- values ('AUTH_USER_UUID', 'admin')
-- on conflict (user_id) do update set role = 'admin';
