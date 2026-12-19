-- تنضيف نسخ الديمو كان بيتنادي من الـ Edge Function بتاعة demo-session بس،
-- يعني مكانش بيشتغل غير لما حد يفتح ديمو. لو محدش فتح أسبوع، النسخ القديمة
-- بتفضل مكانها طول الأسبوع ده. الهجرة دي بتجدوله مرة باليوم كمان، بنفس
-- أسلوب physiolize-nightly-snapshot.
--
-- مش بتغيّر منطق cleanup_demos() نفسه ولا بتوسّع شروط المسح: الدالة لسه
-- بتمسح بس اللي is_demo = true و اللي عمله حساب ديمو مفلاج. العيادات
-- الحقيقية (زي مركز رعاية) خارج الشرطين، فمستحيل تتلمس.
--
-- ملاحظة: cleanup_demos() بترجّع قائمة حسابات الديمو المفروض تتمسح، وده
-- محتاج صلاحية admin مش موجودة جوه الداتابيز، فالكرون بيمسح العيادات بس
-- والحسابات بتفضل لحد ما الـ Edge Function تشتغل. ده مقصود.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;

    -- 02:30 بتوقيت القاهرة = 00:30 UTC، بعيد عن الساعة 23:00 بتاعة السنابشوت
    perform cron.schedule(
      'physiolize-demo-cleanup',
      '30 0 * * *',
      'select public.cleanup_demos()'
    );
  end if;
end;
$$;
