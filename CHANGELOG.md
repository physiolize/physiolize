# Changelog

## 1.8.0 · 2026-12-26

The new screens are what everyone gets now: every centre, every account that exists today and every one opened later, without a link or a setting.

- Nobody's role or access changed. A role the centre chose for someone stays exactly as it was.
- Owners and managers find, above their first screen, the screens of the jobs nobody in the centre holds (reception, therapist, accountant). A centre run by its managers, or by one person, works from one place.
- Editing an employee keeps the access the centre gave them. A second job adds its access on top, and taking it off removes only what came with it.
- An open page asks the server for less: every half minute only for the tables that change during the day, for everything every five minutes and whenever the page is opened, returned to, or saves. A hidden page asks for nothing.
- An open device changes when its user presses reload. Work waiting to be sent and half-written notes are kept, and old saved links still open.
- `?next=off` takes one device back to the earlier look, and `?next=on` undoes it. The earlier look stays in the code for a while as a way out only.

Everything below, down to 1.7.0, came with this version. It needs migrations 20261223000032 to 20261226000038.

### Financial reports

Needs migration 20261226000038, after 34, 35, 36 and 37.

- Every invoice, payment, package session, expense, salary, advance, drawer move and stock move becomes a double entry on its own. Nobody writes books by hand, and every report is added up from the same entries, so two reports cannot disagree.
- Statements: profit and loss (against the period before, or month by month), balance sheet, cash flow (with why profit and cash differ), trial balance, and the journal (one by one or by day, with a search and a filter by kind).
- Accounts and what the centre owns: a statement for any account, the owner's equity, equipment with its depreciation and how much of its price its service has brought in, stock at the average price paid.
- Owed: patients by age, insurers by age with what was not claimed yet, and packages that were paid and not finished.
- Income and costs: by service, by source (the doctor who referred, insurance or cash, how they heard of the centre), by therapist, by branch, break-even in visits, key figures, money received by method day by day, expenses against the usual month, salaries, discounts and refunds and cancellations with who made them, VAT month by month.
- Pressing a number opens what is behind it: the account, then the invoice or the patient.
- Reports are written in formal Arabic or formal English, chosen on the report whatever the language of the screen, because a tax office, a ministry or a bank may ask for any of them.
- The printed form follows the statements published in Egypt: the entity's letterhead with its legal form, commercial register, tax and licence numbers; the official name of the statement, its period and its currency; current and non-current items; deductions in brackets; numbered notes; prepared, reviewed and approved with names, signatures and a place for the stamp; the date of issue, a reference, and "page 1 of 4" on every page. "Submitted to" is optional.
- "Complete financial statements" is one document: a cover, the statement of financial position, the income statement, changes in equity, cash flows, and up to twelve notes (the entity, the basis of preparation, accounting policies, then the detail of each line). Every figure with a note number equals its note. It says what it is not: it does not claim full compliance with Egyptian Accounting Standards, and it is not audited until an auditor signs it.
- The official details of the centre are written once, all optional, with an English version for the English reports. Nothing is printed for what was left blank.
- Lists with patients' names can be printed with file numbers instead of names.
- An activity statement for a health directorate: visits, patients, ages and conditions, attendance, by month, service and therapist. It has no amounts, and opens for whoever may see reports and all patients.
- Loans are split into what is due within a year and after it, when the number of instalments is known.
- Every report also downloads as a real Excel file with the same official heading and notes. "Excel for the accountant" puts all of them, with the general ledger, in one file. Each download is written in the activity log.
- What the system cannot know is entered in a short form: opening balances once, money the owner put in or took out, transfers, equipment, loans, bills not paid yet, and a manual entry for the accountant. Patients, insurers, packages, stock and the drawer cannot be written by hand, so totals always match their details.
- Paying salaries and giving an advance ask where the money came from. "From the drawer" writes the drawer move too.
- Same rules as the partners' share on the server: a session counts on the day of its invoice, a package with each session, VAT is not income. Stock counts when it is used, and equipment is spread over its working life.
- A centre that never closes the drawer has one cash account, and a centre that writes its salaries as expenses is not charged for them twice.
- Only people with the financial reports permission read any of this, and writing needs expenses too. A closed month stays closed.

### Problems and tests for the place you choose

Needs migration 20261225000037, after 34, 35 and 36.

- Choosing an area on the quick map, a region, or a part of the 3D body opens a card beside it with everything physiotherapy deals with in that place: muscles, tendons, joints and bones, ligaments, nerves and other conditions (251 problems over 28 areas and 600 parts), each with its signs and the tests that help. The ones that need a doctor first say so.
- Ticking a problem adds it to Problems and goals; one press makes it the physiotherapy diagnosis.
- The same card lists the tests of that place: 301 tests (special, ligaments, nerves, muscle length, joint movement, endurance and balance, breathing, safety), a strength test for 83 muscles, and range of motion. Results are saved in the sheet from the card, and the tables below show the same numbers.
- Every test, muscle and movement has a video that plays inside the system, with the steps and when it is positive. Videos belong to their channels, play in YouTube's own player, and carry the channel's name. Without a connection the steps still show.
- A centre can add its own video for any test (a YouTube, Vimeo or Google Drive link). It comes first for everyone in the centre. Only the link is stored.
- Head and jaw, and chest and upper back, are regions of their own with their movements and muscles.
- The body and the card fit on one screen on a computer; on a phone the card opens after the tap, with a way back to the body.
- The female 3D body also opens without a connection after its first use, list separators have the right colour in dark mode, and the quick measurement skips regions that have no angles.

### A screen for each job, approvals, and fixes

Needs migrations 20261224000034, 20261224000035 and 20261224000036, in that order and before the new version is opened.

In both looks:

- Signing the note or the assessment finishes the visit. A visit no longer stays open until someone presses "finished", so nothing is left unbilled by mistake.
- A therapist sees every patient booked with them, not only the ones on their name, and can start and finish their own visit.
- Diagnosis, national ID and address reach only the people allowed to see them. The front desk and the accountant no longer receive the diagnosis; the insurance paper still carries it when printed by whoever prepares the claims.
- Prices on an invoice come from the price list. A discount, or cancelling an invoice, needs the discount permission or an approval.
- Closing the drawer with a difference asks for the reason, and the owner sees it once.
- Only the owner downloads the patients. Every download is written in the activity log with who, what and how many.
- An assistant's discharge waits for the senior like any other note.
- The schedule lists the people who treat patients, not every manager.
- Dates open an Arabic calendar, and times read in the right order in Arabic.
- The activity log is written in sentences. The same thing done many times in a row is one line with its count.
- When a sign-in ends while a page is open, the page asks to sign in again and the waiting changes are kept and sent afterwards. A sign-in the server refuses is renewed once before that, so a computer with a wrong clock does not lose a change.
- Wording: plain Egyptian Arabic, one word for each thing. Printed papers stay formal.

In the new screens:

- One home for each job: reception, therapist, senior, accountant, manager, owner. A person with two jobs switches between them. Three to five items in the menu, the rest under More; a bar at the bottom on phones.
- Reception: today's visits by therapist with one button on each (arrived, then collect), a patient who came without a booking, collecting with the next visit booked in the same window, patients who still need the rest of their sessions booked.
- Therapist: the visit now, the note as one short sheet, sign and finish.
- Discounts and cancelled invoices are asked for by reception and answered by the manager or the owner from the phone.
- Accountant: what waits today, finished visits nobody billed, salaries reviewed and paid in one step, insurance claims opened on the company and month that are waiting.
- Manager and owner: what needs an answer, the day in numbers, and money for the owner. A manager sees salaries and profit only when the owner opens them.
- New staff member: choose the job (or two), the access follows. The advanced list is folded. The "operations" role is no longer offered; accounts that have it keep it.
- Tables turn into cards on phones.

Not changed by this update: accounts keep the access they have, old drawer differences raise no alerts, and the public booking and pre-visit pages stay closed until a manager opens them.

### Clinical workspace

Needs migration 20261223000032.

- Assessment: body region, body map with several pains, special tests by region, left and right range of motion with normal and last values, strength by muscle, daily function, vital signs, spine levels, problems with goals, ready and clinic profiles, sections added on the spot, re-assessment that copies the last one, separate medical and physiotherapy diagnosis. Finished sections close into a readable summary.
- Pain map: a 3D body with 600 named parts (muscles, bones, discs, joint ligaments), searched in Arabic or English, peeled by layer, and marked as where it hurts or as the suspected source. The quick map stays beside it and is used when 3D cannot open. The model (about 2 MB) is downloaded only when somebody opens it. Source: BodyParts3D, CC BY 4.0. The quick map is a drawn body instead of circles, and both the map and the 3D model come as male and female: chosen from the patient's file, changeable by hand.
- Clinics can change the questions of each assessment sheet. Signed assessments keep the sheet they were written with.
- Session note: last sessions beside it, copy, saved phrases (/shortcut), exercises done, quick measurement, progress note, addendum after signing.
- Plan: sessions a week, re-assessment date, picture library of 40 exercises, resistance, protocols, home program on WhatsApp or paper.
- Progress: goal and normal lines on the chart, performance tests, reminder to measure again.
- Keyboard shortcuts, hide patient names, a schedule view per person, note and billing marks on visits.
- Pay: a separate progress note is not counted as a session.

### Front desk and accounts

- The region from the patient file is only a suggestion: the first region the therapist picks on the 3D body wins. A draft, or a second case, no longer replaces the diagnosis already on the file; signing the main case does. A patient on clinical hold opens the visit window with the warning before the sheet.
- Fewer steps: a new patient is added inside the booking form (name, phone, consent) and saved with the visit; the visit on the schedule carries one button, Arrived and then Start the assessment; the assessment opens on the 3D body, and picking a region there fills the region of the sheet. Rooms, repeats, groups and a second therapist moved under More.
- From the visit to the right sheet: after check-in the visit window, today's queue, My day and the dashboard open the assessment for an assessment visit (or a first visit), and the session note for the rest. The visit kind follows the service.
- Registering a patient asks for personal details only. Diagnosis, medical history and precautions are written in the assessment and saved to the patient file; the front desk no longer sees the diagnosis.

Needs migration 20261223000033, after 20261223000032.

- Schedule: drag to move or resize with undo, week and room views, rooms and devices, repeating visits, first free times, blocked time, waiting list, book the same next week, cancel reasons, day sheet to print.
- Front desk: public booking page (`/book/<name>`, closed until a manager opens it; every request waits for reception), booking rules, links by source, WhatsApp confirmation, pre-visit form by a one-time link (`/intake/<token>`).
- Patient file: numbers on top, office note, family, several cases, merge a duplicate and undo it.
- Accounts: payment in advance, one payment over several invoices or a family, statement, invoice and overdue reminders on WhatsApp, missed-visit fee, write-off, products from stock, freeze or extend a package, package session for an earlier visit.
- Insurance: approvals with sessions left and a warning when booking, monthly claim per insurer.
- Reports: patients who stayed, booked hours, sources, new patients, best sellers, visits before discharge, cancel reasons.
- Staff clock-in and corrections, a rate per service, follow-up of people who asked, Google review requests, branch picker.

## 1.7.0 · 2026-12-03

Clinic (local) edition — for clinics that take a lifetime licence and run the system on
their own computer, without a permanent internet connection.

- One program runs everything on the clinic computer: the database, the API (the same
  PostgREST and row-level-security rules as the cloud), the web app, and daily backups.
- Every device on the clinic Wi-Fi opens the system from the main computer's address; no
  internet needed for daily work.
- The licence is bound to the clinic computer (its Windows machine ID), so the folder
  cannot be copied to another clinic. A new computer gets a new licence.
- Staff sign-ins are created by the manager on the computer (there is no email inside the
  clinic); each staff member sets their own password on first sign-in.
- Patient files are kept on the computer and served only to staff the clinic's rules allow.
- A backup is taken every day, kept on the computer and copied into a Google Drive folder
  when one is present, so it leaves the computer on its own. Restore is one command.
- The computer checks for updates and installs them in the quiet hours after a backup; the
  clinic's data is never part of an update.
- The cloud edition is unchanged: all of this is behind a build flag that is off by default.

## 1.6.0 · 2026-12-03

- Choosing a plan now opens one subscription page instead of a sign-up form: the plan, the clinic details, the account, the promo code and the transfer are all on it, and the account and clinic are created only when it is sent.
- Nobody reaches the system before paying. The clinic opens when a 100% code is used, or when Physiolize approves the transfer.
- A partial promo code (for example 50%) lowers the amount, and the rest is paid by transfer. The amount is worked out on the server, so it cannot be changed from the browser.
- The old sign-up page is gone: /signup leads to the subscription page, and clinics can no longer be created from inside the app.
- An email that already has an account is told to sign in and subscribe from there, and nothing half-made is left behind if a subscription fails.

## 1.5.0 · 2026-12-03

- Subscriptions are required. A clinic without an active subscription or promo code opens only the subscription page; the server refuses its data until it is paid.
- Paying: choose the plan (monthly, or yearly at the price of 10 months), transfer by Vodafone Cash or InstaPay, upload the transfer screenshot, and book an introduction and training visit. Sending opens WhatsApp with the details written out. The clinic sees that its payment is being checked.
- Payment review page for Physiolize staff: see the screenshot, approve (the clinic opens at once) or reject with a reason the clinic sees.
- The sample clinic is now a separate demo link (/demo). Each visitor gets a private copy that is deleted after 24 hours. It is no longer offered when creating a clinic, and normal accounts cannot open it.
- Inviting someone who already has an account no longer adds them silently. They see the invitation when they sign in and join only if they accept.
- People working in several clinics choose the clinic when they sign in, see the current clinic in the header, and get a message naming the clinic when they switch.

## 1.4.0 · 2026-12-02

Fixes from the full review (simulation, security, UX and design).

- Staff invitations:
  - Clicking "Send invitation" saves the person once, waits until the record reaches the server, then sends the email. No more "non-2xx" errors and no duplicate staff.
  - One active staff record per email in a clinic; existing duplicates are switched off.
  - The invitation and password-reset links open the password page for the right account, even in a browser where someone else is signed in, and the tokens are removed from the address bar. An expired or used link says so and offers a new one, instead of loading forever.
  - Password-reset emails work when opened on another device.
  - Invited people must set a password before using the app. The invite link always points to this app.
- Menus and dialogs: the account menu closes on an outside click, on Escape and when the page changes. Dialogs open above the page, so the sync dialog closes properly too.
- Saving: a change the server refuses is undone on screen and explained in a message (in Arabic where translated), instead of looking saved. Duplicate codes and closed days are reported, not silently dropped. A double click no longer creates two invoices, bookings or patients.
- Clinical safety: signing an assessment with red flags puts the patient on hold; the hold, allergies and red flags show on the patient record, the visit card and the booking form. Discharged patients cannot be booked or given new notes until the case is reopened.
- Money and stock: payments on a closed day are stopped in the form. The server refuses payments above the balance and stock below zero. Finishing a visit uses a package session automatically. Refund receipts are titled as refunds and show the reason. The accountant can record payroll.
- Settings lists check numbers, required fields and duplicate coupon codes next to the field.
- Arabic: number fields accept Arabic digits; patient search ignores hamza, taa marbuta and alef maqsura differences and matches 01… and +201… phone numbers; mixed Arabic and English text no longer jumps around.
- Schedule: overlapping visits sit side by side, 30-minute visits show both lines, and weekday names fit on phones.
- Dark mode: status colours, field borders and chart lines are readable.
- Server: new patients need consent, a clinic cannot mark itself as the sample clinic, staff added in the app are never linked to an existing account directly, and table-level shortcuts around row security are removed.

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
