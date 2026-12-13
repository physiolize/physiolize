-- Standardised outcome measures.
--
-- Until now a therapist typed the name of a scale and a number into a free-text
-- row, so nothing could be charted, compared or trusted. This table holds one
-- taking of one measure, with the patient's own answers kept beside the score so
-- the number can always be traced back to what was actually ticked.
--
-- Which measures ship is a licensing matter, not a technical one: only
-- instruments that are free to reproduce are in app code. A measure whose
-- author requires permission is simply absent, and no lookalike stands in
-- for it.

create table public.measurements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  -- the visit this was taken at, when it was taken during one
  assessment_id uuid references public.assessments(id) on delete set null,
  -- which instrument: matches a key in src/lib/measures.js
  measure_code text not null,
  taken_on date not null default current_date,
  -- the computed result, and the scale it sits on, frozen at the time of
  -- taking: a later revision of an instrument must not silently rescale
  -- a patient's history
  score numeric,
  max_score numeric,
  -- what the patient actually answered, item by item
  answers jsonb not null default '{}',
  -- for a measured quantity rather than a questionnaire: joint, movement,
  -- side, unit
  detail jsonb not null default '{}',
  note text,
  author_id uuid references public.memberships(id),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint measurements_score_within_max check (
    score is null or max_score is null or (score >= 0 and score <= max_score)
  )
);

-- the progress chart reads one patient's one measure in date order
create index measurements_patient_code_date_idx
  on public.measurements (patient_id, measure_code, taken_on);
create index measurements_clinic_idx on public.measurements (clinic_id);

create trigger touch_updated_at before update on public.measurements
  for each row execute function app.touch_updated_at();
create trigger audit_row after insert or update or delete on public.measurements
  for each row execute function app.audit();
create trigger check_patient_clinic before insert or update of patient_id, clinic_id
  on public.measurements for each row execute function app.check_patient_clinic();
create trigger freeze_clinic_id before update on public.measurements
  for each row execute function app.freeze_clinic_id();

alter table public.measurements enable row level security;

create policy "read with clinical.view" on public.measurements for select to authenticated
  using (app.has_perm(clinic_id, 'clinical.view'));
create policy "insert with clinical.edit" on public.measurements for insert to authenticated
  with check (app.has_perm(clinic_id, 'clinical.edit'));
create policy "update with clinical.edit" on public.measurements for update to authenticated
  using (app.has_perm(clinic_id, 'clinical.edit'))
  with check (app.has_perm(clinic_id, 'clinical.edit'));

-- and, like every other clinical row, only for a patient this user may see
create policy "only visible patients" on public.measurements as restrictive for all to authenticated
  using (app.can_see_patient_id(patient_id))
  with check (app.can_see_patient_id(patient_id));
