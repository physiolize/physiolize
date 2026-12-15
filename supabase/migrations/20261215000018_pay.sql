-- Commission that fits how a clinic actually pays, and advances against salary.
--
-- Commission was one thing only: a percentage of the service price of every
-- session a therapist signed. Three real arrangements did not fit:
--   * a flat amount per session, regardless of what the session was billed at;
--   * a session taken from a package, whose worth is the package price divided
--     by the sessions it holds, not the list price of a single visit;
--   * a partner, who is paid a share of what the clinic made, not of what they
--     personally treated.
--
-- An advance is money handed over before payday and taken back from it. The
-- clinic decides per advance whether it comes out of the next salary whole or
-- in monthly instalments.

-- ---------------------------------------------------------------------------
-- 1. How this person is paid commission
-- ---------------------------------------------------------------------------
alter table public.memberships
  add column if not exists commission_kind text not null default 'percent_session'
    check (commission_kind in ('none', 'percent_session', 'fixed_session', 'percent_profit')),
  add column if not exists commission_value numeric(12,2) not null default 0
    check (commission_value >= 0);

-- Carry the existing arrangement over exactly: nobody's pay changes because of
-- this migration.
update public.memberships
   set commission_value = commission_percent,
       commission_kind  = case when commission_percent > 0 then 'percent_session' else 'none' end
 where commission_value = 0 and commission_kind = 'percent_session';

-- A percentage is a percentage, whichever of the two it is.
alter table public.memberships drop constraint if exists memberships_commission_value_sane;
alter table public.memberships add constraint memberships_commission_value_sane check (
  commission_kind not in ('percent_session', 'percent_profit') or commission_value <= 100
);

-- Pay is private, like the salary beside it: no column grant, so these reach
-- only the people who may run payroll, through staff_pay() below.
-- the shape changes, so the old one goes first
drop function if exists public.staff_pay(uuid);
create function public.staff_pay(p_clinic uuid)
returns table (membership_id uuid, monthly_salary numeric, commission_percent numeric,
               commission_kind text, commission_value numeric)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.monthly_salary, m.commission_percent, m.commission_kind, m.commission_value
  from public.memberships m
  where m.clinic_id = p_clinic
    and (app.has_perm(p_clinic, 'payroll.view') or app.has_perm(p_clinic, 'staff.manage'));
$$;
revoke all on function public.staff_pay(uuid) from public, anon;
grant execute on function public.staff_pay(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Advances
-- ---------------------------------------------------------------------------
create table public.staff_advances (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  given_on date not null default current_date,
  -- 'full_next': all of it comes off the next payroll.
  -- 'instalments': instalment_amount comes off each month until it is repaid.
  repay_kind text not null default 'instalments'
    check (repay_kind in ('full_next', 'instalments')),
  instalment_amount numeric(12,2) not null default 0 check (instalment_amount >= 0),
  note text,
  author_id uuid references public.memberships(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- an instalment plan needs an instalment
  constraint staff_advances_instalment_set check (
    repay_kind <> 'instalments' or instalment_amount > 0
  )
);
create index staff_advances_member_idx on public.staff_advances (membership_id);
create index staff_advances_clinic_idx on public.staff_advances (clinic_id, given_on);

-- What has already been taken back, month by month.
alter table public.payroll_entries
  add column if not exists advance_deduction numeric(12,2) not null default 0
    check (advance_deduction >= 0);

create trigger touch_updated_at before update on public.staff_advances
  for each row execute function app.touch_updated_at();
create trigger audit_row after insert or update or delete on public.staff_advances
  for each row execute function app.audit();
create trigger freeze_clinic_id before update on public.staff_advances
  for each row execute function app.freeze_clinic_id();

alter table public.staff_advances enable row level security;

-- Advances are pay, so they follow the pay permission, and only the people who
-- run payroll may hand one out.
create policy "read with payroll.view" on public.staff_advances for select to authenticated
  using (app.has_perm(clinic_id, 'payroll.view'));
create policy "insert with staff.manage" on public.staff_advances for insert to authenticated
  with check (app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'expenses.edit'));
create policy "update with staff.manage" on public.staff_advances for update to authenticated
  using (app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'expenses.edit'))
  with check (app.has_perm(clinic_id, 'staff.manage') or app.has_perm(clinic_id, 'expenses.edit'));

-- An advance belongs to somebody in this clinic.
create or replace function app.check_advance_member()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.memberships m
                  where m.id = new.membership_id and m.clinic_id = new.clinic_id) then
    raise exception 'That person does not work at this clinic';
  end if;
  return new;
end;
$$;
create trigger check_advance_member before insert or update of membership_id, clinic_id
  on public.staff_advances for each row execute function app.check_advance_member();

-- ---------------------------------------------------------------------------
-- 3. What a session was worth
-- ---------------------------------------------------------------------------
-- Commission is earned when a signed session is attributed to the therapist who
-- gave it, and it is worth what that session was billed at. A session taken out
-- of a package is worth the package divided by the sessions it holds, not the
-- list price of a single visit, or a package of ten would pay commission ten
-- times over at the single-visit rate.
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
   group by s.author_id;
$$;

-- ---------------------------------------------------------------------------
-- 4. Payroll for a month, every rule applied
-- ---------------------------------------------------------------------------
-- A partner is paid a share of what the clinic made, and what the clinic made
-- is what is left after everybody else has been paid. Working that out inside
-- the same query would be circular, so it is done in order: the clinic's
-- takings, less its expenses, less the pay of everyone who is not a partner.
-- Partners then share what remains. A partner's share therefore shrinks when
-- the month was expensive, which is what a share of the profit means.
create or replace function public.payroll_report(p_clinic uuid, p_month date)
returns table (
  membership_id uuid, full_name_en text, full_name_ar text,
  sessions bigint, billed numeric,
  commission_kind text, commission_value numeric, commission numeric,
  monthly_salary numeric,
  advance_outstanding numeric, advance_due numeric,
  clinic_revenue numeric, clinic_expenses numeric, clinic_profit numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  m_start date := date_trunc('month', p_month)::date;
  m_end   date := (date_trunc('month', p_month) + interval '1 month')::date;
  revenue numeric := 0;
  spend   numeric := 0;
  others  numeric := 0;
  profit  numeric := 0;
begin
  if not app.has_perm(p_clinic, 'payroll.view') then
    raise exception 'Not allowed to see pay';
  end if;

  select coalesce(sum(i.total), 0) into revenue
    from public.invoices i
   where i.clinic_id = p_clinic and i.deleted_at is null
     and i.issued_on >= m_start and i.issued_on < m_end;

  select coalesce(sum(e.amount), 0) into spend
    from public.expenses e
   where e.clinic_id = p_clinic and e.deleted_at is null
     and e.spent_on >= m_start and e.spent_on < m_end;

  -- everybody who is not a partner, paid first
  select coalesce(sum(
           m.monthly_salary
           + case m.commission_kind
               when 'percent_session' then round(coalesce(v.billed, 0) * m.commission_value / 100, 2)
               when 'fixed_session'   then coalesce(v.sessions, 0) * m.commission_value
               else 0
             end), 0)
    into others
    from public.memberships m
    left join app.session_value(p_clinic, p_month) v on v.membership_id = m.id
   where m.clinic_id = p_clinic and m.active and m.commission_kind <> 'percent_profit';

  profit := revenue - spend - others;

  return query
  select m.id, m.full_name_en, m.full_name_ar,
         coalesce(v.sessions, 0),
         coalesce(v.billed, 0),
         m.commission_kind,
         m.commission_value,
         case m.commission_kind
           when 'percent_session' then round(coalesce(v.billed, 0) * m.commission_value / 100, 2)
           when 'fixed_session'   then coalesce(v.sessions, 0) * m.commission_value
           -- a loss is not shared: a partner is never asked to pay the clinic
           when 'percent_profit'  then round(greatest(profit, 0) * m.commission_value / 100, 2)
           else 0
         end,
         m.monthly_salary,
         adv.outstanding,
         -- what this month should take back, never more than is still owed
         least(adv.outstanding, adv.due),
         revenue, spend, profit
    from public.memberships m
    left join app.session_value(p_clinic, p_month) v on v.membership_id = m.id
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
$$;
revoke all on function public.payroll_report(uuid, date) from public, anon;
grant execute on function public.payroll_report(uuid, date) to authenticated;
revoke all on function app.session_value(uuid, date) from public, anon, authenticated;
