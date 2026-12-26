-- الدفاتر: القيود اليومية والقوايم المالية بتتجمّع لوحدها من الفواتير والدفعات والمصروفات والمرتبات.
-- اللي هنا هو اللي السيستم ما يقدرش يعرفه لوحده:
--   • أرصدة البداية، وفلوس صاحب المركز اللي حطها أو سحبها، والأجهزة، والقروض، وأي قيد المحاسب عايز يكتبه
--   • المرتب أو السلفة اتدفعت منين
--   • بيانات المركز الرسمية اللي بتطلع أعلى التقارير (السجل التجاري والترخيص ومين بيوقّع)
-- مفيش أي صف موجود بيتعدّل، ومفيش أي حساب قديم بيتغيّر.

-- زي تحديث 33: بيحجز كل الجداول اللي هيلمسها مرة واحدة، ولو حد بيحفظ في اللحظة دي بيستناه ويجرّب تاني، فمحدش بيترفض حفظه.
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds';
begin
  loop
    begin
      set local lock_timeout = '40ms';
      lock table public.audit_log, public.clinics, public.payroll_entries, public.staff_advances in access exclusive mode;
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

-- ---------------------------------------------------------------- 1) اتدفعت منين
-- نفس كلام المصروفات: cash من الدرج، cash_outside كاش من بره الدرج. فاضي = مش مكتوب، وبيتحسب كاش من بره الدرج.
alter table public.payroll_entries add column paid_from text check (paid_from in ('cash', 'cash_outside', 'bank_transfer', 'instapay', 'vodafone_cash'));
alter table public.staff_advances add column paid_from text check (paid_from in ('cash', 'cash_outside', 'bank_transfer', 'instapay', 'vodafone_cash'));

-- البيانات الرسمية على التقارير المطبوعة: name_ar وname_en الاسم القانوني، form الشكل القانوني، register_no وregister_office السجل التجاري، tax_office المأمورية،
-- licence_no ترخيص وزارة الصحة، owner وmanager وaccountant وauditor وauditor_no اللي بيوقّعوا. اللي بيعدّل إعدادات المركز هو اللي بيكتبها.
alter table public.clinics add column legal jsonb not null default '{}' check (jsonb_typeof(legal) = 'object' and length(legal::text) <= 4000);

-- مرتب اتصرف ما بيتغيّرش. «اتدفع منين» بس ينفع يتصلّح بعدها.
create or replace function app.guard_paid_payroll()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  keep text[] := array['updated_at', 'paid_on', 'commission_accepted', 'notes', 'paid_from'];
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

-- ---------------------------------------------------------------- 2) الحركات اللي بتتكتب بالإيد
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  entry_on date not null default current_date,
  kind text not null check (kind in ('opening', 'put_in', 'take_out', 'transfer', 'asset', 'loan_in', 'loan_out', 'bill', 'bill_paid', 'tax', 'manual')),
  note text check (length(note) <= 300),
  -- [{"account": "bank", "debit": 500}, {"account": "capital", "credit": 500}]
  lines jsonb not null,
  -- الجهاز: life عدد شهور العمر، salvage قيمته في الآخر، out_on وout_for لو اتباع أو خرج. القرض: months عدد أقساطه الشهرية
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object' and length(meta::text) <= 2000),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index ledger_one_opening on public.ledger_entries (clinic_id) where kind = 'opening' and deleted_at is null;
create index ledger_entries_sync_idx on public.ledger_entries (clinic_id, updated_at);

-- الحسابات اللي ليها تفاصيل في السيستم (مرضى، تأمين، باقات، مخزن) ما بيتكتبش عليها بالإيد، عشان الإجمالي يفضل مطابق للتفاصيل
create function app.ledger_account_ok(c uuid, a text, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select a in ('safe', 'bank', 'wallet', 'bills', 'loans', 'vat', 'salaries', 'capital', 'owner', 'other_income', 'interest', 'tax')
      or (a = 'drawer' and p_kind = 'opening') or (a = 'assets' and p_kind = 'asset')
      or (a ~ '^x:[0-9a-f-]{36}$' and exists (select 1 from public.expense_categories k where k.id::text = substr(a, 3) and k.clinic_id = c));
$$;

create function app.guard_ledger_entry() returns trigger
language plpgsql set search_path = '' as $$
declare l jsonb; d numeric; k numeric; td numeric := 0; tk numeric := 0; n int := 0; cost numeric := 0;
begin
  if jsonb_typeof(new.lines) is distinct from 'array' then raise exception 'The entry does not balance'; end if;
  for l in select * from jsonb_array_elements(new.lines) loop
    n := n + 1; d := coalesce((l ->> 'debit')::numeric, 0); k := coalesce((l ->> 'credit')::numeric, 0);
    if d < 0 or k < 0 or (d > 0) = (k > 0) or round(d, 2) <> d or round(k, 2) <> k then raise exception 'Every line needs one amount'; end if;
    if app.ledger_account_ok(new.clinic_id, l ->> 'account', new.kind) is not true then raise exception 'Unknown account'; end if;
    if l ->> 'account' = 'assets' then cost := cost + d; end if;
    td := td + d; tk := tk + k;
  end loop;
  if n not between 2 and 40 or td <> tk or td <= 0 then raise exception 'The entry does not balance'; end if;
  if new.kind = 'asset' and (cost <= 0 or coalesce((new.meta ->> 'life')::int, 0) not between 1 and 600 or coalesce((new.meta ->> 'salvage')::numeric, 0) not between 0 and cost
     or (new.meta ->> 'out_on')::date < new.entry_on or coalesce((new.meta ->> 'out_for')::numeric, 0) < 0
     or coalesce(new.meta ->> 'out_to', 'safe') not in ('safe', 'bank', 'wallet')) then
    raise exception 'The device needs a price and a working life';
  end if;
  if new.meta ? 'months' and (new.kind not in ('opening', 'loan_in') or (new.meta ->> 'months')::int not between 1 and 600) then raise exception 'The number of instalments is not right'; end if;
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then new.created_by := (select auth.uid()); else new.created_by := old.created_by; end if;
    if new.entry_on > (now() at time zone app.clinic_tz(new.clinic_id))::date then raise exception 'The date has not come yet'; end if;
    -- جهاز اتشرى في شهر اتقفل: ينفع يتكتب إنه اتباع أو خرج من الخدمة، ومفيش حاجة تانية فيه بتتغيّر
    if (app.month_closed(new.clinic_id, new.entry_on) or (tg_op = 'UPDATE' and app.month_closed(new.clinic_id, old.entry_on)))
       and not (tg_op = 'UPDATE' and new.kind = 'asset' and to_jsonb(new) - array['meta', 'note', 'updated_at'] = to_jsonb(old) - array['meta', 'note', 'updated_at']
                and new.meta - array['out_on', 'out_for', 'out_to'] = old.meta - array['out_on', 'out_for', 'out_to'] and (old.meta ->> 'out_on' is null or not app.month_closed(old.clinic_id, (old.meta ->> 'out_on')::date))) then
      raise exception 'This month is closed';
    end if;
    if app.month_closed(new.clinic_id, (new.meta ->> 'out_on')::date) and (tg_op = 'INSERT' or new.meta ->> 'out_on' is distinct from old.meta ->> 'out_on') then raise exception 'This month is closed'; end if;
  end if;
  return new;
end;
$$;
create trigger guard_ledger_entry before insert or update on public.ledger_entries for each row execute function app.guard_ledger_entry();
create trigger freeze_clinic_id before update on public.ledger_entries for each row execute function app.freeze_clinic_id();
create trigger touch_updated_at before update on public.ledger_entries for each row execute function app.touch_updated_at();
create trigger audit_row after insert or delete or update on public.ledger_entries for each row execute function app.audit();

alter table public.ledger_entries enable row level security;
revoke all on public.ledger_entries from anon, authenticated;
grant select, insert, update on public.ledger_entries to authenticated;
create policy "read with reports.financial" on public.ledger_entries for select to authenticated
  using (clinic_id = any ((select app.clinics_where('reports.financial'))::uuid[]));
create policy "write with the books" on public.ledger_entries for insert to authenticated
  with check (app.has_perm(clinic_id, 'reports.financial') and app.has_perm(clinic_id, 'expenses.edit'));
create policy "change with the books" on public.ledger_entries for update to authenticated
  using (app.has_perm(clinic_id, 'reports.financial') and app.has_perm(clinic_id, 'expenses.edit'))
  with check (app.has_perm(clinic_id, 'reports.financial') and app.has_perm(clinic_id, 'expenses.edit'));
-- سجل النشاط على نفس الحدود
create policy "books need reports.financial" on public.audit_log as restrictive for select to authenticated
  using (table_name <> 'ledger_entries' or clinic_id = any ((select app.clinics_where('reports.financial'))::uuid[]));

-- ---------------------------------------------------------------- 3) اللي التقارير محتاجاه ومش على الجهاز
-- staff:      مرتب وعمولة كل واحد في الشهور اللي لسه ما اتصرفتش (بنفس حسبة كشف المرتبات). لمن بيشوف المرتبات بس.
-- partners:   مين نصيبه نسبة من الربح
-- visits:     كام زيارة تمت وغابت كل شهر
-- therapists: كل أخصائي عمل كام زيارة، ودخّلت كام بعد الخصم والمرتجع ومن غير الضريبة. جلسة الباقة بنصيبها من تمنها.
create function public.books_extra(p_clinic uuid, p_from date) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  tz text := app.clinic_tz(p_clinic); last_m date; first_m date; d date; since timestamptz;
  staff jsonb := '[]'; part jsonb; share numeric; res jsonb;
begin
  if not app.has_perm(p_clinic, 'reports.financial') then raise exception 'not_allowed'; end if;
  last_m := date_trunc('month', now() at time zone tz)::date;
  first_m := greatest(date_trunc('month', coalesce(p_from, last_m))::date, (last_m - interval '59 months')::date);
  since := first_m::timestamp at time zone tz;

  if app.has_perm(p_clinic, 'payroll.view') then
    d := first_m;
    while d <= last_m loop
      -- شغال، وكان معانا في الشهر ده، ومرتبه لسه ما اتصرفش
      if exists (select 1 from public.memberships m where m.clinic_id = p_clinic and m.active and (m.created_at at time zone tz)::date < (d + interval '1 month')
                   and not exists (select 1 from public.payroll_entries e where e.membership_id = m.id and e.period_month = d and e.paid_on is not null and e.deleted_at is null)) then
        share := null;
        if exists (select 1 from public.memberships m where m.clinic_id = p_clinic and m.active and m.commission_kind = 'percent_profit') then
          select greatest(mm.profit, 0) into share from app.month_money(p_clinic, d) mm;
        end if;
        select jsonb_agg(jsonb_build_object('month', d, 'member', m.id, 'salary', m.monthly_salary,
                 'commission', case when m.commission_kind = 'percent_profit' then round(coalesce(share, 0) * m.commission_value / 100, 2) else coalesce(sc.commission, 0) end))
          into part
          from public.memberships m left join app.session_commission(p_clinic, d) sc on sc.membership_id = m.id
         where m.clinic_id = p_clinic and m.active and (m.created_at at time zone tz)::date < (d + interval '1 month')
           and (m.monthly_salary > 0 or coalesce(sc.commission, 0) > 0 or m.commission_kind = 'percent_profit')
           and not exists (select 1 from public.payroll_entries e where e.membership_id = m.id and e.period_month = d and e.paid_on is not null and e.deleted_at is null);
        staff := staff || coalesce(part, '[]');
      end if;
      d := (d + interval '1 month')::date;
    end loop;
  end if;

  with a as (
    select x.id, x.patient_id, x.therapist_id, x.status, date_trunc('month', x.starts_at at time zone tz)::date as m
      from public.appointments x
     where x.clinic_id = p_clinic and x.deleted_at is null and x.starts_at >= since and x.status in ('completed', 'no_show', 'cancelled')
  ), inv as (
    select i.appointment_id, i.id, i.total, i.total - i.vat_amount as net,
           case when i.total > 0 and (i.written_off > 0 or exists (select 1 from public.payments p where p.invoice_id = i.id and p.kind = 'refund' and p.deleted_at is null))
                then app.invoice_credit(i.id) / i.total else 0 end as gone
      from public.invoices i
     where i.clinic_id = p_clinic and i.deleted_at is null and i.status not in ('void', 'draft') and i.appointment_id is not null and i.issued_on >= first_m - 31
       -- فاتورة الباقة نفسها مش شغل الزيارة دي، جلساتها بتتحسب مع كل جلسة
  ), own as (
    select inv.appointment_id, sum(inv.net * (1 - inv.gone)
             * (1 - coalesce((select sum((l ->> 'qty')::numeric * (l ->> 'price')::numeric) filter (where l ->> 'type' = 'package') / nullif(sum((l ->> 'qty')::numeric * (l ->> 'price')::numeric), 0)
                                from public.invoices i2 cross join lateral jsonb_array_elements(i2.items) l where i2.id = inv.id), 0))) as value
      from inv group by inv.appointment_id
  ), pack as (
    select pu.appointment_id, sum(coalesce((
             select (l ->> 'price')::numeric * case when i.subtotal > 0 then (i.total - i.vat_amount) / i.subtotal else 0 end
               from public.invoices i cross join lateral jsonb_array_elements(i.items) l
              where i.id = pp.invoice_id and i.status not in ('void', 'draft') and l ->> 'package_id' = pp.package_id::text limit 1), k.price, 0) / pp.sessions_total) as value
      from public.package_usages pu join public.patient_packages pp on pp.id = pu.patient_package_id left join public.packages k on k.id = pp.package_id
     where pu.clinic_id = p_clinic and pu.deleted_at is null and pu.appointment_id is not null
     group by pu.appointment_id
  ), v as (
    select a.m, count(*) filter (where a.status = 'completed') as done, count(*) filter (where a.status = 'no_show') as missed, count(*) filter (where a.status = 'cancelled') as cancelled,
           count(distinct a.patient_id) filter (where a.status = 'completed') as patients
      from a group by a.m
  ), th as (
    select a.m, a.therapist_id, count(*) as visits, round(sum(coalesce(own.value, 0) + coalesce(pack.value, 0)), 2) as income,
           count(*) filter (where own.value is null and pack.value is null) as unbilled
      from a left join own on own.appointment_id = a.id left join pack on pack.appointment_id = a.id
     where a.status = 'completed' group by a.m, a.therapist_id
  )
  select jsonb_build_object('from', first_m, 'staff', staff,
    'partners', case when app.has_perm(p_clinic, 'payroll.view') then coalesce((select jsonb_agg(m.id) from public.memberships m where m.clinic_id = p_clinic and m.commission_kind = 'percent_profit'), '[]') else '[]'::jsonb end,
    'visits', coalesce((select jsonb_agg(jsonb_build_object('month', v.m, 'done', v.done, 'missed', v.missed, 'cancelled', v.cancelled, 'patients', v.patients) order by v.m) from v), '[]'),
    'therapists', coalesce((select jsonb_agg(jsonb_build_object('month', th.m, 'member', th.therapist_id, 'visits', th.visits, 'income', th.income, 'unbilled', th.unbilled) order by th.m) from th), '[]'))
    into res;
  return res;
end;
$$;

revoke all on function app.ledger_account_ok(uuid, text, text), app.guard_ledger_entry() from public, anon, authenticated;
grant execute on function app.ledger_account_ok(uuid, text, text) to authenticated;
revoke all on function public.books_extra(uuid, date) from public, anon;
grant execute on function public.books_extra(uuid, date) to authenticated;

-- ---------------------------------------------------------------- 4) المركز التجريبي: دفاتر فيها أجهزة وقرض وسحب، عشان الميزانية تبان زي الحقيقة
create function app.demo_books(c uuid) returns void
language plpgsql security definer set search_path = '' as $$
-- بيانات المركز التجريبي بتبدأ من 60 يوم، فالدفاتر بتبدأ من أول شهر كامل بعدها
declare tod date := (now() at time zone 'Africa/Cairo')::date; s date := (date_trunc('month', tod - 61) + interval '1 month')::date; m1 date := (date_trunc('month', tod) - interval '1 month')::date;
  r record; inv uuid; d date; j int; had int; desk uuid; item uuid;
begin
  select id into desk from public.memberships where clinic_id = c and role_key = 'reception' limit 1;
  -- أرقام رسمية كلها أصفار: مركز مش حقيقي، والورق المطبوع منه مكتوب عليه كده
  update public.clinics set tax_registration_number = '000-000-000', legal = jsonb_strip_nulls(jsonb_build_object('form', 'sole', 'register_no', '000000', 'licence_no', '00000',
    'owner', (select full_name_ar from public.memberships where clinic_id = c and is_owner limit 1), 'accountant', (select full_name_ar from public.memberships where clinic_id = c and role_key = 'accountant' limit 1),
    'owner_en', (select full_name_en from public.memberships where clinic_id = c and is_owner limit 1), 'accountant_en', (select full_name_en from public.memberships where clinic_id = c and role_key = 'accountant' limit 1), 'address_en', '14 Abbas El Akkad St, Nasr City, Cairo')) where id = c;
  -- فريق المركز التجريبي شغال من قبل البداية، فمرتباته بتتحسب من أول شهر
  update public.memberships set created_at = s - 20 where clinic_id = c;
  update public.inventory_items set created_at = s - 20 where clinic_id = c;
  update public.patient_records p set referral_source = case when p.referring_doctor is not null then 'doctor' else (array['facebook', 'friend', 'google', 'walk_in'])[1 + x.n % 4] end
    from (select id, row_number() over (order by created_at, id)::int as n from public.patient_records where clinic_id = c) x where x.id = p.id;
  update public.expenses e set method = v.m from public.expense_categories k, (values ('Rent', 'bank_transfer'), ('Supplies', 'bank_transfer'), ('Marketing', 'card'), ('Utilities', 'cash_outside'), ('Equipment maintenance', 'cash_outside')) v(cat, m)
   where e.clinic_id = c and e.category_id = k.id and k.name_en = v.cat and e.method is null;
  insert into public.ledger_entries (clinic_id, entry_on, kind, note, lines, meta) values
    (c, s, 'opening', null, '[{"account":"safe","debit":18000},{"account":"bank","debit":140000},{"account":"wallet","debit":4000},{"account":"loans","credit":90000},{"account":"capital","credit":72000}]', '{"months":18}'),
    (c, s - 640, 'asset', 'أسرّة علاج وتجهيزات', '[{"account":"assets","debit":96000},{"account":"capital","credit":96000}]', '{"life":84}'),
    (c, s - 410, 'asset', 'جهاز موجات تصادمية', '[{"account":"assets","debit":210000},{"account":"capital","credit":210000}]', '{"life":60,"salvage":30000}'),
    (c, s - 220, 'asset', 'جهاز ليزر علاجي', '[{"account":"assets","debit":145000},{"account":"capital","credit":145000}]', '{"life":60,"salvage":15000}'),
    (c, m1 + 11, 'asset', 'جهاز تنبيه كهربائي', '[{"account":"assets","debit":18500},{"account":"bank","credit":18500}]', '{"life":48}'),
    (c, m1 + 4, 'loan_out', 'قسط قرض الأجهزة', '[{"account":"loans","debit":5000},{"account":"interest","debit":1350},{"account":"bank","credit":6350}]', '{}'),
    (c, least(tod, m1 + 29), 'take_out', 'سحب أرباح', '[{"account":"owner","debit":10000},{"account":"bank","credit":10000}]', '{}');

  -- جلسات موجات تصادمية مربوطة بجهازها، عشان يبان رجّع كام من تمنه
  select id into item from public.services where clinic_id = c and name_en = 'Shockwave session';
  update public.ledger_entries set meta = meta || jsonb_build_object('service_id', item) where clinic_id = c and kind = 'asset' and note = 'جهاز موجات تصادمية' and item is not null;
  for r in select p.id, row_number() over (order by p.created_at, p.id)::int as n from public.patient_records p where p.clinic_id = c and item is not null limit 18 loop
    insert into public.invoices (clinic_id, patient_id, issued_on, currency, items, subtotal, total, patient_share)
    select c, r.id, tod - r.n * 3, 'EGP', jsonb_build_array(jsonb_build_object('type', 'service', 'service_id', k.id, 'name_en', k.name_en, 'name_ar', k.name_ar, 'qty', 1, 'price', k.price)), k.price, k.price, k.price from public.services k where k.id = item returning id, total into inv, had;
    insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by)
    values (c, inv, r.id, had, (array['cash', 'instapay', 'card'])[1 + r.n % 3], ((tod - r.n * 3) + time '19:00') at time zone 'Africa/Cairo', desk);
  end loop;
  -- مرتبات الشهر اللي فات اتصرفت أول الشهر من البنك
  if extract(day from tod) >= 4 then
    insert into public.payroll_entries (clinic_id, membership_id, period_month, base_salary, commission, paid_on, paid_from)
    select c, m.id, m1, m.monthly_salary, coalesce(sc.commission, 0), date_trunc('month', tod)::date + 2, 'bank_transfer'
      from public.memberships m left join app.session_commission(c, m1) sc on sc.membership_id = m.id
     where m.clinic_id = c and m.active and (m.monthly_salary > 0 or coalesce(sc.commission, 0) > 0)
    on conflict do nothing;
  end if;

  -- كل باقة بفاتورتها ودفعتها، وجلساتها متوزعة من يوم البيع، فباقيها يبان «فلوس دخلت وجلساتها لسه»
  for r in select pp.id, pp.patient_id, pp.package_id, pp.sessions_used, k.name_en, k.name_ar, k.price, row_number() over (order by pp.created_at, pp.id) as n
             from public.patient_packages pp join public.packages k on k.id = pp.package_id where pp.clinic_id = c and pp.invoice_id is null and pp.deleted_at is null loop
    d := tod - (10 + r.n * 5)::int;
    insert into public.invoices (clinic_id, patient_id, issued_on, currency, items, subtotal, total, patient_share)
    values (c, r.patient_id, d, 'EGP', jsonb_build_array(jsonb_build_object('type', 'package', 'package_id', r.package_id, 'name_en', r.name_en, 'name_ar', r.name_ar, 'qty', 1, 'price', r.price)), r.price, r.price, r.price) returning id into inv;
    insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by)
    values (c, inv, r.patient_id, r.price, (array['instapay', 'card', 'cash', 'bank_transfer'])[1 + (r.n % 4)], (d + time '17:30') at time zone 'Africa/Cairo', desk);
    select count(*) into had from public.package_usages u where u.patient_package_id = r.id and u.deleted_at is null;
    update public.patient_packages set invoice_id = inv, starts_on = d, expires_on = d + 90, sessions_used = had where id = r.id;
    for j in 1..(r.sessions_used - had) loop
      insert into public.package_usages (clinic_id, patient_package_id, used_on) values (c, r.id, least(tod - 1, d + j * 3));
    end loop;
  end loop;
  -- خصومات بأسبابها، ومرتجع، ودين اتعدم، وفاتورة اتلغت
  for r in select x.id, x.n from (select i.id, row_number() over (order by i.issued_on, i.id) as n from public.invoices i where i.clinic_id = c and i.insurer_id is null and i.status = 'paid' and i.subtotal < 1000 and i.issued_on < tod - 5) x where x.n % 23 = 0 loop
    update public.invoices set discount_kind = 'amount', discount_value = 50, discount_amount = 50, total = total - 50, patient_share = patient_share - 50, discount_reason = (array['loyal', 'family', 'hardship', 'referral'])[1 + (r.n / 23)::int % 4] where id = r.id;
    update public.payments set amount = amount - 50 where invoice_id = r.id;
  end loop;
  select i.id, i.patient_id into r from public.invoices i where i.clinic_id = c and i.insurer_id is null and i.status = 'paid' and i.discount_amount = 0 and i.subtotal < 1000 and i.issued_on <= tod - 9 order by i.issued_on desc, i.id limit 1;
  insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by, kind, reason) values (c, r.id, r.patient_id, 200, 'instapay', ((tod - 8) + time '13:00') at time zone 'Africa/Cairo', desk, 'refund', 'لم تُستكمل الجلسة');
  select i.id into r from public.invoices i where i.clinic_id = c and i.insurer_id is null and i.status = 'issued' and i.issued_on < tod - 25 order by i.issued_on, i.id limit 1;
  update public.invoices set written_off = patient_share, written_off_at = now() - interval '6 days', write_off_reason = 'تعذر التحصيل لسفر المريض', status = 'paid' where id = r.id;
  select i.patient_id into r from public.invoices i where i.clinic_id = c order by i.issued_on desc, i.id limit 1;
  insert into public.invoices (clinic_id, patient_id, issued_on, currency, items, subtotal, total, patient_share, status, void_reason, voided_by, voided_at)
  values (c, r.patient_id, tod - 11, 'EGP', '[{"type":"service","name_en":"Treatment session","name_ar":"جلسة علاج","qty":1,"price":400}]', 400, 400, 400, 'void', 'صدرت باسم مريض آخر بالخطأ', desk, now() - interval '11 days');
  -- المخزن: شراء بسعره، وصرف، وبيع منتج
  select id into item from public.inventory_items where clinic_id = c and name_en = 'Dry needles 0.25 x 40 mm';
  insert into public.inventory_movements (clinic_id, item_id, change, reason, unit_cost, created_at) values (c, item, 10, 'received', 330, ((m1 + 8) + time '12:00') at time zone 'Africa/Cairo');
  update public.expenses set method = 'cash_outside' where clinic_id = c and inventory_movement_id is not null and method is null;
  for j in 1..6 loop
    insert into public.inventory_movements (clinic_id, item_id, change, reason, created_at) values (c, item, -1, 'used', ((tod - j * 6) + time '18:00') at time zone 'Africa/Cairo');
  end loop;
  select id into item from public.inventory_items where clinic_id = c and name_en = 'Kinesiology tape 5 cm';
  for j in 1..2 loop insert into public.inventory_movements (clinic_id, item_id, change, reason, created_at) values (c, item, -1, 'used', ((tod - j * 9) + time '18:00') at time zone 'Africa/Cairo'); end loop;
  update public.inventory_items set sale_price = 520 where clinic_id = c and name_en = 'Foam rollers' returning id into item;
  insert into public.invoices (clinic_id, patient_id, issued_on, currency, items, subtotal, total, patient_share)
  values (c, r.patient_id, tod - 10, 'EGP', jsonb_build_array(jsonb_build_object('type', 'product', 'item_id', item, 'name_en', 'Foam rollers', 'name_ar', 'أسطوانات فوم', 'qty', 1, 'price', 520)), 520, 520, 520) returning id into inv;
  insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at, received_by) values (c, inv, r.patient_id, 520, 'cash', ((tod - 10) + time '16:00') at time zone 'Africa/Cairo', desk);
  update public.inventory_movements set created_at = ((tod - 10) + time '16:00') at time zone 'Africa/Cairo' where invoice_id = inv;
end;
$$;
revoke all on function app.demo_books(uuid) from public, anon, authenticated;
do $$
declare src text := pg_catalog.pg_get_functiondef('public.create_demo_clinic()'::regprocedure);
begin
  if src !~ 'demo_books' then execute regexp_replace(src, '\n  return c;\n', E'\n  perform app.demo_books(c);\n  return c;\n'); end if;
end $$;
