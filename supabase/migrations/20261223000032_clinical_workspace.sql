-- مساحة الشغل الطبي الجديدة: التقييم والنوت والخطة.
--
-- إضافة بس. كل عمود جديد ليه قيمة افتراضية، فالنسخة القديمة من التطبيق
-- بتكتب وتقرا زي ما هي، والعيادة الشغالة ما بيتغيرش عندها حاجة.
-- الشاشات اللي بتستخدم الجداول دي مقفولة لحد ما تتفتح بـ ?next=on.

-- التحديث بينزل والناس شغالة: بيحجز كل الجداول اللي هيلمسها مرة واحدة، وبيستنى كل جدول 40 جزء من ألف من الثانية بالكتير.
-- لو جدول مشغول بيسيب الكل فورًا ويجرّب تاني. المحاولة كلها أقل من ثانية (deadlock_timeout)، فمحدش بيترفض
-- حفظه (الحجز واحد ورا التاني كان بيعمل deadlock مع الحفظ العادي).
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds';
begin
  loop
    begin
      set local lock_timeout = '40ms';
      lock table public.treatment_sessions, public.treatment_plans, public.clinics, public.memberships, public.patients, auth.users
        in access exclusive mode;
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- النوت: نوعها، والتمارين اللي اتعملت في الجلسة
-- ---------------------------------------------------------------------------
alter table public.treatment_sessions
  add column if not exists note_type text not null default 'daily',
  -- [{ name, sets, reps, hold_s, load }] — اللي اتعمل فعلاً، مش اللي في الخطة
  add column if not exists exercises jsonb not null default '[]';
alter table public.treatment_sessions
  add constraint treatment_sessions_note_type_known check (note_type in ('daily', 'progress')),
  add constraint treatment_sessions_exercises_is_list check (jsonb_typeof(exercises) = 'array');

-- ---------------------------------------------------------------------------
-- الخطة: عدد الجلسات، وميعاد إعادة التقييم، وهدف كل مقياس
-- ---------------------------------------------------------------------------
alter table public.treatment_plans
  add column if not exists visits_per_week int check (visits_per_week between 1 and 14),
  add column if not exists weeks int check (weeks between 1 and 104),
  add column if not exists review_on date,
  add column if not exists remeasure_every int check (remeasure_every between 1 and 60),
  -- { "<مفتاح المقياس>": رقم الهدف }
  add column if not exists measure_goals jsonb not null default '{}';
alter table public.treatment_plans
  add constraint treatment_plans_measure_goals_is_object check (jsonb_typeof(measure_goals) = 'object');

-- ---------------------------------------------------------------------------
-- ملحق النوت الموقعة: الأصل ما بيتلمسش، والإضافة باسم صاحبها ووقتها
-- ---------------------------------------------------------------------------
create table public.note_addenda (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  note_table text not null check (note_table in ('assessments', 'treatment_sessions')),
  note_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 5000),
  author_id uuid not null references public.memberships(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index note_addenda_note_idx on public.note_addenda (note_id, created_at);
create index note_addenda_patient_idx on public.note_addenda (patient_id);
create index note_addenda_clinic_idx on public.note_addenda (clinic_id, updated_at);

create or replace function app.check_addendum()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  st text; pid uuid; cid uuid;
begin
  if new.note_table = 'assessments' then
    select a.status, a.patient_id, a.clinic_id into st, pid, cid from public.assessments a where a.id = new.note_id and a.deleted_at is null;
  else
    select s.status, s.patient_id, s.clinic_id into st, pid, cid from public.treatment_sessions s where s.id = new.note_id and s.deleted_at is null;
  end if;
  if st is null or pid is distinct from new.patient_id or cid is distinct from new.clinic_id then
    raise exception 'The note was not found';
  end if;
  if st = 'draft' then
    raise exception 'A draft can still be edited; an addendum is for a signed note';
  end if;
  -- الوقت من السيرفر: ملحق بتاريخ قديم يبوّظ السجل الطبي
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function app.check_addendum() from public;
create trigger check_addendum before insert on public.note_addenda
  for each row execute function app.check_addendum();
create trigger audit_row after insert or update or delete on public.note_addenda
  for each row execute function app.audit();
create trigger check_patient_clinic before insert on public.note_addenda
  for each row execute function app.check_patient_clinic();

alter table public.note_addenda enable row level security;
create policy "read with clinical.view" on public.note_addenda for select to authenticated
  using (app.has_perm(clinic_id, 'clinical.view'));
create policy "insert own with clinical.edit" on public.note_addenda for insert to authenticated
  with check (app.has_perm(clinic_id, 'clinical.edit') and author_id = app.my_membership_id(clinic_id));
create policy "only visible patients" on public.note_addenda as restrictive for all to authenticated
  using (app.can_see_patient_id(patient_id))
  with check (app.can_see_patient_id(patient_id));
revoke all on public.note_addenda from anon, authenticated;
grant select, insert on public.note_addenda to authenticated;

-- ---------------------------------------------------------------------------
-- عبارات محفوظة: شخصية لكل أخصائي، أو للمركز كله
-- ---------------------------------------------------------------------------
create table public.text_snippets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid references public.memberships(id) on delete cascade, -- null = للمركز كله
  shortcut text not null check (length(btrim(shortcut)) between 1 and 30),
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index text_snippets_clinic_idx on public.text_snippets (clinic_id, updated_at);

-- ---------------------------------------------------------------------------
-- قوالب المركز: بروتوكول تمارين، أو بروفايل تشخيص (مشاكل وأهداف واختبارات)
-- ---------------------------------------------------------------------------
create table public.care_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  kind text not null check (kind in ('protocol', 'profile')),
  name text not null check (length(btrim(name)) between 1 and 120),
  region text,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  author_id uuid references public.memberships(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index care_templates_clinic_idx on public.care_templates (clinic_id, updated_at);

do $$
declare t text;
begin
  foreach t in array array['text_snippets', 'care_templates'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function app.touch_updated_at()', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function app.audit()', t);
    execute format('create trigger freeze_clinic_id before update on public.%I for each row execute function app.freeze_clinic_id()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;

create policy "read own and shared" on public.text_snippets for select to authenticated
  using (app.has_perm(clinic_id, 'clinical.view')
    and (membership_id is null or membership_id = app.my_membership_id(clinic_id)));
create policy "insert own, or shared by a manager" on public.text_snippets for insert to authenticated
  with check (app.has_perm(clinic_id, 'clinical.edit') and membership_id = app.my_membership_id(clinic_id)
    or membership_id is null and app.has_perm(clinic_id, 'settings.manage'));
create policy "update own, or shared by a manager" on public.text_snippets for update to authenticated
  using (app.has_perm(clinic_id, 'clinical.edit') and membership_id = app.my_membership_id(clinic_id)
    or membership_id is null and app.has_perm(clinic_id, 'settings.manage'))
  with check (app.has_perm(clinic_id, 'clinical.edit') and membership_id = app.my_membership_id(clinic_id)
    or membership_id is null and app.has_perm(clinic_id, 'settings.manage'));

create policy "read with clinical.view" on public.care_templates for select to authenticated
  using (app.has_perm(clinic_id, 'clinical.view'));
create policy "insert own with clinical.edit" on public.care_templates for insert to authenticated
  with check (app.has_perm(clinic_id, 'clinical.edit') and author_id = app.my_membership_id(clinic_id));
create policy "update by author or manager" on public.care_templates for update to authenticated
  using (app.has_perm(clinic_id, 'clinical.edit') and author_id = app.my_membership_id(clinic_id)
    or app.has_perm(clinic_id, 'settings.manage'))
  with check (app.has_perm(clinic_id, 'clinical.edit') and author_id = app.my_membership_id(clinic_id)
    or app.has_perm(clinic_id, 'settings.manage'));

-- ---------------------------------------------------------------------------
-- نوت التقدم مش جلسة زيادة في المرتب
-- ---------------------------------------------------------------------------
-- المرتب بيعدّ النوت الموقعة. نوت التقدم تتحسب بس لو هي نوت الزيارة نفسها:
-- مربوطة بميعاد، ومفيش نوت جلسة عادية موقعة على نفس الميعاد.
-- كل النوت الموجودة نوعها daily، فالأرقام القديمة ما بتتغيرش.
create or replace function app.session_value(p_clinic uuid, p_month date)
returns table (membership_id uuid, sessions bigint, billed numeric)
language sql stable security definer set search_path = ''
as $$
  select s.author_id,
         count(*),
         coalesce(sum(
           case
             when pp.id is not null and pk.sessions_count > 0
               then pk.price / pk.sessions_count
             else coalesce(sv.price, 0)
           end), 0)
    from public.treatment_sessions s
    left join public.appointments a on a.id = s.appointment_id
    left join public.services sv on sv.id = a.service_id
    left join public.package_usages pu
      on pu.appointment_id = a.id and pu.deleted_at is null
    left join public.patient_packages pp
      on pp.id = pu.patient_package_id and pp.deleted_at is null
    left join public.packages pk on pk.id = pp.package_id
   where s.clinic_id = p_clinic
     and s.deleted_at is null
     and s.status in ('signed', 'cosigned')
     and s.session_date >= date_trunc('month', p_month)::date
     and s.session_date <  (date_trunc('month', p_month) + interval '1 month')::date
     and s.author_id is not null
     and (s.note_type = 'daily' or s.appointment_id is not null and not exists (
       select 1 from public.treatment_sessions d
        where d.appointment_id = s.appointment_id and d.id <> s.id and d.deleted_at is null
          and d.status in ('signed', 'cosigned') and d.note_type = 'daily'))
   group by s.author_id;
$$;
