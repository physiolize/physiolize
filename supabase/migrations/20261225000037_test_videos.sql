-- فيديو المركز نفسه لأي اختبار: الأخصائي بيحط لينك لاختبار أو عضلة، فيظهر الأول لكل أخصائيين المركز.
-- نفس جدول قوالب المركز وبنفس صلاحياته: القراية للي بيشوف السجل الطبي، والإضافة باسم صاحبها، والتعديل لصاحبها أو للمدير.
-- اللي بيتحفظ لينك بس. مفيش ملفات فيديو بتترفع هنا، فمساحة قاعدة البيانات ما بتزيدش.

-- زي تحديث 33: لو حد بيحفظ في اللحظة دي بيستناه ويجرّب تاني، فمحدش بيترفض حفظه.
do $$
declare stop_at timestamptz := clock_timestamp() + interval '60 seconds';
begin
  loop
    begin
      set local lock_timeout = '40ms';
      lock table public.care_templates in access exclusive mode;
      exit;
    exception when lock_not_available then
      if clock_timestamp() > stop_at then raise; end if;
      perform pg_sleep(0.02 + random() * 0.05);
    end;
  end loop;
end $$;
set local lock_timeout = '3s';

alter table public.care_templates drop constraint care_templates_kind_check;
alter table public.care_templates add constraint care_templates_kind_check check (kind in ('protocol', 'profile', 'test_video'));
-- key: «knee.lachman» اختبار، «#quadriceps» عضلة، «rom:knee.flexion» حركة. واللينك https بس.
alter table public.care_templates add constraint care_templates_test_video_check check (kind <> 'test_video' or (
  coalesce(data ->> 'key', '') ~ '^(#[a-z0-9_]{2,40}|(rom:)?[a-z]{2,20}\.[a-z0-9_]{1,40})$'
  and coalesce(data ->> 'url', '') ~ '^https://[^[:space:]"<>]+$' and length(data ->> 'url') between 12 and 500));
