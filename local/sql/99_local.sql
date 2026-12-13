-- Differences between the clinic edition and the cloud one, applied after every migration.

-- There are no subscriptions here: the clinic owns its licence, so the system is always open.
create or replace function app.clinic_active(c uuid)
returns boolean language sql immutable set search_path = ''
as $$ select true $$;

-- Nobody signs up or pays from inside the system, and there is no sample clinic.
revoke execute on function public.create_clinic(text, text, text, text, text, text) from public, anon, authenticated;
do $$
begin
  if to_regprocedure('public.create_demo_clinic()') is not null then
    execute 'revoke execute on function public.create_demo_clinic() from public, anon, authenticated';
  end if;
  if to_regprocedure('public.quote_price(text,int,text)') is not null then
    execute 'revoke execute on function public.quote_price(text,int,text) from public, anon, authenticated';
  end if;
  if to_regprocedure('public.redeem_promo(uuid,text)') is not null then
    execute 'revoke execute on function public.redeem_promo(uuid,text) from public, anon, authenticated';
  end if;
end;
$$;

-- Staff accounts are made by the clinic manager on this computer, not by email invitation.
-- p_actor is the person asking. Setting somebody's password is the same as becoming them, so who
-- is asking has to be part of the question and not left to the page that calls this.
drop function if exists local.set_staff_login(uuid, text, text);
create or replace function local.set_staff_login(p_membership uuid, p_email text, p_password_hash text, p_actor uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  m public.memberships;
  uid uuid;
begin
  select * into m from public.memberships where id = p_membership;
  if not found then raise exception 'Staff member not found'; end if;
  if not m.active then raise exception 'This staff member is inactive'; end if;
  -- An owner's sign-in is changed by an owner alone. Whoever may add staff could otherwise give
  -- the owner's address a password of their choosing and sign in as the owner, which hands over
  -- the pay, the settings and the licence in one step.
  if m.is_owner and not exists (select 1 from public.memberships o
        where o.clinic_id = m.clinic_id and o.user_id = p_actor and o.active and o.is_owner) then
    raise exception 'Only an owner can change an owner''s sign-in';
  end if;
  select id into uid from auth.users where lower(email) = lower(btrim(p_email));
  -- The address may already have an account. It is given a new password only when the account is
  -- this staff member's own, or belongs to no staff record at all.
  if uid is not null and uid is distinct from m.user_id
     and exists (select 1 from public.memberships o where o.user_id = uid and o.id <> p_membership) then
    raise exception 'This login already belongs to another staff member';
  end if;
  if uid is null then
    insert into auth.users (email, encrypted_password) values (lower(btrim(p_email)), p_password_hash) returning id into uid;
  else
    update auth.users set encrypted_password = p_password_hash, updated_at = now() where id = uid;
  end if;
  if m.user_id is distinct from uid then
    update public.memberships set user_id = uid, email = lower(btrim(p_email)), updated_at = now() where id = p_membership;
  elsif lower(coalesce(m.email, '')) is distinct from lower(btrim(p_email)) then
    update public.memberships set email = lower(btrim(p_email)), updated_at = now() where id = p_membership;
  end if;
  return uid;
end;
$$;

-- Supabase grants SELECT to the signed-out role on every table and lets row security return nothing;
-- the clinic edition does the same, so a signed-out request gets an empty answer, not an error.
grant select on all tables in schema public to anon;
