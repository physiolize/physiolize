-- Security hardening after an adversarial review of the whole system, December 2026.
--   1. Nobody hands out access they do not hold themselves.
--   2. A promo code is no longer checked for whoever asks: the check moved behind the server.
--   3. A checkout that fails half way leaves no clinic behind and does not spend a code's place.
--   4. Row level security on every table in public is checked here, now and on every deploy.

-- ---------------------------------------------------------------------------
-- 1. Nobody hands out access they do not hold themselves
-- ---------------------------------------------------------------------------
-- Before this, anybody with staff.manage could write a colleague -- or a second account of their
-- own, invited to an address they keep -- a membership carrying settings.manage, payroll and
-- billing, and so reach well past their own place. Ownership was guarded; the rest was not.
create or replace function app.guard_membership()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  caller_is_owner boolean;
  caller_perms text[];
  granted text[];
begin
  -- Accepting an invitation is the one way a membership may take on a user, and answer_invite()
  -- is the only caller that turns this on. The address must match the account's own confirmed
  -- address too, so the flag alone, if it ever leaked, would claim nothing.
  if tg_op = 'UPDATE' and old.user_id is null and new.user_id = (select auth.uid())
     and current_setting('app.invite_accept', true) = 'on'
     and old.active and old.invite_declined_at is null and old.email is not null
     and exists (select 1 from auth.users u
                  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
                    and lower(btrim(old.email)) = lower(btrim(u.email))) then
    return new;
  end if;
  if (select auth.uid()) is null then
    return new; -- service role / migrations
  end if;
  select exists (select 1 from public.memberships m
                 where m.clinic_id = new.clinic_id and m.user_id = (select auth.uid()) and m.active and m.is_owner)
    into caller_is_owner;

  if tg_op = 'INSERT' then
    if new.is_owner and not caller_is_owner and not (
      -- the founder's own first membership, created by create_clinic()
      new.user_id = (select auth.uid())
      and exists (select 1 from public.clinics c where c.id = new.clinic_id and c.created_by = (select auth.uid()))
      and not exists (select 1 from public.memberships m where m.clinic_id = new.clinic_id)
    ) then
      raise exception 'Only an owner can add another owner';
    end if;
  else
    if new.user_id is distinct from old.user_id then
      raise exception 'A membership cannot move to another user';
    end if;
    if (new.is_owner is distinct from old.is_owner) and not caller_is_owner then
      raise exception 'Only an owner can change ownership';
    end if;
    if old.is_owner and not caller_is_owner then
      raise exception 'Only an owner can change an owner';
    end if;
    if new.user_id = (select auth.uid()) and not caller_is_owner and (
         new.permissions is distinct from old.permissions
      or new.role_key is distinct from old.role_key
      or new.needs_cosign is distinct from old.needs_cosign
      or new.commission_percent is distinct from old.commission_percent
      or new.monthly_salary is distinct from old.monthly_salary
      or new.active is distinct from old.active) then
      raise exception 'You cannot change your own access or pay';
    end if;
  end if;

  -- Only known permission keys.
  if exists (select 1 from unnest(new.permissions) p where p not in (select key from public.permission_catalog)) then
    raise exception 'Unknown permission';
  end if;

  -- The new rule: someone who is not an owner may only pass on what they hold themselves.
  -- Owners are left out of the comparison because an owner already has everything.
  if not caller_is_owner and not new.is_owner then
    select coalesce(m.permissions, '{}') into caller_perms from public.memberships m
     where m.clinic_id = new.clinic_id and m.user_id = (select auth.uid()) and m.active
     limit 1;
    if tg_op = 'INSERT' then
      granted := coalesce(new.permissions, '{}');
    else
      -- Only what this change adds: a colleague keeps access they were given earlier by an owner.
      granted := array(select p from unnest(coalesce(new.permissions, '{}')) p
                       where not (p = any (coalesce(old.permissions, '{}'))));
    end if;
    if exists (select 1 from unnest(granted) p where not (p = any (coalesce(caller_perms, '{}')))) then
      raise exception 'You can only give access you have yourself';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. A promo code is not checked for whoever asks
-- ---------------------------------------------------------------------------
-- The checkout page needs a price before anybody signs in, so the plain price stays open.
create or replace function public.quote_price(p_plan text, p_months int)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_plan not in ('solo', 'clinic', 'center') or p_months not in (1, 12) then
    raise exception 'Unknown plan';
  end if;
  return jsonb_build_object(
    'base', app.plan_amount(p_plan, p_months, 0),
    'percent_off', 0,
    'amount', app.plan_amount(p_plan, p_months, 0),
    'code', null, 'code_lifetime', null, 'code_months', null);
end;
$$;
grant execute on function public.quote_price(text, int) to anon, authenticated;

-- Checking a code is another matter. Answered freely and without a limit, it tells anybody which
-- codes are real, and a launch code is worth a lifetime subscription. The code check moves to a
-- function of its own that only the server may call, and the old open form goes away entirely
-- (its code argument had a default, which also made a two-argument call ambiguous).
create or replace function public.quote_price_code(p_plan text, p_months int, p_code text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  c text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  pc platform.promo_codes;
  pct int := 0;
  code_state text := null;
begin
  if p_plan not in ('solo', 'clinic', 'center') or p_months not in (1, 12) then
    raise exception 'Unknown plan';
  end if;
  if c <> '' then
    select * into pc from platform.promo_codes where code = c;
    if not found or not pc.active or (pc.redeem_before is not null and pc.redeem_before < now()) then
      code_state := 'invalid';
    elsif (select count(*) from platform.promo_redemptions r where r.code = c) >= pc.max_clinics then
      code_state := 'limit_reached';
    else
      code_state := 'ok';
      pct := pc.percent_off;
    end if;
  end if;
  return jsonb_build_object(
    'base', app.plan_amount(p_plan, p_months, 0),
    'percent_off', pct,
    'amount', app.plan_amount(p_plan, p_months, pct),
    'code', code_state,
    'code_lifetime', case when code_state = 'ok' then pc.duration_months is null end,
    'code_months', case when code_state = 'ok' then pc.duration_months end);
end;
$$;
revoke all on function public.quote_price_code(text, int, text) from public, anon, authenticated;
drop function if exists public.quote_price(text, int, text);

create table if not exists platform.code_attempts (
  ip text not null,
  tried_at timestamptz not null default now()
);
create index if not exists code_attempts_ip on platform.code_attempts (ip, tried_at);
create index if not exists code_attempts_at on platform.code_attempts (tried_at);

-- A wrong code costs a try, a right one does not. One address is limited, and so is everybody
-- together, so a crowd of addresses cannot search for codes either.
create or replace function public.quote_code(p_plan text, p_months int, p_code text, p_ip text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  who text := coalesce(nullif(btrim(p_ip), ''), 'unknown');
  q jsonb;
begin
  delete from platform.code_attempts where tried_at < now() - interval '1 day';
  if (select count(*) from platform.code_attempts where ip = who and tried_at > now() - interval '1 hour') >= 10
     or (select count(*) from platform.code_attempts where tried_at > now() - interval '1 hour') >= 200 then
    return jsonb_build_object('code', 'too_many');
  end if;
  q := public.quote_price_code(p_plan, p_months, p_code);
  if coalesce(q ->> 'code', '') <> 'ok' then
    insert into platform.code_attempts (ip) values (who);
  end if;
  return q;
end;
$$;
revoke all on function public.quote_code(text, int, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. A checkout that fails half way leaves nothing behind
-- ---------------------------------------------------------------------------
-- checkout_create() finishes on its own, so a failure after it -- the screenshot not going up,
-- say -- used to leave a clinic nobody can reach and, worse, keep the place the promo code gave
-- it. A code good for five clinics could be emptied without a single clinic ever opening.
-- Removing the clinic gives the code its place back: the redemption row goes with the clinic.
create or replace function public.checkout_undo(p_clinic uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare gone int;
begin
  -- Only a clinic from a checkout that just failed: never one that opened, paid, or holds records.
  delete from public.clinics c
   where c.id = p_clinic
     and not c.is_demo
     and c.created_at > now() - interval '1 hour'
     and not exists (select 1 from public.payment_requests r where r.clinic_id = c.id and r.status = 'approved')
     and not exists (select 1 from public.patients p where p.clinic_id = c.id)
     and not exists (select 1 from public.appointments a where a.clinic_id = c.id);
  get diagnostics gone = row_count;
  return gone > 0;
end;
$$;
revoke all on function public.checkout_undo(uuid) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.quote_code(text, int, text, text) to service_role;
    grant execute on function public.checkout_undo(uuid) to service_role;
    grant execute on function public.quote_price_code(text, int, text) to service_role;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Row level security is not optional, now or later
-- ---------------------------------------------------------------------------
-- The first migration switched row level security on for every table that existed then. A table
-- added later and forgotten would be readable by every signed-in person in every clinic, which is
-- the one mistake in this design that would expose patients. This block switches it on again for
-- everything and refuses to apply if anything is left out, so the deploy fails instead of the data.
do $$
declare
  t text;
  missing text[];
  bare text[];
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  select array_agg(c.relname order by c.relname) into missing
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if coalesce(array_length(missing, 1), 0) > 0 then
    raise exception 'Row level security is off on: %', array_to_string(missing, ', ');
  end if;

  -- A table with no policy at all gives nothing to anybody, which is safe but is usually an
  -- oversight. Worth saying out loud without stopping the deploy.
  select array_agg(c.relname order by c.relname) into bare
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and not exists (select 1 from pg_policy p where p.polrelid = c.oid);
  if coalesce(array_length(bare, 1), 0) > 0 then
    raise notice 'No policy (so no access) on: %', array_to_string(bare, ', ');
  end if;
end;
$$;
