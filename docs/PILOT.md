# One-month pilot checklist · قائمة تجربة الشهر

## Already done · تم بالفعل

- [x] The site is live at https://physiolize.github.io/physiolize/ and redeploys on every push to `main`.
- [x] Supabase sign-in links, password resets and staff invitations point to that address.
- [x] Emails go out through physiolizems@gmail.com, up to 30 an hour.
- [x] The server rejects passwords shorter than 10 characters.
- [x] Backups run every night at 01:00 Cairo time. One encrypted copy goes to the private repository `physiolize-backups` and is kept 30 days. A second copy stays inside the database for 7 days.

## قبل البدء · Before day one

- [ ] Copy the backup key `backup-PRIVATE-key-KEEP-SAFE.asc` to a USB stick or Google Drive. Without it, the backups cannot be opened.
- [ ] Create the real clinic, not the sample clinic. In Settings, fill in the name, address, phone, tax number, VAT, prices, packages and insurers.
- [ ] Add every staff member with the right role, then send each one an invitation.
- [ ] On each reception and therapy device, install the app from the browser menu and sign in once while online.
- [ ] Agree who closes the day. On shared computers, every person signs out.
- [ ] Optional: a paid Supabase plan adds daily backups kept by Supabase and leaked-password checks.

## كل يوم · Every day

- Reception checks the schedule, confirms booking requests and sends tomorrow's reminders from the Schedule page.
- Therapists open My day, then write and sign a note for every visit.
- Senior therapists clear the co-sign queue.
- The accountant checks unpaid invoices, instalments and insurance claims in Billing.

## كل أسبوع · Every week

- The manager reviews Reports: attendance, missed visits, pain change, revenue and expenses.
- Every device shows "Saved" on the sync badge, with no changes waiting.
- GitHub emails physiolizems@gmail.com if a nightly backup fails. Open the email the same day.

## بعد الشهر · After the month

Collect feedback from each role and list what to change. Candidates for phase 2 are a patient app, online booking, automatic WhatsApp, SMS and email reminders, patient messages, marketing, the e-invoicing connection and home exercise programmes.
