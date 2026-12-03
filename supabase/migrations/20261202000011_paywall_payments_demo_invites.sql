-- Paywall, manual payments, a separate demo, and invites that the invited person accepts.

-- ---------------------------------------------------------------------------
-- Paywall: a clinic works only while its subscription is active.
-- Active = sample (demo) clinic, a 100% code still valid, or paid until a future date.
-- ---------------------------------------------------------------------------
create or replace function app.clinic_active(c uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.clinics cl where cl.id = c and cl.is_demo)
      or exists (select 1 from public.clinic_subscriptions s where s.clinic_id = c and (
           (s.percent_off = 100 and (s.discount_lifetime or s.discount_until > now()))
           or s.paid_until > now()));
$$;
grant execute on function app.clinic_active(uuid) to authenticated;

-- The permission check without the paywall: used only for paying and for redeeming codes.
create or replace function app.has_perm_unpaid(c uuid, p text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
      and (m.is_owner or p = any (m.permissions))
  );
$$;
grant execute on function app.has_perm_unpaid(uuid, text) to authenticated;

-- Every permission in the app now also needs an active subscription.
create or replace function app.has_perm(c uuid, p text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select app.has_perm_unpaid(c, p) and app.clinic_active(c);
$$;

create or replace function public.redeem_promo(p_clinic uuid, p_code text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  pc platform.promo_codes;
  used int;
  sub public.clinic_subscriptions;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not app.has_perm_unpaid(p_clinic, 'settings.manage') then
    raise exception 'Only the clinic manager can add a promo code';
  end if;
  if (select count(*) from platform.promo_attempts where user_id = uid and tried_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  select * into pc from platform.promo_codes where code = c for update;
  if not found or not pc.active or (pc.redeem_before is not null and pc.redeem_before < now()) then
    insert into platform.promo_attempts (user_id) values (uid);
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  insert into public.clinic_subscriptions (clinic_id) values (p_clinic) on conflict do nothing;
  select * into sub from public.clinic_subscriptions where clinic_id = p_clinic for update;
  if exists (select 1 from platform.promo_redemptions r where r.code = c and r.clinic_id = p_clinic) then
    return jsonb_build_object('ok', false, 'error', 'already_used');
  end if;
  if sub.discount_lifetime and sub.percent_off >= pc.percent_off then
    return jsonb_build_object('ok', false, 'error', 'has_better');
  end if;
  select count(*) into used from platform.promo_redemptions r where r.code = c;
  if used >= pc.max_clinics then
    return jsonb_build_object('ok', false, 'error', 'limit_reached');
  end if;

  insert into platform.promo_redemptions (code, clinic_id, redeemed_by) values (c, p_clinic, uid);
  update public.clinic_subscriptions set
    promo_code = c,
    percent_off = pc.percent_off,
    discount_lifetime = pc.duration_months is null,
    discount_until = case when pc.duration_months is null then null
                          else greatest(now(), coalesce(discount_until, now())) + make_interval(months => pc.duration_months) end,
    updated_at = now()
  where clinic_id = p_clinic
  returning * into sub;
  return jsonb_build_object('ok', true, 'subscription', to_jsonb(sub));
end $$;

create or replace function public.set_plan(p_clinic uuid, p_plan text)
returns public.clinic_subscriptions
language plpgsql security definer set search_path = ''
as $$
declare sub public.clinic_subscriptions;
begin
  if not app.has_perm_unpaid(p_clinic, 'settings.manage') then raise exception 'Only the clinic manager can change the plan'; end if;
  if p_plan not in ('solo', 'clinic', 'center') then raise exception 'Unknown plan'; end if;
  update public.clinic_subscriptions set plan = p_plan, updated_at = now() where clinic_id = p_clinic returning * into sub;
  return sub;
end $$;

-- ---------------------------------------------------------------------------
-- Platform admins: the people who review payments.
-- ---------------------------------------------------------------------------
create table if not exists platform.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
create or replace function app.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from platform.admins a where a.user_id = (select auth.uid()));
$$;
grant execute on function app.is_platform_admin() to authenticated;
create or replace function public.am_i_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select app.is_platform_admin(); $$;
revoke all on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Manual payments: the clinic transfers by Vodafone Cash or InstaPay, uploads the
-- screenshot and books an introduction visit. An admin approves or rejects.
-- ---------------------------------------------------------------------------
create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  plan text not null check (plan in ('solo', 'clinic', 'center')),
  months int not null check (months in (1, 12)),
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('vodafone_cash', 'instapay')),
  sender text not null check (length(btrim(sender)) between 3 and 80),
  proof_path text not null,
  visit_at timestamptz not null,
  contact_phone text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz
);
create index on public.payment_requests (clinic_id, created_at desc);
create index on public.payment_requests (status, created_at);
alter table public.payment_requests enable row level security;
create policy "managers read own requests" on public.payment_requests for select to authenticated
  using (app.has_perm_unpaid(clinic_id, 'settings.manage') or app.is_platform_admin());
create policy "managers send requests" on public.payment_requests for insert to authenticated
  with check (app.has_perm_unpaid(clinic_id, 'settings.manage'));
revoke update, delete on public.payment_requests from authenticated, anon;
grant select, insert on public.payment_requests to authenticated;

-- Prices are set here, not by the browser.
create or replace function app.check_payment_request()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  monthly numeric := case new.plan when 'solo' then 399 when 'clinic' then 899 else 1799 end;
begin
  if current_user <> 'authenticated' then return new; end if;
  new.status := 'pending';
  new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
  new.created_by := (select auth.uid());
  new.amount := case when new.months = 12 then monthly * 10 else monthly end;
  if app.path_clinic(new.proof_path) is distinct from new.clinic_id then
    raise exception 'Upload the transfer screenshot first';
  end if;
  if new.visit_at < now() then
    raise exception 'Pick a time in the future for the visit';
  end if;
  if exists (select 1 from public.payment_requests r where r.clinic_id = new.clinic_id and r.status = 'pending') then
    raise exception 'A payment for this clinic is already waiting for review';
  end if;
  return new;
end;
$$;
create trigger check_payment_request before insert on public.payment_requests
  for each row execute function app.check_payment_request();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 8388608, array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do nothing;
create policy "payment proofs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and app.has_perm_unpaid(app.path_clinic(name), 'settings.manage'));
create policy "payment proofs read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (app.has_perm_unpaid(app.path_clinic(name), 'settings.manage') or app.is_platform_admin()));

-- The admin's list of requests, with what is needed to check them.
create or replace function public.admin_payment_requests()
returns table (id uuid, clinic_id uuid, clinic_name text, owner_email text, plan text, months int, amount numeric,
               method text, sender text, proof_path text, visit_at timestamptz, contact_phone text,
               status text, review_note text, created_at timestamptz, reviewed_at timestamptz, paid_until timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then raise exception 'Not allowed'; end if;
  return query
    select r.id, r.clinic_id, coalesce(c.name_ar, c.name_en), (select u.email::text from auth.users u where u.id = r.created_by),
           r.plan, r.months, r.amount, r.method, r.sender, r.proof_path, r.visit_at, r.contact_phone,
           r.status, r.review_note, r.created_at, r.reviewed_at, s.paid_until
    from public.payment_requests r
    join public.clinics c on c.id = r.clinic_id
    left join public.clinic_subscriptions s on s.clinic_id = r.clinic_id
    order by (r.status = 'pending') desc, r.created_at desc
    limit 300;
end;
$$;
revoke all on function public.admin_payment_requests() from public, anon;
grant execute on function public.admin_payment_requests() to authenticated;

create or replace function public.review_payment(p_id uuid, p_approve boolean, p_note text default null)
returns public.payment_requests
language plpgsql security definer set search_path = ''
as $$
declare r public.payment_requests;
begin
  if not app.is_platform_admin() then raise exception 'Not allowed'; end if;
  select * into r from public.payment_requests where id = p_id for update;
  if not found then raise exception 'Not found'; end if;
  if r.status <> 'pending' then raise exception 'This payment was already reviewed'; end if;
  if not p_approve and coalesce(btrim(p_note), '') = '' then raise exception 'Write the reason for rejecting'; end if;
  update public.payment_requests set status = case when p_approve then 'approved' else 'rejected' end,
         review_note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_by = (select auth.uid()), reviewed_at = now()
   where id = p_id returning * into r;
  if p_approve then
    insert into public.clinic_subscriptions (clinic_id) values (r.clinic_id) on conflict do nothing;
    update public.clinic_subscriptions
       set plan = r.plan,
           paid_until = greatest(now(), coalesce(paid_until, now())) + make_interval(months => r.months),
           updated_at = now()
     where clinic_id = r.clinic_id;
  end if;
  return r;
end;
$$;
revoke all on function public.review_payment(uuid, boolean, text) from public, anon;
grant execute on function public.review_payment(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Demo: only throwaway demo accounts (made by the demo function) get the sample clinic,
-- so nobody can use it as a free clinic. Demo accounts are removed after a day.
-- ---------------------------------------------------------------------------
create or replace function app.is_demo_user()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select (u.raw_app_meta_data ->> 'demo')::boolean from auth.users u where u.id = (select auth.uid())), false);
$$;

do $$
declare src text;
begin
  select pg_get_functiondef('public.create_demo_clinic()'::regprocedure) into src;
  if position('app.is_demo_user()' in src) = 0 then
    src := replace(src, $q$if uid is null then raise exception 'Sign in first'; end if;$q$,
                        $q$if uid is null then raise exception 'Sign in first'; end if;
  if not app.is_demo_user() then raise exception 'The sample clinic opens from the demo link'; end if;$q$);
    execute src;
  end if;
end;
$$;

create table if not exists platform.demo_starts (
  started_at timestamptz not null default now()
);

-- Removes demo clinics older than a day and returns the demo accounts to delete.
-- Called only by the demo function with the service key.
create or replace function public.cleanup_demos()
returns setof uuid language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.clinics c
   where c.is_demo and c.created_at < now() - interval '1 day'
     and exists (select 1 from auth.users u where u.id = c.created_by and (u.raw_app_meta_data ->> 'demo') = 'true');
  delete from platform.demo_starts where started_at < now() - interval '1 day';
  return query select u.id from auth.users u
    where (u.raw_app_meta_data ->> 'demo') = 'true' and u.created_at < now() - interval '1 day';
end;
$$;
revoke all on function public.cleanup_demos() from public, anon, authenticated;

-- Counts demo starts so the public demo link cannot be used to flood the system.
create or replace function public.demo_start_allowed()
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from platform.demo_starts where started_at > now() - interval '1 hour') >= 60 then
    return false;
  end if;
  insert into platform.demo_starts default values;
  return true;
end;
$$;
revoke all on function public.demo_start_allowed() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.cleanup_demos() to service_role;
    grant execute on function public.demo_start_allowed() to service_role;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invites to people who already have an account: they accept in the app.
-- ---------------------------------------------------------------------------
alter table public.memberships add column if not exists invite_declined_at timestamptz;

create or replace function public.my_invites()
returns table (membership_id uuid, clinic_id uuid, clinic_name_en text, clinic_name_ar text, role_key text, invited_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.id, c.id, c.name_en, c.name_ar, m.role_key, m.created_at
  from public.memberships m
  join public.clinics c on c.id = m.clinic_id
  join auth.users u on u.id = (select auth.uid())
  where m.user_id is null and m.active and m.invite_declined_at is null
    and m.email is not null and lower(btrim(m.email)) = lower(u.email)
    and u.email_confirmed_at is not null
    and not exists (select 1 from public.memberships o where o.clinic_id = m.clinic_id and o.user_id = u.id);
$$;
revoke all on function public.my_invites() from public, anon;
grant execute on function public.my_invites() to authenticated;

-- Accepting links the invited account to the staff record; the membership guard allows only this path.
do $$
declare src text;
begin
  select pg_get_functiondef('app.guard_membership()'::regprocedure) into src;
  if position('app.invite_accept' in src) = 0 then
    src := replace(src, $q$  if (select auth.uid()) is null then$q$,
      $q$  if tg_op = 'UPDATE' and old.user_id is null and new.user_id = (select auth.uid())
     and current_setting('app.invite_accept', true) = 'on' then
    return new;
  end if;
  if (select auth.uid()) is null then$q$);
    execute src;
  end if;
end;
$$;

create or replace function public.answer_invite(p_membership uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare ok boolean;
begin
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
