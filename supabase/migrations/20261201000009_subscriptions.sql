-- Physiolize subscriptions and platform promo codes.
-- A clinic's subscription row says which plan it is on and whether a promo code covers it.
-- Promo codes live in a schema that signed-in users cannot read; the only way in is redeem_promo().
-- The codes themselves are inserted by the operator, never committed to this repository.

create schema if not exists platform;
revoke all on schema platform from public, anon, authenticated;

create table platform.promo_codes (
  code text primary key check (code ~ '^[A-Z0-9-]{8,40}$'),
  label text,
  percent_off int not null check (percent_off between 1 and 100),
  duration_months int check (duration_months > 0),          -- null means for the life of the clinic
  max_clinics int not null check (max_clinics > 0),
  redeem_before timestamptz,                                 -- null means no deadline to redeem
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table platform.promo_redemptions (
  code text not null references platform.promo_codes(code),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  redeemed_by uuid references auth.users(id),
  redeemed_at timestamptz not null default now(),
  primary key (code, clinic_id)
);

-- Failed attempts, so nobody can guess codes by trying many in a row.
create table platform.promo_attempts (
  user_id uuid not null,
  tried_at timestamptz not null default now()
);
create index promo_attempts_user on platform.promo_attempts (user_id, tried_at);

create table public.clinic_subscriptions (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  plan text not null default 'clinic' check (plan in ('solo', 'clinic', 'center')),
  promo_code text,
  percent_off int not null default 0 check (percent_off between 0 and 100),
  discount_lifetime boolean not null default false,
  discount_until timestamptz,
  paid_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.clinic_subscriptions enable row level security;
create policy clinic_subscriptions_read on public.clinic_subscriptions
  for select to authenticated using (app.is_member(clinic_id));
revoke insert, update, delete on public.clinic_subscriptions from authenticated, anon;
grant select on public.clinic_subscriptions to authenticated;

-- Every clinic gets a subscription row when it is created.
create or replace function app.add_subscription() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.clinic_subscriptions (clinic_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function app.add_subscription() from public;
drop trigger if exists add_subscription on public.clinics;
create trigger add_subscription after insert on public.clinics for each row execute function app.add_subscription();
insert into public.clinic_subscriptions (clinic_id) select id from public.clinics on conflict do nothing;

-- Redeem a promo code for a clinic. Needs settings.manage in that clinic.
-- Returns {ok, error, subscription}. A wrong code is recorded and returned, not raised,
-- so the attempt row survives and the 10-per-hour limit works.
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
  if not app.has_perm(p_clinic, 'settings.manage') then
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
revoke all on function public.redeem_promo(uuid, text) from public, anon;
grant execute on function public.redeem_promo(uuid, text) to authenticated;

-- The plan a clinic intends to pay for. Billing is manual until online payment ships.
create or replace function public.set_plan(p_clinic uuid, p_plan text)
returns public.clinic_subscriptions
language plpgsql security definer set search_path = ''
as $$
declare sub public.clinic_subscriptions;
begin
  if not app.has_perm(p_clinic, 'settings.manage') then raise exception 'Only the clinic manager can change the plan'; end if;
  if p_plan not in ('solo', 'clinic', 'center') then raise exception 'Unknown plan'; end if;
  update public.clinic_subscriptions set plan = p_plan, updated_at = now() where clinic_id = p_clinic returning * into sub;
  return sub;
end $$;
revoke all on function public.set_plan(uuid, text) from public, anon;
grant execute on function public.set_plan(uuid, text) to authenticated;
