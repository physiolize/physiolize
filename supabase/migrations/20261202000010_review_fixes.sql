-- Fixes from the comprehensive review (December 2026).
-- Each block names the finding it closes.

-- ---------------------------------------------------------------------------
-- F-01: one staff record per email in a clinic.
-- Duplicates made by repeated invite clicks are switched off first, keeping the oldest
-- (or the one already linked to an account).
-- ---------------------------------------------------------------------------
with ranked as (
  select id, row_number() over (
           partition by clinic_id, lower(btrim(email))
           order by (user_id is not null) desc, is_owner desc, created_at) as n
  from public.memberships
  where active and email is not null and btrim(email) <> ''
)
update public.memberships m set active = false, updated_at = now()
from ranked r where r.id = m.id and r.n > 1;

create unique index if not exists memberships_one_email_per_clinic
  on public.memberships (clinic_id, lower(btrim(email)))
  where active and email is not null and btrim(email) <> '';

-- SK-14: people added through the app are never linked to an existing account directly.
-- Only the invite function (service role) links an account.
create or replace function app.unlinked_new_membership()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    new.user_id := null;
  end if;
  return new;
end;
$$;
drop trigger if exists unlinked_new_membership on public.memberships;
create trigger unlinked_new_membership before insert on public.memberships
  for each row execute function app.unlinked_new_membership();

-- Invited people must set a password once. The app clears the flag through this call.
create or replace function public.password_set()
returns void language sql security definer set search_path = ''
as $$
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'must_set_password'
  where id = auth.uid();
$$;
revoke all on function public.password_set() from public, anon;
grant execute on function public.password_set() to authenticated;

-- ---------------------------------------------------------------------------
-- F-03: a status change alone (check in, done) never re-checks overlaps, and visits booked
-- on purpose with "book anyway" do not block the visits that were there first.
-- ---------------------------------------------------------------------------
create or replace function app.therapist_busy(c uuid, th uuid, appt uuid, s timestamptz, e timestamptz)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.appointments a
    where a.clinic_id = c and a.therapist_id = th and a.id <> appt
      and a.deleted_at is null and a.status in ('scheduled','checked_in')
      and not coalesce(a.allow_overlap, false)
      and a.starts_at < e and a.ends_at > s);
$$;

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
     and new.therapist_id is not distinct from old.therapist_id
     and old.status in ('scheduled','checked_in') and old.deleted_at is null then
    return new;
  end if;
  if app.therapist_busy(new.clinic_id, new.therapist_id, new.id, new.starts_at, new.ends_at) then
    raise exception 'This therapist is already booked at this time';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- F-09: a payment can not be more than what is still due on the invoice.
-- ---------------------------------------------------------------------------
create or replace function app.check_payment_not_over()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  due numeric;
  paid numeric;
begin
  if current_user <> 'authenticated' or new.kind = 'refund' then return new; end if;
  select i.total into due from public.invoices i where i.id = new.invoice_id;
  select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0) into paid
    from public.payments where invoice_id = new.invoice_id and deleted_at is null;
  if new.amount > coalesce(due, 0) - paid + 0.005 then
    raise exception 'The payment is more than what is due';
  end if;
  return new;
end;
$$;
drop trigger if exists check_payment_not_over on public.payments;
create trigger check_payment_not_over before insert on public.payments
  for each row execute function app.check_payment_not_over();

-- ---------------------------------------------------------------------------
-- F-10: no new clinical notes or bookings for a discharged patient until re-admitted.
-- ---------------------------------------------------------------------------
create or replace function app.patient_not_discharged()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_table_name = 'appointments' and tg_op = 'UPDATE' then return new; end if;
  if exists (select 1 from public.patients p where p.id = new.patient_id and p.status = 'discharged') then
    raise exception 'This patient is discharged';
  end if;
  return new;
end;
$$;
drop trigger if exists patient_not_discharged on public.treatment_sessions;
create trigger patient_not_discharged before insert on public.treatment_sessions
  for each row execute function app.patient_not_discharged();
drop trigger if exists patient_not_discharged on public.assessments;
create trigger patient_not_discharged before insert on public.assessments
  for each row execute function app.patient_not_discharged();
drop trigger if exists patient_not_discharged on public.appointments;
create trigger patient_not_discharged before insert on public.appointments
  for each row execute function app.patient_not_discharged();

-- ---------------------------------------------------------------------------
-- F-13: stock can not go below zero.
-- ---------------------------------------------------------------------------
create or replace function app.apply_inventory_movement()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  left_qty numeric;
begin
  update public.inventory_items set quantity = quantity + new.change
  where id = new.item_id and clinic_id = new.clinic_id
  returning quantity into left_qty;
  if not found then
    raise exception 'Item does not belong to this clinic';
  end if;
  if left_qty < 0 then
    raise exception 'Not enough stock';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- F-16: whoever may see payroll and record expenses (the accountant) may record payroll.
-- ---------------------------------------------------------------------------
drop policy if exists "insert with staff.manage" on public.payroll_entries;
drop policy if exists "update with staff.manage" on public.payroll_entries;
create policy "payroll writers insert" on public.payroll_entries for insert to authenticated
  with check (app.has_perm(clinic_id, 'staff.manage')
              or (app.has_perm(clinic_id, 'payroll.view') and app.has_perm(clinic_id, 'expenses.edit')));
create policy "payroll writers update" on public.payroll_entries for update to authenticated
  using (app.has_perm(clinic_id, 'staff.manage')
         or (app.has_perm(clinic_id, 'payroll.view') and app.has_perm(clinic_id, 'expenses.edit')))
  with check (app.has_perm(clinic_id, 'staff.manage')
              or (app.has_perm(clinic_id, 'payroll.view') and app.has_perm(clinic_id, 'expenses.edit')));

-- ---------------------------------------------------------------------------
-- SK-08: a clinic can not mark itself as the sample clinic, or change who created it.
-- ---------------------------------------------------------------------------
create or replace function app.guard_clinic_columns()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (new.is_demo is distinct from old.is_demo
     or new.created_by is distinct from old.created_by) then
    raise exception 'This setting cannot be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_clinic_columns on public.clinics;
create trigger guard_clinic_columns before update on public.clinics
  for each row execute function app.guard_clinic_columns();

-- ---------------------------------------------------------------------------
-- SK-17: a new patient record needs the patient's consent, on the server too.
-- ---------------------------------------------------------------------------
create or replace function app.patient_consent()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user = 'authenticated' and new.consent_given_at is null then
    raise exception 'Patient consent is required';
  end if;
  return new;
end;
$$;
drop trigger if exists patient_consent on public.patients;
create trigger patient_consent before insert on public.patients
  for each row execute function app.patient_consent();

-- ---------------------------------------------------------------------------
-- SK-22: no table-level shortcuts around row security.
-- ---------------------------------------------------------------------------
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on public.clinic_subscriptions from anon;
alter default privileges in schema public revoke all on tables from anon;
