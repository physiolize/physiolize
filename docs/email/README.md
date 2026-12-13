# Email templates

Supabase sends these, not the app, so they are set in the dashboard and not deployed with the
code. They live here so the wording and the branding are reviewed and versioned like everything
else.

## Where they go

Supabase dashboard -> Authentication -> Emails. Open each template, switch it to the custom
editor, and paste the whole file.

| File | Template in the dashboard |
|---|---|
| `invite.html` | Invite user |
| `recovery.html` | Reset password |
| `confirm-signup.html` | Confirm signup |
| `magic-link.html` | Magic link |

## What to know before editing

- `{{ .ConfirmationURL }}` is Supabase's own placeholder and must stay exactly as it is, braces
  and all. It is the only moving part in these files.
- Arabic first, English underneath. Most clinics read the Arabic; the English is there for
  anybody whose mail client fights right-to-left text.
- Everything is inline styles and tables. Mail clients drop stylesheets and modern layout, so
  this is written the way email has to be written rather than the way the site is.
- The mark is a PNG, not the SVG the site uses: many mail clients will not draw an SVG.
- Set the sender name to Physiolize in Authentication -> Emails -> SMTP settings, or the clinic
  sees a bare address.

## One limit worth knowing

Supabase's built-in mail is rate limited and goes out from a shared address, so some of it lands
in spam. For a real launch, connect your own SMTP (Resend, Postmark, Amazon SES) under
Authentication -> Emails -> SMTP settings, with physiolize.com or whatever domain you send from
verified. That matters more for whether the email arrives than anything in these templates.
