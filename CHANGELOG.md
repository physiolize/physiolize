# Changelog

## 1.3.0 · 2026-12-01

- Subscriptions: every clinic has a plan (Solo 399, Clinic 899, Center 1,799 EGP a month) and a subscription status.
- Platform promo codes: percent off, for a number of months or for life, limited to a number of clinics. Redeemed by the clinic manager when creating the clinic or in Settings, Subscription. Ten wrong codes in an hour lock redemption for that user.
- Dashboard reminds managers when the subscription is not active. Nothing is locked yet; payment is arranged by email until online payment ships.
- Homepage pricing rebuilt on the new plans; the free-month offer is removed.
- 14 new database tests (103 in total).
- Fixes from a full end-to-end test run on a local copy of the stack:
  - Signing out now goes to the sign-in page, and signing back in opens your clinic instead of the set-up page.
  - A failed save scrolls to the first error and focuses it (the patient consent box was easy to miss).
  - Signing a note checks the safety screening before asking to confirm.
  - Leaving the page while a change is still being written to the device asks first.
  - Activity log shows readable table and field names in both languages.
  - Staff permission groups are translated.
  - The dashboard visit list and report charts no longer overflow on phones.
  - Creating a clinic asks for your name; the sample clinic needs no subscription.

## 1.2.1 · 2026-12-01

- Homepage copy edited with the unslop rules: concrete claims, no slogans, straight quotes, no dashes. Specialty list now matches the 6 shipped assessment templates.
- Homepage layout moved onto one scale: 8px spacing grid, type sizes 12 to 56, radii 12/16/24/32/48, button heights 44/48/56, 1200px content width. Headings use balanced line breaks.
- Pricing highlights the Basic plan as available now; Pro extras stay marked as soon.

## 1.2.0 · 2026-12-01

- New public homepage at the site root for visitors who are not signed in (also at /welcome): hero, how it works, roles, features, security, pricing, FAQ. Arabic first, English toggle.
- Sign-in page logo links back to the homepage.
- Search engines may now index the site.

## 1.1.0 · 2026-12-01

Fixes for the 16 problems the team review found before the pilot, plus VAT per line.

**Clinical records**
- Signed notes can no longer be rewritten, including by deleting and restoring them. Only a manager can remove a signed note.
- A junior therapist can no longer skip the co-sign or credit a note to someone else.
- A senior can return a note to the therapist with a comment; the therapist sees the comment, fixes the note and signs again.
- Discharges are final once saved, juniors' discharges go to the co-sign queue, and the server marks the patient discharged.
- Red-flag screening is now the first section of every assessment template. "None" is exclusive, and a ticked flag needs an action before signing.
- Precautions (pacemaker, pregnancy, metal implant, blood thinners and others) are recorded on the medical history and shown in a red banner on the session screen with allergies and red flags.
- The balance scale no longer uses the pain colours and "pain above 6" warning.
- Notes save to the device every few seconds while you write, and come back if the page closes.
- Changing the assessment template asks before clearing the answers.

**Schedule and reception**
- The server refuses double-booking a therapist unless the booking says two patients at once is intended.
- Bookings appear on the other reception computers within seconds.
- After "Mark done", reception can take a package session or open an invoice for that visit. The dashboard lists visits from the last 30 days that were never billed.
- Cancelling a visit asks first.

**Money**
- The server computes every invoice total, VAT, discount and insurance share, and checks coupons and discount permission.
- VAT applies per line: services and packages are exempt unless marked taxable in Settings.
- Issued invoices and payments cannot be edited. Corrections are refunds with a reason, by the accountant or a manager.
- Voiding an invoice requires a full refund first and cancels its unused packages and open claims.
- An insurance claim can only be recorded as paid once.
- Instalments are paid with the real method (cash, InstaPay and so on).
- New Daily close tab: expected amounts by method, counted cash, difference. A closed day takes no more payments.

**Reliability and devices**
- Signing out with changes not yet uploaded asks first: upload now, or delete them and sign out.
- Each person's offline copy is separate. A different person on the same device never sees the last person's data, and a clinic the person was removed from is wiped from the device.
- A failed first load shows a message and a Try again button instead of an empty clinic.
- A crashed page shows a Reload button instead of a white screen, and a new version waits for you to reload instead of interrupting.
- Dialogs focus their first field, so search and the Settings price lists accept typing again.
- On phones, "Write note" shows on My day.
