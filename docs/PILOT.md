# One-month pilot checklist · قائمة تجربة الشهر

## قبل البدء · Before day one

- [ ] Supabase: upgrade to a paid plan (daily backups, no pausing), or schedule a weekly export.
- [ ] Supabase → Authentication → URL Configuration: Site URL = the GitHub Pages address; add it to Redirect URLs.
- [ ] Supabase → Authentication → Email: set a custom SMTP sender (the built-in sender is limited to a few emails per hour).
- [ ] Supabase → Authentication → Policies: minimum password length 10, leaked-password protection on.
- [ ] Create the real clinic (not the sample clinic) and fill Settings: name, address, phone, tax number, VAT, prices, packages, insurers.
- [ ] Add every staff member with the right role, then send each one a login invitation.
- [ ] Install the app on reception and therapy devices (browser menu → Install app) and sign in once while online.
- [ ] Agree who closes the day: every device signs out on shared computers.

## كل يوم · Every day

- Reception: check the Schedule, confirm booking requests, send tomorrow's reminders (Schedule → Reminders for tomorrow).
- Therapists: My day → write and sign notes for every visit.
- Seniors: Co-sign queue.
- Accountant: Billing → unpaid invoices, instalments, insurance claims.

## كل أسبوع · Every week

- Manager: Reports (attendance, missed visits, pain drop, revenue vs expenses).
- Check the sync badge on every device shows "Saved" (no changes waiting).
- Export patients and invoices to CSV as an extra copy.

## بعد الشهر · After the month

Collect feedback from each role and list what to change. Phase 2 candidates: patient app, online booking,
automatic WhatsApp/SMS/email reminders, patient messages, marketing, e-invoicing connection, home exercise programmes.
