-- شغل اليوم: التوقيع بيقفل الزيارة، والريسبشن بيطلب والمدير بيوافق، والسعر والدرج والتنزيل متراجعين على السيرفر.

-- زي تحديث 33: بيحجز كل الجداول اللي هيلمسها مرة واحدة، ولو حد بيحفظ في اللحظة دي بيستناه ويجرّب تاني، فمحدش بيترفض حفظه.
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds';
begin
  loop
    begin
      set local lock_timeout = '40ms';
      lock table public.appointments, public.assessments, public.cash_closings, public.clinics, public.discharges, public.inventory_items, public.invoices, public.memberships, public.package_usages, public.packages, public.patient_packages, public.patient_records, public.services, public.treatment_sessions
        in access exclusive mode;
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

-- ---------------------------------------------------------------- 1) التوقيع بيقفل الزيارة
-- باقة المريض المفتوحة: اللي الميعاد محجوز عليها الأول، وبعدها اللي هتخلص قبل غيرها
create function app.use_open_package(p_visit uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments; k uuid; d date;
begin
  select * into a from public.appointments where id = p_visit;
  if not found or exists (select 1 from public.invoices i where i.appointment_id = a.id and i.status <> 'void' and i.deleted_at is null)
     or exists (select 1 from public.package_usages u where u.appointment_id = a.id and u.deleted_at is null) then return; end if;
  select p.id into k from public.patient_packages p
   where p.clinic_id = a.clinic_id and p.patient_id = a.patient_id and p.deleted_at is null and p.sessions_used < p.sessions_total
     and (p.expires_on is null or p.expires_on >= current_date) and p.frozen_on is null
   order by (p.id is not distinct from a.patient_package_id) desc, p.expires_on nulls last, p.created_at limit 1;
  if k is null then return; end if;
  d := (a.starts_at at time zone app.clinic_tz(a.clinic_id))::date;
  insert into public.package_usages (clinic_id, patient_package_id, appointment_id, used_on)
  values (a.clinic_id, k, a.id, case when app.month_closed(a.clinic_id, d) then current_date else d end);
end;
$$;

create function app.finish_visit(p_visit uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.appointments set status = 'completed' where id = p_visit and deleted_at is null and status in ('scheduled', 'checked_in');
  if found then perform app.use_open_package(p_visit); end if;
end;
$$;

-- نوت من غير ميعاد مكتوب عليها: ميعاد نفس المريض مع نفس الأخصائي في نفس اليوم، أو ميعاده الوحيد في اليوم ده
create function app.visit_of_note(p_clinic uuid, p_patient uuid, p_author uuid, p_day date) returns uuid
language sql stable security definer set search_path = '' as $$
  with v as (
    select a.id, a.therapist_id, a.status, a.starts_at from public.appointments a
     where a.clinic_id = p_clinic and a.patient_id = p_patient and a.deleted_at is null and a.status in ('scheduled', 'checked_in')
       and (a.starts_at at time zone app.clinic_tz(p_clinic))::date = p_day)
  select id from v
   where therapist_id = p_author or therapist_id is null or (select count(*) from v) = 1
   order by (therapist_id is not distinct from p_author) desc, (status = 'checked_in') desc, starts_at limit 1;
$$;

create function app.visit_done_on_sign() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(new); v uuid;
begin
  if new.deleted_at is not null or new.status not in ('signed', 'awaiting_cosign') then return null; end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' then return null; end if;
  v := coalesce((r ->> 'appointment_id')::uuid,
                app.visit_of_note(new.clinic_id, new.patient_id, new.author_id, coalesce(r ->> 'session_date', r ->> 'assessed_on')::date));
  if v is not null then perform app.finish_visit(v); end if;
  return null;
end;
$$;
create trigger visit_done_on_sign after insert or update of status on public.treatment_sessions for each row execute function app.visit_done_on_sign();
create trigger visit_done_on_sign after insert or update of status on public.assessments for each row execute function app.visit_done_on_sign();

-- الجلسة اتخصمت خلاص (بالتوقيع مثلًا) وجهاز تاني بعت نفس الخصم: ما تتخصمش مرتين وما يطلعش خطأ
create function app.skip_used_twice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.appointment_id is not null and exists (select 1 from public.package_usages u where u.appointment_id = new.appointment_id and u.deleted_at is null) then return null; end if;
  return new;
end;
$$;
create trigger a_already_used before insert on public.package_usages for each row execute function app.skip_used_twice();

-- الأخصائي بيبدأ ويخلّص زيارته هو من غير صلاحية الحجز
create function public.my_visit(p_id uuid, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_id and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
  if not app.has_perm(a.clinic_id, 'schedule.edit')
     and not (app.has_perm(a.clinic_id, 'clinical.edit') and a.therapist_id = app.my_membership_id(a.clinic_id)) then
    raise exception 'not_allowed';
  end if;
  if a.status not in ('scheduled', 'checked_in') then return; end if;
  if p_step = 'start' then
    update public.appointments set status = 'checked_in', started_at = coalesce(started_at, now()) where id = p_id;
  elsif p_step = 'finish' then
    perform app.finish_visit(p_id);
  else
    raise exception 'Unknown step';
  end if;
end;
$$;

-- ---------------------------------------------------------------- 2) الموافقات
create function app.can_approve(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select app.has_perm(c, 'staff.manage'); $$;

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  kind text not null check (kind in ('discount', 'void')),
  patient_id uuid not null references public.patient_records(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  invoice_id uuid references public.invoices(id) on delete cascade,
  base_amount numeric(12,2) check (base_amount >= 0),
  amount numeric(12,2) check (amount > 0),
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused', 'used', 'withdrawn')),
  requested_by uuid references public.memberships(id),
  decided_by uuid references public.memberships(id),
  decided_at timestamptz,
  decision_note text,
  used_on uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (kind <> 'discount' or amount is not null),
  check (kind <> 'void' or invoice_id is not null)
);
create index approval_requests_sync_idx on public.approval_requests (clinic_id, updated_at);
create index approval_requests_patient_idx on public.approval_requests (patient_id);
create unique index approval_one_void on public.approval_requests (invoice_id) where kind = 'void' and status = 'pending' and deleted_at is null;
create unique index approval_one_discount on public.approval_requests (appointment_id) where kind = 'discount' and status = 'pending' and deleted_at is null and appointment_id is not null;

create function app.guard_approval() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  new.requested_by := app.my_membership_id(new.clinic_id);
  new.status := 'pending'; new.decided_by := null; new.decided_at := null; new.decision_note := null; new.used_on := null;
  if new.kind = 'void' and not exists (select 1 from public.invoices i where i.id = new.invoice_id and i.clinic_id = new.clinic_id
                                         and i.patient_id = new.patient_id and i.status <> 'void') then
    raise exception 'This invoice is already cancelled';
  end if;
  return new;
end;
$$;
create trigger guard_approval before insert on public.approval_requests for each row execute function app.guard_approval();
create trigger check_patient_clinic before insert or update of patient_id, clinic_id on public.approval_requests for each row execute function app.check_patient_clinic();
create trigger freeze_clinic_id before update on public.approval_requests for each row execute function app.freeze_clinic_id();
create trigger touch_updated_at before update on public.approval_requests for each row execute function app.touch_updated_at();
create trigger audit_row after insert or delete or update on public.approval_requests for each row execute function app.audit();

alter table public.approval_requests enable row level security;
revoke all on public.approval_requests from anon, authenticated;
grant select, insert on public.approval_requests to authenticated;
create policy "read with billing.view" on public.approval_requests for select to authenticated using (app.has_perm(clinic_id, 'billing.view'));
create policy "ask with billing.edit" on public.approval_requests for insert to authenticated with check (app.has_perm(clinic_id, 'billing.edit'));

alter table public.invoices add column void_reason text, add column voided_by uuid references public.memberships(id), add column voided_at timestamptz;

create function app.void_invoice(p_invoice uuid, p_reason text, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.invoices; net numeric;
begin
  select * into i from public.invoices where id = p_invoice for update;
  if not found then raise exception 'not_found'; end if;
  if i.status = 'void' then return; end if;
  if app.month_closed(i.clinic_id, i.issued_on) then raise exception 'This month is closed'; end if;
  if i.written_off > 0 then raise exception 'Undo the write-off first'; end if;
  select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into net from public.payments where invoice_id = i.id and deleted_at is null;
  if net > 0 then raise exception 'Refund the payments before voiding this invoice'; end if;
  perform app.void_invoice_cascade(i.id);
  update public.invoices set status = 'void', void_reason = p_reason, voided_by = p_by, voided_at = now() where id = i.id;
end;
$$;

create function public.decide_request(p_id uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.approval_requests; me uuid;
begin
  select * into r from public.approval_requests where id = p_id and deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if not app.can_approve(r.clinic_id) then raise exception 'not_allowed'; end if;
  if r.status <> 'pending' then raise exception 'This request was already answered'; end if;
  me := app.my_membership_id(r.clinic_id);
  if p_ok and r.kind = 'void' then perform app.void_invoice(r.invoice_id, r.reason, me); end if;
  update public.approval_requests set status = case when p_ok then 'approved' else 'refused' end, decided_by = me, decided_at = now(),
         decision_note = nullif(btrim(coalesce(p_note, '')), '') where id = r.id;
end;
$$;

create function public.withdraw_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.approval_requests r set status = 'withdrawn'
   where r.id = p_id and r.status in ('pending', 'approved') and r.kind = 'discount'
     and (r.requested_by = app.my_membership_id(r.clinic_id) or app.can_approve(r.clinic_id));
  if not found then raise exception 'not_allowed'; end if;
end;
$$;

-- خصم اتوافق عليه بيتصرف مرة واحدة، في 7 أيام، ومش أكتر من المبلغ اللي اتوافق عليه
create function app.take_discount_approval(p_clinic uuid, p_patient uuid, p_visit uuid, p_amount numeric, p_invoice uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  select q.id into r from public.approval_requests q
   where q.clinic_id = p_clinic and q.patient_id = p_patient and q.kind = 'discount' and q.status = 'approved' and q.deleted_at is null
     and q.decided_at > now() - interval '7 days' and q.amount >= p_amount
     and (q.appointment_id is null or q.appointment_id is not distinct from p_visit)
   order by q.decided_at desc limit 1 for update;
  if r is null then return false; end if;
  update public.approval_requests set status = 'used', used_on = p_invoice where id = r;
  return true;
end;
$$;

-- ---------------------------------------------------------------- 3) السعر من القايمة
-- السعر القديم بيفضل مقبول 3 أيام: جهاز كان من غير نت وقت ما السعر اتغيّر
create table app.old_prices (row_id uuid not null, price numeric(12,2) not null, until timestamptz not null default now());
create index old_prices_row on app.old_prices (row_id, until);
alter table app.old_prices enable row level security;
revoke all on app.old_prices from public, anon, authenticated;
create function app.keep_old_price() returns trigger
language plpgsql security definer set search_path = '' as $$
declare was numeric := (to_jsonb(old) ->> tg_argv[0])::numeric;
begin
  if was is not null and was is distinct from (to_jsonb(new) ->> tg_argv[0])::numeric then
    insert into app.old_prices (row_id, price) values (old.id, was);
    delete from app.old_prices where until < now() - interval '30 days';
  end if;
  return null;
end;
$$;
create trigger keep_old_price after update on public.services for each row execute function app.keep_old_price('price');
create trigger keep_old_price after update on public.packages for each row execute function app.keep_old_price('price');
create trigger keep_old_price after update on public.inventory_items for each row execute function app.keep_old_price('sale_price');

create function app.check_price_list(c uuid, p_items jsonb, p_patient uuid, p_visit uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare i jsonb; pr numeric; q numeric; ref uuid; ok boolean;
begin
  for i in select * from jsonb_array_elements(p_items) loop
    pr := (i ->> 'price')::numeric; q := (i ->> 'qty')::numeric;
    if q is null or q < 1 or q <> trunc(q) then raise exception 'Quantity must be a whole number'; end if;
    ref := coalesce(i ->> 'package_id', i ->> 'item_id', i ->> 'service_id')::uuid;
    ok := case
      when i ->> 'type' = 'fee' then exists (select 1 from public.appointments a where a.id = p_visit and a.patient_id = p_patient and a.status in ('no_show', 'cancelled'))
      when i ->> 'package_id' is not null then exists (select 1 from public.packages k where k.id = ref and k.clinic_id = c and k.price = pr)
      when i ->> 'item_id' is not null then exists (select 1 from public.inventory_items k where k.id = ref and k.clinic_id = c and k.sale_price = pr)
      when i ->> 'service_id' is not null then exists (select 1 from public.services k where k.id = ref and k.clinic_id = c and k.price = pr)
      else false end;
    if not ok and coalesce(i ->> 'type', '') <> 'fee' and ref is not null then
      ok := exists (select 1 from app.old_prices o where o.row_id = ref and o.price = pr and o.until > now() - interval '3 days');
    end if;
    if not ok then raise exception 'The price must be the one on the price list'; end if;
  end loop;
end;
$$;

create or replace function app.guard_invoice() returns trigger
language plpgsql set search_path = '' as $$
declare
  is_user boolean := current_user = 'authenticated';
  sub numeric; tax_sub numeric; disc numeric; rate numeric; vat numeric; cov numeric;
  ck text; cv numeric; net_paid numeric; free_hand boolean;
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
      -- الإلغاء للمدير أو صاحب المركز. غيرهم بيطلبوا، والموافقة هي اللي بتلغي.
      if not app.can_approve(new.clinic_id) then raise exception 'Cancelling an invoice needs the manager''s approval'; end if;
      select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into net_paid
      from public.payments where invoice_id = new.id and deleted_at is null;
      if net_paid > 0 then
        raise exception 'Refund the payments before voiding this invoice';
      end if;
      perform app.void_invoice_cascade(new.id);
      new.void_reason := nullif(btrim(coalesce(new.void_reason, '')), '');
      new.voided_by := app.my_membership_id(new.clinic_id);
      new.voided_at := now();
    else
      if new.status is distinct from old.status then new.status := old.status; end if;  -- status follows payments
      new.void_reason := old.void_reason; new.voided_by := old.voided_by; new.voided_at := old.voided_at;
    end if;
    return new;
  end if;

  new.void_reason := null; new.voided_by := null; new.voided_at := null;
  free_hand := app.has_perm(new.clinic_id, 'billing.discount');
  if not free_hand then perform app.check_price_list(new.clinic_id, new.items, new.patient_id, new.appointment_id); end if;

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
  end if;

  disc := case new.discount_kind
            when 'percent' then sub * least(100, coalesce(new.discount_value, 0)) / 100
            when 'amount' then coalesce(new.discount_value, 0)
            else 0 end;
  disc := app.r2(least(sub, greatest(0, disc)));
  if new.coupon_id is null and coalesce(new.discount_value, 0) > 0 and not free_hand
     and not app.take_discount_approval(new.clinic_id, new.patient_id, new.appointment_id, disc, new.id) then
    raise exception 'You do not have permission to give discounts';
  end if;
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

-- الباقة بتتضاف من فاتورتها، وعدد جلساتها من قايمة الباقات
create function app.guard_patient_package() returns trigger
language plpgsql set search_path = '' as $$
declare bought numeric;
begin
  if current_user <> 'authenticated' or app.has_perm(new.clinic_id, 'billing.discount') then return new; end if;
  if tg_op = 'UPDATE' then
    if row(new.sessions_total, new.sessions_used, new.package_id, new.invoice_id, new.patient_id, new.expires_on) is distinct from
       row(old.sessions_total, old.sessions_used, old.package_id, old.invoice_id, old.patient_id, old.expires_on) then
      raise exception 'A package changes only through its invoice or its sessions';
    end if;
    return new;
  end if;
  select sum((i ->> 'qty')::numeric) into bought from public.invoices v, jsonb_array_elements(v.items) i
   where v.id = new.invoice_id and v.clinic_id = new.clinic_id and v.patient_id = new.patient_id and v.status <> 'void' and i ->> 'package_id' = new.package_id::text;
  if coalesce(bought, 0) <= (select count(*) from public.patient_packages p where p.invoice_id = new.invoice_id and p.package_id = new.package_id and p.deleted_at is null)
     or new.sessions_used <> 0
     or not exists (select 1 from public.packages k where k.id = new.package_id and k.clinic_id = new.clinic_id and k.sessions_count = new.sessions_total) then
    raise exception 'A package changes only through its invoice or its sessions';
  end if;
  return new;
end;
$$;
create trigger guard_patient_package before insert or update on public.patient_packages for each row execute function app.guard_patient_package();

-- ---------------------------------------------------------------- 4) الدرج: الفرق بيوصل للمراجعة ولصاحب المركز
alter table public.cash_closings add column reviewed_by uuid references public.memberships(id), add column reviewed_at timestamptz,
  add column review_note text, add column owner_seen_at timestamptz;
-- الأيام اللي اتقفلت قبل التحديث: محدش يطلعله تنبيه عن فرق قديم
update public.cash_closings set reviewed_at = now(), owner_seen_at = now() where difference <> 0;
create function app.no_self_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then new.reviewed_by := null; new.reviewed_at := null; new.review_note := null; new.owner_seen_at := null; end if;
  return new;
end;
$$;
create trigger no_self_review before insert on public.cash_closings for each row execute function app.no_self_review();

create function public.review_closing(p_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.cash_closings; me uuid; boss boolean;
begin
  select * into c from public.cash_closings where id = p_id and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
  if not (app.can_approve(c.clinic_id) or app.has_perm(c.clinic_id, 'reports.financial')) then raise exception 'not_allowed'; end if;
  me := app.my_membership_id(c.clinic_id);
  select m.is_owner into boss from public.memberships m where m.id = me;
  update public.cash_closings set reviewed_by = coalesce(reviewed_by, me), reviewed_at = coalesce(reviewed_at, now()),
         review_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), review_note),
         owner_seen_at = case when boss then coalesce(owner_seen_at, now()) else owner_seen_at end where id = p_id;
end;
$$;

-- ---------------------------------------------------------------- 5) تنزيل البيانات بيتسجّل
create function public.log_export(p_clinic uuid, p_what text, p_rows integer) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.my_membership_id(p_clinic);
begin
  if me is null then raise exception 'not_allowed'; end if;
  if p_what = 'patients' and not exists (select 1 from public.memberships m where m.id = me and m.is_owner) then
    raise exception 'Only the owner can download patient data';
  end if;
  insert into public.audit_log (clinic_id, table_name, action, changed)
  values (p_clinic, 'exports', 'export', jsonb_build_object('what', left(p_what, 60), 'rows', greatest(0, p_rows)));
end;
$$;

-- ---------------------------------------------------------------- 6) إنهاء العلاج: المبتدئ بيطلب، والأخصائي الأول بيعتمد أو بيرجّع
alter table public.discharges add column review_comment text;
alter table public.discharges drop constraint discharges_status_check;
alter table public.discharges add constraint discharges_status_check check (status in ('signed', 'awaiting_cosign', 'cosigned', 'returned'));
create unique index discharges_one_waiting on public.discharges (patient_id) where status in ('awaiting_cosign', 'returned') and deleted_at is null;

create or replace function app.guard_discharge() returns trigger
language plpgsql set search_path = '' as $$
declare
  me uuid := app.my_membership_id(new.clinic_id);
  is_user boolean := current_user = 'authenticated';
  needs boolean;
begin
  if not is_user then return new; end if;
  select m.needs_cosign into needs from public.memberships m where m.id = me;
  needs := coalesce(needs, false) and exists (select 1 from public.clinics c where c.id = new.clinic_id and c.cosign_enabled);
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.status = 'discharged') then
      raise exception 'This patient is already discharged';
    end if;
    if exists (select 1 from public.discharges d where d.patient_id = new.patient_id and d.status = 'awaiting_cosign' and d.deleted_at is null) then
      raise exception 'Ending this treatment is already waiting for approval';
    end if;
    new.author_id := me;
    new.cosigned_by := null;
    new.cosigned_at := null;
    new.review_comment := null;
    new.status := case when needs then 'awaiting_cosign' else 'signed' end;
    return new;
  end if;
  if (to_jsonb(new) - array['updated_at','deleted_at']) = (to_jsonb(old) - array['updated_at','deleted_at']) then
    if not app.has_perm(new.clinic_id, 'staff.manage') and not (old.status = 'returned' and me = old.author_id) then
      raise exception 'Only a manager can remove a discharge';
    end if;
    return new;
  end if;
  if old.status = 'awaiting_cosign' and new.status in ('cosigned', 'returned') then
    if not app.has_perm(new.clinic_id, 'sessions.cosign') or me = old.author_id then
      raise exception 'You cannot co-sign this discharge';
    end if;
    if (to_jsonb(new) - array['status','cosigned_by','cosigned_at','updated_at','review_comment'])
       <> (to_jsonb(old) - array['status','cosigned_by','cosigned_at','updated_at','review_comment']) then
      raise exception 'Only the co-sign can change';
    end if;
    if new.status = 'returned' then
      if coalesce(btrim(new.review_comment), '') = '' then raise exception 'Write a comment for the therapist'; end if;
      new.cosigned_by := null; new.cosigned_at := null;
    else
      new.cosigned_by := me; new.cosigned_at := now(); new.review_comment := old.review_comment;
    end if;
    return new;
  end if;
  -- رجع لصاحبه: يعدّل ويبعته تاني
  if old.status = 'returned' and me = old.author_id and new.status in ('signed', 'awaiting_cosign') and new.patient_id = old.patient_id then
    new.author_id := old.author_id; new.cosigned_by := null; new.cosigned_at := null;
    new.status := case when needs then 'awaiting_cosign' else 'signed' end;
    return new;
  end if;
  raise exception 'A discharge cannot be edited once saved';
end;
$$;

create or replace function app.discharge_patient() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is null and new.status in ('signed', 'cosigned') and (tg_op = 'INSERT' or old.status not in ('signed', 'cosigned')) then
    update public.patient_records set status = 'discharged' where id = new.patient_id and clinic_id = new.clinic_id;
  end if;
  return null;
end;
$$;
drop trigger discharge_patient on public.discharges;
create trigger discharge_patient after insert or update of status on public.discharges for each row execute function app.discharge_patient();

create or replace function public.return_note(p_table text, p_id uuid, p_comment text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_table = 'treatment_sessions' then
    update public.treatment_sessions set status = 'draft', review_comment = p_comment where id = p_id and status = 'awaiting_cosign';
  elsif p_table = 'assessments' then
    update public.assessments set status = 'draft', review_comment = p_comment where id = p_id and status = 'awaiting_cosign';
  elsif p_table = 'discharges' then
    update public.discharges set status = 'returned', review_comment = p_comment where id = p_id and status = 'awaiting_cosign';
  else
    raise exception 'Unknown note type';
  end if;
  if not found then raise exception 'Note not found or not allowed'; end if;
end;
$$;

-- ---------------------------------------------------------------- 7) اللي حجز أقل من خطته: العدد بس، من غير أي تفاصيل طبية
create function public.underbooked(p_clinic uuid) returns table (patient_id uuid, total integer, done integer, booked integer, missing integer)
language sql stable security definer set search_path = '' as $$
  with plan as (
    select distinct on (t.patient_id) t.patient_id, t.visits_per_week * t.weeks as total, (t.created_at at time zone app.clinic_tz(p_clinic))::date as since
      from public.treatment_plans t join public.patient_records p on p.id = t.patient_id and p.status = 'active' and p.deleted_at is null
     where t.clinic_id = p_clinic and t.deleted_at is null and t.status = 'active' and t.visits_per_week > 0 and t.weeks > 0
       and app.has_perm(p_clinic, 'schedule.edit') and app.has_perm(p_clinic, 'patients.view_all')
     order by t.patient_id, t.created_at desc),
  n as (
    select plan.patient_id, plan.total,
           count(a.id) filter (where a.status = 'completed')::int as done,
           count(a.id) filter (where a.status in ('requested', 'scheduled', 'checked_in'))::int as booked
      from plan left join public.appointments a on a.patient_id = plan.patient_id and a.clinic_id = p_clinic and a.deleted_at is null
           and (a.starts_at at time zone app.clinic_tz(p_clinic))::date >= plan.since
     group by plan.patient_id, plan.total)
  select n.patient_id, n.total, n.done, n.booked, n.total - n.done - n.booked from n where n.total - n.done - n.booked > 0
   order by (n.booked > 0), n.total - n.done - n.booked desc;
$$;

-- المحاسب مش بيشوف المواعيد، بس لازم يعرف أنهي زيارة خلصت ومحدش حاسبها: المريض والخدمة والوقت بس
create function public.unbilled_visits(p_clinic uuid)
returns table (id uuid, clinic_id uuid, branch_id uuid, patient_id uuid, therapist_id uuid, service_id uuid, starts_at timestamptz, ends_at timestamptz, kind text, status text, case_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.id, a.clinic_id, a.branch_id, a.patient_id, a.therapist_id, a.service_id, a.starts_at, a.ends_at, a.kind, a.status, a.case_id
    from public.appointments a
   where a.clinic_id = p_clinic and app.has_perm(p_clinic, 'billing.edit') and app.has_perm(p_clinic, 'patients.view_all')
     and a.deleted_at is null and a.status = 'completed' and a.starts_at >= now() - interval '31 days'
     and not exists (select 1 from public.invoices i where i.appointment_id = a.id and i.status <> 'void')
     and not exists (select 1 from public.package_usages u where u.appointment_id = a.id and u.deleted_at is null)
   order by a.starts_at;
$$;

-- ورقة التأمين لازم فيها التشخيص وفترة العلاج. اللي بيجهّز المطالبات بياخدهم للورقة دي بس، من غير ما الملف الطبي يتفتحله
create function public.claim_paper(p_invoice uuid)
returns table (diagnosis text, first_on date, last_on date, attended integer, pain_start integer, pain_end integer)
language plpgsql stable security definer set search_path = '' as $$
declare i public.invoices;
begin
  select * into i from public.invoices x where x.id = p_invoice and x.insurer_id is not null and x.deleted_at is null;
  if i.id is null or not (app.has_perm(i.clinic_id, 'billing.view') and app.has_perm(i.clinic_id, 'insurance.manage') and app.has_perm(i.clinic_id, 'patients.view_all')) then raise exception 'not_allowed'; end if;
  return query
    with s as (select n.session_date, n.pain_before, n.pain_after from public.treatment_sessions n
                where n.patient_id = i.patient_id and n.clinic_id = i.clinic_id and n.deleted_at is null and n.status <> 'draft'),
         e as (select n.assessed_on, n.pain_score from public.assessments n
                where n.patient_id = i.patient_id and n.clinic_id = i.clinic_id and n.deleted_at is null and n.status <> 'draft')
    select p.diagnosis,
           coalesce((select min(s.session_date) from s), (select min(e.assessed_on) from e)),
           (select max(s.session_date) from s),
           (select count(*)::int from public.appointments a where a.patient_id = i.patient_id and a.clinic_id = i.clinic_id and a.deleted_at is null and a.status = 'completed'),
           coalesce((select e.pain_score from e order by e.assessed_on limit 1), (select s.pain_before from s where s.pain_before is not null order by s.session_date limit 1)),
           (select coalesce(s.pain_after, s.pain_before) from s where coalesce(s.pain_after, s.pain_before) is not null order by s.session_date desc limit 1)
      from public.patient_records p where p.id = i.patient_id;
end;
$$;

-- ---------------------------------------------------------------- 8) مين يقدر ينده إيه
revoke all on function app.use_open_package(uuid), app.finish_visit(uuid), app.visit_of_note(uuid, uuid, uuid, date), app.visit_done_on_sign(), app.skip_used_twice(),
  app.guard_approval(), app.void_invoice(uuid, text, uuid), app.take_discount_approval(uuid, uuid, uuid, numeric, uuid), app.keep_old_price(),
  app.check_price_list(uuid, jsonb, uuid, uuid), app.guard_patient_package(), app.no_self_review(), app.can_approve(uuid) from public, anon, authenticated;
grant execute on function app.take_discount_approval(uuid, uuid, uuid, numeric, uuid), app.check_price_list(uuid, jsonb, uuid, uuid), app.can_approve(uuid) to authenticated;
revoke all on function public.my_visit(uuid, text), public.decide_request(uuid, boolean, text), public.withdraw_request(uuid), public.review_closing(uuid, text),
  public.log_export(uuid, text, integer), public.underbooked(uuid), public.unbilled_visits(uuid), public.claim_paper(uuid) from public, anon;
grant execute on function public.my_visit(uuid, text), public.decide_request(uuid, boolean, text), public.withdraw_request(uuid), public.review_closing(uuid, text),
  public.log_export(uuid, text, integer), public.underbooked(uuid), public.unbilled_visits(uuid), public.claim_paper(uuid) to authenticated;

-- طلب الموافقة يوصل لموبايل المدير في ثواني زي المواعيد
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'approval_requests') then
    alter publication supabase_realtime add table public.approval_requests;
  end if;
end $$;
