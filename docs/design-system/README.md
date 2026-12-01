# Physiolize — Design System

Physiolize brings patients, physiotherapists and clinics into one place: home-exercise plans for patients, plan-building and adherence tracking for therapists, and a dashboard for clinics. This system is the source of truth for building its mobile app and web dashboard, in **English and Arabic (RTL)**.

يجمع Physiolize المريض وأخصائي العلاج الطبيعي والعيادة في مكان واحد. هذا النظام هو المرجع لبناء التطبيق ولوحة التحكم بالعربي والإنجليزي.

The companion brand book (logo story, misuse, photography, applications) is the **Physiolize Brand Guidelines** deck.

## Personality

Three traits, always together:

| Trait | Means | Not |
| --- | --- | --- |
| **Trusted** · موثوق | Medically sound, precise, calm | Cold or clinical |
| **Encouraging** · محفّز | Warm, notices every small win | Childish or gushing |
| **Active** · حيوي | Movement and energy, forward motion | Pushy or aggressive |

## Voice and content

- **Clear first.** Verb first, numbers as digits, one instruction per line. “Do 3 sets of 10 slow squats.” · «نفّذ 3 مجموعات من 10 قرفصاء ببطء.»
- **Celebrate progress.** Name the win and its effect. “Nice work — 4 sessions this week.” · «أحسنت! 4 جلسات هذا الأسبوع.»
- **Calm when it hurts.** No blame, a clear next step. “Pain above 6 out of 10? Stop and tell your therapist.” · «الألم أكثر من 6 من 10؟ توقّف وأبلغ أخصائيك.»
- Sentence case for buttons and titles: “Start session”, not “Start Session”.
- Arabic in the app is simple Modern Standard Arabic. Marketing and social posts may use Egyptian dialect.
- Use Western digits (0–9) in both languages so numbers match across the UI and data.
- No emoji in the product UI. Never shame a missed session: “Missed yesterday — pick it up today?”

## Colour

Four core colours. Build with the **semantic tokens**, not the raw palette.

| Core | Hex | Role |
| --- | --- | --- |
| Deep Navy · كحلي عميق | `#0B3954` | Primary: trust, text, navigation → `primary`, `brand-navy` |
| Soft Ivory · عاجي ناعم | `#FFFFFA` | Background → `surface` |
| Healing Teal · تركواز الشفاء | `#5DA399` | Secondary: progress, care, graphics → `teal`, `teal-strong` for text |
| Vital Crimson · قرمزي الحيوية | `#93032E` | Signature: logo, the one motivating action → `accent` |

**Proportion:** about 60% `surface`, 25% navy, 10% teal, 5% crimson.

Rules:

- The default action is `primary` with `on-primary` text. `accent` is for **one** motivating action per screen (Start session, Finish, Celebrate).
- **Never put text on `teal`.** White on teal is 2.9:1 and navy on teal is 4.2:1 (24px+ only). For teal cards with words, fill with `teal-strong` and use `on-primary`, or use `surface-soft` with `ink`.
- `accent` is not an error colour. Errors use `error` (`#C2271F`) with an icon and a word.
- Never place crimson on navy (1.3:1) — including the logo.
- Status always says itself in words as well as colour: “Done”, “Missed”, “Pain 7/10”.
- Dark theme: `surface` becomes `#06202F`, `primary` flips to light teal `#AED1CC` with dark `on-primary`.

Checked pairings: `ink` on `surface` 15.9:1 · `ink-muted` on `surface-soft` 5.9:1 · `on-primary` on `primary` 12.1:1 · `on-accent` on `accent` 9.1:1 · `on-primary` on `teal-strong` 5.5:1 · `success`/`warning`/`error` on their `-soft` fills ≥ 4.5:1.

## Typography

**Readex Pro** — one variable family (weights 160–700) that covers Arabic and Latin, so both scripts share one rhythm. Free under the SIL Open Font License; files in `fonts/`. Fallback: Tahoma, Arial.

- Weights in use: 400 body, 500 labels, 600 titles. Avoid 700 except for big numbers.
- Arabic uses the same sizes as English with taller line heights (the `ar-` styles), so diacritics never clip.
- Minimum size 12px (`caption`). Exercise instructions use `body-l`: people read them mid-movement, at arm’s length.
- The logo wordmark is artwork. Never retype “Physiolize” in Readex Pro as a logo.

## Space, shape and elevation

- 4px base grid: `space-1` 4 … `space-8` 64. Mobile screen margins `space-4`; gaps between cards `space-5`.
- Soft corners, never sharp: `radius-md` 12 for buttons and inputs, `radius-lg` 16 for cards, `radius-pill` for chips and progress tracks. These echo the rounded P.
- Elevation is light: prefer a `line` border; use `shadow-card` only for cards that float over imagery.
- Touch targets at least 44 × 44px.

## Graphic elements

- **The Dot** — the logo’s full point. Use filled `accent` dots for completed steps and streaks, outlined `primary` dots for steps to come.
- **The Bend** — the curve of the P as a motion line for journeys and dividers.
- Keep the dot round and the curve smooth; don’t add gradients or drop shadows to brand shapes.

## Iconography

Rounded line icons, **1.75px stroke on a 24px grid**, `currentColor`. Recommended set: Lucide. Icons sit in `ink-muted` by default and `primary` when active. In Arabic, directional icons (back, next, arrows, progress chevrons) mirror; clocks, checkmarks and media controls do not.

## Imagery

Real people mid-movement, a therapist’s guiding hands, natural light at home and in the clinic, all ages and local faces. No posed stock smiles, no injuries or blood, no cold blue hospital light. Text over photos sits on a 40–60% navy overlay in ivory.

## Logo

Files are in **Assets › Logos** (SVG). Clear space = the diameter of the dot on every side. Minimum size: primary lockup 64px wide, horizontal 120px, icon 24px. Approved pairings: crimson on ivory (primary), navy on teal, ivory on navy, ivory on crimson. Don’t stretch, rotate, recolour, add effects or rearrange.

## RTL rules

- Set `dir="rtl"` on the root for Arabic; layouts mirror with logical CSS (`margin-inline-start`, `padding-inline`, `inset-inline-start`).
- Numbers, Latin product names and the logo keep left-to-right order inside RTL text.
- Progress bars and rings fill from the reading start: right-to-left in Arabic.

## Components

Static reference components styled by `components/bundle.css` (class prefix `px-`): **Button**, **Chip**, **StatCard**, **ExerciseCard**, **ProgressRing**, **TextField**, **TabBar**. Each card shows the markup to copy and its states. Load `tokens.css` first, then `bundle.css`.
