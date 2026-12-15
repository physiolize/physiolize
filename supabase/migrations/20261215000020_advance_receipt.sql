-- An advance the person it was given to can see, and says they received.
--
-- Until now an advance was visible only to whoever runs payroll, which meant
-- the person whose salary it comes out of had no way of knowing it had been
-- written against them. A deduction nobody can check is a deduction anybody
-- can invent. So each person sees their own advances, and confirms receipt;
-- the confirmation carries a time, and like every other change to the row it
-- is written to the activity log.
--
-- They may confirm, and nothing else: the amount, the plan and the date stay
-- in the hands of whoever granted it.

alter table public.staff_advances
  add column if not exists acknowledged_at timestamptz,
  add column if not exists acknowledged_by uuid references public.memberships(id);

-- Your own advances are yours to see, whoever you are.
drop policy if exists "read with payroll.view" on public.staff_advances;
create policy "read own or with payroll.view" on public.staff_advances for select to authenticated
  using (
    app.has_perm(clinic_id, 'payroll.view')
    or membership_id = app.my_membership_id(clinic_id)
  );

-- And yours to confirm. The trigger below is what keeps that to a confirmation.
drop policy if exists "update with staff.manage" on public.staff_advances;
create policy "update with staff.manage or confirm own" on public.staff_advances for update to authenticated
  using (
    app.has_perm(clinic_id, 'staff.manage')
    or app.has_perm(clinic_id, 'expenses.edit')
    or membership_id = app.my_membership_id(clinic_id)
  )
  with check (
    app.has_perm(clinic_id, 'staff.manage')
    or app.has_perm(clinic_id, 'expenses.edit')
    or membership_id = app.my_membership_id(clinic_id)
  );

-- Somebody confirming their own advance may move the confirmation and nothing
-- else. Without this the policy above would let them edit the amount.
create or replace function app.guard_advance_edit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  may_grant boolean;
begin
  if (select auth.uid()) is null then
    return new; -- service role / migrations
  end if;
  may_grant := app.has_perm(new.clinic_id, 'staff.manage')
            or app.has_perm(new.clinic_id, 'expenses.edit');
  if may_grant then
    return new;
  end if;
  -- the person themself: only the two confirmation columns may move
  if new.amount is distinct from old.amount
     or new.membership_id is distinct from old.membership_id
     or new.given_on is distinct from old.given_on
     or new.repay_kind is distinct from old.repay_kind
     or new.instalment_amount is distinct from old.instalment_amount
     or new.note is distinct from old.note
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'You may only confirm that you received this advance';
  end if;
  -- and a confirmation is theirs, made once
  if new.acknowledged_at is distinct from old.acknowledged_at then
    if old.acknowledged_at is not null then
      raise exception 'This advance was already confirmed';
    end if;
    if new.acknowledged_by is distinct from app.my_membership_id(new.clinic_id) then
      raise exception 'Only this person can confirm their own advance';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_advance_edit on public.staff_advances;
create trigger guard_advance_edit before update on public.staff_advances
  for each row execute function app.guard_advance_edit();

-- What each person still has to confirm, for the notice in their own day.
create or replace function public.my_advances()
returns table (id uuid, clinic_id uuid, amount numeric, given_on date,
               repay_kind text, instalment_amount numeric, note text,
               acknowledged_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.clinic_id, a.amount, a.given_on, a.repay_kind, a.instalment_amount,
         a.note, a.acknowledged_at, a.created_at
    from public.staff_advances a
    join public.memberships m on m.id = a.membership_id
   where a.deleted_at is null
     and m.user_id = (select auth.uid())
     and m.active
   order by a.created_at desc;
$$;
revoke all on function public.my_advances() from public, anon;
grant execute on function public.my_advances() to authenticated;
