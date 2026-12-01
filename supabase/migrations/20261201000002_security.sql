-- Physiolize security: triggers, row level security, storage rules and RPCs.

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function app.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and tb.table_type = 'BASE TABLE'
  loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function app.touch_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Activity log for sensitive tables
-- ---------------------------------------------------------------------------
create or replace function app.audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r jsonb;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into public.audit_log (clinic_id, table_name, row_id, action, changed)
  values (
    coalesce((r ->> 'clinic_id')::uuid, case when tg_table_name = 'clinics' then (r ->> 'id')::uuid end),
    tg_table_name,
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

do $$
declare t text;
begin
  foreach t in array array[
    'patients','medical_history','patient_files','assessments','treatment_sessions','discharges',
    'appointments','invoices','payments','installments','insurance_claims','patient_packages',
    'memberships','inventory_movements','expenses','payroll_entries','clinics','coupons'
  ] loop
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end;
$$;

-- medical_history has patient_id as its key, not id: log the patient id instead
create or replace function app.audit_history()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_log (clinic_id, table_name, row_id, action)
  values (new.clinic_id, tg_table_name, new.patient_id, lower(tg_op));
  return null;
end;
$$;
drop trigger audit_row on public.medical_history;
create trigger audit_row after insert or update on public.medical_history
  for each row execute function app.audit_history();

-- ---------------------------------------------------------------------------
-- Integrity guards
-- ---------------------------------------------------------------------------

-- A child row must belong to the same clinic as its patient.
create or replace function app.check_patient_clinic()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.patient_id is not null and not exists (
    select 1 from public.patients p where p.id = new.patient_id and p.clinic_id = new.clinic_id
  ) then
    raise exception 'Patient does not belong to this clinic';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'medical_history','patient_files','assessments','appointments','treatment_sessions','discharges',
    'patient_packages','invoices','payments','insurance_claims'
  ] loop
    execute format('create trigger check_patient_clinic before insert or update of patient_id, clinic_id on public.%I for each row execute function app.check_patient_clinic()', t);
  end loop;
end;
$$;

-- clinic_id never moves once a row exists.
create or replace function app.freeze_clinic_id()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.clinic_id is distinct from old.clinic_id then
    raise exception 'clinic_id cannot be changed';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'clinic_id' and tb.table_type = 'BASE TABLE'
      and c.table_name not in ('audit_log','clinic_counters')
  loop
    execute format('create trigger freeze_clinic_id before update on public.%I for each row execute function app.freeze_clinic_id()', t);
  end loop;
end;
$$;

-- Signed clinical notes are locked. Only the co-sign fields can change, and only by a co-signer.
-- security invoker on purpose: current_user tells an API caller apart from trusted server code
create or replace function app.guard_signed_notes()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := app.my_membership_id(new.clinic_id);
  author_needs_cosign boolean;
begin
  if tg_op = 'INSERT' and current_user = 'authenticated' then
    -- people always write as themselves; only trusted server code may record another author
    new.author_id := me;
    if new.status in ('cosigned') then
      raise exception 'A note cannot be created already co-signed';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.status in ('signed','cosigned') and new.deleted_at is not distinct from old.deleted_at then
    raise exception 'Signed notes cannot be edited. Add a new note instead.';
  end if;

  if tg_op = 'UPDATE' and old.status = 'awaiting_cosign' then
    if new.status = 'cosigned' then
      if not app.has_perm(new.clinic_id, 'sessions.cosign') or me = old.author_id then
        raise exception 'You cannot co-sign this note';
      end if;
      if row(new.*) is distinct from row(old.*) and (
        to_jsonb(new) - array['status','cosigned_by','cosigned_at','updated_at']
        <> to_jsonb(old) - array['status','cosigned_by','cosigned_at','updated_at']) then
        raise exception 'Only the co-sign can change on a note awaiting co-sign';
      end if;
      new.cosigned_by := me;
      new.cosigned_at := now();
      return new;
    elsif new.status = 'awaiting_cosign' and new.deleted_at is not distinct from old.deleted_at then
      raise exception 'Notes awaiting co-sign cannot be edited';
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

create trigger guard_signed before insert or update on public.treatment_sessions
  for each row execute function app.guard_signed_notes();
create trigger guard_signed before insert or update on public.assessments
  for each row execute function app.guard_signed_notes();

-- Members cannot raise their own privileges.
create or replace function app.guard_membership()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  caller_is_owner boolean;
begin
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
      or new.needs_cosign is distinct from old.needs_cosign
      or new.commission_percent is distinct from old.commission_percent
      or new.monthly_salary is distinct from old.monthly_salary
      or new.active is distinct from old.active) then
      raise exception 'You cannot change your own access or pay';
    end if;
  end if;
  -- Only known permission keys.
  if exists (select 1 from unnest(new.permissions) p where p not in (select key from public.permission_catalog)) then
    raise exception 'Unknown permission';
  end if;
  return new;
end;
$$;

create trigger guard_membership before insert or update on public.memberships
  for each row execute function app.guard_membership();

-- Stock follows its movements.
create or replace function app.apply_inventory_movement()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.inventory_items set quantity = quantity + new.change
  where id = new.item_id and clinic_id = new.clinic_id;
  if not found then
    raise exception 'Item does not belong to this clinic';
  end if;
  return new;
end;
$$;
create trigger apply_movement after insert on public.inventory_movements
  for each row execute function app.apply_inventory_movement();

-- Invoice status follows payments.
create or replace function app.refresh_invoice_status()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  inv uuid := coalesce(new.invoice_id, old.invoice_id);
  paid numeric;
  due numeric;
begin
  select coalesce(sum(amount), 0) into paid from public.payments where invoice_id = inv and deleted_at is null;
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
create trigger refresh_invoice after insert or update on public.payments
  for each row execute function app.refresh_invoice_status();

-- Payments must match their invoice's clinic and patient.
create or replace function app.check_payment_invoice()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.invoices i
                 where i.id = new.invoice_id and i.clinic_id = new.clinic_id and i.patient_id = new.patient_id) then
    raise exception 'Payment does not match its invoice';
  end if;
  new.received_by := coalesce(new.received_by, app.my_membership_id(new.clinic_id));
  return new;
end;
$$;
create trigger check_payment_invoice before insert or update on public.payments
  for each row execute function app.check_payment_invoice();

-- ---------------------------------------------------------------------------
-- Numbering
-- ---------------------------------------------------------------------------
create or replace function app.next_number(c uuid, k text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v bigint;
begin
  insert into public.clinic_counters (clinic_id, kind, value) values (c, k, 1)
  on conflict (clinic_id, kind) do update set value = public.clinic_counters.value + 1
  returning value into v;
  return v;
end;
$$;

create or replace function app.number_patient()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.file_number is null or new.file_number = '' then
    new.file_number := 'PZ-' || lpad(app.next_number(new.clinic_id, 'patient')::text, 5, '0');
  end if;
  return new;
end;
$$;
create trigger number_patient before insert on public.patients
  for each row execute function app.number_patient();

create or replace function app.number_invoice()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.number is null or new.number = '' then
    new.number := 'INV-' || to_char(new.issued_on, 'YYYY') || '-' || lpad(app.next_number(new.clinic_id, 'invoice')::text, 5, '0');
  end if;
  return new;
end;
$$;
create trigger number_invoice before insert on public.invoices
  for each row execute function app.number_invoice();

create or replace function app.number_receipt()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.receipt_number is null or new.receipt_number = '' then
    new.receipt_number := 'RCP-' || lpad(app.next_number(new.clinic_id, 'receipt')::text, 5, '0');
  end if;
  return new;
end;
$$;
create trigger number_receipt before insert on public.payments
  for each row execute function app.number_receipt();

alter table public.patients alter column file_number set default '';
alter table public.invoices alter column number set default '';

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- Read-only reference tables
create policy "read catalogue" on public.permission_catalog for select to authenticated using (true);
create policy "read roles" on public.role_templates for select to authenticated using (true);

-- Clinics
create policy "members read clinic" on public.clinics for select to authenticated
  using (app.is_member(id));
create policy "managers update clinic" on public.clinics for update to authenticated
  using (app.has_perm(id, 'settings.manage')) with check (app.has_perm(id, 'settings.manage'));

-- Memberships
create policy "see own and colleagues" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or app.is_member(clinic_id));
create policy "staff managers add" on public.memberships for insert to authenticated
  with check (app.has_perm(clinic_id, 'staff.manage'));
create policy "staff managers or self update" on public.memberships for update to authenticated
  using (app.has_perm(clinic_id, 'staff.manage') or user_id = (select auth.uid()))
  with check (app.has_perm(clinic_id, 'staff.manage') or user_id = (select auth.uid()));

-- Generic policies: (table, read permission, write permission)
do $$
declare
  r record;
begin
  for r in select * from (values
    ('branches',            null,               'settings.manage'),
    ('insurers',            null,               'insurance.manage'),
    ('services',            null,               'settings.manage'),
    ('packages',            null,               'settings.manage'),
    ('modalities',          null,               'settings.manage'),
    ('coupons',             'billing.view',     'settings.manage'),
    ('assessment_templates',null,               'settings.manage'),
    ('patient_files',       'clinical.view',    'clinical.edit'),
    ('assessments',         'clinical.view',    'clinical.edit'),
    ('treatment_sessions',  'clinical.view',    'clinical.edit'),
    ('discharges',          'clinical.view',    'clinical.edit'),
    ('medical_history',     'clinical.view',    'clinical.edit'),
    ('appointments',        'schedule.view',    'schedule.edit'),
    ('patient_packages',    'billing.view',     'billing.edit'),
    ('invoices',            'billing.view',     'billing.edit'),
    ('payments',            'billing.view',     'billing.edit'),
    ('installments',        'billing.view',     'billing.edit'),
    ('insurance_claims',    'billing.view',     'insurance.manage'),
    ('inventory_items',     'inventory.view',   'inventory.edit'),
    ('inventory_movements', 'inventory.view',   'inventory.edit'),
    ('expense_categories',  'expenses.view',    'expenses.edit'),
    ('expenses',            'expenses.view',    'expenses.edit'),
    ('payroll_entries',     'payroll.view',     'staff.manage')
  ) as v(tbl, read_perm, write_perm)
  loop
    if r.tbl = 'assessment_templates' then
      execute 'create policy "read templates" on public.assessment_templates for select to authenticated
               using (clinic_id is null or app.is_member(clinic_id))';
    elsif r.read_perm is null then
      execute format('create policy "members read" on public.%I for select to authenticated using (app.is_member(clinic_id))', r.tbl);
    else
      execute format('create policy "read with %s" on public.%I for select to authenticated using (app.has_perm(clinic_id, %L))', r.read_perm, r.tbl, r.read_perm);
    end if;
    execute format('create policy "insert with %s" on public.%I for insert to authenticated with check (app.has_perm(clinic_id, %L))', r.write_perm, r.tbl, r.write_perm);
    execute format('create policy "update with %s" on public.%I for update to authenticated using (app.has_perm(clinic_id, %L)) with check (app.has_perm(clinic_id, %L))', r.write_perm, r.tbl, r.write_perm, r.write_perm);
  end loop;
end;
$$;

-- Patients: own patients only, unless the user may see every patient.
create or replace function app.can_see_patient(c uuid, therapist uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select app.has_perm(c, 'patients.view') and (
    app.has_perm(c, 'patients.view_all')
    or therapist = app.my_membership_id(c)
  );
$$;
grant execute on function app.can_see_patient(uuid, uuid) to authenticated;

create policy "read patients" on public.patients for select to authenticated
  using (app.can_see_patient(clinic_id, primary_therapist_id) or app.has_perm(clinic_id, 'billing.view') and app.has_perm(clinic_id, 'patients.view_all'));
create policy "insert patients" on public.patients for insert to authenticated
  with check (app.has_perm(clinic_id, 'patients.edit'));
create policy "update patients" on public.patients for update to authenticated
  using (app.has_perm(clinic_id, 'patients.edit') and app.can_see_patient(clinic_id, primary_therapist_id))
  with check (app.has_perm(clinic_id, 'patients.edit'));

-- Clinical rows also require that the user can see the patient.
create or replace function app.can_see_patient_id(pid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.patients p where p.id = pid and app.can_see_patient(p.clinic_id, p.primary_therapist_id));
$$;
grant execute on function app.can_see_patient_id(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['patient_files','assessments','treatment_sessions','discharges','medical_history'] loop
    execute format('create policy "only visible patients" on public.%I as restrictive for all to authenticated using (app.can_see_patient_id(patient_id)) with check (app.can_see_patient_id(patient_id))', t);
  end loop;
end;
$$;

-- Activity log: read only, for people allowed to audit.
create policy "auditors read log" on public.audit_log for select to authenticated
  using (app.has_perm(clinic_id, 'audit.view'));

-- Counters are only touched through security definer functions.
-- (RLS on, no policies.)

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Any signed-in user can open a new clinic and becomes its owner.
create or replace function public.create_clinic(
  p_name_en text, p_name_ar text, p_currency text, p_country text, p_full_name_en text, p_full_name_ar text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if coalesce(trim(p_name_en), '') = '' then raise exception 'Clinic name is required'; end if;
  if (select count(*) from public.memberships where user_id = uid and is_owner) >= 5 then
    raise exception 'Too many clinics for one account';
  end if;
  insert into public.clinics (name_en, name_ar, currency, country, created_by)
  values (trim(p_name_en), nullif(trim(p_name_ar), ''), upper(coalesce(p_currency, 'EGP')), upper(coalesce(p_country, 'EG')), uid)
  returning id into c;
  insert into public.branches (clinic_id, name_en, name_ar) values (c, 'Main branch', 'الفرع الرئيسي');
  insert into public.memberships (clinic_id, user_id, full_name_en, full_name_ar, email, role_key, permissions, is_owner, home_route)
  values (c, uid, coalesce(nullif(trim(p_full_name_en), ''), 'Owner'), nullif(trim(p_full_name_ar), ''),
          (select email from auth.users where id = uid), 'manager',
          (select permissions from public.role_templates where key = 'manager'), true, '/dashboard');
  return c;
end;
$$;
revoke all on function public.create_clinic(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_clinic(text, text, text, text, text, text) to authenticated;

-- Co-sign a note.
create or replace function public.cosign_note(p_table text, p_id uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if p_table = 'treatment_sessions' then
    update public.treatment_sessions set status = 'cosigned' where id = p_id;
  elsif p_table = 'assessments' then
    update public.assessments set status = 'cosigned' where id = p_id;
  else
    raise exception 'Unknown note type';
  end if;
  if not found then raise exception 'Note not found or not allowed'; end if;
end;
$$;
revoke all on function public.cosign_note(text, uuid) from public, anon;
grant execute on function public.cosign_note(text, uuid) to authenticated;

-- Use one session of a patient's package.
create or replace function public.use_package_session(p_patient_package uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  update public.patient_packages set sessions_used = sessions_used + 1
  where id = p_patient_package and sessions_used < sessions_total and deleted_at is null
    and (expires_on is null or expires_on >= current_date);
  if not found then raise exception 'No sessions left on this package'; end if;
end;
$$;
revoke all on function public.use_package_session(uuid) from public, anon;
grant execute on function public.use_package_session(uuid) to authenticated;

-- Commission report: signed sessions per therapist in a month.
create or replace function public.commission_report(p_clinic uuid, p_month date)
returns table (membership_id uuid, full_name_en text, full_name_ar text, sessions bigint, billed numeric, commission_percent numeric, commission numeric, monthly_salary numeric)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.full_name_en, m.full_name_ar,
         count(s.id) as sessions,
         coalesce(sum(sv.price), 0) as billed,
         m.commission_percent,
         round(coalesce(sum(sv.price), 0) * m.commission_percent / 100, 2) as commission,
         m.monthly_salary
  from public.memberships m
  left join public.treatment_sessions s
    on s.author_id = m.id and s.deleted_at is null and s.status in ('signed','cosigned')
   and s.session_date >= date_trunc('month', p_month)::date
   and s.session_date < (date_trunc('month', p_month) + interval '1 month')::date
  left join public.appointments a on a.id = s.appointment_id
  left join public.services sv on sv.id = a.service_id
  where m.clinic_id = p_clinic and app.has_perm(p_clinic, 'payroll.view')
  group by m.id;
$$;
revoke all on function public.commission_report(uuid, date) from public, anon;
grant execute on function public.commission_report(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, files live under <clinic_id>/<patient_id>/...
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('patient-files', 'patient-files', false, 20971520,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-receipts', 'expense-receipts', false, 10485760,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

create or replace function app.path_clinic(p text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;
create or replace function app.path_patient(p text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p, '/', 2)::uuid;
exception when others then
  return null;
end;
$$;
grant execute on function app.path_clinic(text), app.path_patient(text) to authenticated;

create policy "patient files read" on storage.objects for select to authenticated
  using (bucket_id = 'patient-files' and app.has_perm(app.path_clinic(name), 'clinical.view')
         and app.can_see_patient_id(app.path_patient(name)));
create policy "patient files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'patient-files' and app.has_perm(app.path_clinic(name), 'clinical.edit')
              and app.can_see_patient_id(app.path_patient(name)));
create policy "receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'expense-receipts' and app.has_perm(app.path_clinic(name), 'expenses.view'));
create policy "receipts upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'expense-receipts' and app.has_perm(app.path_clinic(name), 'expenses.edit'));

-- ---------------------------------------------------------------------------
-- Lock down function execution and table privileges
-- ---------------------------------------------------------------------------
revoke all on all functions in schema app from public, anon;
grant execute on function app.is_member(uuid), app.has_perm(uuid, text), app.my_membership_id(uuid),
  app.can_see_patient(uuid, uuid), app.can_see_patient_id(uuid), app.path_clinic(text), app.path_patient(text)
  to authenticated;

revoke all on all tables in schema public from anon;
revoke delete on all tables in schema public from authenticated;
revoke insert, update on public.audit_log, public.clinic_counters, public.permission_catalog, public.role_templates from authenticated;
revoke insert on public.clinics from authenticated;
