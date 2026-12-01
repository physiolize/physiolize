-- Physiolize v1.1: record integrity and money controls found by the team review.
-- Rules apply to signed-in users (current_user = 'authenticated'); trusted server code
-- such as the sample-clinic generator is not limited by them.

-- ---------------------------------------------------------------------------
-- 1. Clinical notes: signed notes are final, co-sign cannot be skipped, a senior can
--    send a note back with a comment.
-- ---------------------------------------------------------------------------
alter table public.assessments add column if not exists review_comment text;
alter table public.treatment_sessions add column if not exists review_comment text;

create or replace function app.guard_signed_notes()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := app.my_membership_id(new.clinic_id);
  is_user boolean := current_user = 'authenticated';
  author_needs_cosign boolean;
  meta text[] := array['updated_at','deleted_at'];
  only_delete boolean;
begin
  if tg_op = 'INSERT' then
    if is_user then
      new.author_id := me;
      new.cosigned_by := null;
      new.cosigned_at := null;
      new.review_comment := null;
      if new.status = 'cosigned' then
        raise exception 'A note cannot be created already co-signed';
      end if;
    end if;
  else
    if is_user and (new.author_id is distinct from old.author_id or new.patient_id is distinct from old.patient_id) then
      raise exception 'The author and patient of a note cannot change';
    end if;
    only_delete := (to_jsonb(new) - meta) = (to_jsonb(old) - meta);

    if only_delete and new.deleted_at is distinct from old.deleted_at then
      if is_user and old.status <> 'draft' and not app.has_perm(new.clinic_id, 'staff.manage') then
        raise exception 'Only a manager can remove a signed note';
      end if;
      if is_user and old.status = 'draft' and me is distinct from old.author_id and not app.has_perm(new.clinic_id, 'staff.manage') then
        raise exception 'Only the author or a manager can remove a draft';
      end if;
      return new;
    end if;

    if old.status in ('signed','cosigned') then
      raise exception 'Signed notes cannot be edited. Add a new note instead.';
    end if;

    if old.status = 'awaiting_cosign' then
      if new.status = 'cosigned' then
        if not app.has_perm(new.clinic_id, 'sessions.cosign') or me = old.author_id then
          raise exception 'You cannot co-sign this note';
        end if;
        if (to_jsonb(new) - array['status','cosigned_by','cosigned_at','updated_at'])
           <> (to_jsonb(old) - array['status','cosigned_by','cosigned_at','updated_at']) then
          raise exception 'Only the co-sign can change on a note awaiting co-sign';
        end if;
        new.cosigned_by := me;
        new.cosigned_at := now();
        return new;
      elsif new.status = 'draft' then
        if is_user and (not app.has_perm(new.clinic_id, 'sessions.cosign') or me = old.author_id) then
          raise exception 'You cannot return this note';
        end if;
        if coalesce(btrim(new.review_comment), '') = '' then
          raise exception 'Write a comment for the therapist';
        end if;
        if (to_jsonb(new) - array['status','review_comment','signed_at','updated_at'])
           <> (to_jsonb(old) - array['status','review_comment','signed_at','updated_at']) then
          raise exception 'Only the comment can change when returning a note';
        end if;
        new.signed_at := null;
        return new;
      end if;
      raise exception 'Notes awaiting co-sign cannot be edited';
    end if;

    -- a draft: only its author edits it
    if is_user and me is distinct from old.author_id then
      raise exception 'Only the author can edit a draft';
    end if;
    if is_user then
      new.cosigned_by := null;
      new.cosigned_at := null;
    end if;
  end if;

  if new.status in ('signed','awaiting_cosign') and (tg_op = 'INSERT' or old.status = 'draft') then
    select m.needs_cosign into author_needs_cosign from public.memberships m where m.id = new.author_id;
    if coalesce(author_needs_cosign, false) and exists (select 1 from public.clinics c where c.id = new.clinic_id and c.cosign_enabled) then
      new.status := 'awaiting_cosign';
    else
      new.status := 'signed';
    end if;
    new.signed_at := now();
  end if;

  if new.status = 'cosigned' and (tg_op = 'INSERT' or old.status <> 'awaiting_cosign') then
    raise exception 'Only notes awaiting co-sign can be co-signed';
  end if;
  return new;
end;
$$;

create or replace function public.return_note(p_table text, p_id uuid, p_comment text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if p_table = 'treatment_sessions' then
    update public.treatment_sessions set status = 'draft', review_comment = p_comment where id = p_id and status = 'awaiting_cosign';
  elsif p_table = 'assessments' then
    update public.assessments set status = 'draft', review_comment = p_comment where id = p_id and status = 'awaiting_cosign';
  else
    raise exception 'Unknown note type';
  end if;
  if not found then raise exception 'Note not found or not allowed'; end if;
end;
$$;
revoke all on function public.return_note(text, uuid, text) from public, anon;
grant execute on function public.return_note(text, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Discharges: final once saved, co-signed for juniors, patient status set here.
-- ---------------------------------------------------------------------------
alter table public.discharges
  add column if not exists status text not null default 'signed' check (status in ('signed','awaiting_cosign','cosigned')),
  add column if not exists cosigned_by uuid references public.memberships(id),
  add column if not exists cosigned_at timestamptz;

create or replace function app.guard_discharge()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := app.my_membership_id(new.clinic_id);
  is_user boolean := current_user = 'authenticated';
  needs boolean;
begin
  if not is_user then return new; end if;
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.status = 'discharged') then
      raise exception 'This patient is already discharged';
    end if;
    new.author_id := me;
    new.cosigned_by := null;
    new.cosigned_at := null;
    select m.needs_cosign into needs from public.memberships m where m.id = me;
    if coalesce(needs, false) and exists (select 1 from public.clinics c where c.id = new.clinic_id and c.cosign_enabled) then
      new.status := 'awaiting_cosign';
    else
      new.status := 'signed';
    end if;
    return new;
  end if;
  if (to_jsonb(new) - array['updated_at','deleted_at']) = (to_jsonb(old) - array['updated_at','deleted_at']) then
    if not app.has_perm(new.clinic_id, 'staff.manage') then
      raise exception 'Only a manager can remove a discharge';
    end if;
    return new;
  end if;
  if old.status = 'awaiting_cosign' and new.status = 'cosigned' then
    if not app.has_perm(new.clinic_id, 'sessions.cosign') or me = old.author_id then
      raise exception 'You cannot co-sign this discharge';
    end if;
    if (to_jsonb(new) - array['status','cosigned_by','cosigned_at','updated_at'])
       <> (to_jsonb(old) - array['status','cosigned_by','cosigned_at','updated_at']) then
      raise exception 'Only the co-sign can change';
    end if;
    new.cosigned_by := me;
    new.cosigned_at := now();
    return new;
  end if;
  raise exception 'A discharge cannot be edited once saved';
end;
$$;
create trigger guard_discharge before insert or update on public.discharges
  for each row execute function app.guard_discharge();

create or replace function app.discharge_patient()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.deleted_at is null then
    update public.patients set status = 'discharged' where id = new.patient_id and clinic_id = new.clinic_id;
  end if;
  return null;
end;
$$;
create trigger discharge_patient after insert on public.discharges
  for each row execute function app.discharge_patient();

create or replace function public.cosign_note(p_table text, p_id uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if p_table = 'treatment_sessions' then
    update public.treatment_sessions set status = 'cosigned' where id = p_id;
  elsif p_table = 'assessments' then
    update public.assessments set status = 'cosigned' where id = p_id;
  elsif p_table = 'discharges' then
    update public.discharges set status = 'cosigned' where id = p_id;
  else
    raise exception 'Unknown note type';
  end if;
  if not found then raise exception 'Note not found or not allowed'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Appointments: a therapist cannot be double-booked unless the booking says so.
-- ---------------------------------------------------------------------------
alter table public.appointments add column if not exists allow_overlap boolean not null default false;

create or replace function app.therapist_busy(c uuid, th uuid, appt uuid, s timestamptz, e timestamptz)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.appointments a
    where a.clinic_id = c and a.therapist_id = th and a.id <> appt
      and a.deleted_at is null and a.status in ('scheduled','checked_in')
      and a.starts_at < e and a.ends_at > s);
$$;
revoke all on function app.therapist_busy(uuid, uuid, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function app.therapist_busy(uuid, uuid, uuid, timestamptz, timestamptz) to authenticated;

create or replace function app.check_appointment_overlap()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.deleted_at is not null or new.therapist_id is null or new.allow_overlap
     or new.status not in ('scheduled','checked_in') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at and new.ends_at = old.ends_at
     and new.therapist_id is not distinct from old.therapist_id and new.status = old.status then
    return new;
  end if;
  if app.therapist_busy(new.clinic_id, new.therapist_id, new.id, new.starts_at, new.ends_at) then
    raise exception 'This therapist is already booked at this time';
  end if;
  return new;
end;
$$;
create trigger check_overlap before insert or update on public.appointments
  for each row execute function app.check_appointment_overlap();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.appointments;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Package sessions are used per visit, once, with a record.
-- ---------------------------------------------------------------------------
alter table public.patient_packages add column if not exists invoice_id uuid references public.invoices(id);

create table if not exists public.package_usages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_package_id uuid not null references public.patient_packages(id),
  appointment_id uuid references public.appointments(id),
  used_on date not null default current_date,
  used_by uuid references public.memberships(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists package_usages_sync_idx on public.package_usages (clinic_id, updated_at);
create unique index if not exists package_usages_one_per_visit on public.package_usages (appointment_id)
  where appointment_id is not null and deleted_at is null;

create or replace function app.apply_package_usage()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.patient_packages p where p.id = new.patient_package_id and p.clinic_id = new.clinic_id) then
    raise exception 'Package does not belong to this clinic';
  end if;
  new.used_by := coalesce(new.used_by, app.my_membership_id(new.clinic_id));
  update public.patient_packages set sessions_used = sessions_used + 1
  where id = new.patient_package_id and sessions_used < sessions_total and deleted_at is null
    and (expires_on is null or expires_on >= current_date);
  if not found then raise exception 'No sessions left on this package'; end if;
  return new;
end;
$$;
create trigger apply_package_usage before insert on public.package_usages
  for each row execute function app.apply_package_usage();
create trigger touch_updated_at before update on public.package_usages
  for each row execute function app.touch_updated_at();
create trigger freeze_clinic_id before update on public.package_usages
  for each row execute function app.freeze_clinic_id();

alter table public.package_usages enable row level security;
create policy "read with billing.view" on public.package_usages for select to authenticated using (app.has_perm(clinic_id, 'billing.view'));
create policy "insert with billing.edit" on public.package_usages for insert to authenticated with check (app.has_perm(clinic_id, 'billing.edit'));
revoke all on public.package_usages from anon;
revoke update, delete on public.package_usages from authenticated;

create or replace function public.use_package_session(p_patient_package uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.package_usages (clinic_id, patient_package_id)
  select p.clinic_id, p.id from public.patient_packages p where p.id = p_patient_package;
  if not found then raise exception 'No sessions left on this package'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Invoices: totals are computed by the server; issued invoices are frozen;
--    VAT applies per line; coupons and discounts are checked; void cascades.
-- ---------------------------------------------------------------------------
alter table public.invoices add column if not exists appointment_id uuid references public.appointments(id);
alter table public.services add column if not exists taxable boolean not null default false;
alter table public.packages add column if not exists taxable boolean not null default false;
update public.services s set taxable = true from public.clinics c
  where c.id = s.clinic_id and c.vat_enabled and c.country <> 'EG';
update public.packages s set taxable = true from public.clinics c
  where c.id = s.clinic_id and c.vat_enabled and c.country <> 'EG';

create or replace function app.r2(n numeric) returns numeric language sql immutable as $$ select round(coalesce(n, 0), 2) $$;

create or replace function app.use_coupon(c uuid, cp_id uuid, out kind text, out value numeric)
language plpgsql security definer set search_path = ''
as $$
declare cp record;
begin
  select * into cp from public.coupons where id = cp_id and clinic_id = c for update;
  if not found or not cp.active or cp.deleted_at is not null
     or (cp.valid_from is not null and cp.valid_from > current_date)
     or (cp.valid_to is not null and cp.valid_to < current_date)
     or (cp.max_uses is not null and cp.used_count >= cp.max_uses) then
    raise exception 'This coupon is not valid';
  end if;
  update public.coupons set used_count = used_count + 1 where id = cp.id;
  kind := cp.kind;
  value := cp.value;
end;
$$;
revoke all on function app.use_coupon(uuid, uuid) from public, anon;
grant execute on function app.use_coupon(uuid, uuid) to authenticated;

create or replace function app.void_invoice_cascade(inv uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.patient_packages p where p.invoice_id = inv and p.deleted_at is null and p.sessions_used > 0) then
    raise exception 'Sessions from this invoice''s package were already used';
  end if;
  update public.patient_packages set deleted_at = now() where invoice_id = inv and deleted_at is null;
  update public.insurance_claims set deleted_at = now() where invoice_id = inv and deleted_at is null and status <> 'paid';
end;
$$;
revoke all on function app.void_invoice_cascade(uuid) from public, anon;
grant execute on function app.void_invoice_cascade(uuid) to authenticated;

create or replace function app.guard_invoice()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  is_user boolean := current_user = 'authenticated';
  sub numeric; tax_sub numeric; disc numeric; rate numeric; vat numeric; cov numeric;
  ck text; cv numeric; net_paid numeric;
  money_cols text[] := array['items','subtotal','discount_kind','discount_value','coupon_id','discount_amount',
                             'vat_rate','vat_amount','total','insurer_id','insurer_share','patient_share',
                             'patient_id','issued_on','currency','appointment_id'];
  k text;
begin
  if not is_user then return new; end if;

  if tg_op = 'UPDATE' then
    foreach k in array money_cols loop
      if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception 'An issued invoice cannot be changed. Void it and issue a new one.';
      end if;
    end loop;
    if new.status = 'void' and old.status <> 'void' then
      select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into net_paid
      from public.payments where invoice_id = new.id and deleted_at is null;
      if net_paid > 0 then
        raise exception 'Refund the payments before voiding this invoice';
      end if;
      perform app.void_invoice_cascade(new.id);
    elsif new.status is distinct from old.status and new.status not in ('void') then
      new.status := old.status;  -- status follows payments
    end if;
    return new;
  end if;

  -- INSERT: recompute every amount from the items
  select coalesce(sum(app.r2((i->>'qty')::numeric * (i->>'price')::numeric)), 0),
         coalesce(sum(app.r2((i->>'qty')::numeric * (i->>'price')::numeric)) filter (where coalesce((i->>'taxable')::boolean, false)), 0)
    into sub, tax_sub
  from jsonb_array_elements(new.items) i;
  if sub <= 0 then raise exception 'An invoice needs at least one item'; end if;

  if new.coupon_id is not null then
    select u.kind, u.value into ck, cv from app.use_coupon(new.clinic_id, new.coupon_id) u;
    new.discount_kind := ck;
    new.discount_value := cv;
  elsif coalesce(new.discount_value, 0) > 0 and not app.has_perm(new.clinic_id, 'billing.discount') then
    raise exception 'You do not have permission to give discounts';
  end if;

  disc := case new.discount_kind
            when 'percent' then sub * least(100, coalesce(new.discount_value, 0)) / 100
            when 'amount' then coalesce(new.discount_value, 0)
            else 0 end;
  disc := app.r2(least(sub, greatest(0, disc)));
  select case when c.vat_enabled then c.vat_rate else 0 end into rate from public.clinics c where c.id = new.clinic_id;
  vat := app.r2((tax_sub - app.r2(disc * tax_sub / sub)) * coalesce(rate, 0) / 100);
  cov := 0;
  if new.insurer_id is not null then
    select coverage_percent into cov from public.insurers where id = new.insurer_id and clinic_id = new.clinic_id;
    if not found then raise exception 'Unknown insurer'; end if;
  end if;

  new.subtotal := sub;
  new.discount_amount := disc;
  new.vat_rate := coalesce(rate, 0);
  new.vat_amount := vat;
  new.total := app.r2(sub - disc + vat);
  new.insurer_share := app.r2(new.total * coalesce(cov, 0) / 100);
  new.patient_share := new.total - new.insurer_share;
  new.status := 'issued';
  return new;
end;
$$;
create trigger guard_invoice before insert or update on public.invoices
  for each row execute function app.guard_invoice();

-- ---------------------------------------------------------------------------
-- 6. Payments: append-only, refunds as their own rows, one payment per claim,
--    no new payments on a closed day.
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists kind text not null default 'payment' check (kind in ('payment','refund')),
  add column if not exists reason text,
  add column if not exists claim_id uuid references public.insurance_claims(id);
create unique index if not exists payments_one_per_claim on public.payments (claim_id)
  where claim_id is not null and deleted_at is null;

create table if not exists public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  closed_on date not null,
  closed_by uuid references public.memberships(id),
  expected jsonb not null default '{}',
  counted_cash numeric(12,2) not null default 0,
  difference numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists cash_closings_sync_idx on public.cash_closings (clinic_id, updated_at);
create unique index if not exists cash_closings_one_per_day on public.cash_closings (clinic_id, closed_on) where deleted_at is null;
create trigger touch_updated_at before update on public.cash_closings
  for each row execute function app.touch_updated_at();
alter table public.cash_closings enable row level security;
create policy "read with billing.view" on public.cash_closings for select to authenticated using (app.has_perm(clinic_id, 'billing.view'));
create policy "insert with billing.edit" on public.cash_closings for insert to authenticated with check (app.has_perm(clinic_id, 'billing.edit'));
revoke all on public.cash_closings from anon;
revoke update, delete on public.cash_closings from authenticated;

create or replace function app.stamp_cash_closing()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.closed_by := app.my_membership_id(new.clinic_id);
  return new;
end;
$$;
create trigger stamp_cash_closing before insert on public.cash_closings
  for each row execute function app.stamp_cash_closing();

create or replace function app.check_payment_invoice()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  is_user boolean := current_user = 'authenticated';
  tz text;
  net_paid numeric;
begin
  if tg_op = 'UPDATE' then
    if is_user then
      raise exception 'Payments cannot be changed. Record a refund instead.';
    end if;
    return new;
  end if;
  if not exists (select 1 from public.invoices i
                 where i.id = new.invoice_id and i.clinic_id = new.clinic_id and i.patient_id = new.patient_id) then
    raise exception 'Payment does not match its invoice';
  end if;
  new.received_by := app.my_membership_id(new.clinic_id);
  if not is_user then return new; end if;

  if exists (select 1 from public.invoices i where i.id = new.invoice_id and i.status = 'void') then
    raise exception 'This invoice is void';
  end if;
  select timezone into tz from public.clinics where id = new.clinic_id;
  if exists (select 1 from public.cash_closings cc where cc.clinic_id = new.clinic_id and cc.deleted_at is null
             and cc.closed_on = (new.paid_at at time zone coalesce(tz, 'Africa/Cairo'))::date) then
    raise exception 'This day is already closed';
  end if;
  if new.kind = 'refund' then
    if not (app.has_perm(new.clinic_id, 'billing.discount') or app.has_perm(new.clinic_id, 'staff.manage')) then
      raise exception 'You do not have permission to refund';
    end if;
    if coalesce(btrim(new.reason), '') = '' then
      raise exception 'Write the reason for the refund';
    end if;
    select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into net_paid
    from public.payments where invoice_id = new.invoice_id and deleted_at is null;
    if new.amount > net_paid then
      raise exception 'The refund is more than what was paid';
    end if;
  end if;
  if new.claim_id is not null and not exists (
       select 1 from public.insurance_claims c where c.id = new.claim_id and c.invoice_id = new.invoice_id) then
    raise exception 'Claim does not match the invoice';
  end if;
  return new;
end;
$$;

create or replace function app.refresh_invoice_status()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  inv uuid := coalesce(new.invoice_id, old.invoice_id);
  paid numeric;
  due numeric;
begin
  select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into paid
  from public.payments where invoice_id = inv and deleted_at is null;
  select total into due from public.invoices where id = inv;
  update public.invoices set status = case
      when status = 'void' then 'void'
      when paid >= due and due > 0 then 'paid'
      when paid > 0 then 'partially_paid'
      else 'issued' end
  where id = inv;
  return null;
end;
$$;

revoke all on function app.apply_package_usage(), app.discharge_patient(), app.stamp_cash_closing()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Safety: precautions on the medical history, red-flag screening in every template.
-- ---------------------------------------------------------------------------
alter table public.medical_history
  add column if not exists precaution_flags text[] not null default '{}',
  add column if not exists precautions text;

update public.assessment_templates t
set schema = jsonb_set(t.schema, '{sections}',
  jsonb_build_array($j${"key":"screening","en":"Safety screening","ar":"فحص العلامات التحذيرية","fields":[
    {"key":"red_flags","type":"multiselect","exclusive":"none","en":"Red flags","ar":"علامات تحذيرية","options":[
      ["none","None","لا يوجد"],
      ["weight_loss","Unexplained weight loss","فقدان وزن غير مبرر"],
      ["night_pain","Constant pain at night","ألم ليلي مستمر"],
      ["cancer_history","History of cancer","تاريخ إصابة بالسرطان"],
      ["fever","Fever or feeling unwell","حرارة أو إعياء"],
      ["saddle","Saddle numbness","تنميل منطقة السرج"],
      ["bladder","Bladder or bowel change","تغير في التبول أو الإخراج"],
      ["trauma","Recent major trauma","إصابة شديدة حديثة"],
      ["steroids","Long-term steroids","كورتيزون لفترة طويلة"],
      ["dvt","Calf pain or swelling","ألم أو تورم في السمانة"],
      ["neuro_deficit","Weakness or numbness getting worse","ضعف أو تنميل يزداد"],
      ["chest","Chest pain or shortness of breath","ألم بالصدر أو ضيق تنفس"]]},
    {"key":"red_flag_action","type":"longtext","requiredWhen":"red_flags","en":"Action taken or referred to","ar":"الإجراء المتخذ أو جهة التحويل"}]}$j$::jsonb)
  || (select coalesce(jsonb_agg(jsonb_set(sec, '{fields}',
        (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(sec->'fields') f where f->>'key' <> 'red_flags'))), '[]'::jsonb)
      from jsonb_array_elements(t.schema->'sections') sec))
where not exists (select 1 from jsonb_array_elements(t.schema->'sections') s where s->>'key' = 'screening');
