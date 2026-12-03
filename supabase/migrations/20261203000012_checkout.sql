-- Checkout: a new clinic subscribes before it can use the system.
-- Choosing a plan leads to one page: account, clinic, promo code, payment. The clinic opens only
-- after a 100% code or after Physiolize approves the transfer. A partial code lowers what is paid.

-- Price of a plan for a number of months (a year costs 10 months), after a discount.
create or replace function app.plan_amount(p_plan text, p_months int, p_percent int)
returns numeric language sql immutable set search_path = ''
as $$
  select round((case p_plan when 'solo' then 399 when 'clinic' then 899 else 1799 end)
               * (case when p_months = 12 then 10 else 1 end)
               * (100 - least(greatest(coalesce(p_percent, 0), 0), 100)) / 100.0, 2);
$$;

-- The discount a clinic has right now (0 when none or expired).
create or replace function app.clinic_discount(c uuid)
returns int language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.percent_off from public.clinic_subscriptions s
                   where s.clinic_id = c and (s.discount_lifetime or s.discount_until > now())), 0);
$$;

-- What the checkout page shows before anything is saved. Does not use the code.
create or replace function public.quote_price(p_plan text, p_months int, p_code text default null)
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
grant execute on function public.quote_price(text, int, text) to anon, authenticated;

-- Payments from the app also get the clinic's discount, worked out here.
create or replace function app.check_payment_request()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  new.status := 'pending';
  new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
  new.created_by := (select auth.uid());
  new.amount := app.plan_amount(new.plan, new.months, app.clinic_discount(new.clinic_id));
  if new.amount <= 0 then
    raise exception 'Nothing to pay: the promo code covers this plan';
  end if;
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

-- Limits how often one address can use the public checkout.
create table if not exists platform.checkout_attempts (
  ip text not null,
  tried_at timestamptz not null default now()
);
create index if not exists checkout_attempts_ip on platform.checkout_attempts (ip, tried_at);

create or replace function public.checkout_allowed(p_ip text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  delete from platform.checkout_attempts where tried_at < now() - interval '1 day';
  if (select count(*) from platform.checkout_attempts where ip = p_ip and tried_at > now() - interval '1 hour') >= 6 then
    return false;
  end if;
  insert into platform.checkout_attempts (ip) values (p_ip);
  return true;
end;
$$;
revoke all on function public.checkout_allowed(text) from public, anon, authenticated;

-- Creates the clinic for the new owner, applies the code and records the payment.
-- Only the checkout function calls this, with the service key.
create or replace function public.checkout_create(
  p_uid uuid, p_clinic_ar text, p_clinic_en text, p_name_ar text, p_name_en text, p_phone text,
  p_country text, p_currency text, p_plan text, p_months int, p_code text,
  p_method text, p_sender text, p_visit_at timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  cid uuid;
  r jsonb;
  pct int;
  amt numeric;
  req uuid;
begin
  if p_plan not in ('solo', 'clinic', 'center') or p_months not in (1, 12) then raise exception 'Unknown plan'; end if;
  if exists (select 1 from public.memberships m where m.user_id = p_uid and m.is_owner and m.active
             and not exists (select 1 from public.clinics c where c.id = m.clinic_id and c.is_demo)
             and not app.clinic_active(m.clinic_id)
             and not exists (select 1 from public.payment_requests q where q.clinic_id = m.clinic_id and q.status = 'approved')) then
    raise exception 'You already have a clinic waiting for payment. Sign in to pay for it.';
  end if;
  -- Act as the new owner for the steps below.
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  cid := public.create_clinic(coalesce(nullif(btrim(p_clinic_en), ''), btrim(p_clinic_ar)), nullif(btrim(p_clinic_ar), ''),
                              coalesce(p_currency, 'EGP'), coalesce(p_country, 'EG'),
                              coalesce(nullif(btrim(p_name_en), ''), btrim(p_name_ar)), nullif(btrim(p_name_ar), ''));
  update public.clinics set phone = coalesce(phone, nullif(btrim(p_phone), '')) where id = cid;
  update public.clinic_subscriptions set plan = p_plan, updated_at = now() where clinic_id = cid;
  if coalesce(btrim(p_code), '') <> '' then
    r := public.redeem_promo(cid, p_code);
    if not coalesce((r ->> 'ok')::boolean, false) then
      raise exception 'promo_%', coalesce(r ->> 'error', 'failed');
    end if;
  end if;
  pct := app.clinic_discount(cid);
  amt := app.plan_amount(p_plan, p_months, pct);
  if amt > 0 then
    if p_method not in ('vodafone_cash', 'instapay') or length(btrim(coalesce(p_sender, ''))) < 3 then
      raise exception 'Payment details are missing';
    end if;
    if p_visit_at is null or p_visit_at < now() then raise exception 'Pick a time in the future for the visit'; end if;
    insert into public.payment_requests (clinic_id, plan, months, amount, method, sender, proof_path, visit_at, contact_phone, created_by)
    values (cid, p_plan, p_months, amt, p_method, btrim(p_sender), cid || '/pending', p_visit_at, nullif(btrim(p_phone), ''), p_uid)
    returning id into req;
  end if;
  return jsonb_build_object('clinic_id', cid, 'amount', amt, 'percent_off', pct, 'request_id', req, 'active', app.clinic_active(cid));
end;
$$;
revoke all on function public.checkout_create(uuid, text, text, text, text, text, text, text, text, int, text, text, text, timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.checkout_allowed(text) to service_role;
    grant execute on function public.checkout_create(uuid, text, text, text, text, text, text, text, text, int, text, text, text, timestamptz) to service_role;
    grant update (proof_path) on public.payment_requests to service_role;
  end if;
end;
$$;

-- People can no longer open a clinic from inside the app without going through checkout.
revoke execute on function public.create_clinic(text, text, text, text, text, text) from public, anon, authenticated;
