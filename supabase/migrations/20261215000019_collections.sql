-- What was invoiced, what came in, and who still owes.
--
-- Profit is worked out from the invoices a month issued, which is the right
-- basis for a share of it: the work was done and the clinic earned it. But an
-- invoice is not cash, and a partner paid on profit should be able to see the
-- gap without being told about it. So the payroll view now carries the month's
-- collection beside its revenue, and the debt itself is listed by who owes it.

-- ---------------------------------------------------------------------------
-- 1. What has actually been paid against one invoice
-- ---------------------------------------------------------------------------
-- A refund is money going back out, so it reduces what was collected.
create or replace function app.invoice_paid(p_invoice uuid)
returns numeric language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end), 0)
    from public.payments p
   where p.invoice_id = p_invoice and p.deleted_at is null;
$$;
revoke all on function app.invoice_paid(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Every invoice still owing something, and who owes it
-- ---------------------------------------------------------------------------
-- Split by who the debt sits with, because chasing a patient and chasing an
-- insurer are different jobs done by different people. A void invoice is not a
-- debt, and a draft was never sent.
create or replace function public.collections_report(p_clinic uuid)
returns table (
  invoice_id uuid, number text, issued_on date, days_old int,
  patient_id uuid, patient_name_en text, patient_name_ar text, patient_phone text,
  insurer_id uuid, insurer_name_en text, insurer_name_ar text,
  total numeric, collected numeric, outstanding numeric,
  owed_by_patient numeric, owed_by_insurer numeric,
  claim_status text, next_due_on date
)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.number, i.issued_on,
         (current_date - i.issued_on)::int,
         pt.id, pt.first_name_en || ' ' || pt.last_name_en,
         coalesce(pt.first_name_ar || ' ' || pt.last_name_ar, ''),
         pt.phone,
         ins.id, ins.name_en, ins.name_ar,
         i.total,
         app.invoice_paid(i.id),
         i.total - app.invoice_paid(i.id),
         -- the patient's own share, less whatever they have already paid, never
         -- below zero: an over-payment on one side is not a debt on the other
         greatest(coalesce(i.patient_share, i.total)
                  - coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end)
                                from public.payments p
                               where p.invoice_id = i.id and p.deleted_at is null and p.claim_id is null), 0), 0),
         greatest(coalesce(i.insurer_share, 0)
                  - coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end)
                                from public.payments p
                               where p.invoice_id = i.id and p.deleted_at is null and p.claim_id is not null), 0), 0),
         cl.status,
         (select min(inst.due_on) from public.installments inst
           where inst.invoice_id = i.id and inst.payment_id is null and inst.deleted_at is null)
    from public.invoices i
    join public.patients pt on pt.id = i.patient_id
    left join public.insurers ins on ins.id = i.insurer_id
    left join public.insurance_claims cl on cl.invoice_id = i.id and cl.deleted_at is null
   where i.clinic_id = p_clinic
     and i.deleted_at is null
     and i.status not in ('void', 'draft')
     and i.total - app.invoice_paid(i.id) > 0.004
     and app.has_perm(p_clinic, 'billing.view')
   order by i.issued_on;
$$;
revoke all on function public.collections_report(uuid) from public, anon;
grant execute on function public.collections_report(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The month's collection, beside the month's revenue
-- ---------------------------------------------------------------------------
-- Same report, two columns more: of what this month invoiced, how much has come
-- in. Profit is still worked out from the invoices, so nobody's share moves;
-- the figures only say how much of it is cash yet.
drop function if exists public.payroll_report(uuid, date);
create function public.payroll_report(p_clinic uuid, p_month date)
returns table (
  membership_id uuid, full_name_en text, full_name_ar text,
  sessions bigint, billed numeric,
  commission_kind text, commission_value numeric, commission numeric,
  monthly_salary numeric,
  advance_outstanding numeric, advance_due numeric,
  clinic_revenue numeric, clinic_expenses numeric, clinic_profit numeric,
  clinic_collected numeric, clinic_uncollected numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  m_start date := date_trunc('month', p_month)::date;
  m_end   date := (date_trunc('month', p_month) + interval '1 month')::date;
  revenue numeric := 0;
  taken   numeric := 0;
  spend   numeric := 0;
  others  numeric := 0;
  profit  numeric := 0;
begin
  if not app.has_perm(p_clinic, 'payroll.view') then
    raise exception 'Not allowed to see pay';
  end if;

  select coalesce(sum(i.total), 0),
         coalesce(sum(app.invoice_paid(i.id)), 0)
    into revenue, taken
    from public.invoices i
   where i.clinic_id = p_clinic and i.deleted_at is null
     and i.status not in ('void', 'draft')
     and i.issued_on >= m_start and i.issued_on < m_end;

  select coalesce(sum(e.amount), 0) into spend
    from public.expenses e
   where e.clinic_id = p_clinic and e.deleted_at is null
     and e.spent_on >= m_start and e.spent_on < m_end;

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
           when 'percent_profit'  then round(greatest(profit, 0) * m.commission_value / 100, 2)
           else 0
         end,
         m.monthly_salary,
         adv.outstanding,
         least(adv.outstanding, adv.due),
         revenue, spend, profit,
         taken, revenue - taken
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
