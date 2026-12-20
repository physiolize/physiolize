-- موديول عيادات الأطفال — الجزء الأول: ملف الطفل والجزء الإكلينيكي.
-- كل حاجة هنا إضافة (أعمدة وجداول جديدة). مفيش جدول قديم بيتغيّر شكله،
-- ومفيش بيانات بتتعدّل. العيادة العادية (زي مركز رعاية) مش هتشوف أي
-- حاجة من ده إلا لو اتظبطت «عيادة أطفال» من الإعدادات.

-- ═══ ١) نوع العيادة وإعدادات الأطفال ══════════════════════════════════════
alter table public.clinics
  add column if not exists clinic_type text not null default 'general'
    check (clinic_type in ('general', 'pediatric')),
  add column if not exists peds_settings jsonb not null default '{}'::jsonb;

-- ═══ ٢) بيانات الطفل على جدول المرضى ══════════════════════════════════════
-- الطفل مريض عادي + خانات زيادة. ماعملناش جدول تاني عشان الفواتير والمواعيد
-- والنوتس كلها شغالة على patients.
alter table public.patients
  add column if not exists gestational_age_weeks smallint check (gestational_age_weeks between 20 and 44),
  add column if not exists birth_weight_g integer check (birth_weight_g between 300 and 7000),
  add column if not exists school text,
  add column if not exists school_grade text,
  add column if not exists icd10_codes text[] not null default '{}',
  add column if not exists secondary_diagnoses text,
  add column if not exists seizures boolean,
  add column if not exists last_seizure_on date,
  add column if not exists assistive_devices text[] not null default '{}';

-- ═══ دوال مساعدة: نفس التريجرز والصلاحيات لكل جدول جديد ════════════════════
create or replace function app.peds_standard(p_table text, p_read text, p_write text, p_patient boolean)
returns void language plpgsql set search_path = '' as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('drop policy if exists "read" on public.%I', p_table);
  execute format('drop policy if exists "insert" on public.%I', p_table);
  execute format('drop policy if exists "update" on public.%I', p_table);
  execute format('drop policy if exists "only visible patients" on public.%I', p_table);
  execute format('create policy "read" on public.%I for select using (app.has_perm(clinic_id, %L))', p_table, p_read);
  execute format('create policy "insert" on public.%I for insert with check (app.has_perm(clinic_id, %L))', p_table, p_write);
  execute format('create policy "update" on public.%I for update using (app.has_perm(clinic_id, %L)) with check (app.has_perm(clinic_id, %L))', p_table, p_write, p_write);
  if p_patient then
    execute format('create policy "only visible patients" on public.%I as restrictive for all using (app.can_see_patient_id(patient_id))', p_table);
    execute format('drop trigger if exists check_patient_clinic on public.%I', p_table);
    execute format('create trigger check_patient_clinic before insert or update of patient_id, clinic_id on public.%I for each row execute function app.check_patient_clinic()', p_table);
  end if;
  execute format('drop trigger if exists touch_updated_at on public.%I', p_table);
  execute format('drop trigger if exists freeze_clinic_id on public.%I', p_table);
  execute format('drop trigger if exists audit_row on public.%I', p_table);
  execute format('create trigger touch_updated_at before update on public.%I for each row execute function app.touch_updated_at()', p_table);
  execute format('create trigger freeze_clinic_id before update on public.%I for each row execute function app.freeze_clinic_id()', p_table);
  execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function app.audit()', p_table);
  execute format('grant select, insert, update on public.%I to authenticated', p_table);
end $$;
revoke all on function app.peds_standard(text, text, text, boolean) from public;

-- ═══ ٣) أولياء الأمور ═════════════════════════════════════════════════════
create table if not exists public.guardians (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text,
  whatsapp boolean not null default true,
  national_id text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists guardians_clinic on public.guardians (clinic_id);
select app.peds_standard('guardians', 'patients.view', 'patients.edit', false);

create table if not exists public.patient_guardians (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  guardian_id uuid not null references public.guardians(id) on delete cascade,
  relation text not null default 'mother'
    check (relation in ('mother','father','grandmother','grandfather','sibling','companion','other')),
  is_primary_contact boolean not null default false,
  is_financially_responsible boolean not null default false,
  can_pickup boolean not null default true,
  receives_reports boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists patient_guardians_pair on public.patient_guardians (patient_id, guardian_id) where deleted_at is null;
create index if not exists patient_guardians_clinic on public.patient_guardians (clinic_id);
select app.peds_standard('patient_guardians', 'patients.view', 'patients.edit', true);

-- ولي الأمر لازم يكون من نفس العيادة
create or replace function app.check_guardian_clinic() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.guardians g where g.id = new.guardian_id and g.clinic_id = new.clinic_id) then
    raise exception 'Guardian belongs to another clinic';
  end if;
  return new;
end $$;
drop trigger if exists check_guardian_clinic on public.patient_guardians;
create trigger check_guardian_clinic before insert or update of guardian_id, clinic_id on public.patient_guardians
  for each row execute function app.check_guardian_clinic();

-- ═══ ٤) الموافقات ═════════════════════════════════════════════════════════
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  guardian_id uuid references public.guardians(id) on delete set null,
  kind text not null check (kind in ('treatment','health_data','video','whatsapp','photo_in_reports')),
  granted boolean not null default true,
  granted_at timestamptz not null default now(),
  method text not null default 'paper_scan' check (method in ('paper_scan','tablet_signature','verbal_recorded')),
  file_path text,
  revoked_at timestamptz,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists consents_patient on public.consents (patient_id, kind);
create index if not exists consents_clinic on public.consents (clinic_id);
select app.peds_standard('consents', 'patients.view', 'patients.edit', true);

-- ═══ ٥) مكتبة أدوات التقييم ═══════════════════════════════════════════════
-- الأدوات المشتركة clinic_id = null. العيادة تقدر تضيف أداة خاصة بيها.
-- الأدوات اللي عليها حقوق (GMFM, PDMS, Bayley, AIMS) بنخزّن درجاتها بس،
-- ومفيش أي بند من بنود الاختبار متخزّن هنا.
create table if not exists public.assessment_tools (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references public.clinics(id) on delete cascade,
  code text not null,
  name_en text not null,
  name_ar text,
  discipline text not null default 'pt',
  min_age_months integer,
  max_age_months integer,
  score_schema jsonb not null default '{"fields":[]}'::jsonb,
  is_licensed boolean not null default false,
  official_url text,
  active boolean not null default true,
  sort integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists assessment_tools_global_code on public.assessment_tools (code) where clinic_id is null;
alter table public.assessment_tools enable row level security;
drop policy if exists "read" on public.assessment_tools;
drop policy if exists "insert" on public.assessment_tools;
drop policy if exists "update" on public.assessment_tools;
create policy "read" on public.assessment_tools for select
  using (clinic_id is null or app.has_perm(clinic_id, 'clinical.view'));
create policy "insert" on public.assessment_tools for insert
  with check (clinic_id is not null and app.has_perm(clinic_id, 'clinical.edit'));
create policy "update" on public.assessment_tools for update
  using (clinic_id is not null and app.has_perm(clinic_id, 'clinical.edit'))
  with check (clinic_id is not null and app.has_perm(clinic_id, 'clinical.edit'));
drop trigger if exists touch_updated_at on public.assessment_tools;
create trigger touch_updated_at before update on public.assessment_tools for each row execute function app.touch_updated_at();
grant select, insert, update on public.assessment_tools to authenticated;

-- ═══ ٦) التقييم النمائي ونتايجه ═══════════════════════════════════════════
create table if not exists public.dev_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  kind text not null default 'initial' check (kind in ('initial','reassessment','discharge')),
  assessed_on date not null default current_date,
  assessor_id uuid references public.memberships(id) on delete set null,
  chrono_age_days integer,
  corrected_age_days integer,
  summary text,
  strengths text,
  icf jsonb not null default '{}'::jsonb,
  recommendations text,
  next_review_on date,
  status text not null default 'draft' check (status in ('draft','final')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists dev_assessments_patient on public.dev_assessments (patient_id, assessed_on);
create index if not exists dev_assessments_clinic on public.dev_assessments (clinic_id);
select app.peds_standard('dev_assessments', 'clinical.view', 'clinical.edit', true);

create table if not exists public.dev_assessment_results (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  assessment_id uuid not null references public.dev_assessments(id) on delete cascade,
  tool_id uuid not null references public.assessment_tools(id),
  scores jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists dev_results_assessment on public.dev_assessment_results (assessment_id);
create index if not exists dev_results_clinic on public.dev_assessment_results (clinic_id);
select app.peds_standard('dev_assessment_results', 'clinical.view', 'clinical.edit', true);

-- ═══ ٧) التصنيفات الوظيفية (GMFCS / MACS / Mini-MACS / CFCS / EDACS) ══════
create table if not exists public.classification_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  system text not null check (system in ('GMFCS','MACS','MINI_MACS','CFCS','EDACS')),
  level smallint not null check (level between 1 and 5),
  rated_on date not null default current_date,
  rater_id uuid references public.memberships(id) on delete set null,
  source text not null default 'observation' check (source in ('observation','parent_report')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists classification_patient on public.classification_records (patient_id, system, rated_on);
create index if not exists classification_clinic on public.classification_records (clinic_id);
select app.peds_standard('classification_records', 'clinical.view', 'clinical.edit', true);

-- ═══ ٨) المراحل النمائية ══════════════════════════════════════════════════
create table if not exists public.milestone_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references public.clinics(id) on delete cascade,
  code text not null,
  age_months integer not null,
  domain text not null check (domain in ('gross_motor','fine_motor','language','social','cognitive')),
  text_en text not null,
  text_ar text not null,
  source text not null default 'CDC 2022',
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists milestone_items_global_code on public.milestone_items (code) where clinic_id is null;
alter table public.milestone_items enable row level security;
drop policy if exists "read" on public.milestone_items;
create policy "read" on public.milestone_items for select
  using (clinic_id is null or app.has_perm(clinic_id, 'clinical.view'));
grant select on public.milestone_items to authenticated;

create table if not exists public.patient_milestones (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  item_id uuid not null references public.milestone_items(id),
  status text not null check (status in ('yes','not_yet','unsure')),
  first_achieved_on date,
  updated_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists patient_milestones_pair on public.patient_milestones (patient_id, item_id);
create index if not exists patient_milestones_clinic on public.patient_milestones (clinic_id);
select app.peds_standard('patient_milestones', 'clinical.view', 'clinical.edit', true);

-- ═══ ٩) الأهداف بنظام GAS ومراجعتها ══════════════════════════════════════
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  discipline text not null default 'pt',
  icf_domain text check (icf_domain in ('body_function','activity','participation')),
  text text not null check (length(trim(text)) > 0),
  parent_text text,
  level_m2 text, level_m1 text, level_0 text, level_p1 text, level_p2 text,
  importance smallint check (importance between 0 and 3),
  difficulty smallint check (difficulty between 0 and 3),
  start_on date not null default current_date,
  target_on date,
  status text not null default 'active' check (status in ('active','achieved','discontinued')),
  care_plan_line_id uuid,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists goals_patient on public.goals (patient_id, status);
create index if not exists goals_clinic on public.goals (clinic_id);
select app.peds_standard('goals', 'clinical.view', 'clinical.edit', true);

create table if not exists public.goal_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  reviewed_on date not null default current_date,
  level smallint not null check (level between -2 and 2),
  reviewer_id uuid references public.memberships(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists goal_reviews_goal on public.goal_reviews (goal_id, reviewed_on);
create index if not exists goal_reviews_clinic on public.goal_reviews (clinic_id);
select app.peds_standard('goal_reviews', 'clinical.view', 'clinical.edit', true);

-- ═══ ١٠) خطة العلاج متعددة التخصصات ══════════════════════════════════════
create table if not exists public.care_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  lead_therapist_id uuid references public.memberships(id) on delete set null,
  start_on date not null default current_date,
  end_on date,
  status text not null default 'active' check (status in ('active','closed')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists care_plans_patient on public.care_plans (patient_id);
create index if not exists care_plans_clinic on public.care_plans (clinic_id);
select app.peds_standard('care_plans', 'clinical.view', 'clinical.edit', true);

create table if not exists public.care_plan_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  care_plan_id uuid not null references public.care_plans(id) on delete cascade,
  discipline text not null default 'pt' check (discipline in ('pt','ot','speech','behavior','sensory','aquatic','other')),
  service_id uuid references public.services(id) on delete set null,
  sessions_per_week smallint not null default 2 check (sessions_per_week between 1 and 14),
  minutes smallint not null default 45 check (minutes between 10 and 480),
  therapist_id uuid references public.memberships(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists care_plan_lines_plan on public.care_plan_lines (care_plan_id);
create index if not exists care_plan_lines_clinic on public.care_plan_lines (clinic_id);
select app.peds_standard('care_plan_lines', 'clinical.view', 'clinical.edit', true);

-- ═══ ١١) أكتر من دكتور في الجلسة، ودكتور لكذا مريض في نفس الوقت ══════════
-- لكل أنواع العيادات (مش الأطفال بس).
--
-- • جلسة جماعية: معاد لكل مريض، والمواعيد مربوطة ببعض بـ group_session_id.
--   كده النوت والباكدج والفاتورة لكل مريض شغالين زي ما هم.
-- • أكتر من دكتور: الدكتور الأساسي في appointments.therapist_id، والباقي
--   هنا في appointment_staff، ولكل واحد دوره ونسبته من العمولة.
alter table public.appointments
  add column if not exists group_session_id uuid;
create index if not exists appointments_group_session on public.appointments (group_session_id) where group_session_id is not null;

create table if not exists public.appointment_staff (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  role text not null default 'co' check (role in ('co','assistant','supervisor')),
  share_percent numeric(5,2) check (share_percent between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists appointment_staff_pair on public.appointment_staff (appointment_id, membership_id) where deleted_at is null;
create index if not exists appointment_staff_clinic on public.appointment_staff (clinic_id);
create index if not exists appointment_staff_member on public.appointment_staff (membership_id);
select app.peds_standard('appointment_staff', 'schedule.view', 'schedule.edit', false);

-- الدكتور والمعاد لازم يكونوا من نفس العيادة
create or replace function app.check_appointment_staff_clinic() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.appointments a where a.id = new.appointment_id and a.clinic_id = new.clinic_id)
     or not exists (select 1 from public.memberships m where m.id = new.membership_id and m.clinic_id = new.clinic_id) then
    raise exception 'Appointment or staff belongs to another clinic';
  end if;
  return new;
end $$;
drop trigger if exists check_appointment_staff_clinic on public.appointment_staff;
create trigger check_appointment_staff_clinic before insert or update of appointment_id, membership_id, clinic_id on public.appointment_staff
  for each row execute function app.check_appointment_staff_clinic();
