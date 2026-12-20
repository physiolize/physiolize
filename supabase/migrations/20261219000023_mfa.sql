-- الدخول بخطوتين (TOTP) لأصحاب الصلاحيات الكاملة.
--
-- مقفول افتراضيًا لكل العيادات: الهجرة دي لوحدها **ما بتغيّرش أي سلوك**.
-- العيادة بتفعّله لما تكون جاهزة (clinics.mfa_required = true).
--
-- لما يتفعّل: صلاحيات المالك/المدير مش بتشتغل غير لو الجلسة اتأكدت
-- بخطوتين. الموظف اللي ليه صلاحيات صريحة (استقبال، محاسب، أخصائي)
-- ما بيتأثرش — عشان مركز كامل ما يتقفلش بره السيستم فجأة.

alter table public.clinics
  add column if not exists mfa_required boolean not null default false;

comment on column public.clinics.mfa_required is
  'true = صلاحيات المالك/المدير تحتاج جلسة مؤكَّدة بخطوتين (aal2).';

-- مستوى تأكيد الجلسة الحالية كما يقوله الـJWT.
create or replace function app.aal2()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

comment on function app.aal2() is 'الجلسة الحالية مؤكَّدة بخطوتين؟';

-- هل الجلسة دي كفاية لصلاحيات كاملة في العيادة دي؟
-- العيادة اللي ما طلبتش MFA → دايمًا true، فمفيش تغيير.
create or replace function app.mfa_ok(c uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.clinics cl where cl.id = c and cl.mfa_required
  ) or app.aal2();
$$;

comment on function app.mfa_ok(uuid) is
  'العيادة ما بتطلبش خطوتين، أو الجلسة مؤكَّدة بخطوتين.';

-- نفس الدالة القديمة بالحرف + شرط واحد.
--
-- مهم: المالك عنده الصلاحيات مكتوبة في permissions كمان، فالشرط لازم
-- يتحط على الصف كله مش على فرع is_owner لوحده، وإلا اتلف من حواليه.
create or replace function app.has_perm_unpaid(c uuid, p text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not app.must_set_password() and exists (
    select 1 from public.memberships m
    where m.clinic_id = c and m.user_id = (select auth.uid()) and m.active
      and (m.is_owner or p = any (m.permissions))
      -- صاحب الصلاحيات الكاملة لازم جلسة مؤكَّدة لما العيادة تطلبها
      and (not (m.is_owner or m.role_key = 'manager') or app.mfa_ok(c))
  );
$$;
