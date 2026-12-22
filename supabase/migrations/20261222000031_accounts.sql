-- تصليح الحسابات.
--
-- المبدأ: الأرقام المحسوبة (ربح، مديونية، تقارير) بتتصلح لوحدها للشهور القديمة،
-- لأنها بتتحسب من الفواتير والدفعات نفسها. أما اللي حصل فعلًا — دفعة، مرتب
-- اتصرف، يوم اتقفل — فما بيتلمسش هنا. الفرق بيظهر لصاحب العيادة وهو يقرر.
--
-- اللي بيتعدّل في صفوف موجودة، وبس:
--   * payments.refund_kind لمرتجع اتدفع مكانه نفس المبلغ بعده
--   * invoices.status للفواتير اللي عليها مرتجع
--   * expenses.payroll_covered لمصروف «مرتبات» مطابق بالظبط لمرتب مصروف
-- ولا مبلغ واحد بيتغيّر.

-- ═══ ١) أعمدة جديدة ═══════════════════════════════════════════════════════
-- session: الباقة بتتحسب إيراد مع كل جلسة. sale: يوم البيع (الطريقة القديمة).
alter table public.clinics
  add column if not exists package_income_on text not null default 'session'
    check (package_income_on in ('session', 'sale'));

-- credit: المبلغ اتشال من الفاتورة. redo: المريض هيدفعه تاني (طريقة دفع غلط مثلًا).
alter table public.payments
  add column if not exists refund_kind text not null default 'credit'
    check (refund_kind in ('credit', 'redo'));

alter table public.invoices
  add column if not exists discount_reason text
    check (discount_reason in ('family', 'hardship', 'loyal', 'campaign', 'referral', 'complaint', 'other'));

-- cash: من الدرج. cash_outside: كاش من بره الدرج. فاضي: مصروف قديم أو من المخزن.
alter table public.expenses
  add column if not exists method text
    check (method in ('cash', 'cash_outside', 'card', 'instapay', 'vodafone_cash', 'bank_transfer')),
  add column if not exists payroll_covered boolean not null default false;

-- correction: تسوية فرق عن شهور قديمة (بالموجب للموظف، بالسالب عليه).
-- commission_accepted: صاحب العيادة شاف الفرق وقبل اللي اتصرف زي ما هو.
alter table public.payroll_entries
  add column if not exists correction numeric(12,2) not null default 0,
  add column if not exists commission_accepted boolean not null default false;

alter table public.cash_closings
  add column if not exists opening_cash numeric(12,2) check (opening_cash >= 0),
  add column if not exists left_in_drawer numeric(12,2) check (left_in_drawer >= 0),
  add column if not exists reopened_by uuid references public.memberships(id),
  add column if not exists reopen_reason text;

-- ═══ ٢) جداول جديدة ═══════════════════════════════════════════════════════
-- فلوس دخلت الدرج أو خرجت منه ومش إيراد ولا مصروف.
create table if not exists public.drawer_moves (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  moved_on date not null default current_date,
  direction text not null check (direction in ('in', 'out')),
  reason text not null check (reason in ('change', 'owner', 'bank', 'salary', 'advance', 'other')),
  amount numeric(12,2) not null check (amount > 0),
  note text check (length(note) <= 300),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists drawer_moves_day_idx on public.drawer_moves (clinic_id, moved_on);
create index if not exists drawer_moves_sync_idx on public.drawer_moves (clinic_id, updated_at);
create trigger touch_updated_at before update on public.drawer_moves
  for each row execute function app.touch_updated_at();
create trigger freeze_clinic_id before update on public.drawer_moves
  for each row execute function app.freeze_clinic_id();
create trigger audit_row after insert or update or delete on public.drawer_moves
  for each row execute function app.audit();
alter table public.drawer_moves enable row level security;
create policy "read with billing.view" on public.drawer_moves for select to authenticated
  using (app.has_perm(clinic_id, 'billing.view'));
create policy "insert with billing.edit" on public.drawer_moves for insert to authenticated
  with check (app.has_perm(clinic_id, 'billing.edit'));
create policy "take back with billing.edit" on public.drawer_moves for update to authenticated
  using (app.has_perm(clinic_id, 'billing.edit')) with check (app.has_perm(clinic_id, 'billing.edit'));
revoke all on public.drawer_moves from anon, authenticated;
grant select, insert on public.drawer_moves to authenticated;
grant update (deleted_at) on public.drawer_moves to authenticated;

-- شهر مقفول. الفتح بيسيب السطر موجود بسببه (deleted_at + السبب).
create table if not exists public.month_closings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  closed_by uuid references public.memberships(id),
  reopened_by uuid references public.memberships(id),
  reopen_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists month_closings_one on public.month_closings (clinic_id, month) where deleted_at is null;
create index if not exists month_closings_sync_idx on public.month_closings (clinic_id, updated_at);
create trigger touch_updated_at before update on public.month_closings
  for each row execute function app.touch_updated_at();
create trigger audit_row after insert or update or delete on public.month_closings
  for each row execute function app.audit();
alter table public.month_closings enable row level security;
create policy "read for money staff" on public.month_closings for select to authenticated
  using (app.has_perm(clinic_id, 'billing.view') or app.has_perm(clinic_id, 'expenses.view')
         or app.has_perm(clinic_id, 'payroll.view'));
revoke all on public.month_closings from anon, authenticated;
grant select on public.month_closings to authenticated;

-- ═══ ٣) المرتجع والمتبقي على الفاتورة ═════════════════════════════════════
create or replace function app.clinic_tz(c uuid)
returns text language sql stable security definer set search_path = ''
as $$ select coalesce((select timezone from public.clinics where id = c), 'Africa/Cairo') $$;

-- اللي اتشال من الفاتورة بمرتجع. لو المريض دفع تاني بعد المرتجع، اللي دفعه
-- بيرجع يتحسب، فالمتشال عمره ما يزيد عن الفرق الباقي.
create or replace function app.invoice_credit(p_invoice uuid)
returns numeric language sql stable security definer set search_path = ''
as $$
  select greatest(0, least(
           coalesce(sum(p.amount) filter (where p.kind = 'refund' and p.refund_kind = 'credit'), 0),
           i.patient_share - coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end)
             filter (where p.claim_id is null and p.method <> 'insurance'), 0)))
    from public.invoices i
    left join public.payments p on p.invoice_id = i.id and p.deleted_at is null
   where i.id = p_invoice
   group by i.id;
$$;

create or replace function app.refresh_invoice_status()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  inv uuid := coalesce(new.invoice_id, old.invoice_id);
  paid numeric := app.invoice_paid(inv);
  credit numeric := coalesce(app.invoice_credit(inv), 0);
begin
  update public.invoices set status = case
      when status = 'void' then 'void'
      when total > 0 and paid + credit >= total then 'paid'
      when paid > 0 then 'partially_paid'
      else 'issued' end
  where id = inv;
  return null;
end;
$$;

-- نفس الشرط القديم، بس المتشال بمرتجع مش مستحق.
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
         i.total, x.paid, i.total - x.credit - x.paid,
         greatest(coalesce(i.patient_share, i.total) - x.credit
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
    cross join lateral (select app.invoice_paid(i.id) as paid, coalesce(app.invoice_credit(i.id), 0) as credit) x
    join public.patients pt on pt.id = i.patient_id
    left join public.insurers ins on ins.id = i.insurer_id
    left join public.insurance_claims cl on cl.invoice_id = i.id and cl.deleted_at is null
   where i.clinic_id = p_clinic
     and i.deleted_at is null
     and i.status not in ('void', 'draft')
     and i.total - x.credit - x.paid > 0.004
     and app.has_perm(p_clinic, 'billing.view')
   order by i.issued_on;
$$;

-- المرتجع اتسجّل بنوع غلط؟ النوع بس بيتغيّر، والمبلغ والتاريخ زي ما هم.
create or replace function public.set_refund_kind(p_payment uuid, p_kind text)
returns void language plpgsql security definer set search_path = ''
as $$
declare p public.payments%rowtype;
begin
  select * into p from public.payments where id = p_payment and kind = 'refund' and deleted_at is null;
  if not found or not (app.has_perm(p.clinic_id, 'billing.discount') or app.has_perm(p.clinic_id, 'staff.manage')) then
    raise exception 'not_allowed';
  end if;
  if app.month_closed(p.clinic_id, (p.paid_at at time zone app.clinic_tz(p.clinic_id))::date) then
    raise exception 'This month is closed';
  end if;
  update public.payments set refund_kind = p_kind where id = p_payment;
end;
$$;

create index if not exists package_usages_package_idx on public.package_usages (patient_package_id);
create index if not exists patient_packages_invoice_idx on public.patient_packages (invoice_id);

-- ═══ ٤) الإيراد المستحق ═══════════════════════════════════════════════════
-- لكل فاتورة: كام منها العيادة استحقته فعلًا لحد يوم معيّن (قبل p_upto).
--   * من غير الضريبة: دي مش فلوس العيادة
--   * الخدمة تستحق يوم الفاتورة، والباقة مع كل جلسة بعد نصيبها من الخصم
--   * باقي الباقة يستحق لما تنتهي صلاحيتها
--   * المرتجع بياكل الأول من الجلسات اللي ما اتقدمتش، وبعدها من المستحق
-- إيراد أي شهر = المستحق لآخره ناقص المستحق لأوله.
create or replace function app.earned_by_invoice(p_clinic uuid, p_upto date)
returns table (invoice_id uuid, net numeric, earned numeric)
-- من غير السطر ده المخطِّط بيلف على كل الفواتير لكل فاتورة، وعيادة كبيرة تستنى دقايق
language sql stable security definer set search_path = '' set enable_nestloop = off set jit = off
as $$
  with cl as (
    select app.clinic_tz(p_clinic) as tz, (now() at time zone app.clinic_tz(p_clinic))::date as today,
           (select c.package_income_on from public.clinics c where c.id = p_clinic) as basis
  ), inv as (
    select i.id, i.items, i.total, i.patient_share, i.total - i.vat_amount as net,
           case when i.subtotal > 0 then (i.total - i.vat_amount) / i.subtotal else 0 end as factor
      from public.invoices i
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
             else 0 end as net
      from inv left join pay on pay.invoice_id = inv.id
  )
  select inv.id, kept.net,
         least(kept.net, inv.net - coalesce(waiting.value, 0))
    from inv join kept on kept.id = inv.id left join waiting on waiting.invoice_id = inv.id;
$$;

-- فلوس الشهر كلها في مكان واحد، عشان المرتبات والمراجعة ما يحسبوش بطريقتين.
create or replace function app.month_money(p_clinic uuid, p_month date)
returns table (sales numeric, manual numeric, deferred numeric, spend numeric, staff_cost numeric, profit numeric)
language plpgsql stable security definer set search_path = ''
as $$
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
             else m.monthly_salary + case m.commission_kind
               when 'percent_session' then round(coalesce(v.billed, 0) * m.commission_value / 100, 2)
               when 'fixed_session'   then coalesce(v.sessions, 0) * m.commission_value
               else 0 end end), 0)
    into staff_cost
    from public.memberships m
    left join app.session_value(p_clinic, p_month) v on v.membership_id = m.id
    left join public.payroll_entries pe
      on pe.membership_id = m.id and pe.period_month = m_start and pe.paid_on is not null and pe.deleted_at is null
   where m.clinic_id = p_clinic and m.commission_kind <> 'percent_profit' and (m.active or pe.id is not null);

  profit := sales + manual - spend - staff_cost;
  return next;
end;
$$;

-- ═══ ٥) كشف المرتبات ══════════════════════════════════════════════════════
drop function if exists public.payroll_report(uuid, date);
create function public.payroll_report(p_clinic uuid, p_month date)
returns table (
  membership_id uuid, full_name_en text, full_name_ar text,
  sessions bigint, billed numeric,
  commission_kind text, commission_value numeric, commission numeric,
  monthly_salary numeric,
  advance_outstanding numeric, advance_due numeric,
  clinic_revenue numeric, clinic_expenses numeric, clinic_profit numeric,
  clinic_collected numeric, clinic_uncollected numeric,
  clinic_manual numeric, clinic_deferred numeric, clinic_staff_cost numeric
)
language plpgsql stable security definer set search_path = ''
as $$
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
           when 'percent_session' then round(coalesce(v.billed, 0) * m.commission_value / 100, 2)
           when 'fixed_session'   then coalesce(v.sessions, 0) * m.commission_value
           when 'percent_profit'  then round(greatest(mm.profit, 0) * m.commission_value / 100, 2)
           else 0
         end,
         m.monthly_salary,
         adv.outstanding, least(adv.outstanding, adv.due),
         mm.sales + mm.manual, mm.spend, mm.profit,
         taken, owed,
         mm.manual, mm.deferred, mm.staff_cost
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

-- الشركاء اللي اتصرف لهم قبل كده: اتصرف كام، والمفروض كام.
create or replace function public.payroll_review(p_clinic uuid)
returns table (entry_id uuid, membership_id uuid, period_month date, paid numeric, should_be numeric, accepted boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.has_perm(p_clinic, 'payroll.view') then
    raise exception 'Not allowed to see pay';
  end if;
  return query
  with e as (
    select pe.*, m.commission_value as share
      from public.payroll_entries pe join public.memberships m on m.id = pe.membership_id
     where pe.clinic_id = p_clinic and pe.deleted_at is null and pe.paid_on is not null
       and m.commission_kind = 'percent_profit'
       and pe.period_month < date_trunc('month', now() at time zone app.clinic_tz(p_clinic))::date
  ), mon as (
    select d.period_month, mm.profit
      from (select distinct e.period_month from e) d
      cross join lateral app.month_money(p_clinic, d.period_month) mm
  )
  select e.id, e.membership_id, e.period_month, e.commission,
         round(greatest(mon.profit, 0) * e.share / 100, 2), e.commission_accepted
    from e join mon on mon.period_month = e.period_month
   order by e.period_month;
end;
$$;

-- ═══ ٦) الإقفال ═══════════════════════════════════════════════════════════
create or replace function app.month_closed(c uuid, d date)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.month_closings mc
         where mc.clinic_id = c and mc.month = date_trunc('month', d)::date and mc.deleted_at is null) $$;
create or replace function app.day_closed(c uuid, d date)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.cash_closings cc
         where cc.clinic_id = c and cc.closed_on = d and cc.deleted_at is null) $$;

create or replace function public.close_month(p_clinic uuid, p_month date)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (app.has_perm(p_clinic, 'staff.manage')
          or (app.has_perm(p_clinic, 'payroll.view') and app.has_perm(p_clinic, 'expenses.edit'))) then
    raise exception 'not_allowed';
  end if;
  if (date_trunc('month', p_month) + interval '1 month')::date > (now() at time zone app.clinic_tz(p_clinic))::date then
    raise exception 'This month has not ended yet';
  end if;
  insert into public.month_closings (clinic_id, month, closed_by)
  values (p_clinic, date_trunc('month', p_month)::date, app.my_membership_id(p_clinic));
end;
$$;

create or replace function public.reopen_month(p_clinic uuid, p_month date, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not app.has_perm(p_clinic, 'staff.manage') then raise exception 'not_allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write the reason for reopening'; end if;
  update public.month_closings
     set deleted_at = now(), reopened_by = app.my_membership_id(p_clinic), reopen_reason = btrim(p_reason)
   where clinic_id = p_clinic and month = date_trunc('month', p_month)::date and deleted_at is null;
end;
$$;

create or replace function public.reopen_day(p_clinic uuid, p_day date, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not app.has_perm(p_clinic, 'staff.manage') then raise exception 'not_allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write the reason for reopening'; end if;
  if app.month_closed(p_clinic, p_day) then raise exception 'This month is closed'; end if;
  update public.cash_closings
     set deleted_at = now(), reopened_by = app.my_membership_id(p_clinic), reopen_reason = btrim(p_reason)
   where clinic_id = p_clinic and closed_on = p_day and deleted_at is null;
end;
$$;

create or replace function public.reopen_payroll(p_entry uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare e public.payroll_entries%rowtype;
begin
  select * into e from public.payroll_entries where id = p_entry and deleted_at is null;
  if not found or not app.has_perm(e.clinic_id, 'staff.manage') then raise exception 'not_allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write the reason for reopening'; end if;
  if app.month_closed(e.clinic_id, e.period_month) then raise exception 'This month is closed'; end if;
  update public.payroll_entries set paid_on = null, notes = concat_ws(E'\n', notes, btrim(p_reason)) where id = p_entry;
end;
$$;

-- الإيراد اليدوي وحركة الدرج والمصروف الكاش بيتقفلوا مع اليوم، لأن الجرد حسبهم.
-- مصروف من بره الدرج بيتقفل مع الشهر بس، عشان فاتورة متأخرة ما تترفضش.
create or replace function app.guard_closed_money()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  col text := tg_argv[0];
  r jsonb; d date;
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and to_jsonb(new) - array['updated_at'] = to_jsonb(old) - array['updated_at'] then return new; end if;
  foreach r in array case when tg_op = 'UPDATE' then array[to_jsonb(old), to_jsonb(new)] else array[to_jsonb(new)] end loop
    d := (r ->> col)::date;
    if app.month_closed(new.clinic_id, d) then raise exception 'This month is closed'; end if;
    if tg_table_name = 'expenses' and (r ->> 'method') is distinct from 'cash' then continue; end if;
    if tg_op = 'UPDATE' and tg_table_name = 'expenses'
       and to_jsonb(new) - array['updated_at','payroll_covered'] = to_jsonb(old) - array['updated_at','payroll_covered'] then continue; end if;
    if app.day_closed(new.clinic_id, d) then raise exception 'This day is already closed'; end if;
  end loop;
  return new;
end;
$$;
create trigger guard_closed_money before insert or update on public.expenses
  for each row execute function app.guard_closed_money('spent_on');
create trigger guard_closed_money before insert or update on public.revenue_entries
  for each row execute function app.guard_closed_money('received_on');
create trigger guard_closed_money before insert or update on public.drawer_moves
  for each row execute function app.guard_closed_money('moved_on');

create or replace function app.guard_closed_invoice()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_table_name = 'payments' then
    if app.month_closed(new.clinic_id, (new.paid_at at time zone app.clinic_tz(new.clinic_id))::date) then
      raise exception 'This month is closed';
    end if;
  elsif (tg_op = 'INSERT' or (new.status = 'void' and old.status <> 'void')) and app.month_closed(new.clinic_id, new.issued_on) then
    raise exception 'This month is closed';
  end if;
  return new;
end;
$$;
create trigger guard_closed_month before insert on public.payments
  for each row execute function app.guard_closed_invoice();
create trigger guard_closed_month before insert or update on public.invoices
  for each row execute function app.guard_closed_invoice();

-- مرتب اتصرف ما بيتغيّرش. التسوية بتتعمل في الشهر اللي بعده.
create or replace function app.guard_paid_payroll()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  keep text[] := array['updated_at', 'paid_on', 'commission_accepted', 'notes'];
  closed boolean;
begin
  if current_user <> 'authenticated' then return new; end if;
  closed := app.month_closed(new.clinic_id, new.period_month);
  if tg_op = 'INSERT' then
    if closed then raise exception 'This month is closed'; end if;
    return new;
  end if;
  if to_jsonb(new) - keep is distinct from to_jsonb(old) - keep then
    if old.paid_on is not null then raise exception 'This salary is already paid'; end if;
    if closed then raise exception 'This month is closed'; end if;
  end if;
  if old.paid_on is not null then new.paid_on := old.paid_on; end if;
  return new;
end;
$$;
create trigger guard_paid_payroll before insert or update on public.payroll_entries
  for each row execute function app.guard_paid_payroll();

-- ═══ ٧) الدرج ═════════════════════════════════════════════════════════════
-- الاستقبال بيقفل الدرج ومش شايف المصروفات، فالمتوقع بييجي من هنا جاهز.
create or replace function public.drawer_day(p_clinic uuid, p_day date)
returns table (opening numeric, income numeric, spent numeric, moved_in numeric, moved_out numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare tz text := app.clinic_tz(p_clinic);
begin
  if not app.has_perm(p_clinic, 'billing.view') then raise exception 'not_allowed'; end if;
  return query select
    coalesce((select cc.left_in_drawer from public.cash_closings cc
               where cc.clinic_id = p_clinic and cc.deleted_at is null and cc.closed_on < p_day
               order by cc.closed_on desc limit 1), 0),
    coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end) from public.payments p
               where p.clinic_id = p_clinic and p.deleted_at is null and p.method = 'cash'
                 and (p.paid_at at time zone tz)::date = p_day), 0)
      + coalesce((select sum(r.amount) from public.revenue_entries r
               where r.clinic_id = p_clinic and r.deleted_at is null and r.method = 'cash' and r.received_on = p_day), 0),
    coalesce((select sum(e.amount) from public.expenses e
               where e.clinic_id = p_clinic and e.deleted_at is null and e.method = 'cash' and e.spent_on = p_day), 0),
    coalesce((select sum(d.amount) from public.drawer_moves d
               where d.clinic_id = p_clinic and d.deleted_at is null and d.direction = 'in' and d.moved_on = p_day), 0),
    coalesce((select sum(d.amount) from public.drawer_moves d
               where d.clinic_id = p_clinic and d.deleted_at is null and d.direction = 'out' and d.moved_on = p_day), 0);
end;
$$;

-- النسخة الجديدة بتبعت الرصيد الافتتاحي، فالفرق بيتحسب هنا مش على الجهاز.
-- نسخة قديمة لسه مفتوحة على جهاز بتقفل زي ما كانت بالظبط.
create or replace function app.stamp_cash_closing()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare d record;
begin
  new.closed_by := app.my_membership_id(new.clinic_id);
  if new.opening_cash is not null and new.closed_by is not null then
    select * into d from public.drawer_day(new.clinic_id, new.closed_on);
    new.difference := new.counted_cash - (new.opening_cash + d.income - d.spent + d.moved_in - d.moved_out);
  end if;
  return new;
end;
$$;

-- ═══ ٨) البيانات القديمة ══════════════════════════════════════════════════
-- مرتجع اتدفع مكانه نفس المبلغ بعده = تصحيح طريقة دفع، مش خصم من الفاتورة.
update public.payments r set refund_kind = 'redo'
 where r.kind = 'refund' and r.deleted_at is null and exists (
   select 1 from public.payments p where p.invoice_id = r.invoice_id and p.kind = 'payment'
      and p.deleted_at is null and p.amount = r.amount and p.paid_at > r.paid_at);

update public.invoices i set status = 'paid'
 where i.deleted_at is null and i.status in ('issued', 'partially_paid') and i.total > 0
   and exists (select 1 from public.payments p where p.invoice_id = i.id and p.kind = 'refund' and p.deleted_at is null)
   and app.invoice_paid(i.id) + app.invoice_credit(i.id) >= i.total;

-- مصروف تحت «المرتبات» بنفس صافي مرتب مصروف (أو إجمالي مرتبات الشهر) بالقرش،
-- وتاريخه قريب من يوم الصرف: نفس الفلوس مكتوبة مرتين. مطابقة واحد لواحد،
-- وأي حاجة مش مطابقة بتتساب وصاحب العيادة هو اللي يعلّم عليها.
with net as (
  select pe.id::text as key, pe.clinic_id, pe.paid_on,
         pe.base_salary + pe.commission + pe.bonus - pe.deductions - pe.advance_deduction as amount
    from public.payroll_entries pe where pe.paid_on is not null and pe.deleted_at is null
), target as (
  select * from net
  union all
  select 'all' || paid_on, clinic_id, paid_on, sum(amount) from net group by clinic_id, paid_on having count(*) > 1
), pair as (
  select e.id as expense_id, t.key,
         row_number() over (partition by e.id order by abs(e.spent_on - t.paid_on), t.key) as a,
         count(*) over (partition by t.key) as claimants,
         count(*) over (partition by e.id) as choices
    from public.expenses e
    join public.expense_categories c on c.id = e.category_id and (c.name_en ilike 'salar%' or c.name_ar like '%مرتبات%')
    join target t on t.clinic_id = e.clinic_id and t.amount = e.amount and abs(e.spent_on - t.paid_on) <= 7
   where e.deleted_at is null and t.amount > 0
)
update public.expenses e set payroll_covered = true
  from pair where pair.expense_id = e.id and pair.a = 1 and pair.claimants = 1 and pair.choices = 1;

-- ═══ ٩) الصلاحيات على الدوال ══════════════════════════════════════════════
revoke all on function app.clinic_tz(uuid), app.invoice_credit(uuid), app.earned_by_invoice(uuid, date),
  app.month_money(uuid, date), app.month_closed(uuid, date), app.day_closed(uuid, date),
  app.stamp_cash_closing(), app.guard_closed_money(), app.guard_closed_invoice(), app.guard_paid_payroll()
  from public, anon, authenticated;
-- دول بيتنادوا من triggers بتشتغل بصلاحية المستخدم نفسه، وبيرجّعوا «مقفول أو لأ» بس
grant execute on function app.clinic_tz(uuid), app.month_closed(uuid, date), app.day_closed(uuid, date) to authenticated;
revoke all on function public.payroll_report(uuid, date), public.payroll_review(uuid), public.collections_report(uuid),
  public.set_refund_kind(uuid, text), public.close_month(uuid, date), public.reopen_month(uuid, date, text),
  public.reopen_day(uuid, date, text), public.reopen_payroll(uuid, text), public.drawer_day(uuid, date)
  from public, anon;
grant execute on function public.payroll_report(uuid, date), public.payroll_review(uuid), public.collections_report(uuid),
  public.set_refund_kind(uuid, text), public.close_month(uuid, date), public.reopen_month(uuid, date, text),
  public.reopen_day(uuid, date, text), public.reopen_payroll(uuid, text), public.drawer_day(uuid, date)
  to authenticated;
