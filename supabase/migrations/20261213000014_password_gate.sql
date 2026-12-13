-- An invited person signs in from the link in their email before they have a password of their
-- own. The app asked them to choose one, but only the app asked: password_set() cleared the flag
-- for whoever called it, so a browser could skip the question and carry on with a session it got
-- from a link. From here the flag is cleared by setting a password and by nothing else, and while
-- it stands the database answers that person nothing at all.

-- ---------------------------------------------------------------------------
-- 1. The flag clears itself, and only a real password clears it
-- ---------------------------------------------------------------------------
create or replace function app.clear_must_set_password()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and coalesce(new.encrypted_password, '') <> '' then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) - 'must_set_password';
  end if;
  return new;
end;
$$;
revoke all on function app.clear_must_set_password() from public, anon, authenticated;
drop trigger if exists clear_must_set_password on auth.users;
create trigger clear_must_set_password before update on auth.users
  for each row execute function app.clear_must_set_password();

-- Nobody clears it by asking any more.
drop function if exists public.password_set();

-- ---------------------------------------------------------------------------
-- 2. Who still owes a password
-- ---------------------------------------------------------------------------
-- Read from the table rather than from the key the browser carries. That key is written at
-- sign-in, so it would still say "owes a password" for an hour after they set one, and the person
-- would be locked out of their own clinic until it was renewed.
create or replace function app.must_set_password()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select (u.raw_app_meta_data ->> 'must_set_password')::boolean
       from auth.users u where u.id = (select auth.uid())), false);
$$;
grant execute on function app.must_set_password() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Until the password is set, they belong to nothing and may do nothing
-- ---------------------------------------------------------------------------
-- These two carry every policy in the system between them: has_perm() is has_perm_unpaid() plus
-- the subscription, and every table is read through one or the other. Adding the check here, and
-- not to each policy, is what makes it impossible to miss a table.
create or replace function app.is_member(c uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select not app.must_set_password() and exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
  );
$$;

create or replace function app.has_perm_unpaid(c uuid, p text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select not app.must_set_password() and exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
      and (m.is_owner or p = any (m.permissions))
  );
$$;

-- Joining a clinic is not something to do from a link alone either.
create or replace function public.answer_invite(p_membership uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare ok boolean;
begin
  if app.must_set_password() then
    raise exception 'Choose a password for your account first';
  end if;
  select exists (select 1 from public.my_invites() i where i.membership_id = p_membership) into ok;
  if not ok then raise exception 'This invitation is no longer valid'; end if;
  if p_accept then
    perform set_config('app.invite_accept', 'on', true);
    update public.memberships set user_id = (select auth.uid()), updated_at = now() where id = p_membership;
    perform set_config('app.invite_accept', 'off', true);
  else
    update public.memberships set invite_declined_at = now(), updated_at = now() where id = p_membership;
  end if;
end;
$$;
revoke all on function public.answer_invite(uuid, boolean) from public, anon;
grant execute on function public.answer_invite(uuid, boolean) to authenticated;
