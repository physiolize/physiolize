-- Fixed appointments for a package.
--
-- When a patient buys a package, the clinic can book all of its sessions at once on the
-- weekdays and time they agreed. Each appointment it creates remembers the package it
-- belongs to, so the clinic can see how many of a package's sessions are already on the
-- books and does not book the same package twice by mistake.
--
-- Nothing here books anything by itself: the app proposes the dates, the person checks
-- them and confirms. A visit that is later cancelled or missed is left alone, so no
-- replacement appears without someone asking for it.

alter table public.appointments
  add column if not exists patient_package_id uuid references public.patient_packages(id) on delete set null;

create index if not exists appointments_package_idx
  on public.appointments (patient_package_id) where patient_package_id is not null;

-- An appointment may only point at a package of the same clinic, for the same patient.
-- Without this, a booking could be tied to a package that belongs to someone else.
create or replace function app.check_appt_package()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.patient_package_id is null then
    return new;
  end if;
  if not exists (
    select 1 from public.patient_packages k
     where k.id = new.patient_package_id
       and k.clinic_id = new.clinic_id
       and k.patient_id = new.patient_id
       and k.deleted_at is null
  ) then
    raise exception 'That package is not this patient''s';
  end if;
  return new;
end;
$$;

create trigger check_appt_package
  before insert or update of patient_package_id, patient_id, clinic_id
  on public.appointments
  for each row execute function app.check_appt_package();
