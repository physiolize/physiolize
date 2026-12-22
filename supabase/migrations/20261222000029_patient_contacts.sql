-- نتيجة التواصل مع المريض (شاشة «المتابعة»).
--
-- من غير سجل، اتنين من الاستقبال ممكن يكلموا نفس المريض في نفس اليوم، واللي
-- قال «مش هكمّل» يفضل يتكلّم كل أسبوع. الجدول ده بيقول مين كلّم المريض،
-- وامتى، والرد كان إيه.
--
-- إضافة بس: مفيش أي تعديل على جدول موجود ولا على صلاحيات حد.

create table if not exists public.patient_contacts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'call')),
  -- sent: اتبعتت رسالة ولسه مفيش رد · no_answer: ما ردّش
  -- call_back: طلب نكلمه يوم معيّن · declined: مش هيكمّل
  outcome text not null check (outcome in ('sent', 'no_answer', 'call_back', 'declined')),
  call_back_on date,
  reason text check (reason in ('improved', 'cost', 'distance', 'time', 'unhappy', 'other')),
  note text check (length(note) <= 500),
  author_id uuid not null references public.memberships(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- «كلّمه يوم…» من غير يوم هتخفي المريض من القائمة من غير رجوع
  constraint patient_contacts_call_back_has_day check ((outcome = 'call_back') = (call_back_on is not null)),
  constraint patient_contacts_reason_when_declined check ((outcome = 'declined') = (reason is not null))
);

create index if not exists patient_contacts_patient_idx on public.patient_contacts (patient_id, created_at desc);
create index if not exists patient_contacts_clinic_idx on public.patient_contacts (clinic_id, updated_at);

create trigger touch_updated_at before update on public.patient_contacts
  for each row execute function app.touch_updated_at();
create trigger audit_row after insert or update or delete on public.patient_contacts
  for each row execute function app.audit();
create trigger check_patient_clinic before insert or update of patient_id, clinic_id
  on public.patient_contacts for each row execute function app.check_patient_clinic();
create trigger freeze_clinic_id before update on public.patient_contacts
  for each row execute function app.freeze_clinic_id();

alter table public.patient_contacts enable row level security;

create policy "only visible patients" on public.patient_contacts as restrictive for all to authenticated
  using (app.can_see_patient_id(patient_id))
  with check (app.can_see_patient_id(patient_id));
create policy "read with patients.view" on public.patient_contacts for select to authenticated
  using (app.has_perm(clinic_id, 'patients.view'));
-- كل واحد بيسجّل باسمه هو بس
create policy "insert own with schedule.edit" on public.patient_contacts for insert to authenticated
  with check (app.has_perm(clinic_id, 'schedule.edit') and author_id = app.my_membership_id(clinic_id));
create policy "take back own" on public.patient_contacts for update to authenticated
  using (app.has_perm(clinic_id, 'schedule.edit') and author_id = app.my_membership_id(clinic_id))
  with check (author_id = app.my_membership_id(clinic_id));

-- السجل ما بيتعدّلش. اللي سجّل بالغلط يسحب السطر (deleted_at) ويسجّل من جديد.
revoke all on public.patient_contacts from anon, authenticated;
grant select, insert on public.patient_contacts to authenticated;
grant update (deleted_at) on public.patient_contacts to authenticated;
