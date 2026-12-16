-- When the clinic is open, when each person works, and the days nobody does.
--
-- The schedule has never known any of this. A receptionist could book a visit
-- at nine on a Friday with a therapist who only works evenings, and nothing in
-- the system would say a word. This is the ground the rest of staff management
-- stands on: leave, attendance and the automatic booking of a package's
-- sessions all need to know these three things first.
--
-- A clinic with nothing set up behaves exactly as it does today: no hours
-- recorded means no hours to contradict, so no warnings.

-- ---------------------------------------------------------------------------
-- 1. The clinic's week
-- ---------------------------------------------------------------------------
-- 0 is Sunday, matching JavaScript's getDay(), because the week is drawn in the
-- browser and a second convention would only invite an off-by-one.
create table public.clinic_hours (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time,
  closes_at time,
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, weekday),
  -- an open day needs both ends, and they have to be the right way round
  constraint clinic_hours_sane check (
    closed or (opens_at is not null and closes_at is not null and closes_at > opens_at)
  )
);

-- ---------------------------------------------------------------------------
-- 2. The days the whole clinic is shut
-- ---------------------------------------------------------------------------
create table public.clinic_holidays (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  on_date date not null,
  name_ar text,
  name_en text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- A removed holiday keeps its row, like everything else here, so the change
-- reaches other devices and the activity log. The date is therefore unique
-- only among the holidays that still stand — otherwise a date could never be
-- declared a holiday twice.
create unique index clinic_holidays_one_per_day
  on public.clinic_holidays (clinic_id, on_date) where deleted_at is null;
create index clinic_holidays_date_idx on public.clinic_holidays (clinic_id, on_date);

-- ---------------------------------------------------------------------------
-- 3. Each person's week
-- ---------------------------------------------------------------------------
-- One therapist works mornings, another evenings. Without this the schedule
-- treats them as interchangeable.
create table public.staff_hours (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time,
  ends_at time,
  off_day boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (membership_id, weekday),
  constraint staff_hours_sane check (
    off_day or (starts_at is not null and ends_at is not null and ends_at > starts_at)
  )
);
create index staff_hours_member_idx on public.staff_hours (membership_id);

-- ---------------------------------------------------------------------------
-- Housekeeping
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['clinic_hours', 'clinic_holidays', 'staff_hours'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function app.touch_updated_at()', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function app.audit()', t);
    execute format('create trigger freeze_clinic_id before update on public.%I for each row execute function app.freeze_clinic_id()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- A person's shift belongs to somebody in this clinic.
create or replace function app.check_hours_member()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.memberships m
                  where m.id = new.membership_id and m.clinic_id = new.clinic_id) then
    raise exception 'That person does not work at this clinic';
  end if;
  return new;
end;
$$;
create trigger check_hours_member before insert or update of membership_id, clinic_id
  on public.staff_hours for each row execute function app.check_hours_member();

-- ---------------------------------------------------------------------------
-- Who may see and set them
-- ---------------------------------------------------------------------------
-- Everybody in the clinic reads all three: a therapist booking a follow-up has
-- to know when the place is open and when a colleague is in. None of it is pay
-- or patient data. Setting the clinic's week is a settings job; setting who
-- works when is a staff job.
do $$
declare t text;
begin
  foreach t in array array['clinic_hours', 'clinic_holidays', 'staff_hours'] loop
    execute format('create policy "members read" on public.%I for select to authenticated using (app.is_member(clinic_id))', t);
  end loop;
end;
$$;

do $$
declare
  r record;
begin
  for r in select * from (values
    ('clinic_hours',    'settings.manage'),
    ('clinic_holidays', 'settings.manage'),
    ('staff_hours',     'staff.manage')
  ) as v(tbl, perm)
  loop
    execute format('create policy "write with %s" on public.%I for insert to authenticated with check (app.has_perm(clinic_id, %L))', r.perm, r.tbl, r.perm);
    execute format('create policy "update with %s" on public.%I for update to authenticated using (app.has_perm(clinic_id, %L)) with check (app.has_perm(clinic_id, %L))', r.perm, r.tbl, r.perm, r.perm);
    execute format('create policy "delete with %s" on public.%I for delete to authenticated using (app.has_perm(clinic_id, %L))', r.perm, r.tbl, r.perm);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Is this slot a sensible one?
-- ---------------------------------------------------------------------------
-- Answers, for one moment and one therapist, what is wrong with it — and
-- answers nothing when nothing is. A clinic that has set no hours gets an
-- empty answer, so the warning only ever appears once somebody has told the
-- system what the week looks like.
--
-- It warns; it does not refuse. Clinics run on exceptions: a patient who can
-- only come after closing, a therapist who comes in on their day off for one
-- case. The person booking knows things the table does not.
create or replace function public.slot_check(
  p_clinic uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_therapist uuid default null)
returns table (code text, detail text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  zone text;
  local_start timestamp;
  local_end timestamp;
  d date;
  dow smallint;
  t_start time;
  t_end time;
  h record;
  s record;
  holiday record;
begin
  if not app.is_member(p_clinic) then
    return; -- not yours to ask about
  end if;

  select coalesce(c.timezone, 'UTC') into zone from public.clinics c where c.id = p_clinic;
  local_start := p_starts_at at time zone zone;
  local_end   := p_ends_at   at time zone zone;
  d    := local_start::date;
  dow  := extract(dow from local_start)::smallint;
  t_start := local_start::time;
  t_end   := local_end::time;

  -- a public holiday closes everything
  select * into holiday from public.clinic_holidays ch
   where ch.clinic_id = p_clinic and ch.on_date = d and ch.deleted_at is null;
  if found then
    code := 'holiday';
    detail := coalesce(holiday.name_ar, holiday.name_en, '');
    return next;
  end if;

  select * into h from public.clinic_hours chx
   where chx.clinic_id = p_clinic and chx.weekday = dow;
  if found then
    if h.closed then
      code := 'clinic_closed'; detail := ''; return next;
    elsif t_start < h.opens_at or t_end > h.closes_at then
      code := 'outside_clinic_hours';
      detail := to_char(h.opens_at, 'HH24:MI') || '-' || to_char(h.closes_at, 'HH24:MI');
      return next;
    end if;
  end if;

  if p_therapist is not null then
    select * into s from public.staff_hours sh
     where sh.membership_id = p_therapist and sh.weekday = dow;
    if found then
      if s.off_day then
        code := 'therapist_off'; detail := ''; return next;
      elsif t_start < s.starts_at or t_end > s.ends_at then
        code := 'outside_staff_hours';
        detail := to_char(s.starts_at, 'HH24:MI') || '-' || to_char(s.ends_at, 'HH24:MI');
        return next;
      end if;
    end if;
  end if;

  return;
end;
$$;
revoke all on function public.slot_check(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.slot_check(uuid, timestamptz, timestamptz, uuid) to authenticated;
