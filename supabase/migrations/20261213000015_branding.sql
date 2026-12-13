-- Each clinic shows its own mark, not ours. The logo goes on the header, the invoices and the
-- reports the patient takes home; Physiolize keeps a small mark at the foot of the menu. Staff
-- carry a picture of their own.
--
-- The two kinds of file are not alike, so they are not kept alike. A clinic's logo is already on
-- every invoice a patient walks out with, so it is public and loads straight from its address.
-- A picture of a member of staff is personal, so it stays private and is reached through a link
-- that expires, like a patient's files.

-- ---------------------------------------------------------------------------
-- 1. Where the two paths are kept
-- ---------------------------------------------------------------------------
alter table public.clinics     add column if not exists logo_path  text;
alter table public.memberships add column if not exists photo_path text;

-- Reading a membership is column by column: salaries are not in the list, and a column added
-- without a grant is readable by nobody. This one has to be named or no picture ever appears.
grant select (photo_path) on public.memberships to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The two buckets
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinic-logos', 'clinic-logos', true, 2097152,
        array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-photos', 'staff-photos', false, 2097152,
        array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- A staff picture sits at <clinic>/<membership>/<file>, so the second step of the path says
-- whose picture it is.
create or replace function app.path_member(p text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p, '/', 2)::uuid;
exception when others then
  return null;
end;
$$;
grant execute on function app.path_member(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Who may put a file there
-- ---------------------------------------------------------------------------
-- The logo belongs to the clinic, so whoever runs the clinic sets it. Reading needs no policy:
-- the bucket is public and the logo is on the invoices anyway.
drop policy if exists "clinic logo write" on storage.objects;
create policy "clinic logo write" on storage.objects for insert to authenticated
  with check (bucket_id = 'clinic-logos' and app.has_perm(app.path_clinic(name), 'settings.manage'));
drop policy if exists "clinic logo replace" on storage.objects;
create policy "clinic logo replace" on storage.objects for update to authenticated
  using (bucket_id = 'clinic-logos' and app.has_perm(app.path_clinic(name), 'settings.manage'))
  with check (bucket_id = 'clinic-logos' and app.has_perm(app.path_clinic(name), 'settings.manage'));
drop policy if exists "clinic logo remove" on storage.objects;
create policy "clinic logo remove" on storage.objects for delete to authenticated
  using (bucket_id = 'clinic-logos' and app.has_perm(app.path_clinic(name), 'settings.manage'));

-- A picture of a person is that person's own: colleagues in the clinic can see it, and nobody
-- else sets it or removes it.
drop policy if exists "staff photo read" on storage.objects;
create policy "staff photo read" on storage.objects for select to authenticated
  using (bucket_id = 'staff-photos' and app.is_member(app.path_clinic(name)));
drop policy if exists "staff photo own write" on storage.objects;
create policy "staff photo own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'staff-photos'
              and app.path_member(name) = app.my_membership_id(app.path_clinic(name)));
drop policy if exists "staff photo own replace" on storage.objects;
create policy "staff photo own replace" on storage.objects for update to authenticated
  using (bucket_id = 'staff-photos'
         and app.path_member(name) = app.my_membership_id(app.path_clinic(name)))
  with check (bucket_id = 'staff-photos'
              and app.path_member(name) = app.my_membership_id(app.path_clinic(name)));
drop policy if exists "staff photo own remove" on storage.objects;
create policy "staff photo own remove" on storage.objects for delete to authenticated
  using (bucket_id = 'staff-photos'
         and app.path_member(name) = app.my_membership_id(app.path_clinic(name)));

-- ---------------------------------------------------------------------------
-- 4. A path may only point at its owner
-- ---------------------------------------------------------------------------
-- The row carries the path, and the row is written by the browser, so the path is checked here:
-- a clinic cannot name another clinic's logo, and nobody can put their own face on a colleague's
-- record. This is a trigger of its own so the membership guard stays as it is.
create or replace function app.guard_own_photo()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new; -- service role / migrations
  end if;
  if new.photo_path is distinct from old.photo_path then
    if old.user_id is distinct from (select auth.uid()) then
      raise exception 'Only this person can change their own picture';
    end if;
    if new.photo_path is not null
       and (app.path_clinic(new.photo_path) is distinct from new.clinic_id
            or app.path_member(new.photo_path) is distinct from new.id) then
      raise exception 'That picture does not belong to this staff record';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_own_photo on public.memberships;
create trigger guard_own_photo before update on public.memberships
  for each row execute function app.guard_own_photo();

create or replace function app.guard_clinic_logo()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if new.logo_path is distinct from old.logo_path
     and new.logo_path is not null
     and app.path_clinic(new.logo_path) is distinct from new.id then
    raise exception 'That logo does not belong to this clinic';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_clinic_logo on public.clinics;
create trigger guard_clinic_logo before update on public.clinics
  for each row execute function app.guard_clinic_logo();
