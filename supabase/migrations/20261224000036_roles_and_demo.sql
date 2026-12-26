-- الأدوار: كل موظف بدوره، ومدير من غير المرتبات والأرباح إلا لو صاحب المركز فتحهاله، وموظف بشغلتين.

-- زي تحديث 33: بيحجز كل الجداول اللي هيلمسها مرة واحدة، ولو حد بيحفظ في اللحظة دي بيستناه ويجرّب تاني، فمحدش بيترفض حفظه.
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds';
begin
  loop
    begin
      set local lock_timeout = '40ms';
      lock table public.audit_log, public.cash_closings, public.expenses, public.memberships, public.packages, public.payroll_entries, public.role_templates, public.services
        in access exclusive mode;
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

-- ---------------------------------------------------------------- 1) أسماء الأدوار والصلاحيات بكلام بسيط واحد
alter table public.role_templates add column hidden boolean not null default false;
comment on column public.role_templates.hidden is 'Kept for people who already have it, never offered for a new one.';
update public.role_templates set hidden = true where key = 'operations';
-- الحسابات الموجودة بتفضل بصلاحياتها. ده للمدير اللي هيتضاف بعد كده.
update public.role_templates set permissions = array(select p from unnest(permissions) p where p not in ('payroll.view', 'reports.financial')) where key = 'manager';
update public.role_templates r set label_en = v.en, label_ar = v.ar
  from (values ('manager', 'Manager', 'مدير'), ('physiotherapist', 'Therapist', 'أخصائي'), ('senior_physiotherapist', 'Senior therapist', 'أخصائي أول'),
               ('junior_physiotherapist', 'Junior therapist', 'أخصائي مبتدئ'), ('reception', 'Reception', 'ريسبشن'), ('accountant', 'Accountant', 'محاسب'), ('operations', 'Operations', 'تشغيل')) v(key, en, ar)
 where r.key = v.key;
update public.permission_catalog p set label_en = v.en, label_ar = v.ar
  from (values
    ('patients.view', 'See patients', 'يشوف المرضى'),
    ('patients.view_all', 'See every patient, not only own', 'يشوف كل المرضى مش مرضاه بس'),
    ('patients.edit', 'Register and edit patients', 'يسجّل مريض ويعدّل بياناته'),
    ('clinical.view', 'Read the clinical file and diagnosis', 'يقرا الملف الطبي والتشخيص'),
    ('clinical.edit', 'Write assessments and notes', 'يكتب تقييم ونوت'),
    ('sessions.cosign', 'Approve other therapists'' notes', 'يعتمد نوتات زمايله'),
    ('schedule.view', 'See visits', 'يشوف المواعيد'),
    ('schedule.edit', 'Book and change visits', 'يحجز ويغيّر المواعيد'),
    ('billing.view', 'See invoices and payments', 'يشوف الفواتير والمدفوعات'),
    ('billing.edit', 'Create invoices, take payments', 'يعمل فاتورة ويحصّل'),
    ('billing.discount', 'Give discounts without asking', 'يعمل خصم من غير ما يستأذن'),
    ('insurance.manage', 'Insurers and claims', 'شركات التأمين والمطالبات'),
    ('reports.view', 'See visit and patient reports', 'يشوف تقارير الجلسات والمرضى'),
    ('reports.financial', 'See financial reports and profit', 'يشوف التقارير المالية والأرباح'),
    ('inventory.view', 'See stock', 'يشوف المخزن'),
    ('inventory.edit', 'Change stock', 'يعدّل المخزن'),
    ('staff.view', 'See staff', 'يشوف الموظفين'),
    ('staff.manage', 'Add staff, approve discounts and cancellations', 'يضيف موظفين ويوافق على الخصم والإلغاء'),
    ('payroll.view', 'See salaries and commissions', 'يشوف المرتبات والعمولات'),
    ('expenses.view', 'See expenses', 'يشوف المصروفات'),
    ('expenses.edit', 'Record expenses', 'يسجّل مصروفات'),
    ('settings.manage', 'Change the centre settings', 'يغيّر إعدادات المركز'),
    ('audit.view', 'Read the activity log', 'يشوف سجل النشاط')
  ) v(key, en, ar) where p.key = v.key;

-- ---------------------------------------------------------------- 2) موظف بشغلتين
alter table public.memberships add column extra_roles text[] not null default '{}';
-- أعمدة الموظفين بتتفتح بالاسم (المرتب مقفول)، فالعمود الجديد محتاج إذن
grant select (extra_roles) on public.memberships to authenticated;

CREATE OR REPLACE FUNCTION app.has_perm_unpaid(c uuid, p text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select not app.must_set_password() and exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
      and (m.is_owner or p = any (m.permissions))
      -- صاحب الصلاحيات الكاملة لازم جلسة مؤكَّدة لما العيادة تطلبها
      and (not (m.is_owner or m.role_key = 'manager' or 'manager' = any (m.extra_roles)) or app.mfa_ok(c))
  );
$$;

CREATE OR REPLACE FUNCTION app.guard_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
      or new.extra_roles is distinct from old.extra_roles
      or new.needs_cosign is distinct from old.needs_cosign
      or new.commission_percent is distinct from old.commission_percent
      or new.commission_kind is distinct from old.commission_kind
      or new.commission_value is distinct from old.commission_value
      or new.monthly_salary is distinct from old.monthly_salary
      or new.active is distinct from old.active) then
      raise exception 'You cannot change your own access or pay';
    end if;
  end if;

  -- اللي مش بيشوف المرتبات ما يقدرش يغيّرها، ولو بعتها فاضية المرتب المكتوب بيفضل زي ما هو
  if not caller_is_owner and not app.has_perm(new.clinic_id, 'payroll.view') then
    if tg_op = 'INSERT' then
      new.monthly_salary := 0; new.commission_percent := 0; new.commission_kind := 'none'; new.commission_value := 0;
    else
      new.monthly_salary := old.monthly_salary; new.commission_percent := old.commission_percent;
      new.commission_kind := old.commission_kind; new.commission_value := old.commission_value;
    end if;
  end if;

  -- Only known permission keys.
  if exists (select 1 from unnest(new.permissions) p where p not in (select key from public.permission_catalog)) then
    raise exception 'Unknown permission';
  end if;
  if exists (select 1 from unnest(new.extra_roles) r where r not in (select key from public.role_templates)) then
    raise exception 'Unknown role';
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

-- المرتبات لصاحبها بس: صاحب المركز، ومن فتحهاله صاحب المركز
create or replace function public.staff_pay(p_clinic uuid)
returns table (membership_id uuid, monthly_salary numeric, commission_percent numeric, commission_kind text, commission_value numeric)
language sql stable security definer set search_path = '' as $$
  select m.id, m.monthly_salary, m.commission_percent, m.commission_kind, m.commission_value
  from public.memberships m
  where m.clinic_id = p_clinic and app.has_perm(p_clinic, 'payroll.view');
$$;

-- كشف المرتبات: الكتابة فيه لمن بيشوفه بس، وصرف المرتبات في المصروفات ما بيبانش لغيره
drop policy "payroll writers insert" on public.payroll_entries;
create policy "payroll writers insert" on public.payroll_entries for insert to authenticated
  with check (app.has_perm(clinic_id, 'payroll.view') and (app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'expenses.edit')));
drop policy "payroll writers update" on public.payroll_entries;
create policy "payroll writers update" on public.payroll_entries for update to authenticated
  using (app.has_perm(clinic_id, 'payroll.view') and (app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'expenses.edit')))
  with check (app.has_perm(clinic_id, 'payroll.view') and (app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'expenses.edit')));

create function app.is_salary_expense(p_category uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.expense_categories k where k.id = p_category and (k.name_en ~* '^salar' or k.name_ar like '%مرتبات%'));
$$;
revoke all on function app.is_salary_expense(uuid) from public, anon;
grant execute on function app.is_salary_expense(uuid) to authenticated;
create policy "salaries need payroll.view" on public.expenses as restrictive for select to authenticated
  using (app.has_perm(clinic_id, 'payroll.view') or not app.is_salary_expense(category_id));

-- سجل النشاط ماشي على نفس الحدود: المرتبات لمن بيشوفها، والكلام الطبي لمن بيقراه
create policy "log keeps the same limits" on public.audit_log as restrictive for select to authenticated
  using ((clinic_id = any ((select app.clinics_where('payroll.view'))::uuid[])
          or not (table_name in ('payroll_entries', 'staff_advances', 'service_rates')
                  or (table_name = 'memberships' and coalesce(changed ?| array['monthly_salary', 'commission_percent', 'commission_kind', 'commission_value'], false))))
         and (clinic_id = any ((select app.clinics_where('clinical.view'))::uuid[])
              or not (table_name in ('treatment_sessions', 'assessments', 'discharges', 'medical_history', 'measurements', 'treatment_plans', 'note_addenda', 'goals', 'goal_reviews', 'care_plans',
                                     'care_plan_lines', 'dev_assessments', 'dev_assessment_results', 'classification_records', 'patient_milestones', 'patient_cases', 'patient_contacts')
                      or (table_name = 'patients' and coalesce(changed ?| (select s.clinical from app.patient_secret_columns() s), false)))));
create trigger audit_row after insert or delete or update on public.cash_closings for each row execute function app.audit();
create trigger audit_row after insert or delete or update on public.services for each row execute function app.audit();
create trigger audit_row after insert or delete or update on public.packages for each row execute function app.audit();

-- ---------------------------------------------------------------- 3) المركز التجريبي: بيانات عربية مظبوطة، ويوم شغل حقيقي
create or replace function public.create_demo_clinic() returns uuid
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare
  uid uuid := (select auth.uid());
  c uuid; owner_m uuid; desk uuid;
  therapists uuid[] := '{}';
  ins uuid[] := '{}';
  svc_treat uuid; svc_manual uuid; svc_home uuid;
  pkg10 uuid;
  mods uuid[];
  p uuid; pids uuid[] := '{}'; mine uuid[]; ap uuid; inv uuid; pt public.patient_records;
  i int; j int; k int; ci int; n int; d date; t timestamptz; te timestamptz; st text; price numeric; th uuid; mins int;
  tod date := (now() at time zone 'Africa/Cairo')::date;
  drawer record; counted numeric;
  first_en text[] := array['Ahmed','Mohamed','Mahmoud','Omar','Youssef','Karim','Hassan','Ali','Mostafa','Tarek','Khaled','Amr','Sherif','Hany','Ibrahim','Mina','Peter','Adel','Sameh','Wael','Hossam','Ziad','Nour','Sara','Mona','Fatma','Aya','Nada','Yasmin','Heba','Dina','Rana','Salma','Mariam','Laila','Reem','Shaimaa','Eman','Doaa','Marwa','Habiba','Farida','Malak','Jana','Rania','Nermeen','Ghada','Samar','Hala','Christine'];
  first_ar text[] := array['أحمد','محمد','محمود','عمر','يوسف','كريم','حسن','علي','مصطفى','طارق','خالد','عمرو','شريف','هاني','إبراهيم','مينا','بيتر','عادل','سامح','وائل','حسام','زياد','نور','سارة','منى','فاطمة','آية','ندى','ياسمين','هبة','دينا','رنا','سلمى','مريم','ليلى','ريم','شيماء','إيمان','دعاء','مروة','حبيبة','فريدة','ملك','جنى','رانيا','نرمين','غادة','سمر','هالة','كريستين'];
  last_en text[] := array['El-Sayed','Abdelrahman','Farouk','Mansour','Hamdy','Saleh','Fawzy','Ragab','Shawky','Naguib','Soliman','Gaber','Hegazy','Zaki','Badawy','Fahmy','Lotfy','Kamel','Morsi','Ashour'];
  last_ar text[] := array['السيد','عبد الرحمن','فاروق','منصور','حمدي','صالح','فوزي','رجب','شوقي','نجيب','سليمان','جابر','حجازي','زكي','بدوي','فهمي','لطفي','كامل','مرسي','عاشور'];
  districts text[] := array['مدينة نصر','مصر الجديدة','المعادي','الدقي','المهندسين','الزمالك','التجمع الخامس','الشيخ زايد','6 أكتوبر','شبرا','جاردن سيتي','المقطم'];
  conds text[][] := array[
    ['ألم أسفل الضهر','musculoskeletal','Spine'],
    ['انزلاق غضروفي قطني (L4-L5)','musculoskeletal','Spine'],
    ['ألم الرقبة مع صداع','musculoskeletal','Spine'],
    ['تيبّس الكتف','musculoskeletal','Shoulder'],
    ['التهاب أوتار الكتف','musculoskeletal','Shoulder'],
    ['خشونة الركبة','musculoskeletal','Knee'],
    ['تأهيل بعد عملية الرباط الصليبي','post_surgical','Knee'],
    ['تأهيل بعد تغيير مفصل الركبة','post_surgical','Knee'],
    ['جزع الكاحل (درجة تانية)','sports','Foot and ankle'],
    ['التهاب اللفافة الأخمصية','musculoskeletal','Foot and ankle'],
    ['مرفق التنس','sports','Elbow and hand'],
    ['متلازمة النفق الرسغي','musculoskeletal','Elbow and hand'],
    ['تأهيل بعد جلطة','neurological','Neurological'],
    ['مرض باركنسون','neurological','Neurological'],
    ['شلل دماغي','pediatric','Paediatric'],
    ['ألم الحوض بعد الولادة','womens_health','Women''s health'],
    ['شد العضلة الخلفية','sports','Sports'],
    ['تأهيل بعد تغيير مفصل الفخذ','post_surgical','Hip']];
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not app.is_demo_user() then raise exception 'The sample clinic opens from the demo link'; end if;
  if exists (select 1 from public.clinics cl join public.memberships mm on mm.clinic_id = cl.id
             where cl.is_demo and mm.user_id = uid and mm.is_owner) then
    raise exception 'You already have the sample clinic';
  end if;

  perform setseed(0.42);
  c := public.create_clinic('Care Clinic', 'كير كلينك', 'EGP', 'EG',
         coalesce((select split_part(email, '@', 1) from auth.users where id = uid), 'Owner'), null);
  update public.clinics set is_demo = true, phone = '+20 2 2401 5566', email = 'hello@careclinic.example',
         address = '14 شارع عباس العقاد، مدينة نصر، القاهرة', vat_enabled = false
   where id = c;
  owner_m := app.my_membership_id(c);
  update public.clinics set cosign_enabled = false where id = c; -- history is already reviewed
  update public.memberships set full_name_ar = coalesce(full_name_ar, 'صاحب المركز') where id = owner_m;

  -- Staff without logins yet (the owner can invite them later)
  insert into public.memberships (clinic_id, full_name_en, full_name_ar, email, phone, role_key, permissions, needs_cosign, home_route,
                                  commission_percent, commission_kind, commission_value, monthly_salary)
  select c, v.en, v.ar, v.email, v.phone, v.role, rt.permissions, rt.needs_cosign, rt.home_route,
         v.comm, case when v.comm > 0 then 'percent_session' else 'none' end, v.comm, v.sal
  from (values
    ('Dr. Nadia Hamdy',     'د. نادية حمدي',   'nadia@careclinic.example',  '+20 100 111 2201', 'senior_physiotherapist', 25, 9000),
    ('Dr. Hazem Ramzy',     'د. حازم رمزي',    'hazem@careclinic.example',  '+20 100 111 2202', 'senior_physiotherapist', 25, 9000),
    ('Dr. Salma Naguib',    'د. سلمى نجيب',    'salma@careclinic.example',  '+20 100 111 2203', 'physiotherapist',        20, 7500),
    ('Dr. Mina Adel',       'د. مينا عادل',    'mina@careclinic.example',   '+20 100 111 2204', 'physiotherapist',        20, 7500),
    ('Youssef Tarek',       'يوسف طارق',       'youssef@careclinic.example','+20 100 111 2205', 'junior_physiotherapist', 15, 7000),
    ('Heba Mansour',        'هبة منصور',       'heba@careclinic.example',   '+20 100 111 2206', 'reception',               0, 7500),
    ('Ashraf Gaber',        'أشرف جابر',       'ashraf@careclinic.example', '+20 100 111 2207', 'accountant',              0, 8500)
  ) as v(en, ar, email, phone, role, comm, sal)
  join public.role_templates rt on rt.key = v.role;
  select id into desk from public.memberships where clinic_id = c and role_key = 'reception';
  select array_agg(id order by full_name_en) into therapists from public.memberships
   where clinic_id = c and role_key in ('senior_physiotherapist','physiotherapist','junior_physiotherapist');

  insert into public.clinic_hours (clinic_id, weekday, opens_at, closes_at, closed)
  select c, w, '10:00', '22:00', w = 5 from generate_series(0, 6) w
  on conflict (clinic_id, weekday) do update set opens_at = excluded.opens_at, closes_at = excluded.closes_at, closed = excluded.closed;
  insert into public.staff_hours (clinic_id, membership_id, weekday, starts_at, ends_at)
  select c, m, w, '10:00', '19:00' from unnest(therapists) m, generate_series(0, 6) w where w <> 5 on conflict do nothing;

  insert into public.insurers (clinic_id, name_en, name_ar, contact_email, coverage_percent) values
    (c, 'Nile Care Insurance', 'نايل كير للتأمين', 'claims@nilecare.example', 80),
    (c, 'Delta Health Plan', 'دلتا للرعاية الصحية', 'claims@deltahealth.example', 70),
    (c, 'Pyramids Medical Network', 'شبكة الأهرام الطبية', 'claims@pyramidsmed.example', 60);
  select array_agg(id order by name_en) into ins from public.insurers where clinic_id = c;

  select id into svc_treat  from public.services where clinic_id = c and name_en = 'Treatment session';
  select id into svc_manual from public.services where clinic_id = c and name_en = 'Manual therapy';
  select id into svc_home   from public.services where clinic_id = c and name_en = 'Home visit';
  select id into pkg10 from public.packages where clinic_id = c and sessions_count = 10;
  select array_agg(id) into mods from public.modalities where clinic_id = c;

  -- 50 patients
  for i in 1..50 loop
    ci := 1 + ((i * 7) % array_length(conds, 1));
    if conds[ci][2] = 'womens_health' and i <= 22 then ci := 17; end if;
    th := therapists[1 + (i % array_length(therapists, 1))];
    d := case conds[ci][2] when 'pediatric' then tod - (2200 + i * 40) when 'womens_health' then tod - (10500 + i * 30)
                           else date '1955-01-01' + ((i * 7919) % 17500) end;
    n := extract(year from age(tod, d))::int;
    insert into public.patient_records (
      clinic_id, first_name_en, last_name_en, first_name_ar, last_name_ar, gender, date_of_birth,
      national_id, occupation, phone, email, address, city, referring_doctor,
      insurer_id, insurance_number, emergency_contact_name, emergency_contact_phone,
      condition_group, diagnosis, status, primary_therapist_id, consent_given_at, created_at)
    values (
      c, first_en[i], last_en[1 + (i % 20)], first_ar[i], last_ar[1 + (i % 20)],
      case when i <= 22 then 'male' else 'female' end, d,
      case when i % 7 = 0 or n < 16 then null else (2 + (i % 2))::text || lpad(((i * 7919) % 1000000)::text, 6, '0') || lpad(((i * 104729) % 10000000)::text, 7, '0') end,
      case when n < 6 then null when n < 23 then case when i <= 22 then 'طالب' else 'طالبة' end when n > 60 then 'على المعاش'
           when i <= 22 then (array['مهندس','مدرّس','محاسب','صاحب محل','دكتور','مدير مبيعات','مبرمج','صيدلي','سواق','محامي'])[1 + (i % 10)]
           else (array['مهندسة','مدرّسة','محاسبة','ربة منزل','دكتورة','مديرة مبيعات','مبرمجة','صيدلانية','موظفة بنك','محامية'])[1 + (i % 10)] end,
      '+20 1' || (array['0','1','2','5'])[1 + (i % 4)] || ' ' || lpad(((i * 3571) % 10000)::text, 4, '0') || ' ' || lpad(((i * 6007) % 10000)::text, 4, '0'),
      case when i % 3 = 0 then null else lower(first_en[i]) || '.' || lower(replace(last_en[1 + (i % 20)], '-', '')) || '@mail.example' end,
      (10 + i) || ' شارع ' || (1 + i % 30) || '، ' || districts[1 + (i % array_length(districts, 1))],
      'القاهرة',
      case when i % 4 = 0 then null else 'د. ' || (array['شريف زكي','أميرة لطفي','حسام كامل','رشا بدوي','أيمن عاشور'])[1 + (i % 5)] end,
      case when i % 3 = 0 then ins[1 + (i % 3)] end,
      case when i % 3 = 0 then 'POL-' || lpad((i * 1777)::text, 7, '0') end,
      first_ar[1 + ((i + 11) % 50)] || ' ' || last_ar[1 + (i % 20)],
      '+20 12 ' || lpad(((i * 4241) % 10000)::text, 4, '0') || ' ' || lpad(((i * 911) % 10000)::text, 4, '0'),
      conds[ci][3], conds[ci][1],
      case when i % 9 = 0 then 'discharged' when i % 17 = 0 then 'on_hold' else 'active' end,
      th, now() - make_interval(days => case when i > 40 then (i - 40) * 2 else 64 + i end), now() - make_interval(days => case when i > 40 then (i - 40) * 2 else 64 + i end))
    returning id into p;
    pids := pids || p;

    if i % 2 = 0 then
      insert into public.medical_history (patient_id, clinic_id, chronic_conditions, past_surgeries, medications, allergies)
      values (p, c,
        (array['سكر من النوع التاني','ضغط','مفيش','حساسية صدر','خمول الغدة الدرقية'])[1 + (i % 5)],
        (array['مفيش','الزايدة (2015)','منظار ركبة (2021)','عملية فتق (2019)'])[1 + (i % 4)],
        (array['ميتفورمين 500 مجم','أملوديبين 5 مجم','مفيش','مسكن عند اللزوم'])[1 + (i % 4)],
        (array['مفيش','بنسلين','مفيش','لاتكس'])[1 + (i % 4)]);
    end if;

    -- initial assessment, signed
    insert into public.assessments (clinic_id, patient_id, template_id, condition_type, assessed_on, pain_score,
        answers, rom, strength, functional_scores, goals, plan, author_id, status)
    values (c, p,
      (select id from public.assessment_templates where clinic_id is null and condition_type = conds[ci][2] limit 1),
      conds[ci][2], tod - case when i > 40 then (i - 40) * 2 else 62 + (i % 2) end, 5 + (i % 4),
      jsonb_build_object('complaint', conds[ci][1], 'onset', (array['sudden','gradual','trauma'])[1 + (i % 3)], 'duration_weeks', 2 + (i % 10)),
      jsonb_build_array(jsonb_build_object('joint', 'المفصل المصاب', 'movement', 'ثني', 'active', 90 + (i % 40), 'passive', 110 + (i % 30), 'normal', 150)),
      jsonb_build_array(jsonb_build_object('muscle', 'مجموعة العضلات الأساسية', 'grade', 3 + (i % 2))),
      case when conds[ci][3] = 'Spine' then jsonb_build_array(jsonb_build_object('scale', 'Oswestry', 'score', 30 + (i % 25), 'max', 100))
           when conds[ci][3] = 'Shoulder' or conds[ci][3] = 'Elbow and hand' then jsonb_build_array(jsonb_build_object('scale', 'DASH', 'score', 35 + (i % 30), 'max', 100))
           else '[]'::jsonb end,
      'الألم ينزل لأقل من 3 من 10 ويرجع لحياته العادية',
      '2 لـ 3 جلسات في الأسبوع لمدة 6 أسابيع: علاج يدوي وتمارين وبرنامج منزلي',
      th, 'signed');
    if i % 4 = 1 and i % 9 <> 0 then
      insert into public.treatment_plans (clinic_id, patient_id, therapist_id, author_id, goals, visits_per_week, weeks, created_at)
      values (c, p, th, th, 'يرجع لشغله من غير ألم', 2 + (i % 2), 4, now() - make_interval(days => case when i > 40 then least(12, (i - 40) * 2) else 12 end));
    end if;
  end loop;

  -- الباقات: 8 مرضى
  for i in 1..8 loop
    insert into public.patient_packages (clinic_id, patient_id, package_id, sessions_total, sessions_used, starts_on, expires_on)
    values (c, pids[i * 5], pkg10, 10, 2 + i % 6, tod - 20, tod + 70);
  end loop;

  -- المواعيد: آخر شهرين، والأسبوعين الجايين، من السبت للخميس. كل أخصائي مع مرضاه
  for i in 0..73 loop
    d := tod - 60 + i;
    continue when extract(dow from d) = 5 or d = tod;
   for k in 1..array_length(therapists, 1) loop
    th := therapists[k];
    -- تلاتة غابوا ومحدش حجزلهم تاني، عشان المدير يلاقي حاجة يعملها
    select array_agg(q.id order by q.file_number) into mine from public.patient_records q
     where q.clinic_id = c and q.primary_therapist_id = th and q.created_at <= (d + 1) and (d < tod or (q.status = 'active' and q.id not in (pids[12], pids[23], pids[39])));
    for j in 1..(case when d < tod - 30 then 3 when d < tod then 4 else 2 end) loop
      p := mine[1 + ((i * 3 + j * 2 + k) % array_length(mine, 1))];
      select * into pt from public.patient_records where id = p;
      mins := (array[45, 45, 60, 30])[1 + (j % 4)];
      t := (d + time '10:00' + ((j - 1) * interval '90 minutes') + ((k % 2) * interval '30 minutes')) at time zone 'Africa/Cairo';
      st := case when d < tod then (array['completed','completed','completed','completed','completed','no_show','cancelled','completed','completed','completed'])[1 + ((i + j * 3 + k) % 10)] else 'scheduled' end;
      insert into public.appointments (clinic_id, patient_id, therapist_id, service_id, starts_at, ends_at, kind, status)
      values (c, p, th, case when (i + j + k) % 5 = 0 then svc_manual when (i * 4 + j + k) % 23 = 0 then svc_home else svc_treat end,
              t, t + make_interval(mins => mins), case when (i + j + k) % 5 <> 0 and (i * 4 + j + k) % 23 = 0 then 'home_visit' else 'treatment' end, st)
      returning id into ap;
      if st = 'completed' then
        insert into public.treatment_sessions (clinic_id, patient_id, appointment_id, session_date, note_format,
           subjective, objective, assessment, plan, pain_before, pain_after, modality_ids, author_id, status)
        values (c, p, ap, d, 'soap',
          (array['الألم أحسن ونام كويس','لسه فيه تيبّس الصبح','الألم أقل في الشغل','وجع بسيط بعد التمارين'])[1 + ((i + j) % 4)],
          'المدى الحركي زاد حوالي ' || (5 + (i % 10)) || ' درجات', 'مستجيب كويس للعلاج', 'نكمّل على نفس الخطة ونزوّد التمارين',
          greatest(1, 7 - (i / 11)), greatest(0, 5 - (i / 11)),
          array[mods[1 + (j % array_length(mods, 1))], mods[1 + ((j + 3) % array_length(mods, 1))]], th, 'signed');

        -- زيارتين خلصوا ومحدش حاسبهم: المحاسب بيلاقيهم في «محتاج منك»
        continue when d >= tod - 2 and j = 4 and k <= 2;
        insert into public.invoices (clinic_id, patient_id, appointment_id, issued_on, currency, items, subtotal, total, insurer_id, insurer_share, patient_share)
        select c, p, ap, d, 'EGP',
               jsonb_build_array(jsonb_build_object('type', 'service', 'service_id', sv.id, 'name_en', sv.name_en, 'name_ar', sv.name_ar, 'qty', 1, 'price', sv.price)),
               sv.price, sv.price, pt.insurer_id, coalesce(round(sv.price * isr.coverage_percent / 100), 0), sv.price - coalesce(round(sv.price * isr.coverage_percent / 100), 0)
        from public.appointments a join public.services sv on sv.id = a.service_id left join public.insurers isr on isr.id = pt.insurer_id
        where a.id = ap returning id into inv;
        if (i + j + k) % 17 <> 0 then
          insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by)
          select c, inv, p, iv.patient_share, (array['cash','card','instapay','vodafone_cash','cash','instapay'])[1 + ((i + j) % 6)], t + interval '1 hour', desk
          from public.invoices iv where iv.id = inv and iv.patient_share > 0;
        end if;
        if pt.insurer_id is not null then
          insert into public.insurance_claims (clinic_id, insurer_id, invoice_id, patient_id, amount, status, submitted_on)
          select c, iv.insurer_id, iv.id, p, iv.insurer_share, case when d < tod - 12 then 'paid' when d < tod - 6 then 'submitted' else 'pending' end, case when d < tod - 6 then d + 2 end
          from public.invoices iv where iv.id = inv;
          insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by, claim_id)
          select c, inv, p, cl.amount, 'insurance', t + interval '10 days', desk, cl.id
          from public.insurance_claims cl where cl.invoice_id = inv and cl.status = 'paid' and cl.amount > 0;
        end if;
      end if;
    end loop;
   end loop;
  end loop;
  insert into public.appointments (clinic_id, patient_id, therapist_id, service_id, starts_at, ends_at, kind, status)
  select c, q.id, q.primary_therapist_id, svc_treat, v.at, v.at + interval '45 minutes', 'treatment', 'no_show'
  from public.patient_records q, lateral (select ((case when extract(dow from tod - 1) = 5 then tod - 2 else tod - 1 end) + time '18:00') at time zone 'Africa/Cairo' as at) v
  where q.id in (pids[12], pids[23], pids[39]) and q.status = 'active';

  -- النهارده: جدول كل أخصائي، واللي عدّى ميعاده خلص، واللي دلوقتي جوه، والباقي لسه
  for k in 1..array_length(therapists, 1) loop
    th := therapists[k];
    select array_agg(q.id order by q.file_number) into mine from public.patient_records q where q.clinic_id = c and q.primary_therapist_id = th and q.status = 'active' and q.id not in (pids[12], pids[23], pids[39]);
    n := 0;
    for j in 0..7 loop
      continue when (k * 3 + j * 5) % 7 in (0, 1) or n >= array_length(mine, 1);
      n := n + 1; p := mine[n];
      t := (tod + time '10:00' + j * interval '1 hour') at time zone 'Africa/Cairo'; te := t + interval '45 minutes';
      st := case when te <= now() then 'completed' when t <= now() + interval '15 minutes' then 'checked_in' else 'scheduled' end;
      insert into public.appointments (clinic_id, patient_id, therapist_id, service_id, starts_at, ends_at, kind, status, arrived_at, started_at, finished_at)
      values (c, p, th, case when j = 3 then svc_manual else svc_treat end, t, te, 'treatment', st,
              case when st <> 'scheduled' then least(now(), t - interval '6 minutes') end, case when t <= now() then t end, case when st = 'completed' then te end)
      returning id into ap;
      if st = 'completed' then
        insert into public.treatment_sessions (clinic_id, patient_id, appointment_id, session_date, note_format, subjective, objective, assessment, plan, pain_before, pain_after, modality_ids, author_id, status)
        values (c, p, ap, tod, 'soap', 'الألم أحسن من المرة اللي فاتت', 'المدى الحركي اتحسن', 'مستجيب كويس للعلاج', 'نكمّل على نفس الخطة', 5, 3, array[mods[1 + j]], th, 'signed');
        perform app.use_open_package(ap);
        if not exists (select 1 from public.package_usages u where u.appointment_id = ap) and (k + j) % 4 <> 0 then
          select * into pt from public.patient_records where id = p;
          insert into public.invoices (clinic_id, patient_id, appointment_id, issued_on, currency, items, subtotal, total, insurer_id, insurer_share, patient_share)
          select c, p, ap, tod, 'EGP',
                 jsonb_build_array(jsonb_build_object('type', 'service', 'service_id', sv.id, 'name_en', sv.name_en, 'name_ar', sv.name_ar, 'qty', 1, 'price', sv.price)),
                 sv.price, sv.price, pt.insurer_id, coalesce(round(sv.price * isr.coverage_percent / 100), 0), sv.price - coalesce(round(sv.price * isr.coverage_percent / 100), 0)
          from public.appointments a join public.services sv on sv.id = a.service_id left join public.insurers isr on isr.id = pt.insurer_id
          where a.id = ap returning id into inv;
          insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by)
          select c, inv, p, iv.patient_share, (array['cash','card','instapay','cash'])[1 + ((k + j) % 4)], te, desk from public.invoices iv where iv.id = inv and iv.patient_share > 0;
          insert into public.insurance_claims (clinic_id, insurer_id, invoice_id, patient_id, amount, status)
          select c, iv.insurer_id, iv.id, p, iv.insurer_share, 'pending' from public.invoices iv where iv.id = inv and iv.insurer_id is not null;
        end if;
      end if;
    end loop;
    if (now() at time zone 'Africa/Cairo')::time > time '10:00' then
      insert into public.staff_attendance (clinic_id, membership_id, in_at) values (c, th, (tod + time '09:41' + k * interval '3 minutes') at time zone 'Africa/Cairo');
    end if;
  end loop;

  -- A few recent notes from the junior therapist waiting for co-sign
  update public.clinics set cosign_enabled = true where id = c;
  insert into public.treatment_sessions (clinic_id, patient_id, session_date, note_format, subjective, objective, assessment, plan, pain_before, pain_after, author_id, status)
  select c, q.id, tod - 1, 'soap', 'السلم بقى أسهل والألم أقل', 'عمق السكوات اتحسن', 'ماشي زي المتوقع', 'نضيف تمارين اتزان على رجل واحدة', 5, 3, q.primary_therapist_id, 'signed'
  from public.patient_records q
  where q.clinic_id = c and q.status = 'active'
    and q.primary_therapist_id = (select id from public.memberships where clinic_id = c and role_key = 'junior_physiotherapist')
  order by q.file_number limit 4;

  -- طلبين مستنيين رد المدير، وفرق درج بسببه
  insert into public.approval_requests (clinic_id, kind, patient_id, appointment_id, base_amount, amount, reason, requested_by)
  select c, 'discount', a.patient_id, a.id, sv.price, 100, 'جاي هو وأخوه في نفس اليوم', desk
    from public.appointments a join public.services sv on sv.id = a.service_id
   where a.clinic_id = c and a.status in ('scheduled', 'checked_in') and a.starts_at > now() - interval '1 hour'
     and not exists (select 1 from public.patient_packages pp where pp.patient_id = a.patient_id) order by a.starts_at limit 1;
  insert into public.approval_requests (clinic_id, kind, patient_id, appointment_id, invoice_id, base_amount, reason, requested_by)
  select c, 'void', v.patient_id, v.appointment_id, v.id, v.total, 'الفاتورة اتكتبت مرتين بالغلط', desk
    from public.invoices v where v.clinic_id = c and v.status = 'issued' and not exists (select 1 from public.payments x where x.invoice_id = v.id) order by v.issued_on desc limit 1;
  -- آخر يوم شغل قبل النهارده ناقص 120 (لو النهارده السبت يبقى الخميس، عشان الجمعة إجازة)
  for i in reverse 4..1 loop
    d := tod - i;
    continue when extract(dow from d) = 5;
    select * into drawer from public.drawer_day(c, d);
    counted := drawer.opening + drawer.income - drawer.spent - case when d = tod - (1 + (extract(dow from tod - 1) = 5)::int) then 120 else 0 end;
    continue when counted < 0;
    insert into public.cash_closings (clinic_id, closed_on, opening_cash, counted_cash, left_in_drawer, note, expected)
    values (c, d, drawer.opening, counted, least(counted, 300), case when d = tod - (1 + (extract(dow from tod - 1) = 5)::int) then 'سُددت لمندوب شركة المياه ولم تُسجل في حينها' end, jsonb_build_object('cash', drawer.income));
  end loop;
  update public.cash_closings set closed_by = desk where clinic_id = c;

  insert into public.leads (clinic_id, name, phone, source, interest, status, next_on) values
    (c, 'أستاذ وليد صبحي', '+20 100 555 0141', 'facebook', 'ألم في الركبة', 'new', tod),
    (c, 'مدام نهى فتحي', '+20 111 555 0172', 'friend', 'بتسأل عن سعر الباقة', 'contacted', tod + 1),
    (c, 'كابتن رامي', '+20 122 555 0193', 'instagram', 'إصابة ملاعب', 'new', tod);

  -- Stock
  insert into public.inventory_items (clinic_id, name_en, name_ar, category, unit, quantity, reorder_level, unit_cost, supplier) values
    (c, 'Kinesiology tape 5 cm', 'شريط لاصق 5 سم', 'مستهلكات', 'رول', 14, 10, 180, 'القاهرة للمستلزمات الطبية'),
    (c, 'Ultrasound gel 5 L', 'جل الموجات 5 لتر', 'مستهلكات', 'عبوة', 2, 3, 450, 'القاهرة للمستلزمات الطبية'),
    (c, 'Resistance bands (medium)', 'أحزمة مقاومة متوسطة', 'تمارين', 'قطعة', 6, 8, 120, 'أكتيف جير'),
    (c, 'Couch roll', 'رول ورق السرير', 'مستهلكات', 'رول', 9, 12, 95, 'النيل للورق'),
    (c, 'Dry needles 0.25 x 40 mm', 'إبر جافة 0.25 × 40 مم', 'مستهلكات', 'علبة', 22, 10, 320, 'دلتا ميد'),
    (c, 'Electrode pads', 'أقطاب كهربائية', 'مستهلكات', 'كيس', 18, 10, 150, 'دلتا ميد'),
    (c, 'Hot packs', 'كمادات ساخنة', 'أجهزة', 'قطعة', 8, 4, 260, 'أكتيف جير'),
    (c, 'Foam rollers', 'أسطوانات فوم', 'تمارين', 'قطعة', 5, 3, 340, 'أكتيف جير');

  -- Expenses this month and last
  insert into public.expenses (clinic_id, category_id, spent_on, amount, description, paid_to)
  select c, ec.id, v.d, v.amount, v.descr, v.paid_to
  from (values
    ('Rent', date_trunc('month', tod)::date, 26000, 'إيجار الشهر', 'مالك العقار'),
    ('Utilities', least(tod, date_trunc('month', tod)::date + 4), 3200, 'كهرباء ومياه', 'شركة الكهرباء'),
    ('Supplies', least(tod, date_trunc('month', tod)::date + 7), 4800, 'شريط وجل وأقطاب', 'دلتا ميد'),
    ('Marketing', least(tod, date_trunc('month', tod)::date + 9), 4500, 'إعلانات فيسبوك', 'ميتا'),
    ('Rent', (date_trunc('month', tod) - interval '1 month')::date, 26000, 'إيجار الشهر', 'مالك العقار'),
    ('Equipment maintenance', (date_trunc('month', tod) - interval '1 month')::date + 12, 2500, 'صيانة جهاز الموجات التصادمية', 'مركز الصيانة'),
    ('Utilities', (date_trunc('month', tod) - interval '1 month')::date + 4, 3050, 'كهرباء ومياه', 'شركة الكهرباء')
  ) as v(cat, d, amount, descr, paid_to)
  join public.expense_categories ec on ec.clinic_id = c and ec.name_en = v.cat;

  insert into public.coupons (clinic_id, code, kind, value, valid_to, max_uses)
  values (c, 'WELCOME10', 'percent', 10, tod + 60, 100);

  return c;
end;
$$;

-- المراكز التجريبية المفتوحة دلوقتي: نفس التصليح مرة واحدة. مفيش أي مركز حقيقي بيتلمس هنا.
update public.memberships m set commission_kind = 'percent_session', commission_value = m.commission_percent
  from public.clinics c where c.id = m.clinic_id and c.is_demo and m.commission_percent > 0 and m.commission_value = 0;
update public.invoices v set appointment_id = a.id
  from public.clinics c, public.appointments a
 where c.id = v.clinic_id and c.is_demo and v.appointment_id is null and v.status <> 'void' and a.clinic_id = v.clinic_id and a.patient_id = v.patient_id
   and a.status = 'completed' and a.deleted_at is null and (a.starts_at at time zone 'Africa/Cairo')::date = v.issued_on
   and not exists (select 1 from public.invoices o where o.appointment_id = a.id)
   and (select count(*) from public.appointments b where b.clinic_id = v.clinic_id and b.patient_id = v.patient_id and b.status = 'completed' and (b.starts_at at time zone 'Africa/Cairo')::date = v.issued_on) = 1;
update public.inventory_items i set unit = v.ar from public.clinics c, (values ('roll','رول'),('bottle','عبوة'),('piece','قطعة'),('box','علبة'),('pack','كيس')) v(en, ar)
 where c.id = i.clinic_id and c.is_demo and i.unit = v.en;
