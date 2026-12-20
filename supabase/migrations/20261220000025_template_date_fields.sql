-- خانتين في قوالب التقييم كانتا معرّفتين "text" وهما تاريخ، فكان الأخصائي
-- بيكتب التاريخ بإيده ومفيش نتيجة اختيار:
--   event_date   (عصبي)      تاريخ الإصابة
--   surgery_date (ما بعد جراحة) تاريخ العملية
--
-- الراندرر في Clinical.jsx بقى بيعرف النوعين date و time، فتغيير النوع هنا
-- بيخلي المتصفح يفتح تقويم.
--
-- القوالب دي مشتركة (clinic_id فاضي)، مش نسخة لكل عيادة، فمفيش صف بيانات
-- بيتلمس لأي عيادة. الإجابات المتسجّلة قبل كده بتفضل في JSON زي ما هي —
-- الهجرة دي بتغيّر تعريف الخانة بس، مش أي إجابة.
--
-- في إجابة واحدة قديمة بقيمة "342-272=29" في عيادة كيور، ودي حاجة متكتبة
-- بالغلط مش تاريخ. الكود بيعرض أي قيمة قديمة مش بصيغة YYYY-MM-DD في خانة
-- نص ومعاها تنبيه، فما تختفيش من قدام الأخصائي.

update public.assessment_templates t
set schema = jsonb_set(
      t.schema,
      '{sections}',
      (
        select jsonb_agg(
          case
            when s ? 'fields' then jsonb_set(s, '{fields}', (
              select jsonb_agg(
                case when f ->> 'key' in ('event_date', 'surgery_date')
                     then jsonb_set(f, '{type}', '"date"')
                     else f end
              )
              from jsonb_array_elements(s -> 'fields') f
            ))
            else s
          end
        )
        from jsonb_array_elements(t.schema -> 'sections') s
      )
    ),
    updated_at = now()
where t.schema -> 'sections' is not null
  and exists (
    select 1
    from jsonb_array_elements(t.schema -> 'sections') s,
         jsonb_array_elements(s -> 'fields') f
    where f ->> 'key' in ('event_date', 'surgery_date')
      and f ->> 'type' is distinct from 'date'
  );
