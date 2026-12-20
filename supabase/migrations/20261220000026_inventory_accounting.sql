-- ربط المخزن بالحسابات، الإيراد اليدوي، ونسبة «استهلاك زيادة».
-- كل حاجة هنا إضافة: أعمدة جديدة بقيم افتراضية، جدول جديد، trigger جديد.
-- مفيش صف موجود عند أي عيادة بيتعدّل.

-- ═══ ١) استلام المخزن = مصروف تلقائي ═══════════════════════════════════════
-- سعر الوحدة بيتكتب مع حركة الاستلام. لو موجود، الـtrigger تحت بيعمل مصروف
-- لوحده تحت بند «مشتريات المخزن». حركة من غير سعر (زي الرصيد الافتتاحي لما
-- صنف جديد يتضاف) مش مشتريات، فمش بتعمل مصروف.
alter table public.inventory_movements
  add column if not exists unit_cost numeric(12,2) check (unit_cost is null or unit_cost >= 0);

-- المصروف بيشاور على الحركة اللي عملته، وحركة واحدة = مصروف واحد بالكتير.
alter table public.expenses
  add column if not exists inventory_movement_id uuid references public.inventory_movements(id) on delete set null;
create unique index if not exists expenses_inventory_movement_uniq
  on public.expenses (inventory_movement_id) where inventory_movement_id is not null;

-- security definer عن قصد: موظف الاستقبال ممكن يكون عنده صلاحية المخزن ومش
-- عنده صلاحية المصروفات. الاستلام بتاعه لازم يتسجّل مصروف برضه، وإلا
-- الحسابات تبقى ناقصة. الـtrigger بيكتب في عيادة الحركة نفسها بس.
create or replace function app.inventory_purchase_expense() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  it public.inventory_items%rowtype;
  cat uuid;
  tz text;
begin
  if new.reason <> 'received' or new.unit_cost is null or new.unit_cost <= 0 or new.change <= 0 then
    return new;
  end if;
  select * into it from public.inventory_items where id = new.item_id and clinic_id = new.clinic_id;
  if not found then return new; end if;

  select id into cat from public.expense_categories
   where clinic_id = new.clinic_id and deleted_at is null and name_en = 'Inventory purchases'
   order by created_at limit 1;
  if cat is null then
    insert into public.expense_categories (clinic_id, name_en, name_ar)
    values (new.clinic_id, 'Inventory purchases', 'مشتريات المخزن')
    returning id into cat;
  end if;

  select coalesce(timezone, 'Africa/Cairo') into tz from public.clinics where id = new.clinic_id;

  insert into public.expenses
    (clinic_id, branch_id, category_id, spent_on, amount, description, paid_to, created_by, inventory_movement_id)
  values
    (new.clinic_id, it.branch_id, cat,
     (new.created_at at time zone tz)::date,
     round(new.change * new.unit_cost, 2),
     coalesce(nullif(it.name_ar, ''), it.name_en) || ' × ' || trim(to_char(new.change, 'FM999999990.##'))
       || coalesce(' ' || nullif(it.unit, ''), ''),
     it.supplier, new.created_by, new.id);

  -- آخر سعر شراء يبقى سعر الصنف، عشان قيمة المخزون تفضل مظبوطة
  update public.inventory_items set unit_cost = new.unit_cost
   where id = new.item_id and unit_cost is distinct from new.unit_cost;
  return new;
end $$;
revoke all on function app.inventory_purchase_expense() from public, anon, authenticated;

drop trigger if exists purchase_expense on public.inventory_movements;
create trigger purchase_expense after insert on public.inventory_movements
  for each row execute function app.inventory_purchase_expense();

-- ═══ ٢) الإيراد اليدوي ═════════════════════════════════════════════════════
-- فلوس بتدخل من غير فاتورة (إيجار جزء من المكان، كورس، بيع أداة…).
-- جدول لوحده عشان payments لازم تبقى على فاتورة ومريض، وحسابات رصيد
-- الفاتورة والإيصالات معتمدة على ده.
create table if not exists public.revenue_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  received_on date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'cash'
    check (method in ('cash','card','instapay','vodafone_cash','bank_transfer')),
  description text not null check (length(trim(description)) > 0),
  received_from text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists revenue_entries_clinic_day on public.revenue_entries (clinic_id, received_on);
alter table public.revenue_entries enable row level security;

drop policy if exists "read with billing.view" on public.revenue_entries;
drop policy if exists "insert with billing.edit" on public.revenue_entries;
drop policy if exists "update with billing.edit" on public.revenue_entries;
create policy "read with billing.view" on public.revenue_entries
  for select using (app.has_perm(clinic_id, 'billing.view'));
create policy "insert with billing.edit" on public.revenue_entries
  for insert with check (app.has_perm(clinic_id, 'billing.edit'));
create policy "update with billing.edit" on public.revenue_entries
  for update using (app.has_perm(clinic_id, 'billing.edit')) with check (app.has_perm(clinic_id, 'billing.edit'));
-- مفيش policy للمسح: الحذف بيتعمل بـdeleted_at زي باقي الجداول

drop trigger if exists touch_updated_at on public.revenue_entries;
drop trigger if exists freeze_clinic_id on public.revenue_entries;
drop trigger if exists audit_row on public.revenue_entries;
create trigger touch_updated_at before update on public.revenue_entries for each row execute function app.touch_updated_at();
create trigger freeze_clinic_id before update on public.revenue_entries for each row execute function app.freeze_clinic_id();
create trigger audit_row after insert or update or delete on public.revenue_entries for each row execute function app.audit();

grant select, insert, update on public.revenue_entries to authenticated;

-- ═══ ٣) نسبة «استهلاك زيادة» ═══════════════════════════════════════════════
-- الصنف بيتعلّم «استهلاك زيادة» لو اتصرف منه الأسبوع ده أكتر من الطبيعي
-- بالنسبة دي. 20% زي ملف CLINIC ERP.
alter table public.clinics
  add column if not exists overuse_threshold numeric(5,1) not null default 20
  check (overuse_threshold >= 0 and overuse_threshold <= 500);

-- ═══ ٤) المحاسب والاستقبال يقدروا يستلموا ويصرفوا ويجردوا ═════════════════
-- ده بيغيّر القالب الافتراضي بس، يعني اللي هيتضاف جديد. الموظفين الموجودين
-- صلاحياتهم متخزّنة لكل واحد فيهم، وبتتغيّر من صفحة الموظف.
update public.role_templates
   set permissions = array(select distinct p from unnest(permissions || array['inventory.view','inventory.edit']) p order by p)
 where key in ('accountant', 'reception')
   and not (permissions @> array['inventory.view','inventory.edit']);
