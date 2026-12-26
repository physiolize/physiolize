-- كل واحد يوصله من ملف المريض اللي يخص شغله بس، والسيرفر نفسه هو اللي بيقفل:
--   • التشخيص وتفاصيله الطبية: لمن له صلاحية قراءة الملف الطبي (clinical.view)
--   • الرقم القومي والعنوان: لمن بيتعامل مع الفواتير والتأمين (billing.view)
--   • الأخصائي بيشوف مواعيده ومرضاه، ومنهم أي مريض ليه ميعاد معاه حتى لو ملفه على اسم زميله
--
-- الجدول الأصلي اتغيّر اسمه لـ patient_records ومفيش أي صف اتنقل أو اتعدّل، و«patients» بقى شباك عليه
-- بنفس الأعمدة ونفس الترتيب. فالنسخ القديمة المفتوحة من البرنامج بتقرا وبتكتب زي ما هي.
-- أي عمود جديد بيتضاف على patient_records وبعده: select app.build_patients_view();

-- زي تحديث 33: بيحجز كل الجداول اللي هيلمسها مرة واحدة، ولو حد بيحفظ في اللحظة دي بيستناه ويجرّب تاني، فمحدش بيترفض حفظه.
-- القايمة هنا هي نفس الجداول اللي الجزء 5 بيعدّل قواعد قرايتها، فمفيش طلب قراية بيقف في النص.
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds'; every_table text;
begin
  select string_agg(distinct format('public.%I', tablename), ', ') into every_table from pg_catalog.pg_policies
   where schemaname = 'public' and (tablename in ('patients', 'appointments')
     or (cmd = 'SELECT' and qual ~ 'app\.has_perm\(clinic_id, ''[a-z_.]+''::text\)') or (cmd = 'ALL' and permissive = 'RESTRICTIVE' and qual ~ '^app\.can_see_patient_id\((patient_id|related_id)\)$'));
  loop
    begin
      set local lock_timeout = '40ms';
      execute 'lock table ' || every_table || ' in access exclusive mode';
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

-- ---------------------------------------------------------------- 1) الجدول الأصلي
alter table public.patients rename to patient_records;

-- كل دالة على السيرفر كانت بتقرا الجدول بالاسم القديم تفضل تقرا الجدول الكامل
do $$
declare f record;
begin
  for f in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'app') and p.prokind = 'f' and p.prosrc ~ 'public\.patients\M' loop
    execute regexp_replace(pg_catalog.pg_get_functiondef(f.oid), 'public\.patients\M', 'public.patient_records', 'g');
  end loop;
end $$;

-- سجل النشاط يفضل مكتوب فيه «patients» زي الأول
create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into public.audit_log (clinic_id, table_name, row_id, action, changed)
  values (
    coalesce((r ->> 'clinic_id')::uuid, case when tg_table_name = 'clinics' then (r ->> 'id')::uuid end),
    case when tg_table_name = 'patient_records' then 'patients' else tg_table_name end,
    (r ->> 'id')::uuid,
    lower(tg_op),
    case when tg_op = 'UPDATE' then
      (select jsonb_object_agg(k, v) from jsonb_each(to_jsonb(new)) as n(k, v)
       where to_jsonb(old) -> k is distinct from v and k not in ('updated_at'))
    else null end
  );
  return null;
end;
$$;

-- ---------------------------------------------------------------- 2) الأعمدة المقفولة
create function app.patient_secret_columns(out clinical text[], out private text[])
language sql immutable set search_path = '' as $$
  select array['diagnosis','secondary_diagnoses','icd10_codes','condition_group','seizures','last_seizure_on',
               'gestational_age_weeks','birth_weight_g'],
         array['national_id','address'];
$$;

-- صلاحياتي مرة واحدة في كل طلب، مش مرة لكل صف: مركز فيه 10 آلاف زيارة لازم يفتح بسرعة
create function app.clinics_where(p text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.clinic_id), '{}') from public.memberships m
   where m.user_id = (select auth.uid()) and m.active and app.has_perm(m.clinic_id, p);
$$;
create function app.my_memberships() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.id), '{}') from public.memberships m where m.user_id = (select auth.uid()) and m.active;
$$;

-- الأعمدة المقفولة بقيمتها لصاحب الصلاحية، وفاضية لغيره. مش باينة بره السيرفر.
create view app.patient_secrets as
  select r.id,
         case when k.dx then r.diagnosis end as diagnosis, case when k.dx then r.secondary_diagnoses end as secondary_diagnoses,
         case when k.dx then r.icd10_codes else '{}'::text[] end as icd10_codes, case when k.dx then r.condition_group end as condition_group,
         case when k.dx then r.seizures end as seizures, case when k.dx then r.last_seizure_on end as last_seizure_on,
         case when k.dx then r.gestational_age_weeks end as gestational_age_weeks, case when k.dx then r.birth_weight_g end as birth_weight_g,
         case when k.priv then r.national_id end as national_id, case when k.priv then r.address end as address
    from public.patient_records r
   cross join lateral (select current_user not in ('authenticated', 'anon') or r.clinic_id = any ((select app.clinics_where('clinical.view'))::uuid[]) as dx,
                              current_user not in ('authenticated', 'anon') or r.clinic_id = any ((select app.clinics_where('billing.view'))::uuid[]) as priv) k;
revoke all on app.patient_secrets from public, anon, authenticated;
grant select on app.patient_secrets to authenticated, service_role;

-- اللي ما بيشوفش الخانة ما بيمسحهاش: لو بعت مكانها فاضي أو حاجة تانية، المكتوب قبل كده بيفضل
create function app.keep_patient_private() returns trigger
language plpgsql set search_path = '' as $$
declare s record; o jsonb; n jsonb; keep jsonb := '{}'; k text; hidden text[] := '{}';
begin
  if current_user <> 'authenticated' then return new; end if;
  select * into s from app.patient_secret_columns();
  if not app.has_perm(new.clinic_id, 'clinical.view') then hidden := hidden || s.clinical; end if;
  if not app.has_perm(new.clinic_id, 'billing.view') then hidden := hidden || s.private; end if;
  if hidden = '{}' then return new; end if;
  o := to_jsonb(old); n := to_jsonb(new);
  foreach k in array hidden loop
    if o -> k is distinct from n -> k and coalesce(o ->> k, '') not in ('', '[]') then keep := keep || jsonb_build_object(k, o -> k); end if;
  end loop;
  if keep <> '{}' then new := jsonb_populate_record(new, keep); end if;
  return new;
end;
$$;
create trigger keep_private before update on public.patient_records for each row execute function app.keep_patient_private();

-- ---------------------------------------------------------------- 3) الشباك «patients»
-- الكتابة من الشباك بتروح للجدول بصلاحية نفس الشخص، فكل قواعد الجدول شغالة زي ما هي.
-- بيتكتب اللي اتغيّر بس، عشان تعديلين في نفس اللحظة ما يمسحوش بعض.
create function app.write_patient_row() returns trigger
language plpgsql set search_path = '' as $$
declare j jsonb; o jsonb; names text; vals text; got record; k int;
begin
  if tg_op = 'INSERT' then new.id := coalesce(new.id, gen_random_uuid()); end if;
  j := to_jsonb(new);
  if tg_op = 'INSERT' then
    select string_agg(format('%I', e.key), ', '), string_agg(format('($1).%I', e.key), ', ')
      into names, vals from jsonb_each(jsonb_strip_nulls(j)) e;
    execute format('insert into public.patient_records (%s) values (%s)', names, vals) using new;
  else
    o := to_jsonb(old);
    select string_agg(format('%1$I = ($1).%1$I', e.key), ', ') into names from jsonb_each(j) e where e.value is distinct from o -> e.key;
    execute format('update public.patient_records set %s where id = $2', coalesce(names, 'status = status')) using new, old.id;
    get diagnostics k = row_count;
    if k = 0 then return null; end if;
  end if;
  select * into got from public.patients p where p.id = new.id;
  if found then return got; end if;
  return new;
end;
$$;

create function app.build_patients_view() returns void
language plpgsql set search_path = '' as $$
declare cols text; open_cols text; s record;
begin
  select * into s from app.patient_secret_columns();
  select string_agg(format(case when a.attname = any (s.clinical || s.private) then 's.%I' else 'r.%I' end, a.attname), ', ' order by a.attnum),
         string_agg(format('%I', a.attname), ', ' order by a.attnum) filter (where a.attname <> all (s.clinical || s.private))
    into cols, open_cols
    from pg_catalog.pg_attribute a where a.attrelid = 'public.patient_records'::regclass and a.attnum > 0 and not a.attisdropped;
  execute 'drop view if exists public.patients';
  execute format('create view public.patients with (security_invoker = true) as select %s from public.patient_records r join app.patient_secrets s on s.id = r.id', cols);
  execute 'create trigger write_row instead of insert or update on public.patients for each row execute function app.write_patient_row()';
  -- الجدول نفسه: الأعمدة المقفولة مش مسموح قرايتها خالص من بره السيرفر
  execute 'revoke all on public.patient_records, public.patients from public, anon, authenticated';
  execute format('grant select (%s), insert, update on public.patient_records to authenticated', open_cols);
  execute 'grant select, insert, update on public.patients to authenticated';
  execute 'grant all on public.patient_records, public.patients to service_role';
end;
$$;
select app.build_patients_view();
comment on view public.patients is 'What the app reads and writes. Diagnosis, national ID and address come out only for those allowed to see them. The rows live in public.patient_records.';
comment on table public.patient_records is 'The patients themselves. Read through public.patients; after adding a column here run app.build_patients_view().';

-- ---------------------------------------------------------------- 4) مرضى الأخصائي ومواعيده
create function app.treats_patient(p uuid, c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.appointments a
                  where a.patient_id = p and a.clinic_id = c and a.therapist_id = app.my_membership_id(c)
                    and a.deleted_at is null and a.status not in ('cancelled', 'requested'));
$$;

create or replace function app.can_see_patient_id(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.patient_records p
                  where p.id = pid and (app.can_see_patient(p.clinic_id, p.primary_therapist_id)
                                        or (app.has_perm(p.clinic_id, 'patients.view') and app.treats_patient(p.id, p.clinic_id))));
$$;

-- نفس القاعدة لكل المرضى مرة واحدة: اللي على اسمي، واللي ليه ميعاد معايا
create function app.my_patients() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as materialized (select m.id, m.clinic_id from public.memberships m where m.user_id = (select auth.uid()) and m.active and app.has_perm(m.clinic_id, 'patients.view'))
  select p.id from me join public.patient_records p on p.clinic_id = me.clinic_id and p.primary_therapist_id = me.id
  union
  select a.patient_id from me join public.appointments a on a.clinic_id = me.clinic_id and a.therapist_id = me.id
   where a.deleted_at is null and a.status not in ('cancelled', 'requested') and a.patient_id is not null;
$$;

drop policy "read patients" on public.patient_records;
create policy "read patients" on public.patient_records for select to authenticated
  using ((clinic_id = any ((select app.clinics_where('patients.view_all'))::uuid[])
          and (clinic_id = any ((select app.clinics_where('patients.view'))::uuid[]) or clinic_id = any ((select app.clinics_where('billing.view'))::uuid[])))
         or id in (select app.my_patients()));
drop policy "update patients" on public.patient_records;
create policy "update patients" on public.patient_records for update to authenticated
  using (app.has_perm(clinic_id, 'patients.edit')
         and (app.can_see_patient(clinic_id, primary_therapist_id) or app.treats_patient(id, clinic_id)))
  with check (app.has_perm(clinic_id, 'patients.edit'));

-- مواعيد المركز كلها لمن بيحجز أو بيشوف كل المرضى. الأخصائي: مواعيده، ومواعيد مرضاه مع أي زميل.
drop policy "read with schedule.view" on public.appointments;
create policy "read with schedule.view" on public.appointments for select to authenticated
  using (clinic_id = any ((select app.clinics_where('schedule.view'))::uuid[])
         and (clinic_id = any ((select app.clinics_where('schedule.edit'))::uuid[]) or clinic_id = any ((select app.clinics_where('patients.view_all'))::uuid[])
              or therapist_id = any ((select app.my_memberships())::uuid[]) or patient_id in (select app.my_patients())));

-- ---------------------------------------------------------------- 5) نفس الكلام لباقي الجداول
-- كل قاعدة قراية كانت بتسأل عن الصلاحية لكل صف لوحده. دلوقتي السؤال مرة واحدة في الطلب، والنتيجة هي هي بالظبط.
do $$
declare p record; q text;
begin
  for p in select tablename, policyname, qual, with_check, cmd, permissive from pg_catalog.pg_policies
            where schemaname = 'public' and tablename not in ('patient_records', 'appointments')
              and ((cmd = 'SELECT' and qual ~ 'app\.has_perm\(clinic_id, ''[a-z_.]+''::text\)') or (cmd = 'ALL' and permissive = 'RESTRICTIVE' and qual ~ '^app\.can_see_patient_id\((patient_id|related_id)\)$')) loop
    q := regexp_replace(p.qual, 'app\.has_perm\(clinic_id, (''[a-z_.]+'')::text\)', '(clinic_id = any ((select app.clinics_where(\1))::uuid[]))', 'g');
    q := regexp_replace(q, '^app\.can_see_patient_id\((patient_id|related_id)\)$',
           '((\1 is not null and clinic_id = any ((select app.clinics_where(''patients.view''))::uuid[]) and clinic_id = any ((select app.clinics_where(''patients.view_all''))::uuid[])) or \1 in (select app.my_patients()))');
    execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, q);
  end loop;
end $$;

revoke all on function app.patient_secret_columns(), app.clinics_where(text), app.my_memberships(), app.my_patients(), app.build_patients_view(),
  app.treats_patient(uuid, uuid), app.write_patient_row(), app.keep_patient_private() from public, anon, authenticated;
grant execute on function app.patient_secret_columns(), app.clinics_where(text), app.my_memberships(), app.my_patients(), app.treats_patient(uuid, uuid) to authenticated;
