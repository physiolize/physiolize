-- Sample clinic for trying Physiolize: "Care Clinic", Cairo, 50 fictional patients.
-- Every person here is made up. Real clinics are created with create_clinic().

create or replace function public.create_demo_clinic()
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c uuid;
  owner_m uuid;
  staff uuid[] := '{}';
  therapists uuid[] := '{}';
  m uuid;
  ins uuid[] := '{}';
  svc_assess uuid; svc_treat uuid; svc_manual uuid; svc_home uuid;
  pkg10 uuid;
  mods uuid[];
  p uuid;
  pids uuid[] := '{}';
  ap uuid;
  inv uuid;
  i int; j int; d date; t timestamptz; st text; price numeric; th uuid; mins int;
  first_en text[] := array['Ahmed','Mohamed','Mahmoud','Omar','Youssef','Karim','Hassan','Ali','Mostafa','Tarek','Khaled','Amr','Sherif','Hany','Ibrahim','Mina','Peter','Adel','Sameh','Wael','Hossam','Ziad','Nour','Sara','Mona','Fatma','Aya','Nada','Yasmin','Heba','Dina','Rana','Salma','Mariam','Laila','Reem','Shaimaa','Eman','Doaa','Marwa','Habiba','Farida','Malak','Jana','Rania','Nermeen','Ghada','Samar','Hala','Christine'];
  first_ar text[] := array['أحمد','محمد','محمود','عمر','يوسف','كريم','حسن','علي','مصطفى','طارق','خالد','عمرو','شريف','هاني','إبراهيم','مينا','بيتر','عادل','سامح','وائل','حسام','زياد','نور','سارة','منى','فاطمة','آية','ندى','ياسمين','هبة','دينا','رنا','سلمى','مريم','ليلى','ريم','شيماء','إيمان','دعاء','مروة','حبيبة','فريدة','ملك','جنى','رانيا','نرمين','غادة','سمر','هالة','كريستين'];
  last_en text[] := array['El-Sayed','Abdelrahman','Farouk','Mansour','Hamdy','Saleh','Fawzy','Ragab','Shawky','Naguib','Soliman','Gaber','Hegazy','Zaki','Badawy','Fahmy','Lotfy','Kamel','Morsi','Ashour'];
  last_ar text[] := array['السيد','عبد الرحمن','فاروق','منصور','حمدي','صالح','فوزي','رجب','شوقي','نجيب','سليمان','جابر','حجازي','زكي','بدوي','فهمي','لطفي','كامل','مرسي','عاشور'];
  districts text[] := array['Nasr City','Heliopolis','Maadi','Dokki','Mohandessin','Zamalek','New Cairo','Sheikh Zayed','6th of October','Shubra','Garden City','Mokattam'];
  conds text[][] := array[
    ['Lower back pain','musculoskeletal','Spine'],
    ['Lumbar disc herniation (L4-L5)','musculoskeletal','Spine'],
    ['Neck pain with headaches','musculoskeletal','Spine'],
    ['Frozen shoulder','musculoskeletal','Shoulder'],
    ['Rotator cuff tendinopathy','musculoskeletal','Shoulder'],
    ['Knee osteoarthritis','musculoskeletal','Knee'],
    ['ACL reconstruction rehab','post_surgical','Knee'],
    ['Total knee replacement rehab','post_surgical','Knee'],
    ['Ankle sprain (grade II)','sports','Foot and ankle'],
    ['Plantar fasciitis','musculoskeletal','Foot and ankle'],
    ['Tennis elbow','sports','Elbow and hand'],
    ['Carpal tunnel syndrome','musculoskeletal','Elbow and hand'],
    ['Stroke rehabilitation','neurological','Neurological'],
    ['Parkinson''s disease','neurological','Neurological'],
    ['Cerebral palsy','pediatric','Paediatric'],
    ['Postnatal pelvic girdle pain','womens_health','Women''s health'],
    ['Hamstring strain','sports','Sports'],
    ['Hip replacement rehab','post_surgical','Hip']];
  ci int;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.clinics cl join public.memberships mm on mm.clinic_id = cl.id
             where cl.is_demo and mm.user_id = uid and mm.is_owner) then
    raise exception 'You already have the sample clinic';
  end if;

  perform setseed(0.42);
  c := public.create_clinic('Care Clinic', 'كير كلينك', 'EGP', 'EG',
         coalesce((select split_part(email, '@', 1) from auth.users where id = uid), 'Owner'), null);
  update public.clinics set is_demo = true, phone = '+20 2 2401 5566', email = 'hello@careclinic.example',
         address = '14 Abbas El Akkad St, Nasr City, Cairo', vat_enabled = false
   where id = c;
  owner_m := app.my_membership_id(c);
  update public.clinics set cosign_enabled = false where id = c; -- history is already reviewed
  update public.memberships set full_name_ar = coalesce(full_name_ar, 'مدير العيادة') where id = owner_m;

  -- Staff without logins yet (the owner can invite them later)
  insert into public.memberships (clinic_id, full_name_en, full_name_ar, email, phone, role_key, permissions, needs_cosign, home_route, commission_percent, monthly_salary)
  select c, v.en, v.ar, v.email, v.phone, v.role, rt.permissions, rt.needs_cosign, rt.home_route, v.comm, v.sal
  from (values
    ('Dr. Nadia Hamdy',     'د. نادية حمدي',   'nadia@careclinic.example',  '+20 100 111 2201', 'senior_physiotherapist', 25, 14000),
    ('Dr. Karim Fawzy',     'د. كريم فوزي',    'karim@careclinic.example',  '+20 100 111 2202', 'senior_physiotherapist', 25, 14000),
    ('Dr. Salma Naguib',    'د. سلمى نجيب',    'salma@careclinic.example',  '+20 100 111 2203', 'physiotherapist',        20, 10000),
    ('Dr. Mina Adel',       'د. مينا عادل',    'mina@careclinic.example',   '+20 100 111 2204', 'physiotherapist',        20, 10000),
    ('Youssef Tarek',       'يوسف طارق',       'youssef@careclinic.example','+20 100 111 2205', 'junior_physiotherapist', 15, 7000),
    ('Heba Mansour',        'هبة منصور',       'heba@careclinic.example',   '+20 100 111 2206', 'reception',               0, 6000),
    ('Ashraf Gaber',        'أشرف جابر',       'ashraf@careclinic.example', '+20 100 111 2207', 'accountant',              0, 9000)
  ) as v(en, ar, email, phone, role, comm, sal)
  join public.role_templates rt on rt.key = v.role;

  select array_agg(id order by full_name_en) into therapists from public.memberships
   where clinic_id = c and role_key in ('senior_physiotherapist','physiotherapist','junior_physiotherapist');

  insert into public.insurers (clinic_id, name_en, name_ar, contact_email, coverage_percent) values
    (c, 'Nile Care Insurance', 'نايل كير للتأمين', 'claims@nilecare.example', 80),
    (c, 'Delta Health Plan', 'دلتا للرعاية الصحية', 'claims@deltahealth.example', 70),
    (c, 'Pyramids Medical Network', 'شبكة الأهرام الطبية', 'claims@pyramidsmed.example', 60);
  select array_agg(id order by name_en) into ins from public.insurers where clinic_id = c;

  select id into svc_assess from public.services where clinic_id = c and name_en = 'Initial assessment';
  select id into svc_treat  from public.services where clinic_id = c and name_en = 'Treatment session';
  select id into svc_manual from public.services where clinic_id = c and name_en = 'Manual therapy';
  select id into svc_home   from public.services where clinic_id = c and name_en = 'Home visit';
  select id into pkg10 from public.packages where clinic_id = c and sessions_count = 10;
  select array_agg(id) into mods from public.modalities where clinic_id = c;

  -- 50 patients
  for i in 1..50 loop
    ci := 1 + ((i * 7) % array_length(conds, 1));
    th := therapists[1 + (i % array_length(therapists, 1))];
    insert into public.patients (
      clinic_id, first_name_en, last_name_en, first_name_ar, last_name_ar, gender, date_of_birth,
      national_id, occupation, phone, email, address, city, referring_doctor,
      insurer_id, insurance_number, emergency_contact_name, emergency_contact_phone,
      condition_group, diagnosis, status, primary_therapist_id, consent_given_at, created_at)
    values (
      c, first_en[i], last_en[1 + (i % 20)], first_ar[i], last_ar[1 + (i % 20)],
      case when i <= 22 then 'male' else 'female' end,
      (date '1950-01-01' + ((i * 397) % 22000)),
      case when i % 7 = 0 then null else (2 + (i % 2))::text || lpad(((i * 7919) % 1000000)::text, 6, '0') || lpad(((i * 104729) % 10000000)::text, 7, '0') end,
      (array['Engineer','Teacher','Accountant','Student','Retired','Doctor','Sales manager','Software developer','Pharmacist','Driver','Homemaker','Lawyer'])[1 + (i % 12)],
      '+20 1' || (array['0','1','2','5'])[1 + (i % 4)] || ' ' || lpad(((i * 3571) % 10000)::text, 4, '0') || ' ' || lpad(((i * 6007) % 10000)::text, 4, '0'),
      case when i % 3 = 0 then null else lower(first_en[i]) || '.' || lower(replace(last_en[1 + (i % 20)], '-', '')) || '@mail.example' end,
      (10 + i) || ' Street ' || (1 + i % 30) || ', ' || districts[1 + (i % array_length(districts, 1))],
      'Cairo',
      case when i % 4 = 0 then null else 'Dr. ' || (array['Sherif Zaki','Amira Lotfy','Hossam Kamel','Rasha Badawy','Ayman Ashour'])[1 + (i % 5)] end,
      case when i % 3 = 0 then ins[1 + (i % 3)] end,
      case when i % 3 = 0 then 'POL-' || lpad((i * 1777)::text, 7, '0') end,
      (array['Wife','Husband','Son','Daughter','Brother','Sister','Mother','Father'])[1 + (i % 8)] || ': ' || first_en[1 + ((i + 11) % 50)],
      '+20 12 ' || lpad(((i * 4241) % 10000)::text, 4, '0') || ' ' || lpad(((i * 911) % 10000)::text, 4, '0'),
      conds[ci][3], conds[ci][1],
      case when i % 9 = 0 then 'discharged' when i % 17 = 0 then 'on_hold' else 'active' end,
      th, now() - ((60 - i) || ' days')::interval, now() - ((90 - i) || ' days')::interval)
    returning id into p;
    pids := pids || p;

    if i % 2 = 0 then
      insert into public.medical_history (patient_id, clinic_id, chronic_conditions, past_surgeries, medications, allergies)
      values (p, c,
        (array['Type 2 diabetes','Hypertension','None','Asthma','Hypothyroidism'])[1 + (i % 5)],
        (array['None','Appendectomy (2015)','Knee arthroscopy (2021)','Caesarean section (2019)'])[1 + (i % 4)],
        (array['Metformin 500 mg','Amlodipine 5 mg','None','Ibuprofen as needed'])[1 + (i % 4)],
        (array['None known','Penicillin','None known','Latex'])[1 + (i % 4)]);
    end if;

    -- initial assessment, signed
    insert into public.assessments (clinic_id, patient_id, template_id, condition_type, assessed_on, pain_score,
        answers, rom, strength, functional_scores, goals, plan, author_id, status)
    values (c, p,
      (select id from public.assessment_templates where clinic_id is null and condition_type = conds[ci][2] limit 1),
      conds[ci][2], current_date - (40 - (i % 30)), 5 + (i % 4),
      jsonb_build_object('complaint', conds[ci][1], 'onset', (array['sudden','gradual','trauma'])[1 + (i % 3)], 'duration_weeks', 2 + (i % 10)),
      jsonb_build_array(jsonb_build_object('joint', 'Affected joint', 'movement', 'Flexion', 'active', 90 + (i % 40), 'passive', 110 + (i % 30), 'normal', 150)),
      jsonb_build_array(jsonb_build_object('muscle', 'Main muscle group', 'grade', 3 + (i % 2))),
      case when conds[ci][3] = 'Spine' then jsonb_build_array(jsonb_build_object('scale', 'Oswestry', 'score', 30 + (i % 25), 'max', 100))
           when conds[ci][3] = 'Shoulder' or conds[ci][3] = 'Elbow and hand' then jsonb_build_array(jsonb_build_object('scale', 'DASH', 'score', 35 + (i % 30), 'max', 100))
           else '[]'::jsonb end,
      'Reduce pain below 3/10 and return to normal daily activity',
      '2-3 sessions a week for 6 weeks: manual therapy, exercise, home programme',
      th, 'signed');
  end loop;

  -- Appointments: last 30 days and next 14 days, working days only (Saturday to Thursday)
  for i in 0..43 loop
    d := current_date - 30 + i;
    continue when extract(dow from d) = 5; -- Friday off
    for j in 1..(6 + (i % 4)) loop
      p := pids[1 + ((i * 13 + j * 7) % 50)];
      continue when (select status from public.patients where id = p) = 'discharged' and d >= current_date;
      th := (select primary_therapist_id from public.patients where id = p);
      mins := (array[45, 45, 60, 30])[1 + (j % 4)];
      t := (d + time '10:00' + ((j - 1) * interval '50 minutes')) at time zone 'Africa/Cairo';
      st := case
        when d < current_date then (array['completed','completed','completed','completed','completed','no_show','cancelled','completed'])[1 + ((i + j) % 8)]
        when d = current_date and j <= 2 then 'checked_in'
        else 'scheduled' end;
      insert into public.appointments (clinic_id, patient_id, therapist_id, service_id, starts_at, ends_at, kind, status)
      values (c, p, th, case when j % 5 = 0 then svc_manual when j % 11 = 0 then svc_home else svc_treat end,
              t, t + make_interval(mins => mins),
              case when j % 11 = 0 then 'home_visit' else 'treatment' end, st)
      returning id into ap;

      if st = 'completed' then
        insert into public.treatment_sessions (clinic_id, patient_id, appointment_id, session_date, note_format,
           subjective, objective, assessment, plan, pain_before, pain_after, modality_ids, author_id, status)
        values (c, p, ap, d, 'soap',
          (array['Pain improving, slept better','Still stiff in the morning','Reports less pain at work','Mild soreness after exercises'])[1 + ((i + j) % 4)],
          'Range of motion improved by about ' || (5 + (i % 10)) || ' degrees',
          'Responding well to treatment',
          'Continue current plan; progress exercises',
          greatest(0, 7 - (i / 6)), greatest(0, 5 - (i / 6)),
          array[mods[1 + (j % array_length(mods, 1))], mods[1 + ((j + 3) % array_length(mods, 1))]],
          th, 'signed');

        price := (select sv.price from public.services sv join public.appointments a on a.service_id = sv.id where a.id = ap);
        insert into public.invoices (clinic_id, patient_id, issued_on, currency, items, subtotal, total, insurer_id, insurer_share, patient_share)
        select c, p, d, 'EGP',
               jsonb_build_array(jsonb_build_object('service_id', a.service_id, 'name_en', sv.name_en, 'name_ar', sv.name_ar, 'qty', 1, 'price', sv.price)),
               sv.price, sv.price, pt.insurer_id,
               case when pt.insurer_id is not null then round(sv.price * isr.coverage_percent / 100) else 0 end,
               case when pt.insurer_id is not null then sv.price - round(sv.price * isr.coverage_percent / 100) else sv.price end
        from public.appointments a join public.services sv on sv.id = a.service_id
        join public.patients pt on pt.id = a.patient_id left join public.insurers isr on isr.id = pt.insurer_id
        where a.id = ap
        returning id into inv;

        if (i + j) % 6 <> 0 then
          insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at)
          select c, inv, p, iv.patient_share,
                 (array['cash','card','instapay','vodafone_cash','cash','instapay'])[1 + ((i + j) % 6)], t + interval '1 hour'
          from public.invoices iv where iv.id = inv and iv.patient_share > 0;
        end if;
        if (select insurer_id from public.invoices where id = inv) is not null then
          insert into public.insurance_claims (clinic_id, insurer_id, invoice_id, patient_id, amount, status, submitted_on)
          select c, iv.insurer_id, iv.id, p, iv.insurer_share,
                 (array['pending','submitted','approved','paid'])[1 + (i % 4)], case when i % 4 = 0 then null else d + 2 end
          from public.invoices iv where iv.id = inv;
        end if;
      end if;
    end loop;
  end loop;

  -- A few recent notes from the junior therapist waiting for co-sign
  update public.clinics set cosign_enabled = true where id = c;
  insert into public.treatment_sessions (clinic_id, patient_id, session_date, note_format, subjective, objective, assessment, plan,
                                         pain_before, pain_after, author_id, status)
  select c, pt.id, current_date - n, 'soap', 'Less pain climbing stairs', 'Squat depth improved', 'Progressing as expected',
         'Add single-leg balance work', 5, 3, pt.primary_therapist_id, 'signed'
  from public.patients pt cross join generate_series(1, 2) n
  where pt.clinic_id = c and pt.status = 'active'
    and pt.primary_therapist_id = (select id from public.memberships where clinic_id = c and role_key = 'junior_physiotherapist')
  order by pt.file_number limit 4;

  -- Packages for some patients
  for i in 1..8 loop
    insert into public.patient_packages (clinic_id, patient_id, package_id, sessions_total, sessions_used, starts_on, expires_on)
    values (c, pids[i * 5], pkg10, 10, 2 + i % 6, current_date - 20, current_date + 70);
  end loop;

  -- Stock
  insert into public.inventory_items (clinic_id, name_en, name_ar, category, unit, quantity, reorder_level, unit_cost, supplier) values
    (c, 'Kinesiology tape 5 cm', 'شريط لاصق 5 سم', 'Consumables', 'roll', 14, 10, 180, 'Cairo Medical Supplies'),
    (c, 'Ultrasound gel 5 L', 'جل الموجات 5 لتر', 'Consumables', 'bottle', 2, 3, 450, 'Cairo Medical Supplies'),
    (c, 'Resistance bands (medium)', 'أحزمة مقاومة متوسطة', 'Exercise', 'piece', 6, 8, 120, 'Active Gear Egypt'),
    (c, 'Couch roll', 'رول ورق السرير', 'Consumables', 'roll', 9, 12, 95, 'Nile Paper Co.'),
    (c, 'Dry needles 0.25 x 40 mm', 'إبر جافة 0.25 × 40 مم', 'Consumables', 'box', 22, 10, 320, 'Delta Med'),
    (c, 'Electrode pads', 'أقطاب كهربائية', 'Consumables', 'pack', 18, 10, 150, 'Delta Med'),
    (c, 'Hot packs', 'كمادات ساخنة', 'Equipment', 'piece', 8, 4, 260, 'Active Gear Egypt'),
    (c, 'Foam rollers', 'أسطوانات فوم', 'Exercise', 'piece', 5, 3, 340, 'Active Gear Egypt');

  -- Expenses this month and last
  insert into public.expenses (clinic_id, category_id, spent_on, amount, description, paid_to)
  select c, ec.id, v.d, v.amount, v.descr, v.paid_to
  from (values
    ('Rent', date_trunc('month', current_date)::date, 35000, 'Monthly rent', 'Building owner'),
    ('Utilities', date_trunc('month', current_date)::date + 4, 3200, 'Electricity and water', 'Cairo Electricity'),
    ('Supplies', date_trunc('month', current_date)::date + 7, 4800, 'Tape, gel and electrodes', 'Delta Med'),
    ('Marketing', date_trunc('month', current_date)::date + 9, 6000, 'Social media ads', 'Meta'),
    ('Rent', (date_trunc('month', current_date) - interval '1 month')::date, 35000, 'Monthly rent', 'Building owner'),
    ('Equipment maintenance', (date_trunc('month', current_date) - interval '1 month')::date + 12, 2500, 'Shockwave device service', 'BTL Service'),
    ('Utilities', (date_trunc('month', current_date) - interval '1 month')::date + 4, 3050, 'Electricity and water', 'Cairo Electricity')
  ) as v(cat, d, amount, descr, paid_to)
  join public.expense_categories ec on ec.clinic_id = c and ec.name_en = v.cat;

  insert into public.coupons (clinic_id, code, kind, value, valid_to, max_uses)
  values (c, 'WELCOME10', 'percent', 10, current_date + 60, 100);

  return c;
end;
$$;
revoke all on function public.create_demo_clinic() from public, anon;
grant execute on function public.create_demo_clinic() to authenticated;
