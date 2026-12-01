# Security · الأمان

Physiolize stores health data. This page explains how it is protected and what the clinic must do.

## How data is protected

- **One clinic never sees another.** Every row carries `clinic_id`, and row level security only lets a
  signed-in person read or change rows of clinics they belong to.
- **Permissions per person.** Each membership has its own list of permissions (see
  `public.permission_catalog`). Junior therapists only see their own patients. Reception never sees
  clinical notes. Accountants never see clinical notes. Only payroll staff see salaries.
- **Nobody raises their own access.** A trigger blocks changing your own permissions, role, pay or owner flag.
- **Signed notes are final.** Assessments and session notes cannot be edited after signing. Notes from
  therapists who need a co-sign wait for a senior therapist, who cannot co-sign their own note.
- **Files are private.** Patient files sit in a private bucket under `<clinic>/<patient>/`; links expire after 2 minutes.
- **Activity log.** Changes to patients, notes, visits, invoices, payments, staff and settings are logged
  by the database itself and cannot be written by users.
- **Tested.** `supabase/tests/rls_test.sql` tries cross-clinic access, privilege escalation, note
  tampering, salary reads, storage tricks and access to the backups. It runs on every database change in GitHub Actions.

## Data on devices

To work offline, the app keeps a copy of the clinic's data that the signed-in person may read in the
browser's IndexedDB. **Signing out deletes it.** On shared computers, staff must sign out at the end of the
day, and every device should have a screen lock.

## What the clinic must do

1. Use strong, unique passwords; turn on two-step sign-in for the Supabase and GitHub owner accounts.
2. Get each patient's consent before registering them. The app records the date.
3. Keep the backup key safe. Every night an encrypted copy of the database goes to the private
   repository `physiolize-backups` for 30 days, and a second copy stays in the database's private
   `backup` schema for 7 days. Only the key on the clinic computer opens the encrypted copy, so keep
   a second copy of that key off the computer.
4. Give each person only the permissions they need, and deactivate staff who leave.
5. Check local data-protection law (for example Egypt's Personal Data Protection Law) with a specialist.

## Reporting a problem

Email physiolizems@gmail.com with details. Please don't open a public issue for security problems.
