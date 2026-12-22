-- المواعيد والاستقبال وملف المريض والحسابات والتأمين والتقارير: باقي مميزات ?next=on.
--
-- إضافة بس. كل عمود جديد فاضي أو ليه قيمة افتراضية، والنسخة القديمة من التطبيق بتكتب
-- وتقرا زي ما هي. الدوال القديمة اللي اتعدّلت هنا (المرتب والمستحق) بتطلع نفس الأرقام
-- بالظبط طول ما مفيش سطر جديد في service_rates ولا فاتورة اتعدمت.
-- الشاشات اللي بتستخدم ده مقفولة لحد ما تتفتح بـ ?next=on، وصفحة الحجز العامة
-- مقفولة لحد ما مدير المركز يفتحها بنفسه من الإعدادات.

-- التحديث بينزل والناس شغالة: بيحجز كل الجداول اللي هيلمسها مرة واحدة، وبيستنى كل جدول 40 جزء من ألف من الثانية بالكتير.
-- لو جدول مشغول بيسيب الكل فورًا ويجرّب تاني. المحاولة كلها أقل من ثانية (deadlock_timeout)، فمحدش بيترفض
-- حفظه (الحجز واحد ورا التاني كان بيعمل deadlock مع الحفظ العادي).
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds';
begin
  loop
    begin
      set local lock_timeout = '40ms';
      lock table public.appointments, public.assessments, public.branches, public.clinics, public.drawer_moves, public.insurance_claims, public.insurers, public.inventory_items, public.inventory_movements, public.invoices, public.memberships, public.package_usages, public.patient_files, public.patient_packages, public.patients, public.payments, public.services, public.treatment_plans, public.treatment_sessions, auth.users
        in access exclusive mode;
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

-- ═══ ١) أعمدة على جداول موجودة ════════════════════════════════════════════
alter table public.clinics
  add column if not exists noshow_fee_kind text not null default 'none' check (noshow_fee_kind in ('none', 'amount', 'percent')),
  add column if not exists noshow_fee_value numeric(12,2) not null default 0 check (noshow_fee_value >= 0),
  add column if not exists late_cancel_hours int not null default 0 check (late_cancel_hours between 0 and 168),
  add column if not exists review_url text check (length(review_url) <= 500 and review_url ~ '^https://');

-- حالة تانية لنفس المريض (ركبة منفصلة عن ضهر). الفاضي = الحالة الأولى، فكل القديم زي ما هو.
create table public.patient_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  opened_on date not null default current_date,
  closed_on date,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.patients
  add column if not exists referral_source text check (referral_source in ('doctor', 'friend', 'facebook', 'instagram', 'tiktok', 'google', 'website', 'walk_in', 'insurance', 'other')),
  add column if not exists admin_note text check (length(admin_note) <= 1000),
  add column if not exists merged_into uuid references public.patients(id);

alter table public.appointments
  add column if not exists resource_ids uuid[] not null default '{}',
  add column if not exists case_id uuid references public.patient_cases(id) on delete set null,
  add column if not exists series_id uuid,
  add column if not exists confirm_sent_at timestamptz,
  add column if not exists cancel_reason text check (cancel_reason in ('sick', 'no_time', 'cost', 'distance', 'improved', 'other_clinic', 'clinic', 'other')),
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references public.memberships(id) on delete set null;
alter table public.assessments add column if not exists case_id uuid references public.patient_cases(id) on delete set null;
alter table public.treatment_sessions add column if not exists case_id uuid references public.patient_cases(id) on delete set null;
alter table public.treatment_plans add column if not exists case_id uuid references public.patient_cases(id) on delete set null;
create index if not exists appointments_series_idx on public.appointments (series_id) where series_id is not null;

alter table public.patient_packages
  add column if not exists frozen_on date,
  add column if not exists frozen_days_left int check (frozen_days_left >= 0);

alter table public.invoices
  add column if not exists written_off numeric(12,2) not null default 0 check (written_off >= 0),
  add column if not exists written_off_at timestamptz,
  add column if not exists written_off_by uuid references public.memberships(id),
  add column if not exists write_off_reason text;

alter table public.payments
  add column if not exists payer_name text check (length(payer_name) <= 160);
-- «من رصيد المريض»: الفلوس دخلت قبل كده، فمش كاش جديد في الدرج.
alter table public.payments drop constraint payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('cash', 'card', 'instapay', 'vodafone_cash', 'insurance', 'installment', 'bank_transfer', 'credit'));

alter table public.inventory_items
  add column if not exists sale_price numeric(12,2) check (sale_price >= 0);
alter table public.inventory_movements drop constraint inventory_movements_reason_check;
alter table public.inventory_movements add constraint inventory_movements_reason_check
  check (reason in ('received', 'used', 'adjusted', 'expired', 'sold', 'returned'));
alter table public.inventory_movements add column if not exists invoice_id uuid references public.invoices(id) on delete set null;

alter table public.insurance_claims add column if not exists batch_no text check (length(batch_no) <= 60);

-- ═══ ٢) جداول جديدة ═══════════════════════════════════════════════════════
create table public.resources (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  name_en text not null, name_ar text,
  kind text not null default 'room' check (kind in ('room', 'device')),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

-- وقت محجوز لموظف: بريك، اجتماع، مشوار.
create table public.staff_blocks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  starts_at timestamptz not null, ends_at timestamptz not null,
  title text check (length(title) <= 120),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index staff_blocks_time_idx on public.staff_blocks (clinic_id, starts_at);

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  therapist_id uuid references public.memberships(id) on delete set null,
  weekdays int[] not null default '{}' check (weekdays <@ array[0,1,2,3,4,5,6]),
  from_time time, to_time time,
  note text check (length(note) <= 300),
  status text not null default 'waiting' check (status in ('waiting', 'booked', 'removed')),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table public.patient_links (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  related_id uuid not null references public.patients(id) on delete cascade,
  relation text not null check (relation in ('parent', 'child', 'spouse', 'sibling', 'other')), -- related_id بالنسبة لـ patient_id
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (patient_id <> related_id)
);
create unique index patient_links_once on public.patient_links (least(patient_id, related_id), greatest(patient_id, related_id)) where deleted_at is null;

-- رصيد المريض: دفع تحت الحساب. مش إيراد لحد ما يتخصم على فاتورة.
create table public.patient_credits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id),
  kind text not null check (kind in ('deposit', 'use', 'refund')),
  amount numeric(12,2) not null check (amount > 0),
  method text check (method in ('cash', 'card', 'instapay', 'vodafone_cash', 'bank_transfer')),
  reference text check (length(reference) <= 120), note text check (length(note) <= 300),
  payment_id uuid references public.payments(id),
  moved_at timestamptz not null default now(),
  created_by uuid references public.memberships(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check ((kind = 'use') = (payment_id is not null)), check ((kind = 'use') = (method is null))
);
alter table public.drawer_moves add column if not exists credit_id uuid references public.patient_credits(id);

create table public.package_changes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_package_id uuid not null references public.patient_packages(id) on delete cascade,
  kind text not null check (kind in ('freeze', 'unfreeze', 'extend')),
  days int, reason text not null check (length(btrim(reason)) between 1 and 300),
  author_id uuid references public.memberships(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table public.insurance_approvals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  insurer_id uuid references public.insurers(id),
  approval_number text check (length(approval_number) <= 80),
  sessions_approved int not null check (sessions_approved between 1 and 500),
  valid_from date not null default current_date, valid_to date,
  file_id uuid references public.patient_files(id) on delete set null,
  note text check (length(note) <= 300),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (valid_to is null or valid_to >= valid_from)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  phone text check (length(phone) <= 30),
  source text check (source in ('doctor', 'friend', 'facebook', 'instagram', 'tiktok', 'google', 'website', 'walk_in', 'insurance', 'other')),
  interest text check (length(interest) <= 300),
  status text not null default 'new' check (status in ('new', 'contacted', 'booked', 'lost')),
  lost_reason text check (lost_reason in ('cost', 'distance', 'time', 'other_clinic', 'no_answer', 'other')),
  next_on date, note text check (length(note) <= 500),
  patient_id uuid references public.patients(id) on delete set null,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

-- مين بعت إيه للمريض وإمتى (تأكيد، فاتورة، كشف، متأخرات، طلب تقييم).
create table public.message_log (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  kind text not null check (kind in ('confirm', 'invoice', 'statement', 'overdue', 'review', 'waitlist', 'intake', 'approval')),
  author_id uuid not null references public.memberships(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

-- نسبة أو مبلغ مختلف لخدمة معينة. من غير سطر: عمولة الموظف العادية.
create table public.service_rates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  kind text not null check (kind in ('percent', 'fixed')),
  value numeric(12,2) not null check (value >= 0 and (kind = 'fixed' or value <= 100)),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create unique index service_rates_once on public.service_rates (membership_id, service_id) where deleted_at is null;

create table public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  in_at timestamptz not null default now(), out_at timestamptz,
  edited_by uuid references public.memberships(id), edit_reason text check (length(edit_reason) <= 300),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (out_at is null or out_at > in_at)
);
create unique index staff_attendance_open on public.staff_attendance (membership_id) where out_at is null and deleted_at is null;

-- صفحة الحجز العامة. مقفولة لحد ما المدير يفتحها.
create table public.booking_settings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null unique references public.clinics(id) on delete cascade,
  enabled boolean not null default false,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  min_notice_hours int not null default 12 check (min_notice_hours between 0 and 168),
  days_ahead int not null default 21 check (days_ahead between 1 and 90),
  max_open_per_phone int not null default 2 check (max_open_per_phone between 1 and 10),
  accept_new boolean not null default true,
  slot_minutes int not null default 30 check (slot_minutes in (15, 20, 30, 45, 60)),
  service_ids uuid[] not null default '{}',
  message text check (length(message) <= 500),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 120),
  phone text not null check (phone ~ '^\+?[0-9]{8,15}$'),
  service_id uuid references public.services(id) on delete set null,
  starts_at timestamptz not null,
  note text check (length(note) <= 500), source text check (length(source) <= 40),
  returning_patient boolean not null default false,
  status text not null default 'new' check (status in ('new', 'accepted', 'declined')),
  patient_id uuid references public.patients(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  handled_by uuid references public.memberships(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create index booking_requests_new_idx on public.booking_requests (clinic_id, status, created_at);

-- بيانات قبل الزيارة: رابط مؤقت لمريض واحد. الرابط نفسه ما بيتخزنش، بصمته بس.
create table public.intake_links (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  submitted_at timestamptz, data jsonb check (jsonb_typeof(data) = 'object' and length(data::text) <= 20000),
  reviewed_at timestamptz, reviewed_by uuid references public.memberships(id),
  created_by uuid references public.memberships(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table public.patient_merges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  kept_id uuid not null references public.patients(id), dropped_id uuid not null references public.patients(id),
  moved jsonb not null, history_before jsonb,
  merged_by uuid references public.memberships(id), undone_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

do $$
declare t text;
begin
  foreach t in array array['patient_cases', 'resources', 'staff_blocks', 'waitlist', 'patient_links', 'patient_credits', 'package_changes',
    'insurance_approvals', 'leads', 'message_log', 'service_rates', 'staff_attendance', 'booking_settings', 'booking_requests', 'intake_links', 'patient_merges'] loop
    execute format('create index %I on public.%I (clinic_id, updated_at)', t || '_sync_idx', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function app.touch_updated_at()', t);
    execute format('create trigger freeze_clinic_id before update on public.%I for each row execute function app.freeze_clinic_id()', t);
    if t not in ('message_log', 'intake_links') then
      execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function app.audit()', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  -- أي سطر على مريض: نفس العيادة، ومريض الشخص ده مسموحله يشوفه
  foreach t in array array['patient_cases', 'waitlist', 'patient_links', 'patient_credits', 'insurance_approvals', 'message_log', 'intake_links'] loop
    execute format('create trigger check_patient_clinic before insert or update of patient_id, clinic_id on public.%I for each row execute function app.check_patient_clinic()', t);
    execute format('create policy "only visible patients" on public.%I as restrictive for all to authenticated using (app.can_see_patient_id(patient_id)) with check (app.can_see_patient_id(patient_id))', t);
    execute format('create index %I on public.%I (patient_id)', t || '_patient_idx', t);
  end loop;
end $$;

-- سطر بيشاور على موظف أو خدمة أو حالة من عيادة تانية بيترفض.
create or replace function app.check_same_clinic()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r jsonb := to_jsonb(new); i int := 0; ok boolean;
begin
  while i < tg_nargs loop
    if r ->> tg_argv[i] is not null then
      execute format('select exists (select 1 from public.%I x where x.id = $1 and x.clinic_id = $2)', tg_argv[i + 1])
        into ok using (r ->> tg_argv[i])::uuid, new.clinic_id;
      if not ok then raise exception 'This does not belong to this clinic'; end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end;
$$;
revoke all on function app.check_same_clinic() from public, anon, authenticated;
create trigger check_same_clinic before insert or update on public.staff_blocks for each row execute function app.check_same_clinic('membership_id', 'memberships');
create trigger check_same_clinic before insert or update on public.waitlist for each row execute function app.check_same_clinic('therapist_id', 'memberships');
create trigger check_same_clinic before insert or update on public.patient_links for each row execute function app.check_same_clinic('related_id', 'patients');
create trigger check_same_clinic before insert or update on public.insurance_approvals for each row execute function app.check_same_clinic('insurer_id', 'insurers', 'file_id', 'patient_files');
create trigger check_same_clinic before insert or update on public.leads for each row execute function app.check_same_clinic('patient_id', 'patients');
create trigger check_same_clinic before insert or update on public.service_rates for each row execute function app.check_same_clinic('membership_id', 'memberships', 'service_id', 'services');
create trigger check_same_clinic before insert or update on public.booking_requests for each row execute function app.check_same_clinic('patient_id', 'patients', 'appointment_id', 'appointments', 'service_id', 'services');
do $$
declare t text;
begin
  foreach t in array array['appointments', 'assessments', 'treatment_sessions', 'treatment_plans'] loop
    execute format('create trigger check_case before insert or update of case_id on public.%I for each row when (new.case_id is not null) execute function app.check_same_clinic(''case_id'', ''patient_cases'')', t);
  end loop;
end $$;

-- ═══ ٣) مين يشوف ومين يكتب ════════════════════════════════════════════════
create policy "read" on public.patient_cases for select to authenticated using (app.has_perm(clinic_id, 'patients.view'));
create policy "add" on public.patient_cases for insert to authenticated with check (app.has_perm(clinic_id, 'clinical.edit') or app.has_perm(clinic_id, 'patients.edit'));
create policy "change" on public.patient_cases for update to authenticated using (app.has_perm(clinic_id, 'clinical.edit') or app.has_perm(clinic_id, 'patients.edit')) with check (true);
grant insert on public.patient_cases to authenticated; grant update (title, opened_on, closed_on, deleted_at) on public.patient_cases to authenticated;

create policy "read" on public.resources for select to authenticated using (app.has_perm(clinic_id, 'schedule.view'));
create policy "add" on public.resources for insert to authenticated with check (app.has_perm(clinic_id, 'settings.manage'));
create policy "change" on public.resources for update to authenticated using (app.has_perm(clinic_id, 'settings.manage')) with check (app.has_perm(clinic_id, 'settings.manage'));
grant insert, update on public.resources to authenticated;

create policy "read" on public.staff_blocks for select to authenticated using (app.has_perm(clinic_id, 'schedule.view'));
create policy "add" on public.staff_blocks for insert to authenticated with check (app.has_perm(clinic_id, 'schedule.edit') or app.has_perm(clinic_id, 'schedule.view') and membership_id = app.my_membership_id(clinic_id));
create policy "change" on public.staff_blocks for update to authenticated
  using (app.has_perm(clinic_id, 'schedule.edit') or app.has_perm(clinic_id, 'schedule.view') and membership_id = app.my_membership_id(clinic_id))
  with check (app.has_perm(clinic_id, 'schedule.edit') or app.has_perm(clinic_id, 'schedule.view') and membership_id = app.my_membership_id(clinic_id));
grant insert, update on public.staff_blocks to authenticated;

create policy "read" on public.waitlist for select to authenticated using (app.has_perm(clinic_id, 'schedule.view'));
create policy "add" on public.waitlist for insert to authenticated with check (app.has_perm(clinic_id, 'schedule.edit'));
create policy "change" on public.waitlist for update to authenticated using (app.has_perm(clinic_id, 'schedule.edit')) with check (app.has_perm(clinic_id, 'schedule.edit'));
grant insert, update on public.waitlist to authenticated;

create policy "read" on public.patient_links for select to authenticated using (app.has_perm(clinic_id, 'patients.view'));
create policy "both sides visible" on public.patient_links as restrictive for all to authenticated using (app.can_see_patient_id(related_id)) with check (app.can_see_patient_id(related_id));
create policy "add" on public.patient_links for insert to authenticated with check (app.has_perm(clinic_id, 'patients.edit'));
create policy "change" on public.patient_links for update to authenticated using (app.has_perm(clinic_id, 'patients.edit')) with check (app.has_perm(clinic_id, 'patients.edit'));
grant insert on public.patient_links to authenticated; grant update (relation, deleted_at) on public.patient_links to authenticated;

-- الرصيد وتغييرات الباقة بيتكتبوا من دوال السيرفر بس
create policy "read" on public.patient_credits for select to authenticated using (app.has_perm(clinic_id, 'billing.view'));
create policy "read" on public.package_changes for select to authenticated using (app.has_perm(clinic_id, 'billing.view'));

create policy "read" on public.insurance_approvals for select to authenticated using (app.has_perm(clinic_id, 'schedule.view') or app.has_perm(clinic_id, 'billing.view'));
create policy "add" on public.insurance_approvals for insert to authenticated with check (app.has_perm(clinic_id, 'insurance.manage') or app.has_perm(clinic_id, 'billing.edit'));
create policy "change" on public.insurance_approvals for update to authenticated using (app.has_perm(clinic_id, 'insurance.manage') or app.has_perm(clinic_id, 'billing.edit')) with check (app.has_perm(clinic_id, 'insurance.manage') or app.has_perm(clinic_id, 'billing.edit'));
grant insert, update on public.insurance_approvals to authenticated;

create policy "read" on public.leads for select to authenticated using (app.has_perm(clinic_id, 'schedule.edit'));
create policy "add" on public.leads for insert to authenticated with check (app.has_perm(clinic_id, 'schedule.edit'));
create policy "change" on public.leads for update to authenticated using (app.has_perm(clinic_id, 'schedule.edit')) with check (app.has_perm(clinic_id, 'schedule.edit'));
grant insert, update on public.leads to authenticated;

create policy "read" on public.message_log for select to authenticated using (app.has_perm(clinic_id, 'patients.view'));
create policy "add own" on public.message_log for insert to authenticated with check (app.has_perm(clinic_id, 'patients.view') and author_id = app.my_membership_id(clinic_id));
grant insert on public.message_log to authenticated;

create policy "read" on public.service_rates for select to authenticated using (app.has_perm(clinic_id, 'payroll.view'));
create policy "add" on public.service_rates for insert to authenticated with check (app.has_perm(clinic_id, 'payroll.view') and app.has_perm(clinic_id, 'staff.manage'));
create policy "change" on public.service_rates for update to authenticated using (app.has_perm(clinic_id, 'payroll.view') and app.has_perm(clinic_id, 'staff.manage')) with check (app.has_perm(clinic_id, 'payroll.view') and app.has_perm(clinic_id, 'staff.manage'));
grant insert, update on public.service_rates to authenticated;

create policy "read own or as manager" on public.staff_attendance for select to authenticated using (membership_id = app.my_membership_id(clinic_id) and app.is_member(clinic_id) or app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'payroll.view'));

create policy "read" on public.booking_settings for select to authenticated using (app.has_perm(clinic_id, 'schedule.view'));
create policy "add" on public.booking_settings for insert to authenticated with check (app.has_perm(clinic_id, 'settings.manage'));
create policy "change" on public.booking_settings for update to authenticated using (app.has_perm(clinic_id, 'settings.manage')) with check (app.has_perm(clinic_id, 'settings.manage'));
grant insert, update on public.booking_settings to authenticated;
create policy "read" on public.booking_requests for select to authenticated using (app.has_perm(clinic_id, 'schedule.edit'));
create policy "handle" on public.booking_requests for update to authenticated using (app.has_perm(clinic_id, 'schedule.edit')) with check (app.has_perm(clinic_id, 'schedule.edit'));
grant update (status, patient_id, appointment_id, handled_by) on public.booking_requests to authenticated;

create policy "read" on public.intake_links for select to authenticated using (app.has_perm(clinic_id, 'clinical.view') or app.has_perm(clinic_id, 'patients.edit'));
create policy "review" on public.intake_links for update to authenticated using (app.has_perm(clinic_id, 'clinical.edit') or app.has_perm(clinic_id, 'patients.edit')) with check (true);
grant update (reviewed_at, reviewed_by) on public.intake_links to authenticated;
-- البصمة ما بتطلعش لحد
revoke select on public.intake_links from authenticated;
grant select (id, clinic_id, patient_id, expires_at, submitted_at, data, reviewed_at, reviewed_by, created_by, created_at, updated_at, deleted_at) on public.intake_links to authenticated;

create policy "read as manager" on public.patient_merges for select to authenticated using (app.has_perm(clinic_id, 'staff.manage'));

-- ═══ ٤) المواعيد ══════════════════════════════════════════════════════════
-- مين لغى وإمتى. بيتكتب لوحده ومش بيرفض حاجة.
create or replace function app.stamp_cancel()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if new.status = 'cancelled' and (tg_op = 'INSERT' or old.status is distinct from 'cancelled') then
    new.cancelled_at := coalesce(new.cancelled_at, now());
    if current_user = 'authenticated' then new.cancelled_by := app.my_membership_id(new.clinic_id); end if;
  elsif new.status <> 'cancelled' and tg_op = 'UPDATE' and old.status = 'cancelled' then
    new.cancelled_at := null; new.cancelled_by := null; new.cancel_reason := null;
  end if;
  return new;
end;
$$;
create trigger stamp_cancel before insert or update of status on public.appointments for each row execute function app.stamp_cancel();

-- ═══ ٥) الفلوس ════════════════════════════════════════════════════════════
create or replace function app.money_open(c uuid)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare d date := (now() at time zone app.clinic_tz(c))::date;
begin
  if app.day_closed(c, d) then raise exception 'This day is already closed'; end if;
  if app.month_closed(c, d) then raise exception 'This month is closed'; end if;
end;
$$;

create or replace function app.credit_balance(p uuid)
returns numeric language sql stable security definer set search_path = ''
as $$ select coalesce(sum(case when kind = 'deposit' then amount else -amount end), 0) from public.patient_credits where patient_id = p and deleted_at is null $$;

-- دفع تحت الحساب، أو رد من الرصيد. الكاش بينزل حركة درج، فقفلة اليوم بتفضل مظبوطة على كل الأجهزة.
create or replace function public.move_patient_credit(p_id uuid, p_patient uuid, p_kind text, p_amount numeric, p_method text, p_reference text default null, p_note text default null)
returns numeric language plpgsql security definer set search_path = ''
as $$
declare pt public.patients%rowtype; me uuid; d date;
begin
  select * into pt from public.patients where id = p_patient and deleted_at is null for update;
  if not found or not app.has_perm(pt.clinic_id, 'billing.edit') or not app.can_see_patient_id(p_patient) then raise exception 'not_allowed'; end if;
  -- نفس الطلب وصل مرتين (النت قطع قبل الرد)
  if exists (select 1 from public.patient_credits where id = p_id and patient_id = p_patient) then return app.credit_balance(p_patient); end if;
  if p_kind not in ('deposit', 'refund') then raise exception 'not_allowed'; end if;
  if p_kind = 'refund' then
    if not (app.has_perm(pt.clinic_id, 'billing.discount') or app.has_perm(pt.clinic_id, 'staff.manage')) then raise exception 'You do not have permission to refund'; end if;
    if coalesce(btrim(p_note), '') = '' then raise exception 'Write the reason for the refund'; end if;
    if p_amount > app.credit_balance(p_patient) then raise exception 'The refund is more than what was paid'; end if;
  end if;
  perform app.money_open(pt.clinic_id);
  me := app.my_membership_id(pt.clinic_id); d := (now() at time zone app.clinic_tz(pt.clinic_id))::date;
  insert into public.patient_credits (id, clinic_id, patient_id, kind, amount, method, reference, note, created_by)
  values (p_id, pt.clinic_id, p_patient, p_kind, p_amount, p_method, nullif(btrim(p_reference), ''), nullif(btrim(p_note), ''), me);
  if p_method = 'cash' then
    insert into public.drawer_moves (clinic_id, moved_on, direction, reason, amount, note, credit_id)
    values (pt.clinic_id, d, case p_kind when 'deposit' then 'in' else 'out' end, 'other', p_amount,
      (case p_kind when 'deposit' then 'رصيد مقدم · ' else 'رد رصيد · ' end) || pt.file_number, p_id);
  end if;
  return app.credit_balance(p_patient);
end;
$$;

create or replace function app.keep_credit_move()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user = 'authenticated' and old.credit_id is not null then raise exception 'This move belongs to a patient credit'; end if;
  return new;
end;
$$;
create trigger keep_credit_move before update on public.drawer_moves for each row execute function app.keep_credit_move();

create or replace function public.pay_from_credit(p_id uuid, p_invoice uuid, p_amount numeric)
returns numeric language plpgsql security definer set search_path = ''
as $$
declare i public.invoices%rowtype; due numeric; pid uuid;
begin
  select * into i from public.invoices where id = p_invoice and deleted_at is null for update;
  if not found or not app.has_perm(i.clinic_id, 'billing.edit') then raise exception 'not_allowed'; end if;
  perform 1 from public.patients where id = i.patient_id for update;
  if exists (select 1 from public.patient_credits where id = p_id) then return app.credit_balance(i.patient_id); end if;
  if i.status = 'void' then raise exception 'This invoice is void'; end if;
  perform app.money_open(i.clinic_id);
  due := i.total - app.invoice_paid(p_invoice) - coalesce(app.invoice_credit(p_invoice), 0);
  if p_amount is null or p_amount <= 0 or p_amount > due then raise exception 'The payment is more than what is due'; end if;
  if p_amount > app.credit_balance(i.patient_id) then raise exception 'Not enough credit'; end if;
  insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at)
  values (i.clinic_id, i.id, i.patient_id, p_amount, 'credit', now()) returning id into pid;
  insert into public.patient_credits (id, clinic_id, patient_id, kind, amount, payment_id, created_by)
  values (p_id, i.clinic_id, i.patient_id, 'use', p_amount, pid, app.my_membership_id(i.clinic_id));
  return app.credit_balance(i.patient_id);
end;
$$;

-- «إعدام دين»: المتبقي بيتشال من الفاتورة، والربح بيقل يوم الإعدام مش يوم الفاتورة.
create or replace function app.invoice_credit(p_invoice uuid)
returns numeric language sql stable security definer set search_path = ''
as $$
  select greatest(0, least(
           coalesce(sum(p.amount) filter (where p.kind = 'refund' and p.refund_kind = 'credit'), 0),
           i.patient_share - i.written_off - coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end)
             filter (where p.claim_id is null and p.method <> 'insurance'), 0))) + i.written_off
    from public.invoices i
    left join public.payments p on p.invoice_id = i.id and p.deleted_at is null
   where i.id = p_invoice
   group by i.id;
$$;

create or replace function public.write_off_invoice(p_invoice uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare i public.invoices%rowtype; due numeric; paid numeric;
begin
  select * into i from public.invoices where id = p_invoice and deleted_at is null for update;
  if not found or not app.has_perm(i.clinic_id, 'staff.manage') or not app.has_perm(i.clinic_id, 'billing.view') then raise exception 'not_allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write the reason'; end if;
  if i.status in ('void', 'draft') or i.written_off > 0 then raise exception 'not_allowed'; end if;
  if app.month_closed(i.clinic_id, (now() at time zone app.clinic_tz(i.clinic_id))::date) then raise exception 'This month is closed'; end if;
  select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into paid
    from public.payments where invoice_id = i.id and deleted_at is null and claim_id is null and method <> 'insurance';
  due := i.patient_share - coalesce(app.invoice_credit(i.id), 0) - paid;
  if due <= 0 then raise exception 'Nothing is due on this invoice'; end if;
  update public.invoices set written_off = due, written_off_at = now(), written_off_by = app.my_membership_id(i.clinic_id), write_off_reason = left(btrim(p_reason), 300),
    status = case when app.invoice_paid(i.id) + coalesce(app.invoice_credit(i.id), 0) + due >= i.total then 'paid' else i.status end where id = i.id;
  update public.installments set deleted_at = now() where invoice_id = i.id and payment_id is null and deleted_at is null;
end;
$$;

create or replace function public.undo_write_off(p_invoice uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare i public.invoices%rowtype; paid numeric; credit numeric;
begin
  select * into i from public.invoices where id = p_invoice and deleted_at is null for update;
  if not found or not app.has_perm(i.clinic_id, 'staff.manage') or i.written_off = 0 then raise exception 'not_allowed'; end if;
  if app.month_closed(i.clinic_id, (i.written_off_at at time zone app.clinic_tz(i.clinic_id))::date) then raise exception 'This month is closed'; end if;
  update public.invoices set written_off = 0, written_off_at = null, written_off_by = null, write_off_reason = null where id = i.id;
  paid := app.invoice_paid(i.id); credit := coalesce(app.invoice_credit(i.id), 0);
  update public.invoices set status = case when total > 0 and paid + credit >= total then 'paid' when paid > 0 then 'partially_paid' else 'issued' end where id = i.id;
end;
$$;

-- العمود ده بيتكتب من الدالتين دول بس
create or replace function app.guard_write_off()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then new.written_off := 0; new.written_off_at := null; new.written_off_by := null; new.write_off_reason := null; return new; end if;
  if row(new.written_off, new.written_off_at, new.written_off_by, new.write_off_reason) is distinct from row(old.written_off, old.written_off_at, old.written_off_by, old.write_off_reason) then
    raise exception 'An issued invoice cannot be changed. Void it and issue a new one.';
  end if;
  if new.status = 'void' and old.status <> 'void' and old.written_off > 0 then raise exception 'Undo the write-off first'; end if;
  return new;
end;
$$;
create trigger guard_write_off before insert or update on public.invoices for each row execute function app.guard_write_off();

-- بيع من المخزن: البند في الفاتورة بينقص الصنف، وإلغاء الفاتورة بيرجّعه.
create or replace function app.sell_stock()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare l record;
begin
  if tg_op = 'INSERT' then
    for l in select (i ->> 'item_id')::uuid as item, sum((i ->> 'qty')::numeric) as qty from jsonb_array_elements(new.items) i
              where i ->> 'type' = 'product' and i ->> 'item_id' is not null group by 1 loop
      insert into public.inventory_movements (clinic_id, item_id, change, reason, note, invoice_id) values (new.clinic_id, l.item, -l.qty, 'sold', new.number, new.id);
    end loop;
  elsif new.status = 'void' and old.status <> 'void' then
    insert into public.inventory_movements (clinic_id, item_id, change, reason, note, invoice_id)
    select m.clinic_id, m.item_id, -m.change, 'returned', new.number, new.id from public.inventory_movements m where m.invoice_id = new.id and m.reason = 'sold';
  end if;
  return null;
end;
$$;
create trigger sell_stock after insert or update of status on public.invoices for each row execute function app.sell_stock();

-- تجميد أو تمديد باقة، بسبب مكتوب.
create or replace function public.change_package(p_package uuid, p_kind text, p_days int, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare k public.patient_packages%rowtype; d date;
begin
  select * into k from public.patient_packages where id = p_package and deleted_at is null for update;
  if not found or not app.has_perm(k.clinic_id, 'billing.edit') or not app.can_see_patient_id(k.patient_id) then raise exception 'not_allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write the reason'; end if;
  d := (now() at time zone app.clinic_tz(k.clinic_id))::date;
  if p_kind = 'freeze' then
    if k.frozen_on is not null or k.expires_on < d then raise exception 'not_allowed'; end if;
    update public.patient_packages set frozen_on = d, frozen_days_left = expires_on - d, expires_on = null where id = k.id;
  elsif p_kind = 'unfreeze' then
    if k.frozen_on is null then raise exception 'not_allowed'; end if;
    update public.patient_packages set frozen_on = null, expires_on = d + frozen_days_left, frozen_days_left = null where id = k.id;
    p_days := d - k.frozen_on;
  elsif p_kind = 'extend' then
    if p_days is null or p_days not between 1 and 365 or k.frozen_on is not null or k.expires_on is null then raise exception 'not_allowed'; end if;
    -- باقة خلصت في شهر مقفول اتحسبت إيراد فيه، فما ترجعش تتفتح
    if app.month_closed(k.clinic_id, k.expires_on) then raise exception 'This month is closed'; end if;
    update public.patient_packages set expires_on = greatest(expires_on, d) + p_days where id = k.id;
  else raise exception 'not_allowed'; end if;
  insert into public.package_changes (clinic_id, patient_package_id, kind, days, reason, author_id)
  values (k.clinic_id, k.id, p_kind, p_days, left(btrim(p_reason), 300), app.my_membership_id(k.clinic_id));
end;
$$;
create or replace function app.frozen_package()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.patient_packages where id = new.patient_package_id and frozen_on is not null) then raise exception 'This package is frozen'; end if;
  return new;
end;
$$;
create trigger a_frozen_package before insert on public.package_usages for each row execute function app.frozen_package();

-- ═══ ٦) نسبة لكل خدمة ═════════════════════════════════════════════════════
-- نفس صفوف session_value، صف لكل جلسة. من غير سطور في service_rates الناتج هو هو.
create or replace function app.session_commission(p_clinic uuid, p_month date)
returns table (membership_id uuid, commission numeric)
language sql stable security definer set search_path = ''
as $$
  with s as (
    select s.author_id, a.service_id,
           case when pp.id is not null and pk.sessions_count > 0 then pk.price / pk.sessions_count else coalesce(sv.price, 0) end as value
      from public.treatment_sessions s
      left join public.appointments a on a.id = s.appointment_id
      left join public.services sv on sv.id = a.service_id
      left join public.package_usages pu on pu.appointment_id = a.id and pu.deleted_at is null
      left join public.patient_packages pp on pp.id = pu.patient_package_id and pp.deleted_at is null
      left join public.packages pk on pk.id = pp.package_id
     where s.clinic_id = p_clinic and s.deleted_at is null and s.status in ('signed', 'cosigned')
       and s.session_date >= date_trunc('month', p_month)::date
       and s.session_date <  (date_trunc('month', p_month) + interval '1 month')::date
       and s.author_id is not null
       and (s.note_type = 'daily' or s.appointment_id is not null and not exists (
         select 1 from public.treatment_sessions d
          where d.appointment_id = s.appointment_id and d.id <> s.id and d.deleted_at is null
            and d.status in ('signed', 'cosigned') and d.note_type = 'daily'))
  )
  select m.id,
         case m.commission_kind
           when 'percent_session' then round(coalesce(sum(s.value) filter (where r.id is null), 0) * m.commission_value / 100, 2)
           when 'fixed_session'   then count(*) filter (where r.id is null) * m.commission_value
           else 0 end
         + case when m.commission_kind = 'percent_profit' then 0
             else round(coalesce(sum(case r.kind when 'percent' then s.value * r.value / 100 else r.value end) filter (where r.id is not null), 0), 2) end
    from s join public.memberships m on m.id = s.author_id
    left join public.service_rates r on r.membership_id = s.author_id and r.service_id = s.service_id and r.deleted_at is null
   group by m.id;
$$;

-- نفس دالة المستحق القديمة، زايد عليها الدين اللي اتعدم من يوم إعدامه.
CREATE OR REPLACE FUNCTION app.earned_by_invoice(p_clinic uuid, p_upto date)
 RETURNS TABLE(invoice_id uuid, net numeric, earned numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET enable_nestloop TO 'off'
 SET jit TO 'off'
AS $function$
  with cl as (
    select app.clinic_tz(p_clinic) as tz, (now() at time zone app.clinic_tz(p_clinic))::date as today,
           (select c.package_income_on from public.clinics c where c.id = p_clinic) as basis
  ), inv as (
    select i.id, i.items, i.total, i.patient_share, i.total - i.vat_amount as net,
           case when (i.written_off_at at time zone cl.tz)::date < p_upto then i.written_off else 0 end as written_off,
           case when i.subtotal > 0 then (i.total - i.vat_amount) / i.subtotal else 0 end as factor
      from public.invoices i cross join cl
     where i.clinic_id = p_clinic and i.deleted_at is null
       and i.status not in ('void', 'draft') and i.issued_on < p_upto
  ), line as (
    select inv.id, l->>'package_id' as package_id,
           sum((l->>'qty')::numeric) as qty,
           sum((l->>'qty')::numeric * (l->>'price')::numeric) * max(inv.factor) as value
      from inv cross join lateral jsonb_array_elements(inv.items) l
     where l->>'type' = 'package' and l->>'package_id' is not null
     group by inv.id, l->>'package_id'
  ), pkg as (
    select line.id as invoice_id, line.value / nullif(line.qty, 0) as value, pp.id, pp.sessions_total, pp.sessions_used, pp.expires_on,
           row_number() over (partition by line.id, line.package_id order by pp.created_at, pp.id) as n, line.qty
      from line
      join public.patient_packages pp
        on pp.invoice_id = line.id and pp.package_id::text = line.package_id and pp.deleted_at is null
  ), uses as (
    select pu.patient_package_id, count(*) as all_uses, count(*) filter (where pu.used_on < p_upto) as uses
      from public.package_usages pu
     where pu.clinic_id = p_clinic and pu.deleted_at is null
     group by pu.patient_package_id
  ), waiting as (
    select pkg.invoice_id, sum(pkg.value * (1 - case
             when cl.basis = 'sale' then 1
             when pkg.expires_on < least(p_upto, cl.today) then 1
             -- جلسات اتخصمت من غير سجل باليوم بتتحسب من أول الفاتورة
             else least(1, (greatest(pkg.sessions_used - coalesce(u.all_uses, 0), 0) + coalesce(u.uses, 0))::numeric / pkg.sessions_total)
           end)) as value
      from pkg cross join cl left join uses u on u.patient_package_id = pkg.id
     where pkg.n <= pkg.qty
     group by pkg.invoice_id
  ), pay as (
    select p.invoice_id,
           coalesce(sum(p.amount) filter (where p.kind = 'refund' and p.refund_kind = 'credit'), 0) as refunds,
           coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end)
             filter (where p.claim_id is null and p.method <> 'insurance'), 0) as patient_paid
      from public.payments p join inv on inv.id = p.invoice_id cross join cl
     where p.deleted_at is null and (p.paid_at at time zone cl.tz)::date < p_upto
     group by p.invoice_id
  ), kept as (
    select inv.id, inv.net - case when inv.total > 0
             then greatest(0, least(coalesce(pay.refunds, 0), inv.patient_share - coalesce(pay.patient_paid, 0))) * inv.net / inv.total
                  + inv.written_off * inv.net / inv.total
             else 0 end as net
      from inv left join pay on pay.invoice_id = inv.id
  )
  select inv.id, kept.net,
         least(kept.net, inv.net - coalesce(waiting.value, 0))
    from inv join kept on kept.id = inv.id left join waiting on waiting.invoice_id = inv.id;
$function$;

CREATE OR REPLACE FUNCTION app.month_money(p_clinic uuid, p_month date)
 RETURNS TABLE(sales numeric, manual numeric, deferred numeric, spend numeric, staff_cost numeric, profit numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m_start date := date_trunc('month', p_month)::date;
  m_end   date := (date_trunc('month', p_month) + interval '1 month')::date;
  at_end numeric; at_start numeric; all_net numeric;
begin
  select coalesce(sum(e.earned), 0), coalesce(sum(e.net), 0) into at_end, all_net from app.earned_by_invoice(p_clinic, m_end) e;
  select coalesce(sum(e.earned), 0) into at_start from app.earned_by_invoice(p_clinic, m_start) e;
  sales := round(at_end - at_start, 2);
  deferred := round(all_net - at_end, 2);

  select coalesce(sum(r.amount), 0) into manual from public.revenue_entries r
   where r.clinic_id = p_clinic and r.deleted_at is null and r.received_on >= m_start and r.received_on < m_end;

  select coalesce(sum(e.amount), 0) into spend from public.expenses e
   where e.clinic_id = p_clinic and e.deleted_at is null and not e.payroll_covered
     and e.spent_on >= m_start and e.spent_on < m_end;

  -- مرتب اتصرف: الرقم اللي اتصرف، مش مرتب النهارده. غير كده: المحسوب.
  select coalesce(sum(case when pe.id is not null
             then pe.base_salary + pe.commission + pe.bonus - pe.deductions
             else m.monthly_salary + coalesce(v.commission, 0) end), 0)
    into staff_cost
    from public.memberships m
    left join app.session_commission(p_clinic, p_month) v on v.membership_id = m.id
    left join public.payroll_entries pe
      on pe.membership_id = m.id and pe.period_month = m_start and pe.paid_on is not null and pe.deleted_at is null
   where m.clinic_id = p_clinic and m.commission_kind <> 'percent_profit' and (m.active or pe.id is not null);

  profit := sales + manual - spend - staff_cost;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.payroll_report(p_clinic uuid, p_month date)
 RETURNS TABLE(membership_id uuid, full_name_en text, full_name_ar text, sessions bigint, billed numeric, commission_kind text, commission_value numeric, commission numeric, monthly_salary numeric, advance_outstanding numeric, advance_due numeric, clinic_revenue numeric, clinic_expenses numeric, clinic_profit numeric, clinic_collected numeric, clinic_uncollected numeric, clinic_manual numeric, clinic_deferred numeric, clinic_staff_cost numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m_start date := date_trunc('month', p_month)::date;
  m_end   date := (date_trunc('month', p_month) + interval '1 month')::date;
  mm record;
  taken numeric; owed numeric;
begin
  if not app.has_perm(p_clinic, 'payroll.view') then
    raise exception 'Not allowed to see pay';
  end if;
  select * into mm from app.month_money(p_clinic, p_month);

  select coalesce(sum(x.paid), 0), coalesce(sum(greatest(i.total - x.credit - x.paid, 0)), 0)
    into taken, owed
    from public.invoices i
    cross join lateral (select app.invoice_paid(i.id) as paid, coalesce(app.invoice_credit(i.id), 0) as credit) x
   where i.clinic_id = p_clinic and i.deleted_at is null and i.status not in ('void', 'draft')
     and i.issued_on >= m_start and i.issued_on < m_end;

  return query
  select m.id, m.full_name_en, m.full_name_ar,
         coalesce(v.sessions, 0), coalesce(v.billed, 0),
         m.commission_kind, m.commission_value,
         case m.commission_kind
           when 'percent_profit' then round(greatest(mm.profit, 0) * m.commission_value / 100, 2)
           else coalesce(sc.commission, 0)
         end,
         m.monthly_salary,
         adv.outstanding, least(adv.outstanding, adv.due),
         mm.sales + mm.manual, mm.spend, mm.profit,
         taken, owed,
         mm.manual, mm.deferred, mm.staff_cost
    from public.memberships m
    left join app.session_value(p_clinic, p_month) v on v.membership_id = m.id
    left join app.session_commission(p_clinic, p_month) sc on sc.membership_id = m.id
    left join lateral (
      select
        coalesce(sum(sa.amount), 0)
          - coalesce((select sum(pe.advance_deduction) from public.payroll_entries pe
                       where pe.membership_id = m.id and pe.deleted_at is null), 0) as outstanding,
        coalesce(sum(case sa.repay_kind when 'full_next' then sa.amount
                     else sa.instalment_amount end), 0) as due
      from public.staff_advances sa
      where sa.membership_id = m.id and sa.deleted_at is null
        and sa.given_on < m_end
    ) adv on true
   where m.clinic_id = p_clinic and m.active;
end;
$function$;

-- ═══ ٧) حضور وانصراف ══════════════════════════════════════════════════════
-- الوقت من السيرفر، مش من ساعة الموبايل.
create or replace function public.clock(p_clinic uuid, p_kind text)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := app.my_membership_id(p_clinic); o public.staff_attendance%rowtype;
begin
  if me is null or not app.clinic_active(p_clinic) then raise exception 'not_allowed'; end if;
  select * into o from public.staff_attendance where membership_id = me and out_at is null and deleted_at is null for update;
  if p_kind = 'in' then
    if found then raise exception 'You are already clocked in'; end if;
    insert into public.staff_attendance (clinic_id, membership_id) values (p_clinic, me);
  elsif p_kind = 'out' then
    if not found then raise exception 'You are not clocked in'; end if;
    update public.staff_attendance set out_at = greatest(now(), o.in_at + interval '1 second') where id = o.id;
  else raise exception 'not_allowed'; end if;
end;
$$;
create or replace function public.fix_attendance(p_id uuid, p_in timestamptz, p_out timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare c uuid;
begin
  select clinic_id into c from public.staff_attendance where id = p_id and deleted_at is null;
  if c is null or not app.has_perm(c, 'staff.manage') then raise exception 'not_allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write the reason'; end if;
  update public.staff_attendance set in_at = p_in, out_at = p_out, edited_by = app.my_membership_id(c), edit_reason = left(btrim(p_reason), 300) where id = p_id;
end;
$$;

-- ═══ ٨) دمج ملف مكرر ══════════════════════════════════════════════════════
-- كل السجلات بتتنقل للملف اللي هيفضل، والتاني بيختفي. اللي اتنقل متسجل بالظبط، فالدمج بيترجع.
create or replace function app.move_patient_rows(p_from uuid, p_to uuid, p_only jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare t text; ids uuid[]; moved jsonb := '{}';
begin
  for t in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
            join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = 'patient_id' and not a.attisdropped
           where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'medical_history' order by 1 loop
    if p_only is not null and not p_only ? t then continue; end if;
    -- النوت الموقعة والفواتير مقفولة ضد التعديل؛ هنا بيتغيّر اسم الملف بس، والمحتوى ما بيتلمسش
    execute format('alter table public.%I disable trigger user', t);
    execute format('with x as (update public.%I set patient_id = $1, updated_at = now() where patient_id = $2 and ($3 is null or id = any ($3)) returning id) select array_agg(id) from x', t)
      into ids using p_to, p_from, case when p_only is null then null else array(select jsonb_array_elements_text(p_only -> t)::uuid) end;
    execute format('alter table public.%I enable trigger user', t);
    if ids is not null then moved := moved || jsonb_build_object(t, to_jsonb(ids)); end if;
  end loop;
  return moved;
end;
$$;

create or replace function public.merge_patients(p_keep uuid, p_drop uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare k public.patients%rowtype; d public.patients%rowtype; hk public.medical_history%rowtype; hd public.medical_history%rowtype; moved jsonb; mid uuid; col text; patch jsonb := '{}';
begin
  select * into k from public.patients where id = p_keep and deleted_at is null for update;
  select * into d from public.patients where id = p_drop and deleted_at is null for update;
  if k.id is null or d.id is null or k.id = d.id or k.clinic_id <> d.clinic_id or not app.has_perm(k.clinic_id, 'staff.manage') or not app.has_perm(k.clinic_id, 'patients.edit') then raise exception 'not_allowed'; end if;
  if exists (select 1 from public.patient_milestones a join public.patient_milestones b on b.patient_id = p_keep and a.patient_id = p_drop)
     or exists (select 1 from public.patient_guardians a join public.patient_guardians b on b.patient_id = p_keep and a.patient_id = p_drop) then
    raise exception 'Both files have a child record. Merge them by hand';
  end if;
  select * into hk from public.medical_history where patient_id = p_keep; select * into hd from public.medical_history where patient_id = p_drop;
  update public.patient_links set deleted_at = now() where deleted_at is null and (patient_id = p_drop or related_id = p_drop);
  moved := app.move_patient_rows(p_drop, p_keep, null);
  if hd.patient_id is not null then
    insert into public.medical_history (patient_id, clinic_id) values (p_keep, k.clinic_id) on conflict (patient_id) do nothing;
    -- الحساسية والأدوية من الملفين بيفضلوا: ناقص حاجة هنا خطر
    foreach col in array array['chronic_conditions', 'past_surgeries', 'medications', 'allergies', 'notes', 'precautions'] loop
      if nullif(btrim(to_jsonb(hd) ->> col), '') is not null and to_jsonb(hd) ->> col is distinct from to_jsonb(hk) ->> col then
        patch := patch || jsonb_build_object(col, concat_ws(E'\n', nullif(btrim(to_jsonb(hk) ->> col), ''), to_jsonb(hd) ->> col));
      end if;
    end loop;
    update public.medical_history h set chronic_conditions = x.chronic_conditions, past_surgeries = x.past_surgeries, medications = x.medications, allergies = x.allergies, notes = x.notes, precautions = x.precautions,
      precaution_flags = (select coalesce(array_agg(distinct f), '{}') from unnest(coalesce(hk.precaution_flags, '{}') || coalesce(hd.precaution_flags, '{}')) f)
      from (select (jsonb_populate_record(m, patch)).* from public.medical_history m where m.patient_id = p_keep) x where h.patient_id = p_keep;
  end if;
  update public.patients set
      phone = coalesce(phone, d.phone), email = coalesce(email, d.email), date_of_birth = coalesce(date_of_birth, d.date_of_birth), gender = coalesce(gender, d.gender),
      national_id = coalesce(national_id, d.national_id), address = coalesce(address, d.address), insurer_id = coalesce(insurer_id, d.insurer_id),
      insurance_number = coalesce(insurance_number, d.insurance_number), diagnosis = coalesce(diagnosis, d.diagnosis), primary_therapist_id = coalesce(primary_therapist_id, d.primary_therapist_id) where id = p_keep;
  update public.patients set deleted_at = now(), merged_into = p_keep, primary_therapist_id = coalesce(k.primary_therapist_id, d.primary_therapist_id) where id = p_drop;
  insert into public.patient_merges (clinic_id, kept_id, dropped_id, moved, history_before, merged_by)
  values (k.clinic_id, p_keep, p_drop, moved, jsonb_build_object('patient', to_jsonb(k), 'dropped_therapist', d.primary_therapist_id, 'history', to_jsonb(hk)), app.my_membership_id(k.clinic_id)) returning id into mid;
  return mid;
end;
$$;

create or replace function public.undo_merge(p_merge uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare m public.patient_merges%rowtype; b jsonb;
begin
  select * into m from public.patient_merges where id = p_merge and undone_at is null for update;
  if not found or not app.has_perm(m.clinic_id, 'staff.manage') then raise exception 'not_allowed'; end if;
  update public.patients set deleted_at = null, merged_into = null, primary_therapist_id = (m.history_before ->> 'dropped_therapist')::uuid where id = m.dropped_id;
  perform app.move_patient_rows(m.kept_id, m.dropped_id, m.moved);
  -- البيانات اللي اتكمّلت من الملف التاني بترجع زي ما كانت، لو محدش عدّلها بعد الدمج
  b := m.history_before -> 'patient';
  update public.patients p set phone = b ->> 'phone', email = b ->> 'email', date_of_birth = (b ->> 'date_of_birth')::date, gender = b ->> 'gender', national_id = b ->> 'national_id',
      address = b ->> 'address', insurer_id = (b ->> 'insurer_id')::uuid, insurance_number = b ->> 'insurance_number', diagnosis = b ->> 'diagnosis', primary_therapist_id = (b ->> 'primary_therapist_id')::uuid
    where p.id = m.kept_id and p.updated_at <= m.created_at;
  update public.patient_merges set undone_at = now() where id = m.id;
end;
$$;

-- ═══ ٩) صفحة الحجز العامة ═════════════════════════════════════════════════
-- كل اللي بيطلع لبره: اسم المركز وخدماته والمواعيد الفاضية. ولا اسم مريض ولا اسم معالج.
create or replace function app.public_clinic(p_slug text)
returns public.booking_settings language sql stable security definer set search_path = ''
as $$ select b.* from public.booking_settings b where b.slug = lower(p_slug) and b.enabled and b.deleted_at is null and app.clinic_active(b.clinic_id) $$;

create or replace function public.booking_page(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare b public.booking_settings; c public.clinics%rowtype;
begin
  b := app.public_clinic(p_slug);
  if b.id is null then return null; end if;
  select * into c from public.clinics where id = b.clinic_id;
  return jsonb_build_object('name_ar', c.name_ar, 'name_en', c.name_en, 'phone', c.phone, 'address', c.address, 'logo_path', c.logo_path, 'message', b.message, 'accept_new', b.accept_new,
    'today', (now() at time zone app.clinic_tz(c.id))::date, 'last_day', (now() at time zone app.clinic_tz(c.id))::date + b.days_ahead,
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name_ar', s.name_ar, 'name_en', s.name_en, 'minutes', coalesce(s.default_minutes, c.default_session_minutes)) order by s.name_en)
      from public.services s where s.clinic_id = c.id and s.active and s.deleted_at is null and s.id = any (b.service_ids)), '[]'));
end;
$$;

create or replace function app.free_slots(b public.booking_settings, p_service uuid, p_day date)
returns setof timestamptz language plpgsql stable security definer set search_path = ''
as $$
declare tz text := app.clinic_tz(b.clinic_id); mins int; wd int := extract(dow from p_day); h record; o time := '09:00'; e time := '21:00'; s timestamptz; f timestamptz;
begin
  if p_day < (now() at time zone tz)::date or p_day > (now() at time zone tz)::date + b.days_ahead then return; end if;
  if exists (select 1 from public.clinic_holidays x where x.clinic_id = b.clinic_id and x.on_date = p_day and x.deleted_at is null) then return; end if;
  select coalesce(sv.default_minutes, c.default_session_minutes) into mins from public.services sv join public.clinics c on c.id = sv.clinic_id
   where sv.id = p_service and sv.clinic_id = b.clinic_id and sv.active and sv.deleted_at is null and sv.id = any (b.service_ids);
  if mins is null then return; end if;
  select * into h from public.clinic_hours x where x.clinic_id = b.clinic_id and x.weekday = wd;
  if found then
    if h.closed then return; end if;
    o := coalesce(h.opens_at, o); e := coalesce(h.closes_at, e);
  end if;
  s := (p_day + o) at time zone tz; f := (p_day + e) at time zone tz;
  while s + make_interval(mins => mins) <= f loop
    if s >= now() + make_interval(hours => b.min_notice_hours) and exists (
      select 1 from public.memberships m
        left join public.staff_hours sh on sh.membership_id = m.id and sh.weekday = wd
       where m.clinic_id = b.clinic_id and m.active and 'clinical.edit' = any (m.permissions) and not coalesce(sh.off_day, false)
         and (sh.starts_at is null or (s at time zone tz)::time >= sh.starts_at) and (sh.ends_at is null or ((s + make_interval(mins => mins)) at time zone tz)::time <= sh.ends_at)
         and not exists (select 1 from public.appointments a left join public.appointment_staff ast on ast.appointment_id = a.id and ast.membership_id = m.id and ast.deleted_at is null
              where a.clinic_id = b.clinic_id and a.deleted_at is null and a.status in ('scheduled', 'checked_in') and (a.therapist_id = m.id or ast.id is not null)
                and a.starts_at < s + make_interval(mins => mins) and a.ends_at > s)
         and not exists (select 1 from public.staff_blocks k where k.membership_id = m.id and k.deleted_at is null and k.starts_at < s + make_interval(mins => mins) and k.ends_at > s)
    ) then return next s; end if;
    s := s + make_interval(mins => b.slot_minutes);
  end loop;
end;
$$;

create or replace function public.booking_slots(p_slug text, p_service uuid, p_day date)
returns setof timestamptz language plpgsql stable security definer set search_path = ''
as $$
declare b public.booking_settings;
begin
  b := app.public_clinic(p_slug);
  if b.id is not null then return query select app.free_slots(b, p_service, p_day); end if;
end;
$$;

create or replace function public.request_booking(p_slug text, p_name text, p_phone text, p_service uuid, p_start timestamptz, p_returning boolean default false, p_note text default null, p_source text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare b public.booking_settings; ph text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
begin
  b := app.public_clinic(p_slug);
  if b.id is null then return 'closed'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 120 or ph !~ '^\+?[0-9]{8,15}$' then return 'bad_input'; end if;
  if not b.accept_new and not coalesce(p_returning, false) then return 'returning_only'; end if;
  perform pg_advisory_xact_lock(hashtextextended(b.clinic_id::text, 33));
  if (select count(*) from public.booking_requests r where r.clinic_id = b.clinic_id and r.status = 'new' and r.deleted_at is null and right(r.phone, 9) = right(ph, 9)) >= b.max_open_per_phone then return 'too_many'; end if;
  -- حد عام، عشان محدش يغرّق المركز بطلبات
  if (select count(*) from public.booking_requests r where r.clinic_id = b.clinic_id and r.created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.booking_requests r where r.clinic_id = b.clinic_id and r.status = 'new' and r.deleted_at is null) >= 200 then return 'busy'; end if;
  if not exists (select 1 from app.free_slots(b, p_service, (p_start at time zone app.clinic_tz(b.clinic_id))::date) s where s = p_start) then return 'taken'; end if;
  insert into public.booking_requests (clinic_id, name, phone, service_id, starts_at, note, source, returning_patient)
  values (b.clinic_id, btrim(p_name), ph, p_service, p_start, nullif(left(btrim(p_note), 500), ''), nullif(left(regexp_replace(coalesce(p_source, ''), '[^a-z0-9_-]', '', 'g'), 40), ''), coalesce(p_returning, false));
  return 'ok';
end;
$$;

-- ═══ ١٠) بيانات قبل الزيارة ═══════════════════════════════════════════════
create or replace function app.token_hash(p text) returns text language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
create or replace function public.create_intake_link(p_patient uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare c uuid; tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select clinic_id into c from public.patients where id = p_patient and deleted_at is null;
  if c is null or not (app.has_perm(c, 'patients.edit') or app.has_perm(c, 'clinical.edit')) or not app.can_see_patient_id(p_patient) then raise exception 'not_allowed'; end if;
  -- رابط واحد شغال للمريض: الجديد بيقفل القديم
  update public.intake_links set expires_at = now() where patient_id = p_patient and submitted_at is null and expires_at > now();
  insert into public.intake_links (clinic_id, patient_id, token_hash, created_by) values (c, p_patient, app.token_hash(tok), app.my_membership_id(c));
  return tok;
end;
$$;
create or replace function public.intake_page(p_token text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('clinic_ar', c.name_ar, 'clinic_en', c.name_en, 'logo_path', c.logo_path, 'done', l.submitted_at is not null)
    from public.intake_links l join public.clinics c on c.id = l.clinic_id
   where l.token_hash = app.token_hash(p_token) and l.deleted_at is null and l.expires_at > now() and app.clinic_active(l.clinic_id);
$$;
create or replace function public.submit_intake(p_token text, p_data jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare clean jsonb;
begin
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 12000 then return false; end if;
  select jsonb_object_agg(k, case when jsonb_typeof(v) = 'string' then to_jsonb(left(v #>> '{}', 1000)) else v end) into clean from jsonb_each(p_data) e(k, v)
   where k in ('complaint', 'since', 'pain', 'worse', 'better', 'chronic_conditions', 'past_surgeries', 'medications', 'allergies', 'emergency_name', 'emergency_phone', 'goal') and jsonb_typeof(v) in ('string', 'number');
  update public.intake_links set data = coalesce(clean, '{}'), submitted_at = now()
   where token_hash = app.token_hash(p_token) and deleted_at is null and submitted_at is null and expires_at > now() and app.clinic_active(clinic_id);
  return found;
end;
$$;

-- ═══ ١١) مين ينادي إيه ════════════════════════════════════════════════════
revoke all on function app.money_open(uuid), app.credit_balance(uuid), app.keep_credit_move(), app.guard_write_off(), app.sell_stock(), app.frozen_package(), app.stamp_cancel(),
  app.session_commission(uuid, date), app.move_patient_rows(uuid, uuid, jsonb), app.public_clinic(text), app.free_slots(public.booking_settings, uuid, date), app.token_hash(text)
  from public, anon, authenticated;
revoke all on function public.move_patient_credit(uuid, uuid, text, numeric, text, text, text), public.pay_from_credit(uuid, uuid, numeric), public.write_off_invoice(uuid, text), public.undo_write_off(uuid),
  public.change_package(uuid, text, int, text), public.clock(uuid, text), public.fix_attendance(uuid, timestamptz, timestamptz, text), public.merge_patients(uuid, uuid), public.undo_merge(uuid), public.create_intake_link(uuid),
  public.booking_page(text), public.booking_slots(text, uuid, date), public.request_booking(text, text, text, uuid, timestamptz, boolean, text, text), public.intake_page(text), public.submit_intake(text, jsonb)
  from public, anon;
grant execute on function public.move_patient_credit(uuid, uuid, text, numeric, text, text, text), public.pay_from_credit(uuid, uuid, numeric), public.write_off_invoice(uuid, text), public.undo_write_off(uuid),
  public.change_package(uuid, text, int, text), public.clock(uuid, text), public.fix_attendance(uuid, timestamptz, timestamptz, text), public.merge_patients(uuid, uuid), public.undo_merge(uuid), public.create_intake_link(uuid)
  to authenticated;
-- دي بس اللي حد من غير حساب يقدر يناديها
grant execute on function public.booking_page(text), public.booking_slots(text, uuid, date), public.request_booking(text, text, text, uuid, timestamptz, boolean, text, text), public.intake_page(text), public.submit_intake(text, jsonb) to anon, authenticated;
