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


-- FLYLE version catalogue: separate from uploaded game files and protected by admin RLS.
create table if not exists public.flyle_version_categories (
  id uuid primary key default gen_random_uuid(),
  category_key text not null unique,
  name text not null unique,
  sort_order integer not null default 100,
  created_at timestamptz not null default now()
);
create table if not exists public.flyle_versions (
  id uuid primary key default gen_random_uuid(),
  version_key text not null unique,
  title text not null,
  category_id uuid not null references public.flyle_version_categories(id) on delete restrict,
  status text not null check (status in ('deployed','merged','open','closed_unmerged','research','prototype')),
  runtime_scope text not null check (runtime_scope in ('production','prototype','infrastructure','documentation','database','research')),
  summary text not null default '',
  notes text,
  github_repo text not null default 'kcgamedevelopment904/flyleskyworld',
  pr_number integer,
  pr_url text,
  commit_sha text,
  deployment_url text,
  source_url text,
  verified boolean not null default false,
  is_current boolean not null default false,
  release_date date,
  sort_order integer not null default 1000,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists flyle_versions_category_idx
  on public.flyle_versions(category_id, sort_order, created_at desc);
create index if not exists flyle_versions_status_idx
  on public.flyle_versions(status, created_at desc);
create index if not exists flyle_versions_pr_idx
  on public.flyle_versions(pr_number) where pr_number is not null;
alter table public.flyle_version_categories enable row level security;
alter table public.flyle_versions enable row level security;
drop policy if exists "flyle admins manage version categories" on public.flyle_version_categories;
create policy "flyle admins manage version categories"
on public.flyle_version_categories for all to authenticated
using (private.is_flyle_admin()) with check (private.is_flyle_admin());
drop policy if exists "flyle admins manage versions" on public.flyle_versions;
create policy "flyle admins manage versions"
on public.flyle_versions for all to authenticated
using (private.is_flyle_admin()) with check (private.is_flyle_admin());
revoke all on public.flyle_version_categories from anon;
revoke all on public.flyle_versions from anon;
grant select, insert, update, delete on public.flyle_version_categories to authenticated;
grant select, insert, update, delete on public.flyle_versions to authenticated;

insert into public.flyle_version_categories(category_key,name,sort_order) values
 ('terrain','地形與高程',10),
 ('buildings','建築與城市生成',20),
 ('roads','道路與交通',30),
 ('stability','載入穩定性與效能',40),
 ('gis','官方 GIS 與地圖資料',50),
 ('prototypes','引擎與技術原型',60),
 ('admin','管理後台與資料庫',70),
 ('architecture','程式架構與文件',80),
 ('release','正式版本與部署',90)
on conflict (category_key) do nothing;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='flyle_version_categories') then
      execute 'alter publication supabase_realtime add table public.flyle_version_categories';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='flyle_versions') then
      execute 'alter publication supabase_realtime add table public.flyle_versions';
    end if;
  end if;
end $$;
