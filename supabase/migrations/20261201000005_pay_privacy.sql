-- Salaries and commission rates are visible only to people with payroll.view or staff.manage.
-- Column privileges hide them from ordinary reads; an RPC returns them to those allowed.

revoke select on public.memberships from authenticated;
grant select (id, clinic_id, user_id, full_name_en, full_name_ar, email, phone, role_key, permissions, is_owner,
              needs_cosign, branch_ids, home_route, active, created_at, updated_at)
  on public.memberships to authenticated;

create or replace function public.staff_pay(p_clinic uuid)
returns table (membership_id uuid, monthly_salary numeric, commission_percent numeric)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.monthly_salary, m.commission_percent
  from public.memberships m
  where m.clinic_id = p_clinic
    and (app.has_perm(p_clinic, 'payroll.view') or app.has_perm(p_clinic, 'staff.manage'));
$$;
revoke all on function public.staff_pay(uuid) from public, anon;
grant execute on function public.staff_pay(uuid) to authenticated;
