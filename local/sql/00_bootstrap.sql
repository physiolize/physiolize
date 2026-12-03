-- The parts of Supabase the clinic edition provides itself: the roles the API uses,
-- the accounts table, and the file buckets. Everything after this file is the same
-- migrations the cloud edition runs, so the rules behave identically.

do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
do $$ begin create role authenticator noinherit login; exception when duplicate_object then null; end $$;
grant anon, authenticated, service_role to authenticator;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Sign-ins from each device. A token is kept only as a hash, and rotates on every refresh.
create table if not exists auth.refresh_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  device text
);
create index if not exists refresh_tokens_user on auth.refresh_tokens (user_id);

-- The API sets the signed-in person's details as a setting on the connection. Two spellings are in
-- use depending on the version, so both are read, the same way the cloud does it.
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    auth.jwt() ->> 'sub'
  )::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.jwt() ->> 'role')
$$;

grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid(), auth.jwt(), auth.role() to anon, authenticated;
grant select on auth.users to authenticated;
revoke all on auth.refresh_tokens from anon, authenticated;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text, name text, owner uuid, created_at timestamptz not null default now()
);
create unique index if not exists objects_bucket_name on storage.objects (bucket_id, name);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select, insert on storage.objects to authenticated;

-- The API roles get table rights the same way the cloud gives them; row level security filters.
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;

-- What this edition has done to its own database.
create schema if not exists local;
create table if not exists local.migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
revoke all on schema local from public, anon, authenticated;
