-- Nightly in-database safety copy (free plan has no automatic backups).
-- Every night a copy of every clinic table is kept for 7 days in the private
-- "backup" schema, which the app and the public API cannot reach.
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

create table if not exists backup.snapshots (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  table_name text not null,
  row_count int not null,
  rows jsonb not null
);
create index if not exists snapshots_taken_at_idx on backup.snapshots (taken_at, table_name);
revoke all on backup.snapshots from public, anon, authenticated;

create or replace function backup.take_snapshot(keep_days int default 7) returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record; n int := 0; cnt int; data jsonb; ts timestamptz := now();
begin
  for r in
    select c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'r' and c.relname <> 'audit_log'
    order by 1
  loop
    execute format('select count(*)::int, coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t', r.relname)
      into cnt, data;
    insert into backup.snapshots (taken_at, table_name, row_count, rows) values (ts, r.relname, cnt, data);
    n := n + 1;
  end loop;
  delete from backup.snapshots where taken_at < ts - make_interval(days => keep_days);
  return n;
end $$;
revoke all on function backup.take_snapshot(int) from public, anon, authenticated;

-- Schedule it at 01:00 Cairo (23:00 UTC) where pg_cron is available (Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('physiolize-nightly-snapshot', '0 23 * * *', 'select backup.take_snapshot(7)');
  end if;
end $$;
