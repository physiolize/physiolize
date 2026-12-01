-- Indexes for the sync engine (clinic_id + updated_at on every synced table) and common lookups.
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'clinic_id' and tb.table_type = 'BASE TABLE'
      and c.table_name not in ('audit_log', 'clinic_counters')
      and exists (select 1 from information_schema.columns u where u.table_schema = 'public' and u.table_name = c.table_name and u.column_name = 'updated_at')
  loop
    execute format('create index if not exists %I on public.%I (clinic_id, updated_at)', t || '_sync_idx', t);
  end loop;
end;
$$;
create index if not exists payments_invoice_idx on public.payments (invoice_id);
create index if not exists installments_invoice_idx on public.installments (invoice_id);
create index if not exists claims_invoice_idx on public.insurance_claims (invoice_id);
create index if not exists patient_files_patient_idx on public.patient_files (patient_id);
create index if not exists discharges_patient_idx on public.discharges (patient_id);
create index if not exists patient_packages_patient_idx on public.patient_packages (patient_id);
create index if not exists sessions_author_idx on public.treatment_sessions (author_id, session_date);
create index if not exists appointments_patient_idx on public.appointments (patient_id);
