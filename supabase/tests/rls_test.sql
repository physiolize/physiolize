-- Security tests for Physiolize row level security. Run against a database with the
-- stub + migrations applied. Every check raises an exception when it fails.
\set ON_ERROR_STOP 1
\set QUIET 1

-- People
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner.a@test'),
  ('00000000-0000-0000-0000-00000000000b', 'owner.b@test'),
  ('00000000-0000-0000-0000-00000000000c', 'junior.c@test'),
  ('00000000-0000-0000-0000-00000000000d', 'reception.d@test'),
  ('00000000-0000-0000-0000-00000000000e', 'senior.e@test'),
  ('00000000-0000-0000-0000-00000000000f', 'stranger.f@test');

create schema t;
create table t.ids (k text primary key, v uuid);
grant usage on schema t to authenticated, anon;
grant all on t.ids to authenticated;

create function t.expect_error(q text, label text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    raise notice 'PASS (blocked) %: %', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % was allowed', label;
end $$;
grant execute on function t.expect_error(text, text) to authenticated, anon;

create function t.expect(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS %', label;
end $$;
grant execute on function t.expect(boolean, text) to authenticated;

create function t.id(k text) returns uuid language sql stable as $$ select v from t.ids where k = $1 $$;
grant execute on function t.id(text) to authenticated;

-- Clinics normally open through checkout (service key); the tests open them directly.
grant execute on function public.create_clinic(text, text, text, text, text, text) to authenticated;

-- Owner A opens clinic A
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into t.ids values ('clinicA', public.create_clinic('Clinic A', 'عيادة أ', 'EGP', 'EG', 'Owner A', 'المالك أ'));
reset role;

-- Owner B opens clinic B
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into t.ids values ('clinicB', public.create_clinic('Clinic B', null, 'SAR', 'SA', 'Owner B', null));
reset role;
-- Both test clinics are paid up; section 16 tests the paywall itself.
update public.clinic_subscriptions set paid_until = now() + interval '1 month' where clinic_id in (t.id('clinicA'), t.id('clinicB'));
set role authenticated;
insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at) values (t.id('clinicB'), 'Bee', 'Patient', now());
insert into t.ids select 'patientB', id from public.patients where first_name_en = 'Bee';
reset role;

-- Owner A adds staff (membership rows; the auth accounts are created by the edge function in production)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.memberships (clinic_id, user_id, full_name_en, role_key, permissions, needs_cosign)
select t.id('clinicA'), '00000000-0000-0000-0000-00000000000c', 'Junior C', key, permissions, needs_cosign from public.role_templates where key = 'junior_physiotherapist';
insert into public.memberships (clinic_id, user_id, full_name_en, role_key, permissions)
select t.id('clinicA'), '00000000-0000-0000-0000-00000000000d', 'Reception D', key, permissions from public.role_templates where key = 'reception';
insert into public.memberships (clinic_id, user_id, full_name_en, role_key, permissions)
select t.id('clinicA'), '00000000-0000-0000-0000-00000000000e', 'Senior E', key, permissions from public.role_templates where key = 'senior_physiotherapist';
select t.expect((select count(*) from public.memberships where full_name_en in ('Junior C','Reception D','Senior E') and user_id is not null) = 0, 'staff added in the app are not linked to accounts');
-- the invite function (service role) links the accounts
reset role;
select set_config('request.jwt.claim.sub', '', false);
update public.memberships set user_id = '00000000-0000-0000-0000-00000000000c' where full_name_en = 'Junior C';
update public.memberships set user_id = '00000000-0000-0000-0000-00000000000d' where full_name_en = 'Reception D';
update public.memberships set user_id = '00000000-0000-0000-0000-00000000000e' where full_name_en = 'Senior E';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into t.ids select 'memC', id from public.memberships where user_id = '00000000-0000-0000-0000-00000000000c';
insert into t.ids select 'memE', id from public.memberships where user_id = '00000000-0000-0000-0000-00000000000e';

insert into public.patients (clinic_id, first_name_en, last_name_en, primary_therapist_id, consent_given_at)
values (t.id('clinicA'), 'Ahmed', 'Hassan', t.id('memC'), now()),
       (t.id('clinicA'), 'Mona', 'Ali', t.id('memE'), now());
insert into t.ids select 'patC', id from public.patients where first_name_en = 'Ahmed';
insert into t.ids select 'patE', id from public.patients where first_name_en = 'Mona';
select t.expect((select file_number from public.patients where id = t.id('patC')) like 'PZ-0000_', 'patients get file numbers');

-- 1. Owner A cannot see or touch clinic B
select t.expect((select count(*) from public.clinics where id = t.id('clinicB')) = 0, 'owner A cannot see clinic B');
select t.expect((select count(*) from public.patients where id = t.id('patientB')) = 0, 'owner A cannot see clinic B patients');
select t.expect_error(format('insert into public.patients (clinic_id, first_name_en, last_name_en) values (%L, ''X'', ''Y'')', t.id('clinicB')), 'insert patient into another clinic');
select t.expect_error(format('insert into public.patients (clinic_id, first_name_en, last_name_en) values (%L, ''X'', ''Y'')', t.id('clinicA')), 'patient without consent');
select t.expect_error(format('insert into public.treatment_sessions (clinic_id, patient_id) values (%L, %L)', t.id('clinicA'), t.id('patientB')), 'note for a patient of another clinic');
update public.patients set last_name_en = 'Hacked' where id = t.id('patientB');
reset role;
select t.expect((select last_name_en from public.patients where id = t.id('patientB')) = 'Patient', 'update on other clinic patient had no effect');

-- 2. Junior C: sees only own patient, notes need co-sign, cannot co-sign, cannot raise own access
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect((select count(*) from public.patients) = 1, 'junior sees only own patient');
select t.expect((select count(*) from public.treatment_sessions where patient_id = t.id('patE')) = 0, 'junior cannot read other therapist patient notes');
select t.expect_error(format('insert into public.treatment_sessions (clinic_id, patient_id, subjective) values (%L, %L, ''x'')', t.id('clinicA'), t.id('patE')), 'junior writes note for a patient not theirs');
insert into public.treatment_sessions (clinic_id, patient_id, subjective, status) values (t.id('clinicA'), t.id('patC'), 'Knee pain 6/10', 'signed');
insert into t.ids select 'noteC', id from public.treatment_sessions where subjective = 'Knee pain 6/10';
select t.expect((select status from public.treatment_sessions where id = t.id('noteC')) = 'awaiting_cosign', 'junior note goes to awaiting co-sign');
select t.expect((select author_id from public.treatment_sessions where id = t.id('noteC')) = t.id('memC'), 'author is set from the signed-in user');
select t.expect_error(format('update public.treatment_sessions set subjective = ''changed'' where id = %L', t.id('noteC')), 'edit a note awaiting co-sign');
select t.expect_error(format('select public.cosign_note(''treatment_sessions'', %L)', t.id('noteC')), 'junior co-signs own note');
select t.expect_error(format('update public.memberships set permissions = array(select key from public.permission_catalog) where id = %L', t.id('memC')), 'junior gives self all permissions');
select t.expect_error(format('update public.memberships set is_owner = true where id = %L', t.id('memC')), 'junior makes self owner');
select t.expect_error(format('update public.memberships set monthly_salary = 99999 where id = %L', t.id('memC')), 'junior raises own salary');
select t.expect((select count(*) from public.invoices) = 0, 'junior cannot see invoices');
select t.expect((select count(*) from public.audit_log) = 0, 'junior cannot read the activity log');
select t.expect_error(format('delete from public.patients where id = %L', t.id('patC')), 'delete a patient');
reset role;

-- 3. Reception D: registers patients and bills, but no clinical notes
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect((select count(*) from public.patients) = 2, 'reception sees every patient');
select t.expect((select count(*) from public.treatment_sessions) = 0, 'reception cannot read clinical notes');
select t.expect_error(format('insert into public.treatment_sessions (clinic_id, patient_id) values (%L, %L)', t.id('clinicA'), t.id('patC')), 'reception writes a clinical note');
select t.expect_error(format('select public.cosign_note(''treatment_sessions'', %L)', t.id('noteC')), 'reception co-signs');
insert into public.invoices (clinic_id, patient_id, currency, items, subtotal, total, patient_share) values (t.id('clinicA'), t.id('patC'), 'EGP', '[{"qty":1,"price":500}]', 1, 1, 1);
insert into t.ids select 'inv', id from public.invoices limit 1;
select t.expect((select number from public.invoices where id = t.id('inv')) like 'INV-____-00001', 'invoices get numbers');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method) values (t.id('clinicA'), t.id('inv'), t.id('patC'), 200, 'instapay');
select t.expect((select status from public.invoices where id = t.id('inv')) = 'partially_paid', 'invoice becomes partially paid');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method) values (t.id('clinicA'), t.id('inv'), t.id('patC'), 300, 'cash');
select t.expect((select status from public.invoices where id = t.id('inv')) = 'paid', 'invoice becomes paid');
select t.expect_error(format('insert into public.payments (clinic_id, invoice_id, patient_id, amount, method) values (%L, %L, %L, 10, ''cash'')', t.id('clinicA'), t.id('inv'), t.id('patE')), 'payment for the wrong patient');
update public.clinics set vat_rate = 0 where id = t.id('clinicA');
reset role;
select t.expect((select vat_rate from public.clinics where id = t.id('clinicA')) = 14, 'reception cannot change clinic settings');

-- 4. Senior E co-signs; signed notes stay locked
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select public.cosign_note('treatment_sessions', t.id('noteC'));
select t.expect((select status from public.treatment_sessions where id = t.id('noteC')) = 'cosigned', 'senior co-signs');
select t.expect((select cosigned_by from public.treatment_sessions where id = t.id('noteC')) = t.id('memE'), 'co-signer recorded');
select t.expect_error(format('update public.treatment_sessions set subjective = ''rewritten'' where id = %L', t.id('noteC')), 'edit a co-signed note');
insert into public.treatment_sessions (clinic_id, patient_id, free_text, note_format, status) values (t.id('clinicA'), t.id('patE'), 'Shoulder mobilisation', 'free', 'signed');
select t.expect((select status from public.treatment_sessions where free_text = 'Shoulder mobilisation') = 'signed', 'senior note is signed directly');
select t.expect_error('insert into public.treatment_sessions (clinic_id, patient_id, status) select clinic_id, id, ''cosigned'' from public.patients where first_name_en = ''Mona''', 'create a note already co-signed');
reset role;

-- 5. Strangers and anonymous visitors see nothing
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select t.expect((select count(*) from public.patients) = 0, 'stranger sees no patients');
select t.expect((select count(*) from public.clinics) = 0, 'stranger sees no clinics');
select t.expect((select count(*) from public.memberships) = 0, 'stranger sees no staff');
select t.expect_error(format('insert into public.memberships (clinic_id, user_id, full_name_en, role_key, permissions, is_owner) values (%L, %L, ''Me'', ''manager'', ''{}'', true)', t.id('clinicA'), '00000000-0000-0000-0000-00000000000f'), 'stranger joins a clinic as owner');
select t.expect_error(format('insert into public.memberships (clinic_id, user_id, full_name_en, role_key, permissions) values (%L, %L, ''Me'', ''manager'', ''{}'')', t.id('clinicA'), '00000000-0000-0000-0000-00000000000f'), 'stranger joins a clinic');
reset role;

select set_config('request.jwt.claim.sub', '', false);
set role anon;
select t.expect_error('select count(*) from public.patients', 'anonymous reads patients');
select t.expect_error('select public.create_clinic(''x'',''x'',''EGP'',''EG'',''x'',''x'')', 'anonymous creates a clinic');
reset role;

-- 6. Storage paths
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
insert into storage.objects (bucket_id, name) values ('patient-files', t.id('clinicA') || '/' || t.id('patC') || '/xray.jpg');
select t.expect_error(format('insert into storage.objects (bucket_id, name) values (''patient-files'', %L)', t.id('clinicA') || '/' || t.id('patE') || '/x.jpg'), 'upload a file for a patient not theirs');
select t.expect_error(format('insert into storage.objects (bucket_id, name) values (''patient-files'', %L)', t.id('clinicB') || '/' || t.id('patientB') || '/x.jpg'), 'upload into another clinic');
select t.expect_error('insert into storage.objects (bucket_id, name) values (''patient-files'', ''not-a-uuid/x.jpg'')', 'upload with a bad path');
select t.expect((select count(*) from storage.objects) = 1, 'junior sees only their own uploads');
reset role;

-- 7. Audit
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect((select count(*) from public.audit_log where table_name = 'treatment_sessions') >= 2, 'clinical changes are logged');
select t.expect_error('insert into public.audit_log (clinic_id, table_name, action) values (gen_random_uuid(), ''x'', ''x'')', 'write the activity log directly');
reset role;

-- 8. Pay is private
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect_error('select monthly_salary from public.memberships', 'junior reads colleagues salaries');
select t.expect((select count(*) from public.staff_pay(t.id('clinicA'))) = 0, 'junior gets no pay rows');
select t.expect((select count(*) from public.memberships) >= 4, 'junior still sees colleagues names');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect((select count(*) from public.staff_pay(t.id('clinicA'))) >= 4, 'owner gets pay rows');
update public.memberships set monthly_salary = 9000 where id = t.id('memC');
reset role;
select t.expect((select monthly_salary from public.memberships where id = t.id('memC')) = 9000, 'owner can set pay');

-- 9. Clinic creation is capped per account
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select public.create_clinic('Spam 1', 'سبام', 'EGP', 'EG', 'Junior', 'جونيور');
select public.create_clinic('Spam 2', 'سبام', 'EGP', 'EG', 'Junior', 'جونيور');
select public.create_clinic('Spam 3', 'سبام', 'EGP', 'EG', 'Junior', 'جونيور');
select public.create_clinic('Spam 4', 'سبام', 'EGP', 'EG', 'Junior', 'جونيور');
select public.create_clinic('Spam 5', 'سبام', 'EGP', 'EG', 'Junior', 'جونيور');
select t.expect_error('select public.create_clinic(''Spam 6'', ''سبام'', ''EGP'', ''EG'', ''Junior'', ''جونيور'')', 'one account creates a 6th clinic');
reset role;

-- 10. Nightly safety copy works and is private
select t.expect(backup.take_snapshot(7) >= 25, 'snapshot copies every clinic table');
select t.expect((select row_count from backup.snapshots where table_name = 'patients' order by id desc limit 1) = (select count(*) from public.patients), 'snapshot has every patient');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error('select count(*) from backup.snapshots', 'clinic owner reads the safety copies');
select t.expect_error('select backup.take_snapshot(1)', 'clinic owner runs the snapshot');
reset role;
set role anon;
select t.expect_error('select count(*) from backup.snapshots', 'anonymous reads the safety copies');
reset role;

-- 11. v1.1: notes cannot be rewritten and co-sign cannot be skipped
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
insert into public.treatment_sessions (clinic_id, patient_id, subjective, status) values (t.id('clinicA'), t.id('patC'), 'v11 junior signed', 'signed');
insert into t.ids select 'n11a', id from public.treatment_sessions where subjective = 'v11 junior signed';
select t.expect_error(format('update public.treatment_sessions set status = ''signed'' where id = %L', t.id('n11a')), 'junior moves own note from awaiting to signed');
insert into public.treatment_sessions (clinic_id, patient_id, subjective, cosigned_by) values (t.id('clinicA'), t.id('patC'), 'v11 junior draft', t.id('memE'));
insert into t.ids select 'n11b', id from public.treatment_sessions where subjective = 'v11 junior draft';
select t.expect((select cosigned_by from public.treatment_sessions where id = t.id('n11b')) is null, 'a forged co-signer is dropped on insert');
select t.expect_error(format('update public.treatment_sessions set author_id = %L where id = %L', t.id('memE'), t.id('n11b')), 'junior credits a draft to a senior');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error(format('select public.return_note(''treatment_sessions'', %L, '''')', t.id('n11a')), 'senior returns a note without a comment');
select public.return_note('treatment_sessions', t.id('n11a'), 'Add the knee flexion range');
select t.expect((select status from public.treatment_sessions where id = t.id('n11a')) = 'draft', 'senior sends a note back to draft');
select t.expect_error(format('update public.treatment_sessions set subjective = ''senior edit'' where id = %L', t.id('n11a')), 'senior edits the junior draft');
insert into public.treatment_sessions (clinic_id, patient_id, subjective, status) values (t.id('clinicA'), t.id('patE'), 'v11 senior signed', 'signed');
insert into t.ids select 'n11c', id from public.treatment_sessions where subjective = 'v11 senior signed';
select t.expect_error(format('update public.treatment_sessions set deleted_at = now(), subjective = ''REWRITTEN'' where id = %L', t.id('n11c')), 'rewrite a signed note while deleting it');
select t.expect_error(format('update public.treatment_sessions set deleted_at = now() where id = %L', t.id('n11c')), 'non-manager removes a signed note');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
update public.treatment_sessions set subjective = 'v11 fixed', status = 'signed' where id = t.id('n11a');
select t.expect((select status from public.treatment_sessions where id = t.id('n11a')) = 'awaiting_cosign', 'returned note goes back to co-sign after the fix');
-- discharge
insert into public.discharges (clinic_id, patient_id, reason) values (t.id('clinicA'), t.id('patC'), 'goals met');
insert into t.ids select 'dis', id from public.discharges where patient_id = t.id('patC');
select t.expect((select status from public.discharges where id = t.id('dis')) = 'awaiting_cosign', 'junior discharge waits for co-sign');
select t.expect((select status from public.patients where id = t.id('patC')) = 'discharged', 'discharge sets the patient status on the server');
select t.expect_error(format('insert into public.discharges (clinic_id, patient_id) values (%L, %L)', t.id('clinicA'), t.id('patC')), 'discharge the same patient twice');
select t.expect_error(format('update public.discharges set reason = ''changed'' where id = %L', t.id('dis')), 'edit a saved discharge');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select public.cosign_note('discharges', t.id('dis'));
select t.expect((select status from public.discharges where id = t.id('dis')) = 'cosigned', 'senior co-signs the discharge');
reset role;

-- 12. v1.1: no double booking
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
insert into public.appointments (clinic_id, patient_id, therapist_id, starts_at, ends_at) values (t.id('clinicA'), t.id('patE'), t.id('memE'), '2027-01-10 10:00+02', '2027-01-10 10:45+02');
select t.expect_error(format('insert into public.appointments (clinic_id, patient_id, therapist_id, starts_at, ends_at) values (%L, %L, %L, ''2027-01-10 10:30+02'', ''2027-01-10 11:15+02'')', t.id('clinicA'), t.id('patE'), t.id('memE')), 'double-book a therapist');
insert into public.appointments (clinic_id, patient_id, therapist_id, starts_at, ends_at, allow_overlap) values (t.id('clinicA'), t.id('patE'), t.id('memE'), '2027-01-10 10:30+02', '2027-01-10 11:15+02', true);
select t.expect((select count(*) from public.appointments where therapist_id = t.id('memE') and starts_at >= '2027-01-10' and starts_at < '2027-01-11') = 2, 'an overlap is allowed when the booking says so');

-- 13. v1.1: package sessions are used once per record
insert into public.patient_packages (clinic_id, patient_id, sessions_total) values (t.id('clinicA'), t.id('patE'), 1);
insert into t.ids select 'pp', id from public.patient_packages where patient_id = t.id('patE') limit 1;
insert into public.package_usages (id, clinic_id, patient_package_id) values ('11111111-0000-0000-0000-000000000001', t.id('clinicA'), t.id('pp'));
select t.expect((select sessions_used from public.patient_packages where id = t.id('pp')) = 1, 'using a package session counts it');
select t.expect_error(format('insert into public.package_usages (id, clinic_id, patient_package_id) values (''11111111-0000-0000-0000-000000000001'', %L, %L)', t.id('clinicA'), t.id('pp')), 'a replayed package use counts twice');

-- 14. v1.1: money controls
select t.expect_error(format('insert into public.invoices (clinic_id, patient_id, currency, items, discount_kind, discount_value) values (%L, %L, ''EGP'', ''[{"qty":1,"price":400}]'', ''amount'', 100)', t.id('clinicA'), t.id('patE')), 'reception gives a discount without permission');
insert into public.invoices (clinic_id, patient_id, currency, items, total) values (t.id('clinicA'), t.id('patE'), 'EGP', '[{"qty":2,"price":300}]', 5);
insert into t.ids select 'inv2', id from public.invoices where patient_id = t.id('patE') order by created_at desc limit 1;
select t.expect((select total from public.invoices where id = t.id('inv2')) = 600, 'the server computes the invoice total');
select t.expect_error(format('update public.invoices set total = 1 where id = %L', t.id('inv2')), 'change an issued invoice total');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at) values (t.id('clinicA'), t.id('inv2'), t.id('patE'), 600, 'cash', '2027-01-05 12:00+02');
insert into t.ids select 'pay2', id from public.payments where invoice_id = t.id('inv2');
select t.expect_error(format('update public.payments set amount = 1 where id = %L', t.id('pay2')), 'reception shrinks a payment');
select t.expect_error(format('update public.payments set deleted_at = now() where id = %L', t.id('pay2')), 'reception deletes a payment');
select t.expect_error(format('insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, kind, reason) values (%L, %L, %L, 100, ''cash'', ''refund'', ''x'')', t.id('clinicA'), t.id('inv2'), t.id('patE')), 'reception refunds without permission');
select t.expect_error(format('update public.invoices set status = ''void'' where id = %L', t.id('inv2')), 'void a paid invoice');
insert into public.cash_closings (clinic_id, closed_on, counted_cash) values (t.id('clinicA'), '2027-01-05', 600);
select t.expect_error(format('insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at) values (%L, %L, %L, 1, ''cash'', ''2027-01-05 15:00+02'')', t.id('clinicA'), t.id('inv'), t.id('patC')), 'add a payment to a closed day');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error(format('insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, kind) values (%L, %L, %L, 100, ''cash'', ''refund'')', t.id('clinicA'), t.id('inv2'), t.id('patE')), 'refund with no reason');
select t.expect_error(format('insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, kind, reason) values (%L, %L, %L, 700, ''cash'', ''refund'', ''x'')', t.id('clinicA'), t.id('inv2'), t.id('patE')), 'refund more than was paid');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, kind, reason) values (t.id('clinicA'), t.id('inv2'), t.id('patE'), 600, 'cash', 'refund', 'Package cancelled');
update public.invoices set status = 'void' where id = t.id('inv2');
select t.expect((select status from public.invoices where id = t.id('inv2')) = 'void', 'void after a full refund');
insert into public.insurers (clinic_id, name_en, coverage_percent) values (t.id('clinicA'), 'Test Insurer', 50);
insert into public.invoices (clinic_id, patient_id, currency, items, insurer_id) select t.id('clinicA'), t.id('patE'), 'EGP', '[{"qty":1,"price":400}]', id from public.insurers where name_en = 'Test Insurer';
insert into t.ids select 'inv3', id from public.invoices where patient_id = t.id('patE') order by created_at desc limit 1;
select t.expect((select insurer_share from public.invoices where id = t.id('inv3')) = 200, 'insurer share comes from the insurer coverage');
insert into public.insurance_claims (clinic_id, insurer_id, invoice_id, patient_id, amount) select t.id('clinicA'), insurer_id, id, patient_id, insurer_share from public.invoices where id = t.id('inv3');
insert into t.ids select 'claim', id from public.insurance_claims where invoice_id = t.id('inv3');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, claim_id) values (t.id('clinicA'), t.id('inv3'), t.id('patE'), 200, 'insurance', t.id('claim'));
select t.expect_error(format('insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, claim_id) values (%L, %L, %L, 200, ''insurance'', %L)', t.id('clinicA'), t.id('inv3'), t.id('patE'), t.id('claim')), 'a claim paid twice');
reset role;

-- 15. Subscriptions and promo codes
insert into platform.promo_codes (code, label, percent_off, duration_months, max_clinics) values
  ('TEST-MONTH-1', 'test month', 100, 1, 1), ('TEST-LIFE-01', 'test life', 100, null, 5);
select t.expect((select count(*) from public.clinic_subscriptions where clinic_id in (t.id('clinicA'), t.id('clinicB'))) = 2, 'new clinics get a subscription row');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect_error(format('select public.redeem_promo(%L, ''TEST-MONTH-1'')', t.id('clinicA')), 'reception redeems a promo code');
select t.expect_error(format('update public.clinic_subscriptions set percent_off = 100, discount_lifetime = true where clinic_id = %L', t.id('clinicA')), 'edit the subscription directly');
select t.expect_error('select count(*) from platform.promo_codes', 'read the promo code list');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect((select public.redeem_promo(t.id('clinicA'), 'nope-nope-1') ->> 'error') = 'invalid', 'a wrong code is refused');
select t.expect((select public.redeem_promo(t.id('clinicA'), ' test-month-1 ') ->> 'ok')::boolean, 'owner redeems the month code (spaces and case ignored)');
select t.expect((select percent_off = 100 and not discount_lifetime and discount_until > now() + interval '27 days' from public.clinic_subscriptions where clinic_id = t.id('clinicA')), 'the month code gives one free month');
select t.expect((select public.redeem_promo(t.id('clinicA'), 'TEST-MONTH-1') ->> 'error') = 'already_used', 'the same clinic uses a code twice');
select t.expect_error(format('select public.redeem_promo(%L, ''TEST-LIFE-01'')', t.id('clinicB')), 'redeem for a clinic you do not manage');
select t.expect((select public.redeem_promo(t.id('clinicA'), 'TEST-LIFE-01') ->> 'ok')::boolean, 'a lifetime code replaces a month code');
select t.expect((select discount_lifetime from public.clinic_subscriptions where clinic_id = t.id('clinicA')), 'lifetime discount recorded');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select public.redeem_promo(t.id('clinicB'), 'TEST-MONTH-1') ->> 'error') = 'limit_reached', 'a code past its clinic limit');
select t.expect((select count(*) from public.clinic_subscriptions) = 1, 'a manager sees only their own subscription');
select public.redeem_promo(t.id('clinicB'), 'WRONG-CODE-' || g) from generate_series(1, 10) g;
select t.expect((select public.redeem_promo(t.id('clinicB'), 'TEST-LIFE-01') ->> 'error') = 'too_many', 'ten wrong codes lock redemption for an hour');
reset role;

-- 16. Paywall, manual payments, demo, invites
update public.clinic_subscriptions set paid_until = null, percent_off = 0, discount_lifetime = false, discount_until = null where clinic_id = t.id('clinicB');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.patients where clinic_id = t.id('clinicB')) = 0, 'a clinic without a subscription sees no patients');
select t.expect_error(format('insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at) values (%L, ''X'', ''Y'', now())', t.id('clinicB')), 'a clinic without a subscription adds a patient');
select t.expect((select count(*) from public.clinics where id = t.id('clinicB')) = 1, 'a locked clinic still sees its own name');
select t.expect((select plan from public.set_plan(t.id('clinicB'), 'solo')) = 'solo', 'a locked clinic can choose a plan');
select t.expect_error(format('insert into public.payment_requests (clinic_id, plan, months, amount, method, sender, proof_path, visit_at) values (%L, ''solo'', 1, 1, ''instapay'', ''010 000 0000'', ''%s/other.png'', now() + interval ''1 day'')', t.id('clinicB'), t.id('clinicA')), 'payment proof from another clinic');
insert into public.payment_requests (clinic_id, plan, months, amount, method, sender, proof_path, visit_at)
values (t.id('clinicB'), 'clinic', 12, 1, 'vodafone_cash', '01000000000', t.id('clinicB') || '/proof.png', now() + interval '2 days');
select t.expect((select amount from public.payment_requests where clinic_id = t.id('clinicB')) = 8990, 'the server sets the price (a year costs 10 months)');
select t.expect_error(format('insert into public.payment_requests (clinic_id, plan, months, amount, method, sender, proof_path, visit_at) values (%L, ''solo'', 1, 1, ''instapay'', ''0100000000'', ''%s/p2.png'', now() + interval ''1 day'')', t.id('clinicB'), t.id('clinicB')), 'a second payment while one waits');
select t.expect_error(format('update public.payment_requests set status = ''approved'' where clinic_id = %L', t.id('clinicB')), 'approve your own payment');
select t.expect_error(format('select public.review_payment(id, true) from public.payment_requests where clinic_id = %L', t.id('clinicB')), 'a clinic owner reviews payments');
select t.expect_error('select * from public.admin_payment_requests()', 'a clinic owner lists all payments');
select t.expect_error('select public.create_demo_clinic()', 'a normal account opens the sample clinic');
reset role;
insert into platform.admins (user_id) values ('00000000-0000-0000-0000-00000000000f');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select t.expect((select count(*) from public.admin_payment_requests()) = 1, 'the admin sees waiting payments');
select t.expect_error('select public.review_payment(id, false) from public.payment_requests limit 1', 'reject without a reason');
select public.review_payment(id, true) from public.payment_requests where clinic_id = t.id('clinicB');
reset role;
select t.expect((select plan = 'clinic' and paid_until > now() + interval '11 months' from public.clinic_subscriptions where clinic_id = t.id('clinicB')), 'approval pays the clinic for the year');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.patients where clinic_id = t.id('clinicB')) = 1, 'a paid clinic sees its patients again');
reset role;

-- Inviting someone who already has an account: they accept in the app
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.memberships (clinic_id, user_id, full_name_en, email, role_key)
values (t.id('clinicA'), '00000000-0000-0000-0000-00000000000b', 'Owner B as staff', 'OWNER.B@test', 'reception');
reset role;
insert into t.ids select 'inviteB', id from public.memberships where full_name_en = 'Owner B as staff';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.memberships where clinic_id = t.id('clinicA') and user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'an existing account is not added without accepting');
select t.expect((select count(*) from public.my_invites() where clinic_id = t.id('clinicA')) = 1, 'the invited person sees the invitation');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select t.expect((select count(*) from public.my_invites()) = 0, 'someone else does not see it');
select t.expect_error(format('select public.answer_invite(%L, true)', t.id('inviteB')), 'accept an invitation sent to another email');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select public.answer_invite((select membership_id from public.my_invites() limit 1), true);
select t.expect((select count(*) from public.memberships where clinic_id = t.id('clinicA') and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'accepting joins the clinic');
update public.memberships set user_id = '00000000-0000-0000-0000-00000000000b' where clinic_id = t.id('clinicA') and user_id is null;
select t.expect((select count(*) from public.memberships where clinic_id = t.id('clinicA') and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'cannot take over another staff record');
reset role;

-- 17. Checkout
revoke execute on function public.create_clinic(text, text, text, text, text, text) from authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select t.expect_error('select public.create_clinic(''Free'', null, ''EGP'', ''EG'', ''Me'', null)', 'open a clinic without checkout');
select t.expect_error('select public.checkout_create(''00000000-0000-0000-0000-00000000000f'', ''x'', ''x'', ''x'', ''x'', null, ''EG'', ''EGP'', ''solo'', 1, null, null, null, null)', 'call the checkout step directly');
select t.expect((select (public.quote_price('clinic', 12) ->> 'amount')::numeric) = 8990, 'a year costs ten months');
reset role;
insert into platform.promo_codes (code, label, percent_off, duration_months, max_clinics) values ('TEST-HALF-01', 'half', 50, null, 5);
-- Checking a code is the server's own business now, so these run as the server does.
select t.expect((select (public.quote_price_code('solo', 1, 'test-half-01') ->> 'amount')::numeric) = 199.5, 'a half code halves the price');
select t.expect((select public.quote_price_code('solo', 1, 'NOPE-NOPE-1') ->> 'code') = 'invalid', 'a wrong code is reported');
select set_config('request.jwt.claim.sub', '', false);
-- a paying checkout opens a locked clinic with a waiting payment
select t.expect((select (public.checkout_create('00000000-0000-0000-0000-00000000000f', 'عيادة و', 'Clinic F', 'و', 'F', '0100', 'EG', 'EGP', 'solo', 1, 'TEST-HALF-01', 'instapay', 'f@ipay', now() + interval '1 day') ->> 'amount')::numeric) = 199.5, 'checkout with a half code asks for half');
select t.expect((select not app.clinic_active(c.id) from public.clinics c where c.name_en = 'Clinic F'), 'the clinic stays closed until the payment is approved');
select t.expect((select count(*) from public.payment_requests r join public.clinics c on c.id = r.clinic_id where c.name_en = 'Clinic F' and r.status = 'pending' and r.amount = 199.5) = 1, 'the payment waits for review');
select t.expect_error('select public.checkout_create(''00000000-0000-0000-0000-00000000000f'', ''x'', ''Clinic F2'', ''x'', ''x'', null, ''EG'', ''EGP'', ''solo'', 1, null, ''instapay'', ''f@ipay'', now() + interval ''1 day'')', 'a second unpaid clinic for the same owner');
-- a 100% code opens the clinic at once
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000011', 'free.g@test');
select t.expect((select (public.checkout_create('00000000-0000-0000-0000-000000000011', null, 'Clinic G', null, 'G', null, 'EG', 'EGP', 'center', 12, 'TEST-LIFE-01', null, null, null) ->> 'active')::boolean), 'a full code opens the clinic without paying');
select t.expect_error('select public.checkout_create(''00000000-0000-0000-0000-000000000011'', null, ''Clinic H'', null, ''G'', null, ''EG'', ''EGP'', ''solo'', 1, ''BAD-CODE-99'', null, null, null)', 'checkout with a wrong code');


-- ---------------------------------------------------------------------------
-- 18. Hardening, December 2026
-- ---------------------------------------------------------------------------
-- A promo code is not checked for whoever asks. Told freely, the answer says which codes are
-- real, and a launch code is worth a lifetime subscription.
set role anon;
select t.expect_error('select public.quote_price_code(''solo'', 1, ''TEST-HALF-01'')', 'anonymous checks a promo code');
select t.expect_error('select public.quote_code(''solo'', 1, ''TEST-HALF-01'', ''1.2.3.4'')', 'anonymous checks a code through the counted path');
select t.expect((select (public.quote_price('solo', 1) ->> 'amount')::numeric) = 399, 'the plain price stays open to everybody');
reset role;

-- The server's own path works and counts the wrong tries, one address at a time and altogether.
select t.expect((select public.quote_code('solo', 1, 'TEST-HALF-01', '10.0.0.1') ->> 'code') = 'ok', 'the server checks a code');
select t.expect((select count(*) from platform.code_attempts where ip = '10.0.0.1') = 0, 'a right code costs no try');
select t.expect((select public.quote_code('solo', 1, 'NOPE-NOPE-1', '10.0.0.1') ->> 'code') = 'invalid', 'a wrong code is reported to the server');
select t.expect((select count(*) from platform.code_attempts where ip = '10.0.0.1') = 1, 'a wrong code costs a try');
do $$ begin for i in 1..12 loop perform public.quote_code('solo', 1, 'NOPE-NOPE-' || i, '10.0.0.2'); end loop; end $$;
select t.expect((select public.quote_code('solo', 1, 'TEST-HALF-01', '10.0.0.2') ->> 'code') = 'too_many', 'searching for codes is cut off');

-- Nobody hands out access they do not hold themselves. The owner gives one person staff.manage
-- and nothing else, the way a small clinic puts somebody on the front desk to add the staff.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.memberships (clinic_id, full_name_en, email, role_key, permissions)
values (t.id('clinicA'), 'Onboarder F', 'onboard.f@test', 'reception', '{staff.manage}');
insert into t.ids select 'memF', id from public.memberships where full_name_en = 'Onboarder F';
reset role;
select set_config('request.jwt.claim.sub', '', false);
update public.memberships set user_id = '00000000-0000-0000-0000-00000000000f' where id = t.id('memF');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select t.expect_error(format('insert into public.memberships (clinic_id, full_name_en, email, role_key, permissions) values (%L, ''Helper Bad'', ''helper.bad@test'', ''reception'', ''{settings.manage}'')', t.id('clinicA')), 'giving away access the giver has not got');
insert into public.memberships (clinic_id, full_name_en, email, role_key, permissions)
values (t.id('clinicA'), 'Helper OK', 'helper.ok@test', 'reception', '{staff.manage}');
select t.expect((select count(*) from public.memberships where full_name_en = 'Helper OK') = 1, 'passing on access the giver does have');
select t.expect_error(format('update public.memberships set permissions = ''{payroll.view}'' where id = %L', t.id('memC')), 'raising a colleague past the giver');
select t.expect_error(format('insert into public.memberships (clinic_id, full_name_en, email, role_key, permissions, is_owner) values (%L, ''Helper Owner'', ''helper.owner@test'', ''manager'', ''{}'', true)', t.id('clinicA')), 'a staff manager adds an owner');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- A checkout that fails half way gives the code its place back. Without this, a code good for one
-- clinic could be emptied by a checkout that never finished.
insert into platform.promo_codes (code, label, percent_off, duration_months, max_clinics)
values ('TEST-ONE-ONLY', 'one clinic', 100, null, 1);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000012', 'undo.h@test');
select t.expect((select (public.checkout_create('00000000-0000-0000-0000-000000000012', null, 'Clinic Undo', null, 'H', null, 'EG', 'EGP', 'solo', 1, 'TEST-ONE-ONLY', null, null, null) ->> 'active')::boolean), 'a one-clinic code opens its clinic');
select t.expect((select count(*) from platform.promo_redemptions where code = 'TEST-ONE-ONLY') = 1, 'the code has taken its one place');
select t.expect(public.checkout_undo((select id from public.clinics where name_en = 'Clinic Undo')), 'undoing a checkout that failed');
select t.expect((select count(*) from platform.promo_redemptions where code = 'TEST-ONE-ONLY') = 0, 'the code has its place back');
select t.expect((select count(*) from public.clinics where name_en = 'Clinic Undo') = 0, 'the half-made clinic is gone');

-- Row level security is on everywhere, and the deploy fails if it ever is not.
select t.expect((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) = 0,
                'every table in public keeps row level security');


-- ---------------------------------------------------------------------------
-- 19. A person who owes a password gets nothing until they set one
-- ---------------------------------------------------------------------------
-- The invitation link signs somebody in before they have a password of their own. The app asked
-- them to choose one, but the asking was the app's own: a flag cleared on request let a browser
-- skip the question. Now the database itself refuses until the password exists.
insert into auth.users (id, email, encrypted_password, raw_app_meta_data)
values ('00000000-0000-0000-0000-000000000013', 'invited.k@test', null, '{"must_set_password": true}'::jsonb);
insert into public.memberships (clinic_id, user_id, full_name_en, email, role_key, permissions)
select t.id('clinicA'), '00000000-0000-0000-0000-000000000013', 'Invited K', 'invited.k@test', rt.key, rt.permissions
  from public.role_templates rt where rt.key = 'manager';

select t.expect(app.must_set_password() is false, 'nobody owes a password while signed out');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000013', false);
select t.expect(app.must_set_password(), 'the invited person owes a password');
select t.expect(app.is_member(t.id('clinicA')) is false, 'owing a password, they belong to no clinic');
select t.expect(app.has_perm(t.id('clinicA'), 'patients.view') is false, 'owing a password, they hold no permission');
set role authenticated;
select t.expect((select count(*) from public.patients) = 0, 'owing a password, they read no patients');
select t.expect((select count(*) from public.appointments) = 0, 'owing a password, they read no visits');
select t.expect((select count(*) from public.invoices) = 0, 'owing a password, they read no invoices');
reset role;

-- Setting a password clears the flag by itself: no call the browser can make does it.
select t.expect(to_regprocedure('public.password_set()') is null, 'the flag cannot be cleared by asking');
update auth.users set encrypted_password = 'pbkdf2$sha256$1$aaaa$bbbb'
 where id = '00000000-0000-0000-0000-000000000013';
select t.expect(app.must_set_password() is false, 'setting a password clears the flag');
select t.expect(app.is_member(t.id('clinicA')), 'and the clinic opens to them');
select t.expect(app.has_perm(t.id('clinicA'), 'patients.view'), 'and their permissions come back');
set role authenticated;
select t.expect((select count(*) from public.patients) > 0, 'and they read the patients they should');
reset role;
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- 20. A clinic's logo and a person's picture
-- ---------------------------------------------------------------------------
-- The browser writes the path into the row, so the path is what has to be checked: a clinic must
-- not be able to name another clinic's logo, and nobody puts their own face on a colleague.
select t.expect((select count(*) from storage.buckets where id = 'clinic-logos' and public) = 1, 'the logo bucket is public');
select t.expect((select count(*) from storage.buckets where id = 'staff-photos' and not public) = 1, 'the staff picture bucket is private');
select t.expect(has_column_privilege('authenticated', 'public.memberships', 'photo_path', 'select'), 'a picture can actually be read');

-- The junior therapist, setting their own picture.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
update public.memberships set photo_path = t.id('clinicA') || '/' || t.id('memC') || '/me.png' where id = t.id('memC');
select t.expect((select photo_path is not null from public.memberships where id = t.id('memC')), 'a person sets their own picture');
-- A colleague's row is not even visible to change, so the update touches nothing rather than
-- raising. What matters is that the picture is still theirs afterwards.
update public.memberships set photo_path = t.id('clinicA') || '/' || t.id('memE') || '/x.png' where id = t.id('memE');
select t.expect((select photo_path is null from public.memberships where id = t.id('memE')), 'a colleague''s picture is left alone');
select t.expect_error(format('update public.memberships set photo_path = %L where id = %L',
         t.id('clinicA') || '/' || t.id('memE') || '/x.png', t.id('memC')), 'pointing your picture at another staff record');
-- the file itself
insert into storage.objects (bucket_id, name) values ('staff-photos', t.id('clinicA') || '/' || t.id('memC') || '/me.png');
select t.expect_error(format('insert into storage.objects (bucket_id, name) values (''staff-photos'', %L)',
         t.id('clinicA') || '/' || t.id('memE') || '/x.png'), 'uploading a picture onto a colleague');
select t.expect_error(format('insert into storage.objects (bucket_id, name) values (''clinic-logos'', %L)',
         t.id('clinicA') || '/logo.png'), 'a therapist changes the clinic logo');
reset role;

-- The owner can see and change that row, and is still refused: a picture is its owner's own.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error(format('update public.memberships set photo_path = %L where id = %L',
         t.id('clinicA') || '/' || t.id('memC') || '/owner-put-this.png', t.id('memC')),
         'the owner sets somebody else''s picture');
reset role;

-- A colleague can see the picture; somebody from another clinic cannot see the file.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect((select count(*) from public.memberships where id = t.id('memC') and photo_path is not null) = 1, 'a colleague sees the picture');
select t.expect((select count(*) from storage.objects where bucket_id = 'staff-photos') = 1, 'a colleague reaches the file');
reset role;
-- Owner B was added to clinic A as staff earlier on, so they are a colleague here. The owner of
-- clinic G belongs to no clinic of A's, and is the one who must see nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000011', false);
set role authenticated;
select t.expect((select count(*) from storage.objects where bucket_id = 'staff-photos') = 0, 'somebody from another clinic reaches no picture');
select t.expect((select count(*) from public.memberships where id = t.id('memC')) = 0, 'and sees no staff record of theirs');
reset role;

-- The owner sets the clinic logo, and only for their own clinic.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
update public.clinics set logo_path = t.id('clinicA') || '/logo.png' where id = t.id('clinicA');
select t.expect((select logo_path is not null from public.clinics where id = t.id('clinicA')), 'the owner sets the clinic logo');
select t.expect_error(format('update public.clinics set logo_path = %L where id = %L',
         t.id('clinicB') || '/logo.png', t.id('clinicA')), 'naming another clinic''s logo');
insert into storage.objects (bucket_id, name) values ('clinic-logos', t.id('clinicA') || '/logo.png');
select t.expect_error(format('insert into storage.objects (bucket_id, name) values (''clinic-logos'', %L)',
         t.id('clinicB') || '/logo.png'), 'uploading a logo into another clinic');
reset role;
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- 21. Outcome measures
-- ---------------------------------------------------------------------------
-- A measurement is a clinical row, so it answers to the same two gates as a note: the permission
-- to write clinical records, and being allowed to see that particular patient. The score is the
-- number a therapist will act on, so it must not be possible to write one onto somebody else's
-- patient or read one out of another clinic.

-- The junior therapist, on their own patient.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
with r as (
  insert into public.measurements (clinic_id, patient_id, measure_code, score, max_score, answers)
  values (t.id('clinicA'), t.id('patC'), 'nprs', 7, 10, '{"pain":7}'::jsonb) returning id)
insert into t.ids select 'meas1', id from r;
select t.expect((select score = 7 from public.measurements where id = t.id('meas1')), 'a therapist records a measure for their own patient');

-- Not on a patient they may not see.
select t.expect_error(format('insert into public.measurements (clinic_id, patient_id, measure_code, score, max_score) values (%L, %L, ''nprs'', 5, 10)',
         t.id('clinicA'), t.id('patE')), 'recording a measure on a patient who is not theirs');
select t.expect((select count(*) from public.measurements where patient_id = t.id('patE')) = 0, 'and nothing of that patient is visible either');

-- A score outside the scale it claims is not a score.
select t.expect_error(format('insert into public.measurements (clinic_id, patient_id, measure_code, score, max_score) values (%L, %L, ''nprs'', 11, 10)',
         t.id('clinicA'), t.id('patC')), 'a score above its own maximum');

-- The clinic a row belongs to never moves.
select t.expect_error(format('update public.measurements set clinic_id = %L where id = %L',
         t.id('clinicB'), t.id('meas1')), 'moving a measurement to another clinic');

-- A patient from another clinic cannot be measured under this one.
select t.expect_error(format('insert into public.measurements (clinic_id, patient_id, measure_code, score, max_score) values (%L, %L, ''nprs'', 5, 10)',
         t.id('clinicA'), t.id('patientB')), 'measuring another clinic''s patient');
reset role;

-- Reception keeps the books, not the clinical record.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect((select count(*) from public.measurements) = 0, 'reception reads no measurements');
select t.expect_error(format('insert into public.measurements (clinic_id, patient_id, measure_code, score, max_score) values (%L, %L, ''nprs'', 5, 10)',
         t.id('clinicA'), t.id('patC')), 'reception records a measure');
reset role;

-- And another clinic reaches none of it.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.measurements) = 0, 'another clinic reads no measurements');
reset role;
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- 22. The handoff to the treating therapist
-- ---------------------------------------------------------------------------
-- The plan tells one therapist what another decided, so it carries the same risk as a note: it
-- must not be writable onto a patient the author cannot see, and it must not leave the clinic.

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;

-- The history a physiotherapist takes is part of the clinical record, not a new door.
insert into public.medical_history (patient_id, clinic_id, present_history)
values (t.id('patC'), t.id('clinicA'), 'Fell on an outstretched hand three weeks ago')
on conflict (patient_id) do update set present_history = excluded.present_history;
select t.expect((select present_history is not null from public.medical_history where patient_id = t.id('patC')),
  'a therapist writes the present history');

with r as (
  insert into public.treatment_plans (clinic_id, patient_id, therapist_id, exercises, goals)
  values (t.id('clinicA'), t.id('patC'), t.id('memC'),
          '[{"name":"Isometric quads","sets":3,"reps":10,"hold_s":5}]'::jsonb,
          'Full knee extension in six weeks') returning id)
insert into t.ids select 'plan1', id from r;
select t.expect((select jsonb_array_length(exercises) = 1 from public.treatment_plans where id = t.id('plan1')),
  'a therapist writes a plan for their own patient');

-- The exercise list is a list.
select t.expect_error(format('update public.treatment_plans set exercises = ''{"name":"x"}''::jsonb where id = %L', t.id('plan1')),
  'an exercise list that is not a list');

select t.expect_error(format('insert into public.treatment_plans (clinic_id, patient_id) values (%L, %L)',
         t.id('clinicA'), t.id('patE')), 'planning for a patient who is not theirs');
select t.expect_error(format('insert into public.treatment_plans (clinic_id, patient_id) values (%L, %L)',
         t.id('clinicA'), t.id('patientB')), 'planning for another clinic''s patient');
select t.expect_error(format('update public.treatment_plans set clinic_id = %L where id = %L',
         t.id('clinicB'), t.id('plan1')), 'moving a plan to another clinic');
reset role;

-- Reception schedules the visit; it does not decide the treatment.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect((select count(*) from public.treatment_plans) = 0, 'reception reads no plans');
select t.expect_error(format('insert into public.treatment_plans (clinic_id, patient_id) values (%L, %L)',
         t.id('clinicA'), t.id('patC')), 'reception writes a plan');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.treatment_plans) = 0, 'another clinic reads no plans');
reset role;
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- 23. Advances against salary
-- ---------------------------------------------------------------------------
-- An advance is pay, and pay is the most private thing in the clinic. It follows the payroll
-- permission to read and the staff or expenses permission to hand out, so a therapist cannot
-- see what a colleague borrowed and cannot write themselves one.

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
with r as (
  insert into public.staff_advances (clinic_id, membership_id, amount, repay_kind, instalment_amount)
  values (t.id('clinicA'), t.id('memC'), 3000, 'instalments', 500) returning id)
insert into t.ids select 'adv1', id from r;
select t.expect((select amount = 3000 from public.staff_advances where id = t.id('adv1')), 'the owner gives an advance');

-- An instalment plan with no instalment repays itself never.
select t.expect_error(format('insert into public.staff_advances (clinic_id, membership_id, amount, repay_kind, instalment_amount) values (%L, %L, 1000, ''instalments'', 0)',
         t.id('clinicA'), t.id('memC')), 'an instalment plan with no instalment');

-- Nor is an advance written for somebody at another clinic.
select t.expect_error(format('insert into public.staff_advances (clinic_id, membership_id, amount) values (%L, %L, 1000)',
         t.id('clinicA'), t.id('memB')), 'an advance for somebody at another clinic');
reset role;

-- The therapist it belongs to cannot see it, because they have no payroll permission.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
-- Their own advance is theirs to see now: a deduction nobody can check is a deduction
-- anybody can invent. A colleague's is still none of their business.
select t.expect((select count(*) from public.staff_advances where id = t.id('adv1')) = 1, 'a therapist sees their own advance');
select t.expect((select count(*) from public.my_advances()) = 1, 'and finds it in their own list');
select t.expect_error(format('update public.staff_advances set amount = 999999 where id = %L', t.id('adv1')),
  'a therapist raises their own advance');
select t.expect_error(format('update public.staff_advances set given_on = current_date - 90 where id = %L', t.id('adv1')),
  'a therapist back-dates their own advance');
update public.staff_advances
   set acknowledged_at = now(), acknowledged_by = t.id('memC') where id = t.id('adv1');
select t.expect((select acknowledged_at is not null from public.staff_advances where id = t.id('adv1')),
  'a therapist confirms they received it');
select t.expect_error(format('update public.staff_advances set acknowledged_at = now() - interval ''30 days'' where id = %L', t.id('adv1')),
  'confirming a second time');

select t.expect((select count(*) from public.staff_pay(t.id('clinicA'))) = 0, 'a therapist reads nobody''s pay arrangement');

select t.expect_error('select commission_value from public.memberships limit 1', 'a therapist reads the commission column directly');
select t.expect_error(format('insert into public.staff_advances (clinic_id, membership_id, amount) values (%L, %L, 500)',
         t.id('clinicA'), t.id('memC')), 'a therapist writes themselves an advance');
select t.expect_error(format('select * from public.payroll_report(%L, current_date)', t.id('clinicA')),
  'a therapist reads the payroll report');
reset role;

-- And another clinic reaches none of it.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.staff_advances) = 0, 'another clinic reads no advances');
reset role;
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- 24. Collections
-- ---------------------------------------------------------------------------
-- What a clinic is owed is money, so it follows the billing permission, and it never crosses
-- into another clinic. A therapist has no business with the debtor list.

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect((select count(*) >= 0 from public.collections_report(t.id('clinicA'))), 'the owner reads the debtor list');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect((select count(*) from public.collections_report(t.id('clinicA'))) = 0, 'a therapist reads no debtor list');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.collections_report(t.id('clinicA'))) = 0, 'another clinic reads no debtor list');
reset role;
select set_config('request.jwt.claim.sub', '', false);


-- ---------------------------------------------------------------------------
-- 25. The clinic week, holidays and each person's shift
-- ---------------------------------------------------------------------------
-- Everybody in the clinic reads these: a therapist booking a follow-up has to know when the
-- place is open and when a colleague is in, and none of it is pay or patient data. Setting the
-- clinic's week is a settings job; setting who works when is a staff job. Neither crosses to
-- another clinic.

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.clinic_hours (clinic_id, weekday, opens_at, closes_at)
  values (t.id('clinicA'), 0, '09:00', '17:00');
insert into public.clinic_holidays (clinic_id, on_date, name_ar)
  values (t.id('clinicA'), date '2027-01-07', 'عيد');
insert into public.staff_hours (clinic_id, membership_id, weekday, starts_at, ends_at)
  values (t.id('clinicA'), t.id('memC'), 0, '09:00', '13:00');
select t.expect((select count(*) from public.clinic_hours) = 1, 'the owner sets the clinic week');
select t.expect((select count(*) from public.staff_hours) = 1, 'and a therapist''s shift');

-- An open day with no closing time is not an open day.
select t.expect_error(format('insert into public.clinic_hours (clinic_id, weekday, opens_at) values (%L, 2, ''09:00'')', t.id('clinicA')),
  'an open day with no closing time');
select t.expect_error(format('insert into public.clinic_hours (clinic_id, weekday, opens_at, closes_at) values (%L, 3, ''17:00'', ''09:00'')', t.id('clinicA')),
  'a day that closes before it opens');
-- A shift belongs to somebody who works here.
select t.expect_error(format('insert into public.staff_hours (clinic_id, membership_id, weekday, starts_at, ends_at) values (%L, %L, 4, ''09:00'', ''17:00'')',
  t.id('clinicA'), t.id('memB')), 'a shift for somebody at another clinic');
reset role;

-- The therapist reads all three and changes none.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect((select count(*) from public.clinic_hours) = 1, 'a therapist reads the clinic week');
select t.expect((select count(*) from public.clinic_holidays) = 1, 'and the holidays');
select t.expect((select count(*) from public.staff_hours) = 1, 'and the shifts');
select t.expect_error(format('insert into public.clinic_holidays (clinic_id, on_date) values (%L, date ''2027-05-01'')', t.id('clinicA')),
  'a therapist declares a holiday');
update public.staff_hours set starts_at = '06:00' where clinic_id = t.id('clinicA');
select t.expect((select starts_at = time '09:00' from public.staff_hours where membership_id = t.id('memC')),
  'a therapist cannot move their own shift');
-- and the check answers them, because they book visits too
select t.expect((select count(*) >= 0 from public.slot_check(t.id('clinicA'), now(), now() + interval '45 min')), 'a therapist can check a slot');
reset role;

-- Another clinic sees none of it, and gets no answer about it. Owner B was added to clinic A as
-- staff earlier on, so they are a colleague here; the owner of clinic G is the real outsider.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000011', false);
set role authenticated;
select t.expect((select count(*) from public.clinic_hours) = 0, 'another clinic reads no hours');
select t.expect((select count(*) from public.clinic_holidays) = 0, 'another clinic reads no holidays');
select t.expect((select count(*) from public.staff_hours) = 0, 'another clinic reads no shifts');
select t.expect((select count(*) from public.slot_check(t.id('clinicA'), now(), now() + interval '45 min')) = 0,
  'another clinic gets no answer about our slots');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
-- 26. Fixed appointments for a package. A booking may only carry a package of
--     the same clinic, for the same patient; the app proposes the dates but
--     nothing is tied to a package it does not belong to.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into public.patient_packages (clinic_id, patient_id, sessions_total) values (t.id('clinicB'), t.id('patientB'), 8);
insert into t.ids select 'pkgB', id from public.patient_packages where sessions_total = 8;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at) values (t.id('clinicA'), 'Package', 'Buyer', now());
insert into t.ids select 'patP', id from public.patients where first_name_en = 'Package';
insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at) values (t.id('clinicA'), 'Someone', 'Else', now());
insert into t.ids select 'patQ', id from public.patients where first_name_en = 'Someone';
insert into public.patient_packages (clinic_id, patient_id, sessions_total) values (t.id('clinicA'), t.id('patP'), 10);
insert into t.ids select 'pkgA', id from public.patient_packages where sessions_total = 10;

-- The booking the clinic meant to make.
insert into public.appointments (clinic_id, patient_id, therapist_id, starts_at, ends_at, patient_package_id)
  values (t.id('clinicA'), t.id('patP'), t.id('memC'), '2027-02-06 10:00+02', '2027-02-06 10:45+02', t.id('pkgA'));
select t.expect((select count(*) from public.appointments where patient_package_id = t.id('pkgA')) = 1, 'a package session is on the books');

-- Another patient's visit cannot be charged to this patient's package.
select t.expect_error(format('insert into public.appointments (clinic_id, patient_id, starts_at, ends_at, patient_package_id) values (%L, %L, ''2027-02-07 10:00+02'', ''2027-02-07 10:45+02'', %L)',
  t.id('clinicA'), t.id('patQ'), t.id('pkgA')), 'a visit for another patient on this package');

-- Nor can a booking reach into another clinic's package.
select t.expect_error(format('insert into public.appointments (clinic_id, patient_id, starts_at, ends_at, patient_package_id) values (%L, %L, ''2027-02-08 10:00+02'', ''2027-02-08 10:45+02'', %L)',
  t.id('clinicA'), t.id('patP'), t.id('pkgB')), 'a booking on another clinic''s package');

-- Moving a booking that exists onto a package it does not belong to is refused too.
select t.expect_error(format('update public.appointments set patient_package_id = %L where patient_package_id = %L',
  t.id('pkgB'), t.id('pkgA')), 'moving a booking onto another clinic''s package');

-- A cancelled visit stops counting, so the clinic can rebook it by hand.
update public.appointments set status = 'cancelled' where patient_package_id = t.id('pkgA');
select t.expect((select count(*) from public.appointments where patient_package_id = t.id('pkgA') and status in ('scheduled','checked_in','completed')) = 0, 'a cancelled visit stops counting');
update public.appointments set status = 'scheduled' where patient_package_id = t.id('pkgA');
reset role;

-- An outsider counts none of our bookings.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000011', false);
set role authenticated;
select t.expect((select count(*) from public.appointments where patient_package_id = t.id('pkgA')) = 0, 'another clinic sees none of our package bookings');
reset role;
select set_config('request.jwt.claim.sub', '', false);

\echo ALL SECURITY TESTS PASSED

-- ===========================================================================
-- الدخول بخطوتين (MFA / aal2)
-- القاعدة: العيادة اللي طلبت الخطوتين، صلاحيات المالك/المدير فيها
-- مش بتشتغل غير لو الجلسة aal2. صاحب الصلاحية الصريحة ما بيتأثرش.
-- ===========================================================================

-- الوضع الافتراضي: العيادة ما طلبتش خطوتين ⇒ مفيش أي تغيير.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ begin
  if not app.mfa_ok(t.id('clinicA')) then
    raise exception 'FAIL: mfa_ok must be true while the clinic does not require it';
  end if;
  if not app.has_perm(t.id('clinicA'), 'settings.manage') then
    raise exception 'FAIL: owner lost settings.manage with MFA off';
  end if;
end $$;

-- العيادة بتطلب الخطوتين
update public.clinics set mfa_required = true where id = t.id('clinicA');

-- مالك بجلسة aal1 ⇒ مفيش صلاحيات، ومفيش صفوف
do $$ begin
  if app.aal2() then raise exception 'FAIL: aal2() true on an aal1 session'; end if;
  if app.mfa_ok(t.id('clinicA')) then
    raise exception 'FAIL: mfa_ok must be false for an aal1 owner in an MFA clinic';
  end if;
  if app.has_perm(t.id('clinicA'), 'settings.manage') then
    raise exception 'FAIL: aal1 owner kept settings.manage in an MFA clinic';
  end if;
  if app.has_perm(t.id('clinicA'), 'patients.view') then
    raise exception 'FAIL: aal1 owner kept patients.view in an MFA clinic';
  end if;
end $$;

set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.patients where clinic_id = t.id('clinicA');
  if n <> 0 then
    raise exception 'FAIL: aal1 owner read % patient rows in an MFA clinic', n;
  end if;
end $$;
reset role;

-- نفس المالك بجلسة aal2 ⇒ كل حاجة رجعت
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ begin
  if not app.aal2() then raise exception 'FAIL: aal2() false on an aal2 session'; end if;
  if not app.mfa_ok(t.id('clinicA')) then
    raise exception 'FAIL: mfa_ok false for an aal2 owner';
  end if;
  if not app.has_perm(t.id('clinicA'), 'settings.manage') then
    raise exception 'FAIL: aal2 owner did not get settings.manage back';
  end if;
end $$;

-- الاستقبال (صلاحيات صريحة، مش مالك ولا مدير) ما بيتأثرش بالخطوتين
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ begin
  if not app.has_perm(t.id('clinicA'), 'schedule.edit') then
    raise exception 'FAIL: reception lost its own permission because of clinic MFA';
  end if;
end $$;

-- نرجّع العيادة زي ما كانت عشان باقي الاختبارات
update public.clinics set mfa_required = false where id = t.id('clinicA');
select set_config('request.jwt.claim.aal', 'aal1', false);
\echo 'PASS: two-step (aal2) gate'


-- ---------------------------------------------------------------------------
-- سجل التواصل مع المرضى
-- ---------------------------------------------------------------------------
reset role;
insert into t.ids select 'memD', id from public.memberships where user_id = '00000000-0000-0000-0000-00000000000d' and clinic_id = t.id('clinicA') on conflict do nothing;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
with r as (insert into public.patient_contacts (clinic_id, patient_id, channel, outcome, author_id)
  values (t.id('clinicA'), t.id('patC'), 'call', 'no_answer', t.id('memD')) returning id)
insert into t.ids select 'contact1', id from r;
select t.expect((select count(*) from public.patient_contacts where id = t.id('contact1')) = 1, 'reception records a contact and reads it');
select t.expect_error(format('insert into public.patient_contacts (clinic_id, patient_id, channel, outcome, author_id) values (%L, %L, ''call'', ''sent'', %L)',
  t.id('clinicA'), t.id('patC'), t.id('memE')), 'recording a contact in a colleague''s name');
select t.expect_error(format('insert into public.patient_contacts (clinic_id, patient_id, channel, outcome, author_id) values (%L, %L, ''call'', ''sent'', %L)',
  t.id('clinicA'), t.id('patientB'), t.id('memD')), 'recording a contact for another clinic''s patient');
select t.expect_error(format('insert into public.patient_contacts (clinic_id, patient_id, channel, outcome, author_id) values (%L, %L, ''call'', ''call_back'', %L)',
  t.id('clinicA'), t.id('patC'), t.id('memD')), 'a call back with no day');
select t.expect_error(format('insert into public.patient_contacts (clinic_id, patient_id, channel, outcome, author_id) values (%L, %L, ''call'', ''declined'', %L)',
  t.id('clinicA'), t.id('patC'), t.id('memD')), 'a declined contact with no reason');
select t.expect_error(format('update public.patient_contacts set outcome = ''sent'' where id = %L', t.id('contact1')), 'rewriting a recorded contact');
select t.expect_error(format('delete from public.patient_contacts where id = %L', t.id('contact1')), 'deleting a recorded contact');
reset role;
-- زميل يشوف السطر، بس ما يسحبهوش
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
update public.patient_contacts set deleted_at = now() where id = t.id('contact1');
reset role;
select t.expect((select deleted_at is null from public.patient_contacts where id = t.id('contact1')), 'a colleague cannot take back someone else''s contact');
-- عيادة تانية ما تشوفش حاجة
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.patient_contacts) = 0, 'another clinic reads no contacts');
reset role;
-- صاحب السطر يسحبه
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
update public.patient_contacts set deleted_at = now() where id = t.id('contact1');
reset role;
select t.expect((select deleted_at is not null from public.patient_contacts where id = t.id('contact1')), 'the author takes back their own contact');
select t.expect((select count(*) from public.audit_log where table_name = 'patient_contacts') >= 2, 'contacts are in the activity log');
set role anon;
select t.expect_error('select * from public.patient_contacts', 'anon reads contacts');
reset role;

-- ---------------------------------------------------------------------------
-- أوقات الزيارة (طابور اليوم)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
with r as (insert into public.appointments (clinic_id, patient_id, therapist_id, starts_at, ends_at, allow_overlap)
  values (t.id('clinicA'), t.id('patE'), t.id('memE'), now(), now() + interval '45 minutes', true) returning id)
insert into t.ids select 'flow1', id from r;
select t.expect((select arrived_at is null and started_at is null and finished_at is null from public.appointments where id = t.id('flow1')), 'a new booking has no visit times');
update public.appointments set status = 'checked_in' where id = t.id('flow1');
select t.expect((select arrived_at is not null and started_at is null from public.appointments where id = t.id('flow1')), 'checking in from the old screen stamps the arrival');
update public.appointments set started_at = now() where id = t.id('flow1');
select t.expect((select status = 'checked_in' and started_at is not null from public.appointments where id = t.id('flow1')), 'starting treatment keeps the status');
update public.appointments set status = 'completed' where id = t.id('flow1');
select t.expect((select finished_at is not null and arrived_at is not null and started_at is not null from public.appointments where id = t.id('flow1')), 'finishing stamps the end and keeps the rest');
update public.appointments set status = 'scheduled' where id = t.id('flow1');
select t.expect((select arrived_at is null and started_at is null and finished_at is null from public.appointments where id = t.id('flow1')), 'going back to booked clears the times');
update public.appointments set status = 'checked_in', arrived_at = now() - interval '20 minutes' where id = t.id('flow1');
select t.expect((select arrived_at < now() - interval '19 minutes' from public.appointments where id = t.id('flow1')), 'a time sent by the device is kept');
with r as (insert into public.appointments (clinic_id, patient_id, starts_at, ends_at)
  values (t.id('clinicA'), t.id('patE'), now() - interval '3 days', now() - interval '3 days' + interval '45 minutes') returning id)
insert into t.ids select 'flow2', id from r;
update public.appointments set status = 'completed' where id = t.id('flow2');
select t.expect((select status = 'completed' and finished_at is null from public.appointments where id = t.id('flow2')), 'closing an old visit late does not invent an end time');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
update public.appointments set started_at = now() where id = t.id('flow1');
reset role;
select t.expect((select started_at is null from public.appointments where id = t.id('flow1')), 'another clinic cannot start this visit');



-- ---------------------------------------------------------------------------
-- 26. Accounts: what the clinic earned, refunds, the drawer and closing
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ac', 'acc@t');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ac', false);
select public.create_clinic('Accounts', 'حسابات', 'EGP', 'EG', 'Own', 'مالك');
insert into t.ids select 'ac', id from public.clinics where name_en = 'Accounts';
update public.clinic_subscriptions set paid_until = now() + interval '1 month' where clinic_id = t.id('ac');
insert into t.ids select 'acm', id from public.memberships where clinic_id = t.id('ac');
update public.memberships set commission_kind = 'percent_profit', commission_value = 50 where id = t.id('acm');
create function t.mon(n int) returns date language sql as $$ select (date_trunc('month', current_date) + make_interval(months => n))::date $$;
grant execute on function t.mon(int) to authenticated;
set role authenticated;
with r as (insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at) values (t.id('ac'), 'P', 'T', now()) returning id)
insert into t.ids select 'acp', id from r;
with r as (insert into public.packages (clinic_id, name_en, sessions_count, price) values (t.id('ac'), '12', 12, 6000) returning id)
insert into t.ids select 'ack', id from r;
with r as (insert into public.invoices (clinic_id, patient_id, currency, issued_on, items)
  values (t.id('ac'), t.id('acp'), 'EGP', t.mon(-2) + 3, jsonb_build_array(jsonb_build_object('type', 'package', 'package_id', t.id('ack'), 'qty', 1, 'price', 6000))) returning id)
insert into t.ids select 'aci', id from r;
with r as (insert into public.patient_packages (clinic_id, patient_id, package_id, invoice_id, sessions_total)
  values (t.id('ac'), t.id('acp'), t.id('ack'), t.id('aci'), 12) returning id)
insert into t.ids select 'acpp', id from r;
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at) values (t.id('ac'), t.id('aci'), t.id('acp'), 6000, 'cash', t.mon(-2) + 3 + time '12:00');
select t.expect((select commission = 0 and clinic_deferred = 6000 and clinic_collected = 6000 from public.payroll_report(t.id('ac'), t.mon(-2))),
  'a package sold and not yet given earns the partner nothing');
insert into public.package_usages (clinic_id, patient_package_id, used_on) values
  (t.id('ac'), t.id('acpp'), t.mon(-2) + 5), (t.id('ac'), t.id('acpp'), t.mon(-1) + 2), (t.id('ac'), t.id('acpp'), t.mon(-1) + 4);
select t.expect((select clinic_revenue = 500 and commission = 250 and clinic_deferred = 5500 from public.payroll_report(t.id('ac'), t.mon(-2))),
  'one session of twelve earns a twelfth');
select t.expect((select clinic_revenue = 1000 and commission = 500 from public.payroll_report(t.id('ac'), t.mon(-1))), 'the next month earns its own sessions only');
insert into public.revenue_entries (clinic_id, amount, method, description, received_on) values (t.id('ac'), 1000, 'cash', 'rent', t.mon(-1) + 6);
select t.expect((select clinic_revenue = 2000 and commission = 1000 from public.payroll_report(t.id('ac'), t.mon(-1))), 'income without an invoice is income');

-- a refund eats the sessions not given first, then what was earned
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, kind, reason, paid_at)
  values (t.id('ac'), t.id('aci'), t.id('acp'), 2000, 'cash', 'refund', 'stopped', t.mon(-1) + 10 + time '12:00');
select t.expect((select clinic_revenue = 2000 and clinic_deferred = 2500 from public.payroll_report(t.id('ac'), t.mon(-1))), 'a refund of sessions not given leaves the earned ones alone');
select t.expect((select count(*) = 0 from public.collections_report(t.id('ac'))), 'a refund is not a debt');
select t.expect((select status = 'paid' from public.invoices where id = t.id('aci')), 'and the invoice is settled');
with r as (insert into public.invoices (clinic_id, patient_id, currency, issued_on, items)
  values (t.id('ac'), t.id('acp'), 'EGP', t.mon(-1) + 1, '[{"type":"service","qty":1,"price":500}]') returning id)
insert into t.ids select 'aci2', id from r;
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at) values (t.id('ac'), t.id('aci2'), t.id('acp'), 500, 'cash', t.mon(-1) + 1 + time '12:00');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, kind, reason, paid_at)
  values (t.id('ac'), t.id('aci2'), t.id('acp'), 200, 'cash', 'refund', 'complaint', t.mon(-1) + 11 + time '12:00');
select t.expect((select clinic_revenue = 2300 and commission = 1150 from public.payroll_report(t.id('ac'), t.mon(-1))), 'a refund on a finished visit lowers the profit');
insert into t.ids select 'acr', id from public.payments where invoice_id = t.id('aci2') and kind = 'refund';
select public.set_refund_kind(t.id('acr'), 'redo');
select t.expect((select outstanding = 200 from public.collections_report(t.id('ac'))), 'a refund to be paid again is still owed');
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method, paid_at) values (t.id('ac'), t.id('aci2'), t.id('acp'), 200, 'card', t.mon(-1) + 12 + time '12:00');
select public.set_refund_kind(t.id('acr'), 'credit');
select t.expect((select clinic_revenue = 2500 from public.payroll_report(t.id('ac'), t.mon(-1))), 'paid again in full earns in full, whatever the refund was called');

-- salaries written twice, and expenses
with r as (insert into public.expenses (clinic_id, amount, spent_on, method) values (t.id('ac'), 700, t.mon(-1) + 5, 'cash') returning id)
insert into t.ids select 'ace', id from r;
select t.expect((select clinic_profit = 1800 from public.payroll_report(t.id('ac'), t.mon(-1))), 'an expense lowers the profit');
update public.expenses set payroll_covered = true where id = t.id('ace');
select t.expect((select clinic_profit = 2500 from public.payroll_report(t.id('ac'), t.mon(-1))), 'a salary already in payroll is not counted twice');
update public.expenses set payroll_covered = false where id = t.id('ace');

-- what was paid before stays paid; the difference is shown
insert into public.payroll_entries (clinic_id, membership_id, period_month, commission, paid_on) values (t.id('ac'), t.id('acm'), t.mon(-2), 3000, t.mon(-1));
insert into t.ids select 'acpe', id from public.payroll_entries where membership_id = t.id('acm');
select t.expect((select paid = 3000 and should_be = 250 from public.payroll_review(t.id('ac'))), 'the review shows paid against due');
select t.expect_error(format('update public.payroll_entries set commission = 1 where id = %L', t.id('acpe')), 'a paid salary is changed');
select t.expect_error(format('update public.payroll_entries set deleted_at = now() where id = %L', t.id('acpe')), 'a paid salary is deleted');
update public.payroll_entries set paid_on = current_date, commission_accepted = true where id = t.id('acpe');
select t.expect((select paid_on = t.mon(-1) and commission_accepted from public.payroll_entries where id = t.id('acpe')), 'accepting keeps the day it was paid');
select t.expect_error(format('select public.reopen_payroll(%L, '' '')', t.id('acpe')), 'a salary reopened with no reason');

-- the drawer
insert into public.drawer_moves (clinic_id, moved_on, direction, reason, amount) values (t.id('ac'), t.mon(-1) + 5, 'out', 'owner', 100);
insert into public.cash_closings (clinic_id, closed_on, counted_cash, difference, opening_cash, left_in_drawer, expected) values (t.id('ac'), t.mon(-1) + 5, 200, 999, 1000, 150, '{}');
select t.expect((select difference = 0 from public.cash_closings where clinic_id = t.id('ac')), 'the server works out the drawer: 1000 - 700 - 100 = 200');
select t.expect((select opening = 150 from public.drawer_day(t.id('ac'), t.mon(-1) + 6)), 'what was left opens the next day');
select t.expect_error(format('update public.expenses set amount = 1 where id = %L', t.id('ace')), 'a cash expense on a closed day is changed');
select t.expect_error(format('insert into public.drawer_moves (clinic_id, moved_on, direction, reason, amount) values (%L, %L, ''out'', ''owner'', 5)', t.id('ac'), t.mon(-1) + 5), 'cash taken on a closed day');
insert into public.expenses (clinic_id, amount, spent_on, method) values (t.id('ac'), 50, t.mon(-1) + 5, 'bank_transfer');
select t.expect((select count(*) = 2 from public.expenses where clinic_id = t.id('ac')), 'a late bill paid by transfer is still accepted');
select t.expect_error(format('select public.reopen_day(%L, %L, '''')', t.id('ac'), t.mon(-1) + 5), 'a day reopened with no reason');
select public.reopen_day(t.id('ac'), t.mon(-1) + 5, 'miscount');
update public.expenses set amount = 710 where id = t.id('ace');

-- the month
select t.expect_error(format('select public.close_month(%L, current_date)', t.id('ac')), 'the running month is closed');
select public.close_month(t.id('ac'), t.mon(-1));
select t.expect_error(format('insert into public.expenses (clinic_id, amount, spent_on, method) values (%L, 5, %L, ''card'')', t.id('ac'), t.mon(-1) + 5), 'an expense in a closed month');
select t.expect_error(format('update public.expenses set spent_on = current_date where id = %L', t.id('ace')), 'an expense moved out of a closed month');
select t.expect_error(format('update public.revenue_entries set deleted_at = now() where clinic_id = %L', t.id('ac')), 'income removed from a closed month');
select t.expect_error(format('insert into public.invoices (clinic_id, patient_id, currency, issued_on, items) values (%L, %L, ''EGP'', %L, ''[{"qty":1,"price":5}]'')', t.id('ac'), t.id('acp'), t.mon(-1) + 5), 'an invoice in a closed month');
select t.expect_error(format('insert into public.payroll_entries (clinic_id, membership_id, period_month) values (%L, %L, %L)', t.id('ac'), t.id('acm'), t.mon(-1)), 'payroll added to a closed month');
with r as (insert into public.invoices (clinic_id, patient_id, currency, items) values (t.id('ac'), t.id('acp'), 'EGP', '[{"type":"service","qty":1,"price":300}]') returning id)
insert into t.ids select 'aci3', id from r;
insert into public.payments (clinic_id, invoice_id, patient_id, amount, method) values (t.id('ac'), t.id('aci3'), t.id('acp'), 300, 'cash');
select t.expect((select status = 'paid' from public.invoices where id = t.id('aci3')), 'today goes on as usual');
select t.expect_error(format('select public.reopen_month(%L, %L, '''')', t.id('ac'), t.mon(-1)), 'a month reopened with no reason');
select public.reopen_month(t.id('ac'), t.mon(-1), 'late invoice');
insert into public.expenses (clinic_id, amount, spent_on, method) values (t.id('ac'), 5, t.mon(-1) + 5, 'card');
select t.expect_error('update public.month_closings set deleted_at = now()', 'a month reopened around the function');

-- the clinic that pays its partner on the sale day keeps doing so
update public.clinics set package_income_on = 'sale' where id = t.id('ac');
select t.expect((select clinic_revenue = 6000 from public.payroll_report(t.id('ac'), t.mon(-2))), 'a clinic may count a package on the day it is sold');
reset role;

-- nobody else
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.month_closings) = 0 and (select count(*) from public.drawer_moves) = 0, 'another clinic reads no closings or drawer');
select t.expect_error(format('select * from public.payroll_review(%L)', t.id('ac')), 'another clinic reads the payroll review');
select t.expect_error(format('select * from public.drawer_day(%L, current_date)', t.id('ac')), 'another clinic reads the drawer');
select t.expect_error(format('select public.close_month(%L, %L)', t.id('ac'), t.mon(-1)), 'another clinic closes a month');
select t.expect_error(format('select public.set_refund_kind(%L, ''redo'')', t.id('acr')), 'another clinic changes a refund');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect_error(format('select public.close_month(%L, %L)', t.id('clinicA'), t.mon(-1)), 'reception closes a month');
select t.expect_error(format('select public.reopen_day(%L, ''2027-01-05'', ''x'')', t.id('clinicA')), 'reception reopens a day');
select t.expect_error(format('select * from public.payroll_review(%L)', t.id('clinicA')), 'reception reads the payroll review');
select t.expect((select count(*) = 1 from public.drawer_day(t.id('clinicA'), current_date)), 'reception reads the drawer it closes');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
-- مساحة الشغل الطبي الجديدة (20261223000032)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into t.ids select 'ownerM', id from public.memberships where clinic_id = t.id('clinicA') and user_id = '00000000-0000-0000-0000-00000000000a';
with r as (insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at) values (t.id('clinicA'), 'Work', 'Space', now()) returning id)
insert into t.ids select 'wsP', id from r;
-- النسخة القديمة من التطبيق ما تعرفش الأعمدة الجديدة، ولازم تفضل شغالة
with r as (insert into public.treatment_sessions (clinic_id, patient_id, subjective, status) values (t.id('clinicA'), t.id('wsP'), 'old app', 'signed') returning id)
insert into t.ids select 'wsS', id from r;
select t.expect((select note_type = 'daily' and exercises = '[]' from public.treatment_sessions where id = t.id('wsS')), 'a note from the old app saves with the new columns empty');
with r as (insert into public.treatment_plans (clinic_id, patient_id, goals) values (t.id('clinicA'), t.id('wsP'), 'old plan') returning id)
insert into t.ids select 'wsPl', id from r;
select t.expect((select measure_goals = '{}' and review_on is null from public.treatment_plans where id = t.id('wsPl')), 'a plan from the old app saves as before');
select t.expect_error(format('update public.treatment_sessions set exercises = ''[{"name":"x"}]'' where id = %L', t.id('wsS')), 'exercises changed on a signed note');
with r as (insert into public.treatment_sessions (clinic_id, patient_id, subjective, status) values (t.id('clinicA'), t.id('wsP'), 'draft', 'draft') returning id)
insert into t.ids select 'wsD', id from r;

insert into public.note_addenda (clinic_id, patient_id, note_table, note_id, body, author_id, created_at) values (t.id('clinicA'), t.id('wsP'), 'treatment_sessions', t.id('wsS'), 'left side, not right', t.id('ownerM'), '2020-01-01');
select t.expect((select count(*) = 1 and min(created_at) > now() - interval '1 hour' from public.note_addenda), 'an addendum carries the server time');
select t.expect_error(format('insert into public.note_addenda (clinic_id, patient_id, note_table, note_id, body, author_id) values (%L, %L, ''treatment_sessions'', %L, ''x'', %L)', t.id('clinicA'), t.id('wsP'), t.id('wsD'), t.id('ownerM')), 'an addendum on a draft');
select t.expect_error('update public.note_addenda set body = ''changed''', 'an addendum is edited');
select t.expect_error('delete from public.note_addenda', 'an addendum is deleted');
-- نوت التقدم ما بتزودش عدد الجلسات في المرتب
insert into public.treatment_sessions (clinic_id, patient_id, subjective, status, note_type) values (t.id('clinicA'), t.id('wsP'), 'progress', 'signed', 'progress');
reset role;
select t.expect((select sum(sessions) from app.session_value(t.id('clinicA'), current_date))
  = (select count(*) from public.treatment_sessions where clinic_id = t.id('clinicA') and deleted_at is null and status in ('signed','cosigned') and note_type = 'daily' and author_id is not null and session_date >= date_trunc('month', current_date)), 'a separate progress note is not paid as a session');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.text_snippets (clinic_id, membership_id, shortcut, body) values (t.id('clinicA'), null, 'home', 'shared phrase'), (t.id('clinicA'), t.id('ownerM'), 'mine', 'owner phrase');
insert into public.care_templates (clinic_id, kind, name, author_id) values (t.id('clinicA'), 'protocol', 'ACL 0-6', t.id('ownerM'));
reset role;

-- الاستقبال مالوش سجل طبي
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect((select count(*) from public.note_addenda) = 0 and (select count(*) from public.text_snippets) = 0 and (select count(*) from public.care_templates) = 0, 'reception reads none of the clinical workspace');
reset role;
-- أخصائي أول: يشوف عبارات المركز مش عبارات غيره، وما يعدّلش المشترك
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
insert into t.ids select 'seniorM2', id from public.memberships where clinic_id = t.id('clinicA') and user_id = '00000000-0000-0000-0000-00000000000e';
select t.expect((select array_agg(shortcut) = array['home'] from public.text_snippets), 'a therapist sees shared phrases, not a colleague''s');
insert into public.text_snippets (clinic_id, membership_id, shortcut, body) values (t.id('clinicA'), t.id('seniorM2'), 'sr', 'senior phrase');
select t.expect_error(format('insert into public.text_snippets (clinic_id, membership_id, shortcut, body) values (%L, null, ''all'', ''x'')', t.id('clinicA')), 'a therapist writes a shared phrase');
select t.expect_error(format('insert into public.text_snippets (clinic_id, membership_id, shortcut, body) values (%L, %L, ''as'', ''x'')', t.id('clinicA'), t.id('ownerM')), 'a phrase written into a colleague''s list');
select t.expect_error(format('insert into public.note_addenda (clinic_id, patient_id, note_table, note_id, body, author_id) values (%L, %L, ''treatment_sessions'', %L, ''x'', %L)', t.id('clinicA'), t.id('wsP'), t.id('wsS'), t.id('ownerM')), 'an addendum signed with a colleague''s name');
update public.care_templates set name = 'hijack';
reset role;
select t.expect((select name = 'ACL 0-6' from public.care_templates where clinic_id = t.id('clinicA')), 'a therapist cannot change a colleague''s protocol');
-- أخصائي مبتدئ ما يشوفش مريض مش بتاعه
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect((select count(*) from public.note_addenda) = 0, 'an addendum stays with the patients a therapist may see');
reset role;
-- عيادة تانية
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.note_addenda) = 0 and (select count(*) from public.text_snippets) = 0 and (select count(*) from public.care_templates) = 0, 'another clinic reads none of it');
select t.expect_error(format('insert into public.care_templates (clinic_id, kind, name, author_id) values (%L, ''protocol'', ''x'', %L)', t.id('clinicA'), t.id('ownerM')), 'another clinic writes a protocol');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ═══ المواعيد والاستقبال والحسابات (migration 33) ═══
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.patients (clinic_id, first_name_en, last_name_en, consent_given_at, phone) values (t.id('clinicA'), 'Keep', 'Me', now(), '01000000001'), (t.id('clinicA'), 'Drop', 'Me', now(), null), (t.id('clinicA'), 'Son', 'Me', now(), null);
insert into t.ids select 'keepP', id from public.patients where first_name_en = 'Keep' union all select 'dropP', id from public.patients where first_name_en = 'Drop' union all select 'sonP', id from public.patients where first_name_en = 'Son';

-- رصيد المريض
select t.expect(public.move_patient_credit('33000000-0000-0000-0000-000000000001', t.id('keepP'), 'deposit', 500, 'cash') = 500, 'a deposit becomes the patient''s credit');
select t.expect(public.move_patient_credit('33000000-0000-0000-0000-000000000001', t.id('keepP'), 'deposit', 500, 'cash') = 500, 'the same deposit sent twice counts once');
select t.expect((select count(*) from public.drawer_moves where credit_id is not null and direction = 'in' and amount = 500) = 1, 'a cash deposit goes into the drawer once');
select t.expect((select moved_in from public.drawer_day(t.id('clinicA'), (now() at time zone 'Africa/Cairo')::date)) >= 500, 'the day count expects the deposit');
select t.expect_error('update public.drawer_moves set deleted_at = now() where credit_id is not null', 'removing the drawer side of a deposit');
insert into public.invoices (clinic_id, patient_id, currency, items) values (t.id('clinicA'), t.id('keepP'), 'EGP', '[{"type":"service","name_en":"x","qty":1,"price":300}]');
insert into t.ids select 'invK', id from public.invoices where patient_id = t.id('keepP');
select t.expect_error(format('select public.pay_from_credit(gen_random_uuid(), %L, 301)', t.id('invK')), 'paying more than what is due from credit');
select t.expect(public.pay_from_credit('33000000-0000-0000-0000-000000000002', t.id('invK'), 200) = 300, 'credit pays an invoice');
select t.expect(public.pay_from_credit('33000000-0000-0000-0000-000000000002', t.id('invK'), 200) = 300 and (select count(*) from public.payments where method = 'credit') = 1, 'the same use of credit sent twice counts once');
select t.expect((select status from public.invoices where id = t.id('invK')) = 'partially_paid', 'credit counts as a payment on the invoice');
select t.expect_error(format('select public.move_patient_credit(gen_random_uuid(), %L, ''refund'', 301, ''cash'', null, ''x'')', t.id('keepP')), 'refunding more credit than there is');
select t.expect_error(format('select public.move_patient_credit(gen_random_uuid(), %L, ''refund'', 10, ''cash'', null, '' '')', t.id('keepP')), 'refunding credit without a reason');
select t.expect_error(format('insert into public.patient_credits (clinic_id, patient_id, kind, amount, method) values (%L, %L, ''deposit'', 1, ''cash'')', t.id('clinicA'), t.id('keepP')), 'writing credit by hand');

-- إعدام دين
insert into t.ids values ('m0', gen_random_uuid());
select t.expect_error(format('update public.invoices set written_off = 100 where id = %L', t.id('invK')), 'writing off by hand');
select t.expect_error(format('select public.write_off_invoice(%L, '''')', t.id('invK')), 'writing off without a reason');
reset role;
create table t.profit as select profit from app.month_money(t.id('clinicA'), current_date);
set role authenticated;
select public.write_off_invoice(t.id('invK'), 'moved abroad');
select t.expect((select status = 'paid' and written_off = 100 from public.invoices where id = t.id('invK')), 'a write-off settles the invoice');
select t.expect(not exists (select 1 from public.collections_report(t.id('clinicA')) where invoice_id = t.id('invK')), 'a written-off debt leaves the collections list');
reset role;
select t.expect((select p.profit - 100 = m.profit from t.profit p, app.month_money(t.id('clinicA'), current_date) m), 'a write-off lowers this month''s profit by the same amount');
set role authenticated;
select t.expect_error(format('update public.invoices set status = ''void'' where id = %L', t.id('invK')), 'voiding a written-off invoice');
select public.undo_write_off(t.id('invK'));
select t.expect((select status = 'partially_paid' and written_off = 0 from public.invoices where id = t.id('invK')), 'undoing a write-off brings the debt back');

-- بيع من المخزن
insert into public.inventory_items (clinic_id, name_en, quantity, sale_price) values (t.id('clinicA'), 'Band', 5, 80);
insert into t.ids select 'band', id from public.inventory_items where name_en = 'Band';
insert into public.invoices (clinic_id, patient_id, currency, items) values (t.id('clinicA'), t.id('sonP'), 'EGP', jsonb_build_array(jsonb_build_object('type', 'product', 'item_id', t.id('band'), 'name_en', 'Band', 'qty', 2, 'price', 80)));
select t.expect((select quantity from public.inventory_items where id = t.id('band')) = 3, 'a sold product leaves the stock');
select t.expect_error(format('insert into public.invoices (clinic_id, patient_id, currency, items) values (%L, %L, ''EGP'', %L)', t.id('clinicA'), t.id('sonP'), jsonb_build_array(jsonb_build_object('type', 'product', 'item_id', t.id('band'), 'name_en', 'Band', 'qty', 9, 'price', 80))), 'selling more than the stock');
update public.invoices set status = 'void' where patient_id = t.id('sonP');
select t.expect((select quantity from public.inventory_items where id = t.id('band')) = 5, 'voiding the invoice returns the product');

-- تجميد باقة
insert into public.patient_packages (clinic_id, patient_id, sessions_total, expires_on) values (t.id('clinicA'), t.id('keepP'), 6, current_date + 10);
insert into t.ids select 'pkg33', id from public.patient_packages where patient_id = t.id('keepP');
select t.expect_error(format('select public.change_package(%L, ''freeze'', null, '''')', t.id('pkg33')), 'freezing without a reason');
select public.change_package(t.id('pkg33'), 'freeze', null, 'travel');
select t.expect_error(format('insert into public.package_usages (clinic_id, patient_package_id) values (%L, %L)', t.id('clinicA'), t.id('pkg33')), 'using a frozen package');
select public.change_package(t.id('pkg33'), 'unfreeze', null, 'back');
select public.change_package(t.id('pkg33'), 'extend', 7, 'illness');
select t.expect((select frozen_on is null and expires_on between current_date + 16 and current_date + 18 from public.patient_packages where id = t.id('pkg33')), 'a package keeps its days after a freeze, and is extended');
select t.expect((select count(*) from public.package_changes where patient_package_id = t.id('pkg33')) = 3, 'every package change is written down');

-- نسبة لكل خدمة: من غير سطور، زي ما كان
insert into public.staff_blocks (clinic_id, membership_id, starts_at, ends_at, title) values (t.id('clinicA'), t.id('ownerM'), now(), now() + interval '1 hour', 'break');
insert into public.leads (clinic_id, name, phone, source) values (t.id('clinicA'), 'Caller', '01011111111', 'facebook');
insert into public.patient_links (clinic_id, patient_id, related_id, relation) values (t.id('clinicA'), t.id('keepP'), t.id('sonP'), 'child');
select t.expect_error(format('insert into public.patient_links (clinic_id, patient_id, related_id, relation) values (%L, %L, %L, ''parent'')', t.id('clinicA'), t.id('sonP'), t.id('keepP')), 'linking the same two people twice');
select t.expect_error(format('insert into public.patient_links (clinic_id, patient_id, related_id, relation) values (%L, %L, %L, ''other'')', t.id('clinicA'), t.id('keepP'), t.id('patientB')), 'linking a patient of another clinic');
insert into public.booking_settings (clinic_id, enabled, slug, min_notice_hours, service_ids) values (t.id('clinicA'), false, 'clinic-a', 0, array(select id from public.services where clinic_id = t.id('clinicA')));
select public.clock(t.id('clinicA'), 'in');
select t.expect_error(format('select public.clock(%L, ''in'')', t.id('clinicA')), 'clocking in twice');
select public.clock(t.id('clinicA'), 'out');
reset role;

-- صفحة الحجز: مقفولة لحد ما تتفتح، وبعدها ما بتقولش أي اسم
select set_config('request.jwt.claim.sub', '', false);
grant usage on schema t to anon; grant execute on function t.expect(boolean, text), t.id(text) to anon; grant select on t.ids to anon;
set role anon;
select t.expect(public.booking_page('clinic-a') is null, 'the public page is shut until a manager opens it');
select t.expect(public.request_booking('clinic-a', 'Visitor', '01012345678', gen_random_uuid(), now()) = 'closed', 'a shut page takes no requests');
select t.expect_error('select * from public.booking_settings', 'a visitor reads the booking settings');
select t.expect_error('select * from public.booking_requests', 'a visitor reads booking requests');
select t.expect_error('select * from public.patients', 'a visitor reads patients');
select t.expect_error('select app.token_hash(''x'')', 'a visitor calls an internal function');
reset role;
update public.booking_settings set enabled = true;
create table t.day as select (now() at time zone 'Africa/Cairo')::date + 3 as d; grant select on t.day to anon;
insert into t.ids select 'svcA', id from public.services where clinic_id = t.id('clinicA') and active limit 1;
delete from public.clinic_hours where clinic_id = t.id('clinicA'); delete from public.clinic_holidays where clinic_id = t.id('clinicA'); delete from public.staff_hours where clinic_id = t.id('clinicA');
set role anon;
select t.expect(public.booking_page('clinic-a') ->> 'name_en' = 'Clinic A' and public.booking_page('clinic-a')::text !~* 'owner|senior|keep', 'the public page names the clinic and nobody in it');
select t.expect((select count(*) from public.booking_slots('clinic-a', t.id('svcA'), (select d from t.day))) > 5, 'the public page offers free times');
select t.expect(public.request_booking('clinic-a', 'Visitor', '010 1234 5678', t.id('svcA'), (select min(s) from public.booking_slots('clinic-a', t.id('svcA'), (select d from t.day)) s), false, null, 'instagram') = 'ok', 'a visitor asks for a visit');
select t.expect(public.request_booking('clinic-a', 'V', '01012345678', t.id('svcA'), now()) = 'bad_input', 'a one-letter name is refused');
select t.expect(public.request_booking('clinic-a', 'Visitor', '01012345678', t.id('svcA'), now() + interval '400 days') = 'taken', 'a time that was never offered is refused');
select t.expect(public.request_booking('clinic-a', 'Visitor', '+201012345678', t.id('svcA'), (select max(s) from public.booking_slots('clinic-a', t.id('svcA'), (select d from t.day)) s)) = 'ok', 'a second request');
select t.expect(public.request_booking('clinic-a', 'Visitor', '01012345678', t.id('svcA'), (select max(s) from public.booking_slots('clinic-a', t.id('svcA'), (select d from t.day)) s)) = 'too_many', 'one phone cannot fill the list');
reset role;
select t.expect((select count(*) from public.booking_requests) = 2 and (select count(*) from public.appointments a join public.booking_requests r on r.starts_at = a.starts_at) = 0, 'a request is not a visit until reception accepts it');

-- بيانات قبل الزيارة
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
create temp table tok as select public.create_intake_link(t.id('keepP')) as v;
select t.expect_error('select token_hash from public.intake_links', 'reading the fingerprint of a link');
reset role;
grant select on tok to anon;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select t.expect(public.intake_page((select v from tok)) ->> 'clinic_en' = 'Clinic A' and public.intake_page((select v from tok))::text !~* 'keep', 'the pre-visit link names the clinic, not the patient');
select t.expect(public.intake_page('nope') is null, 'a wrong link opens nothing');
select t.expect(public.submit_intake((select v from tok), '{"allergies":"penicillin","hack":"x"}'), 'the patient sends the pre-visit form');
select t.expect(not public.submit_intake((select v from tok), '{"allergies":"none"}'), 'a sent form cannot be sent again');
reset role;
select t.expect((select data = '{"allergies":"penicillin"}' from public.intake_links where submitted_at is not null), 'only the known answers are kept');

-- دمج ورجوع
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.appointments (clinic_id, patient_id, starts_at, ends_at) values (t.id('clinicA'), t.id('dropP'), now() + interval '9 days', now() + interval '9 days 1 hour');
insert into public.treatment_sessions (clinic_id, patient_id, subjective, status) values (t.id('clinicA'), t.id('dropP'), 'signed note', 'signed');
insert into public.invoices (clinic_id, patient_id, currency, items) values (t.id('clinicA'), t.id('dropP'), 'EGP', '[{"type":"service","name_en":"x","qty":1,"price":50}]');
insert into public.medical_history (clinic_id, patient_id, allergies) values (t.id('clinicA'), t.id('dropP'), 'latex');
insert into public.medical_history (clinic_id, patient_id, allergies) values (t.id('clinicA'), t.id('keepP'), 'aspirin');
insert into t.ids select 'merge', public.merge_patients(t.id('keepP'), t.id('dropP'));
select t.expect((select count(*) from public.treatment_sessions where patient_id = t.id('keepP') and subjective = 'signed note' and status = 'signed') = 1 and (select count(*) from public.invoices where patient_id = t.id('dropP')) = 0 and (select count(*) from public.appointments where patient_id = t.id('dropP')) = 0, 'a merge moves notes, invoices and visits');
select t.expect((select allergies like '%aspirin%' and allergies like '%latex%' from public.medical_history where patient_id = t.id('keepP')), 'a merge keeps the allergies of both files');
select t.expect((select deleted_at is not null and merged_into = t.id('keepP') from public.patients where id = t.id('dropP')), 'the second file is put away');
select t.expect_error('update public.treatment_sessions set subjective = ''x'' where subjective = ''signed note''', 'signed notes stay locked after a merge');
select public.undo_merge(t.id('merge'));
select t.expect((select count(*) from public.invoices where patient_id = t.id('dropP')) = 1 and (select count(*) from public.invoices where patient_id = t.id('keepP')) = 1 and (select deleted_at is null from public.patients where id = t.id('dropP')), 'a merge can be undone');
insert into t.ids select 'merge2', gen_random_uuid();
reset role;
select t.expect((select count(*) from pg_trigger where tgenabled = 'D') = 0, 'no guard is left switched off after a merge');

-- صلاحيات الاستقبال والأخصائي
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.expect((select count(*) from public.booking_requests) = 2 and (select count(*) from public.leads) = 1, 'reception sees requests and callers');
select t.expect((select count(*) from public.service_rates) = 0 and (select count(*) from public.patient_merges) = 0 and (select count(*) from public.staff_attendance) = 0, 'reception sees no pay rates, merges or colleagues'' attendance');
select t.expect_error(format('select public.merge_patients(%L, %L)', t.id('keepP'), t.id('dropP')), 'reception merges files');
select t.expect_error(format('select public.write_off_invoice(%L, ''x'')', t.id('invK')), 'reception writes off a debt');
select t.expect_error(format('select public.move_patient_credit(gen_random_uuid(), %L, ''refund'', 1, ''cash'', null, ''x'')', t.id('keepP')), 'reception refunds credit');
select t.expect_error(format('insert into public.resources (clinic_id, name_en) values (%L, ''Room'')', t.id('clinicA')), 'reception adds a room');
select t.expect_error('update public.booking_requests set name = ''x''', 'changing what a visitor wrote');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect((select count(*) from public.patient_credits) = 0 and (select count(*) from public.leads) = 0 and (select count(*) from public.booking_requests) = 0 and (select count(*) from public.intake_links) = 0 and (select count(*) from public.patient_links) = 0, 'a junior therapist sees no money, callers or other patients'' links');
select t.expect_error(format('insert into public.staff_blocks (clinic_id, membership_id, starts_at, ends_at) values (%L, %L, now(), now() + interval ''1 hour'')', t.id('clinicA'), t.id('ownerM')), 'blocking a colleague''s time');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.expect((select count(*) from public.patient_credits) + (select count(*) from public.leads) + (select count(*) from public.booking_requests) + (select count(*) from public.patient_links) + (select count(*) from public.package_changes) + (select count(*) from public.staff_blocks) + (select count(*) from public.booking_settings) + (select count(*) from public.patient_merges) = 0, 'another clinic reads none of the front desk');
select t.expect_error(format('select public.move_patient_credit(gen_random_uuid(), %L, ''deposit'', 1, ''cash'')', t.id('keepP')), 'another clinic adds credit');
select t.expect_error(format('select public.change_package(%L, ''extend'', 5, ''x'')', t.id('pkg33')), 'another clinic extends a package');
select t.expect_error(format('select public.create_intake_link(%L)', t.id('keepP')), 'another clinic makes a pre-visit link');
select t.expect_error(format('select public.merge_patients(%L, %L)', t.id('keepP'), t.id('dropP')), 'another clinic merges files');
reset role;
select set_config('request.jwt.claim.sub', '', false);
