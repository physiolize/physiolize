-- Physiolize core schema: multi-clinic platform with per-user permissions.
-- Every business row carries clinic_id; row level security limits each user to the
-- clinics they belong to and to the permissions their membership grants.

create extension if not exists pgcrypto;

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

-- ---------------------------------------------------------------------------
-- Permission catalogue and role templates
-- ---------------------------------------------------------------------------
create table public.permission_catalog (
  key text primary key,
  area text not null,
  label_en text not null,
  label_ar text not null
);

insert into public.permission_catalog (key, area, label_en, label_ar) values
  ('patients.view',      'patients',  'See patients',                      'عرض المرضى'),
  ('patients.view_all',  'patients',  'See every patient, not only own',   'عرض كل المرضى وليس مرضاه فقط'),
  ('patients.edit',      'patients',  'Register and edit patients',        'تسجيل وتعديل المرضى'),
  ('clinical.view',      'clinical',  'Read clinical records',             'قراءة السجلات الطبية'),
  ('clinical.edit',      'clinical',  'Write assessments and notes',       'كتابة التقييمات والملاحظات'),
  ('sessions.cosign',    'clinical',  'Co-sign other therapists'' notes',  'اعتماد ملاحظات الأخصائيين'),
  ('schedule.view',      'schedule',  'See the schedule',                  'عرض المواعيد'),
  ('schedule.edit',      'schedule',  'Book and change visits',            'حجز وتعديل المواعيد'),
  ('billing.view',       'billing',   'See invoices and payments',         'عرض الفواتير والمدفوعات'),
  ('billing.edit',       'billing',   'Create invoices, take payments',    'إصدار الفواتير وتحصيل المدفوعات'),
  ('billing.discount',   'billing',   'Give discounts',                    'منح الخصومات'),
  ('insurance.manage',   'billing',   'Manage insurers and claims',        'إدارة التأمين والمطالبات'),
  ('reports.view',       'reports',   'See clinical reports',              'عرض التقارير'),
  ('reports.financial',  'reports',   'See financial reports',             'عرض التقارير المالية'),
  ('inventory.view',     'inventory', 'See stock',                         'عرض المخزون'),
  ('inventory.edit',     'inventory', 'Change stock',                      'تعديل المخزون'),
  ('staff.view',         'staff',     'See staff',                         'عرض الموظفين'),
  ('staff.manage',       'staff',     'Add staff and set permissions',     'إضافة الموظفين وتحديد الصلاحيات'),
  ('payroll.view',       'staff',     'See salaries and commissions',      'عرض المرتبات والعمولات'),
  ('expenses.view',      'expenses',  'See expenses',                      'عرض المصروفات'),
  ('expenses.edit',      'expenses',  'Record expenses',                   'تسجيل المصروفات'),
  ('settings.manage',    'settings',  'Change clinic settings',            'تعديل إعدادات العيادة'),
  ('audit.view',         'settings',  'Read the activity log',             'قراءة سجل النشاط');

create table public.role_templates (
  key text primary key,
  label_en text not null,
  label_ar text not null,
  permissions text[] not null,
  needs_cosign boolean not null default false,
  home_route text not null default '/dashboard'
);

insert into public.role_templates (key, label_en, label_ar, permissions, needs_cosign, home_route) values
  ('manager', 'Clinic manager', 'مدير العيادة',
    array(select key from public.permission_catalog), false, '/dashboard'),
  ('operations', 'Operations', 'التشغيل',
    array['patients.view','patients.view_all','patients.edit','schedule.view','schedule.edit','billing.view','reports.view','inventory.view','inventory.edit','staff.view','expenses.view','expenses.edit'], false, '/schedule'),
  ('physiotherapist', 'Physiotherapist', 'أخصائي علاج طبيعي',
    array['patients.view','patients.edit','clinical.view','clinical.edit','schedule.view','reports.view','inventory.view'], false, '/today'),
  ('senior_physiotherapist', 'Senior physiotherapist', 'أخصائي أول',
    array['patients.view','patients.view_all','patients.edit','clinical.view','clinical.edit','sessions.cosign','schedule.view','schedule.edit','reports.view','inventory.view'], false, '/today'),
  ('junior_physiotherapist', 'Junior physiotherapist', 'أخصائي مبتدئ',
    array['patients.view','clinical.view','clinical.edit','schedule.view'], true, '/today'),
  ('reception', 'Reception', 'الاستقبال',
    array['patients.view','patients.view_all','patients.edit','schedule.view','schedule.edit','billing.view','billing.edit'], false, '/schedule'),
  ('accountant', 'Accountant', 'المحاسب',
    array['patients.view','patients.view_all','billing.view','billing.edit','billing.discount','insurance.manage','reports.financial','payroll.view','expenses.view','expenses.edit','inventory.view'], false, '/billing');

-- ---------------------------------------------------------------------------
-- Clinics, branches, memberships
-- ---------------------------------------------------------------------------
create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_ar text,
  country text not null default 'EG',
  currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  default_locale text not null default 'ar' check (default_locale in ('ar','en')),
  timezone text not null default 'Africa/Cairo',
  phone text,
  email text,
  address text,
  tax_registration_number text,
  vat_enabled boolean not null default false,
  vat_rate numeric(5,2) not null default 14 check (vat_rate >= 0 and vat_rate <= 100),
  e_invoicing_enabled boolean not null default false,
  default_session_minutes int not null default 45 check (default_session_minutes between 5 and 480),
  cosign_enabled boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name_en text not null,
  name_ar text,
  city text,
  address text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade, -- null until the person gets a login
  full_name_en text not null,
  full_name_ar text,
  email text,
  phone text,
  role_key text not null references public.role_templates(key),
  permissions text[] not null default '{}',
  is_owner boolean not null default false,
  needs_cosign boolean not null default false,
  branch_ids uuid[] not null default '{}',
  home_route text not null default '/dashboard',
  commission_percent numeric(5,2) not null default 0 check (commission_percent between 0 and 100),
  monthly_salary numeric(12,2) not null default 0 check (monthly_salary >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, user_id)
);
create index on public.memberships (user_id);

-- ---------------------------------------------------------------------------
-- Permission helpers (security definer so policies can read memberships)
-- ---------------------------------------------------------------------------
create or replace function app.is_member(c uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
  );
$$;

create or replace function app.has_perm(c uuid, p text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
      and (m.is_owner or p = any (m.permissions))
  );
$$;

create or replace function app.my_membership_id(c uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select m.id from public.memberships m
  where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
  limit 1;
$$;

grant execute on function app.is_member(uuid), app.has_perm(uuid, text), app.my_membership_id(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Catalogues: insurers, services, packages, modalities, coupons
-- ---------------------------------------------------------------------------
create table public.insurers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name_en text not null,
  name_ar text,
  contact_email text,
  contact_phone text,
  coverage_percent numeric(5,2) not null default 0 check (coverage_percent between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name_en text not null,
  name_ar text,
  price numeric(12,2) not null check (price >= 0),
  default_minutes int check (default_minutes between 5 and 480),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.packages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name_en text not null,
  name_ar text,
  sessions_count int not null check (sessions_count > 0),
  price numeric(12,2) not null check (price >= 0),
  valid_days int check (valid_days > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.modalities (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name_en text not null,
  name_ar text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  code text not null,
  kind text not null check (kind in ('percent','amount')),
  value numeric(12,2) not null check (value > 0),
  valid_from date,
  valid_to date,
  max_uses int check (max_uses > 0),
  used_count int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (clinic_id, code)
);

-- ---------------------------------------------------------------------------
-- Patients and clinical records
-- ---------------------------------------------------------------------------
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id),
  file_number text not null,
  first_name_en text not null,
  last_name_en text not null,
  first_name_ar text,
  last_name_ar text,
  gender text check (gender in ('male','female')),
  date_of_birth date,
  national_id text,
  occupation text,
  phone text,
  email text,
  address text,
  city text,
  referring_doctor text,
  insurer_id uuid references public.insurers(id),
  insurance_number text,
  emergency_contact_name text,
  emergency_contact_phone text,
  condition_group text,
  diagnosis text,
  status text not null default 'active' check (status in ('active','on_hold','discharged')),
  primary_therapist_id uuid references public.memberships(id),
  consent_given_at timestamptz,
  auth_user_id uuid references auth.users(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (clinic_id, file_number)
);
create index on public.patients (clinic_id, status);
create index on public.patients (clinic_id, primary_therapist_id);

create table public.medical_history (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  chronic_conditions text,
  past_surgeries text,
  medications text,
  allergies text,
  notes text,
  updated_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.patient_files (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  kind text not null check (kind in ('xray','mri','lab','report','photo_before','photo_after','consent','other')),
  title text,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.assessment_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references public.clinics(id) on delete cascade, -- null = built-in template
  condition_type text not null,
  name_en text not null,
  name_ar text,
  schema jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  template_id uuid references public.assessment_templates(id),
  condition_type text,
  assessed_on date not null default current_date,
  pain_score int check (pain_score between 0 and 10),
  answers jsonb not null default '{}',
  rom jsonb not null default '[]',
  strength jsonb not null default '[]',
  functional_scores jsonb not null default '[]',
  goals text,
  plan text,
  author_id uuid references public.memberships(id),
  status text not null default 'draft' check (status in ('draft','signed','awaiting_cosign','cosigned')),
  signed_at timestamptz,
  cosigned_by uuid references public.memberships(id),
  cosigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.assessments (patient_id);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id),
  patient_id uuid not null references public.patients(id) on delete cascade,
  therapist_id uuid references public.memberships(id),
  service_id uuid references public.services(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  kind text not null default 'treatment' check (kind in ('assessment','treatment','review','home_visit','video')),
  status text not null default 'scheduled' check (status in ('requested','scheduled','checked_in','completed','cancelled','no_show')),
  notes text,
  reminder_sent_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at > starts_at)
);
create index on public.appointments (clinic_id, starts_at);
create index on public.appointments (therapist_id, starts_at);

create table public.treatment_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  appointment_id uuid references public.appointments(id),
  session_date date not null default current_date,
  note_format text not null default 'soap' check (note_format in ('soap','free')),
  subjective text,
  objective text,
  assessment text,
  plan text,
  free_text text,
  pain_before int check (pain_before between 0 and 10),
  pain_after int check (pain_after between 0 and 10),
  modality_ids uuid[] not null default '{}',
  author_id uuid references public.memberships(id),
  status text not null default 'draft' check (status in ('draft','signed','awaiting_cosign','cosigned')),
  signed_at timestamptz,
  cosigned_by uuid references public.memberships(id),
  cosigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.treatment_sessions (patient_id, session_date);
create index on public.treatment_sessions (clinic_id, status);

create table public.discharges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  discharged_on date not null default current_date,
  reason text,
  outcome_summary text,
  recommendations text,
  author_id uuid references public.memberships(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Billing: patient packages, invoices, payments, installments, insurance claims
-- ---------------------------------------------------------------------------
create table public.patient_packages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  package_id uuid references public.packages(id),
  sessions_total int not null check (sessions_total > 0),
  sessions_used int not null default 0 check (sessions_used >= 0),
  starts_on date not null default current_date,
  expires_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (sessions_used <= sessions_total)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id),
  patient_id uuid not null references public.patients(id),
  number text not null,
  issued_on date not null default current_date,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  items jsonb not null default '[]',
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_kind text check (discount_kind in ('percent','amount')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  coupon_id uuid references public.coupons(id),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  vat_rate numeric(5,2) not null default 0,
  vat_amount numeric(12,2) not null default 0 check (vat_amount >= 0),
  total numeric(12,2) not null default 0 check (total >= 0),
  insurer_id uuid references public.insurers(id),
  insurer_share numeric(12,2) not null default 0 check (insurer_share >= 0),
  patient_share numeric(12,2) not null default 0 check (patient_share >= 0),
  status text not null default 'issued' check (status in ('draft','issued','partially_paid','paid','void')),
  e_invoice_uuid text,
  e_invoice_status text,
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (clinic_id, number)
);
create index on public.invoices (clinic_id, issued_on);
create index on public.invoices (patient_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id),
  patient_id uuid not null references public.patients(id),
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash','card','instapay','vodafone_cash','insurance','installment','bank_transfer')),
  reference text,
  paid_at timestamptz not null default now(),
  received_by uuid references public.memberships(id),
  receipt_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.payments (clinic_id, paid_at);

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  due_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  payment_id uuid references public.payments(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.insurance_claims (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  insurer_id uuid not null references public.insurers(id),
  invoice_id uuid references public.invoices(id),
  patient_id uuid not null references public.patients(id),
  claim_number text,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending','submitted','approved','partially_approved','rejected','paid')),
  submitted_on date,
  settled_amount numeric(12,2),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Inventory, expenses, staff payroll
-- ---------------------------------------------------------------------------
create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id),
  name_en text not null,
  name_ar text,
  category text,
  unit text,
  quantity numeric(12,2) not null default 0,
  reorder_level numeric(12,2) not null default 0,
  unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
  supplier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  change numeric(12,2) not null check (change <> 0),
  reason text not null check (reason in ('received','used','adjusted','expired')),
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name_en text not null,
  name_ar text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id),
  category_id uuid references public.expense_categories(id),
  spent_on date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  description text,
  paid_to text,
  receipt_path text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.payroll_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid not null references public.memberships(id),
  period_month date not null, -- first day of the month
  base_salary numeric(12,2) not null default 0,
  commission numeric(12,2) not null default 0,
  bonus numeric(12,2) not null default 0,
  deductions numeric(12,2) not null default 0,
  paid_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (membership_id, period_month)
);

-- ---------------------------------------------------------------------------
-- Activity log
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null,
  table_name text not null,
  row_id uuid,
  action text not null,
  actor uuid default auth.uid(),
  changed jsonb,
  at timestamptz not null default now()
);
create index on public.audit_log (clinic_id, at desc);

-- ---------------------------------------------------------------------------
-- Per-clinic counters for file, invoice and receipt numbers
-- ---------------------------------------------------------------------------
create table public.clinic_counters (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  kind text not null,
  value bigint not null default 0,
  primary key (clinic_id, kind)
);
