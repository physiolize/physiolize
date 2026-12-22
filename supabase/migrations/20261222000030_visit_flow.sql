-- طابور اليوم: المريض وصل إمتى، دخل للمعالج إمتى، وخلص إمتى.
--
-- status ما اتغيرش: «حضر» لسه checked_in و«تمت» لسه completed. «مع المعالج»
-- معناها checked_in ومعاها started_at. فكل الشاشات القديمة شغالة زي ما هي.
--
-- إضافة بس: تلات خانات فاضية، والمواعيد القديمة ما بتتلمسش.

alter table public.appointments
  add column if not exists arrived_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz;

-- الأوقات بتتكتب من السيرفر حتى لو الحضور اتسجّل من شاشة المواعيد القديمة.
-- الشاشة الجديدة بتبعت الوقت بنفسها (الجهاز ممكن يكون من غير نت)، وساعتها
-- وقتها هو اللي بيمشي. الدالة دي عمرها ما بترفض حاجة: وقت ناقص أهون من
-- زيارة ما تتسجلش.
create or replace function app.stamp_visit_times()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  -- اللي بيقفل زيارة امبارح النهارده ما يتحسبش إنه خلصها دلوقتي
  live boolean := now() between new.starts_at - interval '12 hours' and new.ends_at + interval '12 hours';
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  if new.status in ('requested', 'scheduled', 'no_show') then
    new.arrived_at := null; new.started_at := null; new.finished_at := null;
  elsif new.status = 'checked_in' then
    new.finished_at := null;
    if live then new.arrived_at := coalesce(new.arrived_at, now()); end if;
  elsif new.status = 'completed' then
    if live then new.finished_at := coalesce(new.finished_at, now()); end if;
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_visit_times on public.appointments;
create trigger stamp_visit_times before insert or update of status on public.appointments
  for each row execute function app.stamp_visit_times();
