-- The handoff from the assessing therapist to the one who treats.
--
-- Until now the assessment ended in a note, and whoever took the patient for
-- the next session read the whole file looking for what to do. This adds the
-- two things that were missing: the parts of the history a physiotherapist
-- actually takes, and a plan of exercises written once and carried forward.

-- ---------------------------------------------------------------------------
-- The history a physiotherapist takes
-- ---------------------------------------------------------------------------
-- chronic_conditions and past_surgeries already hold the past history, so they
-- stay as they are and nothing a clinic has already written moves.

alter table public.medical_history
  add column if not exists personal_history text, -- occupation, smoking, living situation
  add column if not exists present_history text,  -- onset, mechanism, how it has run
  add column if not exists special_history text;  -- systems review and red flags

-- ---------------------------------------------------------------------------
-- The plan
-- ---------------------------------------------------------------------------

create table public.treatment_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  -- the assessment this came out of, when it came out of one
  assessment_id uuid references public.assessments(id) on delete set null,
  -- who is to carry it out; null until the patient is assigned
  therapist_id uuid references public.memberships(id),
  -- [{ name, sets, reps, hold_s, frequency, notes }] — editable by whoever treats
  exercises jsonb not null default '[]',
  goals text,
  precautions text,
  status text not null default 'active' check (status in ('active', 'ended')),
  -- set when the treating therapist has actually read the handoff, so the app
  -- can stop putting it in front of them
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.memberships(id),
  author_id uuid references public.memberships(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- exercises is a list, never an object: the UI indexes into it
  constraint treatment_plans_exercises_is_list check (jsonb_typeof(exercises) = 'array')
);

create index treatment_plans_patient_idx on public.treatment_plans (patient_id);
-- "what is waiting for me" on the day's list
create index treatment_plans_therapist_open_idx
  on public.treatment_plans (therapist_id) where acknowledged_at is null and deleted_at is null;

create trigger touch_updated_at before update on public.treatment_plans
  for each row execute function app.touch_updated_at();
create trigger audit_row after insert or update or delete on public.treatment_plans
  for each row execute function app.audit();
create trigger check_patient_clinic before insert or update of patient_id, clinic_id
  on public.treatment_plans for each row execute function app.check_patient_clinic();
create trigger freeze_clinic_id before update on public.treatment_plans
  for each row execute function app.freeze_clinic_id();

alter table public.treatment_plans enable row level security;

create policy "read with clinical.view" on public.treatment_plans for select to authenticated
  using (app.has_perm(clinic_id, 'clinical.view'));
create policy "insert with clinical.edit" on public.treatment_plans for insert to authenticated
  with check (app.has_perm(clinic_id, 'clinical.edit'));
create policy "update with clinical.edit" on public.treatment_plans for update to authenticated
  using (app.has_perm(clinic_id, 'clinical.edit'))
  with check (app.has_perm(clinic_id, 'clinical.edit'));

create policy "only visible patients" on public.treatment_plans as restrictive for all to authenticated
  using (app.can_see_patient_id(patient_id))
  with check (app.can_see_patient_id(patient_id));
