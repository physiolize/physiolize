-- Built-in assessment templates, defaults for new clinics, and a sample "Care Clinic".

alter table public.clinics add column is_demo boolean not null default false;

-- ---------------------------------------------------------------------------
-- Assessment templates by condition type (clinic_id null = available to every clinic)
-- Field types: text, longtext, number, scale10, select, multiselect, yesno
-- ---------------------------------------------------------------------------
insert into public.assessment_templates (clinic_id, condition_type, name_en, name_ar, schema) values
(null, 'musculoskeletal', 'Musculoskeletal assessment', 'تقييم العظام والعضلات', $j${"sections":[
  {"key":"history","en":"History","ar":"التاريخ","fields":[
    {"key":"complaint","type":"longtext","en":"Main complaint","ar":"الشكوى الرئيسية"},
    {"key":"onset","type":"select","en":"Onset","ar":"بداية الألم","options":[["sudden","Sudden","مفاجئ"],["gradual","Gradual","تدريجي"],["trauma","After injury","بعد إصابة"]]},
    {"key":"duration_weeks","type":"number","en":"Duration (weeks)","ar":"المدة (أسابيع)"},
    {"key":"aggravating","type":"text","en":"Makes it worse","ar":"ما يزيد الألم"},
    {"key":"easing","type":"text","en":"Makes it better","ar":"ما يخفف الألم"},
    {"key":"night_pain","type":"yesno","en":"Night pain","ar":"ألم ليلي"},
    {"key":"red_flags","type":"multiselect","en":"Red flags","ar":"علامات تحذيرية","options":[["weight_loss","Unexplained weight loss","فقدان وزن غير مبرر"],["saddle","Saddle numbness","تنميل منطقة السرج"],["bladder","Bladder or bowel change","تغير في التبول أو الإخراج"],["fever","Fever","حرارة"],["none","None","لا يوجد"]]}]},
  {"key":"exam","en":"Examination","ar":"الفحص","fields":[
    {"key":"posture","type":"text","en":"Posture","ar":"القوام"},
    {"key":"palpation","type":"longtext","en":"Palpation","ar":"الجس"},
    {"key":"special_tests","type":"longtext","en":"Special tests","ar":"الاختبارات الخاصة"},
    {"key":"neuro_screen","type":"text","en":"Neurological screen","ar":"الفحص العصبي"}]}]}$j$::jsonb),
(null, 'neurological', 'Neurological assessment', 'تقييم الأعصاب', $j${"sections":[
  {"key":"history","en":"History","ar":"التاريخ","fields":[
    {"key":"diagnosis","type":"text","en":"Medical diagnosis","ar":"التشخيص الطبي"},
    {"key":"event_date","type":"text","en":"Date of event","ar":"تاريخ الإصابة"},
    {"key":"affected_side","type":"select","en":"Affected side","ar":"الجانب المصاب","options":[["left","Left","أيسر"],["right","Right","أيمن"],["both","Both","الجانبين"]]},
    {"key":"previous_level","type":"longtext","en":"Function before","ar":"المستوى الوظيفي السابق"}]},
  {"key":"exam","en":"Examination","ar":"الفحص","fields":[
    {"key":"tone","type":"select","en":"Muscle tone","ar":"توتر العضلات","options":[["normal","Normal","طبيعي"],["hypo","Low","منخفض"],["hyper","High","مرتفع"],["spastic","Spastic","تشنج"]]},
    {"key":"sensation","type":"text","en":"Sensation","ar":"الإحساس"},
    {"key":"balance","type":"scale10","en":"Balance (0 poor, 10 normal)","ar":"الاتزان (0 ضعيف - 10 طبيعي)"},
    {"key":"gait","type":"longtext","en":"Gait","ar":"المشي"},
    {"key":"transfers","type":"select","en":"Transfers","ar":"الانتقال","options":[["independent","Independent","مستقل"],["supervised","Supervised","تحت إشراف"],["assisted","Needs help","يحتاج مساعدة"]]},
    {"key":"berg","type":"number","en":"Berg balance score (0-56)","ar":"مقياس بيرج للاتزان (0-56)"}]}]}$j$::jsonb),
(null, 'sports', 'Sports injury assessment', 'تقييم الإصابات الرياضية', $j${"sections":[
  {"key":"history","en":"History","ar":"التاريخ","fields":[
    {"key":"sport","type":"text","en":"Sport and level","ar":"الرياضة والمستوى"},
    {"key":"mechanism","type":"longtext","en":"How it happened","ar":"كيف حدثت الإصابة"},
    {"key":"surgery","type":"yesno","en":"Had surgery","ar":"أجرى جراحة"},
    {"key":"return_goal","type":"text","en":"Return-to-play goal","ar":"هدف العودة للعب"}]},
  {"key":"exam","en":"Examination","ar":"الفحص","fields":[
    {"key":"swelling","type":"select","en":"Swelling","ar":"التورم","options":[["none","None","لا يوجد"],["mild","Mild","خفيف"],["moderate","Moderate","متوسط"],["severe","Severe","شديد"]]},
    {"key":"stability","type":"text","en":"Joint stability tests","ar":"اختبارات ثبات المفصل"},
    {"key":"hop_test","type":"text","en":"Hop / functional tests","ar":"اختبارات القفز والوظيفة"}]}]}$j$::jsonb),
(null, 'post_surgical', 'Post-surgical assessment', 'تقييم ما بعد الجراحة', $j${"sections":[
  {"key":"history","en":"Surgery","ar":"الجراحة","fields":[
    {"key":"procedure","type":"text","en":"Procedure","ar":"العملية"},
    {"key":"surgery_date","type":"text","en":"Date of surgery","ar":"تاريخ العملية"},
    {"key":"surgeon_protocol","type":"longtext","en":"Surgeon's protocol and limits","ar":"بروتوكول الجراح والقيود"},
    {"key":"weight_bearing","type":"select","en":"Weight bearing","ar":"التحميل على الطرف","options":[["none","None","ممنوع"],["partial","Partial","جزئي"],["as_tolerated","As tolerated","حسب التحمل"],["full","Full","كامل"]]}]},
  {"key":"exam","en":"Examination","ar":"الفحص","fields":[
    {"key":"wound","type":"text","en":"Wound / scar","ar":"الجرح"},
    {"key":"swelling","type":"text","en":"Swelling","ar":"التورم"},
    {"key":"precautions","type":"longtext","en":"Precautions","ar":"الاحتياطات"}]}]}$j$::jsonb),
(null, 'pediatric', 'Paediatric assessment', 'تقييم الأطفال', $j${"sections":[
  {"key":"history","en":"History","ar":"التاريخ","fields":[
    {"key":"birth_history","type":"longtext","en":"Birth history","ar":"تاريخ الولادة"},
    {"key":"milestones","type":"longtext","en":"Motor milestones","ar":"مراحل النمو الحركي"},
    {"key":"guardian","type":"text","en":"Parent or guardian","ar":"ولي الأمر"}]},
  {"key":"exam","en":"Examination","ar":"الفحص","fields":[
    {"key":"gross_motor","type":"longtext","en":"Gross motor","ar":"المهارات الحركية الكبرى"},
    {"key":"fine_motor","type":"longtext","en":"Fine motor","ar":"المهارات الحركية الدقيقة"},
    {"key":"tone","type":"select","en":"Muscle tone","ar":"توتر العضلات","options":[["normal","Normal","طبيعي"],["hypo","Low","منخفض"],["hyper","High","مرتفع"]]},
    {"key":"gmfcs","type":"select","en":"GMFCS level","ar":"مستوى GMFCS","options":[["1","I","I"],["2","II","II"],["3","III","III"],["4","IV","IV"],["5","V","V"]]}]}]}$j$::jsonb),
(null, 'womens_health', 'Women''s health assessment', 'تقييم صحة المرأة', $j${"sections":[
  {"key":"history","en":"History","ar":"التاريخ","fields":[
    {"key":"pregnancies","type":"number","en":"Pregnancies","ar":"عدد مرات الحمل"},
    {"key":"delivery","type":"select","en":"Last delivery","ar":"آخر ولادة","options":[["vaginal","Vaginal","طبيعية"],["cesarean","Caesarean","قيصرية"],["na","Not applicable","لا ينطبق"]]},
    {"key":"weeks_postpartum","type":"number","en":"Weeks after birth","ar":"أسابيع بعد الولادة"},
    {"key":"symptoms","type":"multiselect","en":"Symptoms","ar":"الأعراض","options":[["pelvic_pain","Pelvic pain","ألم الحوض"],["incontinence","Leakage","سلس"],["diastasis","Abdominal separation","انفصال عضلات البطن"],["back_pain","Back pain","ألم الظهر"]]}]},
  {"key":"exam","en":"Examination","ar":"الفحص","fields":[
    {"key":"diastasis_width","type":"number","en":"Abdominal gap (finger widths)","ar":"عرض الانفصال (بالأصابع)"},
    {"key":"pelvic_floor","type":"longtext","en":"Pelvic floor findings","ar":"نتائج قاع الحوض"}]}]}$j$::jsonb);

-- ---------------------------------------------------------------------------
-- Defaults every new clinic starts with
-- ---------------------------------------------------------------------------
create or replace function app.seed_clinic_defaults(c uuid, cur text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  k numeric := case cur when 'EGP' then 1 when 'SAR' then 0.08 when 'AED' then 0.08 when 'KWD' then 0.007 when 'QAR' then 0.08 when 'BHD' then 0.008 when 'OMR' then 0.008 else 0.02 end;
begin
  insert into public.services (clinic_id, name_en, name_ar, price, default_minutes) values
    (c, 'Initial assessment', 'تقييم أولي', round(600 * k), 60),
    (c, 'Treatment session', 'جلسة علاج', round(400 * k), 45),
    (c, 'Manual therapy', 'علاج يدوي', round(450 * k), 45),
    (c, 'Dry needling', 'الإبر الجافة', round(500 * k), 30),
    (c, 'Shockwave session', 'جلسة موجات تصادمية', round(700 * k), 30),
    (c, 'Home visit', 'زيارة منزلية', round(900 * k), 60),
    (c, 'Video consultation', 'استشارة فيديو', round(300 * k), 30);

  insert into public.packages (clinic_id, name_en, name_ar, sessions_count, price, valid_days) values
    (c, '6-session package', 'باقة 6 جلسات', 6, round(2200 * k), 60),
    (c, '10-session package', 'باقة 10 جلسات', 10, round(3500 * k), 90),
    (c, '20-session package', 'باقة 20 جلسة', 20, round(6400 * k), 150);

  insert into public.modalities (clinic_id, name_en, name_ar) values
    (c, 'Therapeutic ultrasound', 'الموجات فوق الصوتية'),
    (c, 'TENS', 'التنبيه الكهربائي TENS'),
    (c, 'Interferential current', 'التيار المتداخل'),
    (c, 'Shockwave', 'الموجات التصادمية'),
    (c, 'Laser therapy', 'الليزر العلاجي'),
    (c, 'Hot pack', 'كمادات ساخنة'),
    (c, 'Cold pack', 'كمادات باردة'),
    (c, 'Traction', 'الشد'),
    (c, 'Manual therapy', 'العلاج اليدوي'),
    (c, 'Dry needling', 'الإبر الجافة'),
    (c, 'Kinesio taping', 'الشريط اللاصق'),
    (c, 'Therapeutic exercise', 'التمارين العلاجية'),
    (c, 'Magnetic therapy', 'العلاج المغناطيسي');

  insert into public.expense_categories (clinic_id, name_en, name_ar) values
    (c, 'Rent', 'الإيجار'),
    (c, 'Salaries', 'المرتبات'),
    (c, 'Utilities', 'المرافق'),
    (c, 'Supplies', 'المستلزمات'),
    (c, 'Equipment maintenance', 'صيانة الأجهزة'),
    (c, 'Marketing', 'التسويق'),
    (c, 'Other', 'أخرى');
end;
$$;

create or replace function public.create_clinic(
  p_name_en text, p_name_ar text, p_currency text, p_country text, p_full_name_en text, p_full_name_ar text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c uuid;
  cur text := upper(coalesce(nullif(trim(p_currency), ''), 'EGP'));
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if coalesce(trim(p_name_en), '') = '' then raise exception 'Clinic name is required'; end if;
  if cur !~ '^[A-Z]{3}$' then raise exception 'Unknown currency'; end if;
  if (select count(*) from public.memberships where user_id = uid and is_owner) >= 5 then
    raise exception 'Too many clinics for one account';
  end if;
  insert into public.clinics (name_en, name_ar, currency, country, created_by,
                              timezone, vat_rate)
  values (left(trim(p_name_en), 120), nullif(left(trim(p_name_ar), 120), ''), cur, upper(coalesce(p_country, 'EG')), uid,
          case upper(coalesce(p_country, 'EG')) when 'SA' then 'Asia/Riyadh' when 'AE' then 'Asia/Dubai' when 'KW' then 'Asia/Kuwait' when 'QA' then 'Asia/Qatar' when 'BH' then 'Asia/Bahrain' when 'OM' then 'Asia/Muscat' else 'Africa/Cairo' end,
          case upper(coalesce(p_country, 'EG')) when 'SA' then 15 when 'AE' then 5 when 'BH' then 10 when 'OM' then 5 when 'KW' then 0 when 'QA' then 0 else 14 end)
  returning id into c;
  insert into public.branches (clinic_id, name_en, name_ar) values (c, 'Main branch', 'الفرع الرئيسي');
  insert into public.memberships (clinic_id, user_id, full_name_en, full_name_ar, email, role_key, permissions, is_owner, home_route)
  values (c, uid, coalesce(nullif(left(trim(p_full_name_en), 120), ''), 'Owner'), nullif(left(trim(p_full_name_ar), 120), ''),
          (select email from auth.users where id = uid), 'manager',
          (select permissions from public.role_templates where key = 'manager'), true, '/dashboard');
  perform app.seed_clinic_defaults(c, cur);
  return c;
end;
$$;
revoke all on function public.create_clinic(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_clinic(text, text, text, text, text, text) to authenticated;
revoke all on function app.seed_clinic_defaults(uuid, text) from public, anon, authenticated;
