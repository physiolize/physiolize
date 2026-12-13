# Security · الأمان

Physiolize stores health data. This page explains how it is protected and what the clinic must do.

## How data is protected

- **One clinic never sees another.** Every row carries `clinic_id`, and row level security only lets a
  signed-in person read or change rows of clinics they belong to.
- **Permissions per person.** Each membership has its own list of permissions (see
  `public.permission_catalog`). Junior therapists only see their own patients. Reception never sees
  clinical notes. Accountants never see clinical notes. Only payroll staff see salaries.
- **Nobody raises their own access, or anybody else's past their own.** A trigger blocks changing your
  own permissions, role, pay or owner flag, and someone who is not an owner can only pass on access
  they hold themselves -- so a person trusted to add staff cannot write a colleague, or a second
  account of their own, a membership that reaches further than theirs.
- **Signed notes are final.** Assessments and session notes cannot be edited after signing. Notes from
  therapists who need a co-sign wait for a senior therapist, who cannot co-sign their own note.
- **Files are private.** Patient files sit in a private bucket under `<clinic>/<patient>/`; links expire after 2 minutes.
- **Activity log.** Changes to patients, notes, visits, invoices, payments, staff and settings are logged
  by the database itself and cannot be written by users.
- **Promo codes are not answered to the browser.** Checking a code tells you which codes are real,
  and a launch code is worth a lifetime subscription, so the check happens on the server behind a
  count of the tries -- by address and altogether. The browser is told the price, never the answer
  to "does this code exist".
- **Row level security cannot be forgotten.** The migrations refuse to apply if any table in `public`
  has row level security switched off, so a table added later cannot quietly become readable by
  every signed-in person.
- **An update must be signed.** The clinic edition takes a new version only over https and only when
  it carries Physiolize's signature over that exact file; the published hash on its own proves
  nothing, because it arrives in the same answer as the download address.
- **An invited person gets nothing until they choose a password.** The invitation link signs them
  in before they have one. Until a password is set, the database treats them as a member of no
  clinic and holder of no permission, and the flag that says so is cleared by setting a password
  and by nothing else -- there is no call the browser can make to clear it.
- **An owner's sign-in belongs to the owner.** In the clinic edition, where staff passwords are set
  on the computer instead of by email, only an owner can change an owner's sign-in.
- **Tested.** `supabase/tests/rls_test.sql` tries cross-clinic access, privilege escalation, giving
  away access the giver has not got, promo-code guessing, note tampering, salary reads, storage
  tricks and access to the backups. `local/update_test.go` tries to hand the clinic edition an
  unsigned, re-pointed or re-hashed update. Both run on every change in GitHub Actions.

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
