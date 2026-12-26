# Physiolize

منصة لإدارة عيادات العلاج الطبيعي بالعربية والإنجليزية، تعمل حتى بدون إنترنت.
A bilingual (Arabic/English) platform for running physiotherapy clinics, built to keep working offline.

## ما الذي يقدمه · What it does

| | |
| --- | --- |
| المرضى · Patients | ملف كامل، تاريخ مرضي، رفع الأشعة والتحاليل، موافقة المريض |
| التقييم · Assessments | نماذج حسب نوع الحالة (عظام، أعصاب، رياضة، ما بعد الجراحة، أطفال، صحة المرأة)، الألم، مدى الحركة، قوة العضلات، المقاييس الوظيفية |
| الجلسات · Session notes | SOAP أو نص حر، الأجهزة المستخدمة، توقيع واعتماد (co-sign) للأخصائيين المبتدئين |
| المواعيد · Schedule | الأخصائيون جنبًا إلى جنب، مدة لكل حالة، تذكير واتساب بضغطة، طلبات الحجز |
| الحسابات · Billing | فواتير، باقات، خصومات وكوبونات، ضريبة القيمة المضافة، تأمين ومطالبات، تقسيط، إيصالات |
| الإدارة · Operations | تقارير، مخزون، مصروفات، موظفون بصلاحيات تفصيلية، مرتبات وعمولات، سجل نشاط |
| التقارير المالية · Financial reports | الأرباح والخسائر، الميزانية العمومية، التدفقات النقدية، ميزان المراجعة، القيود اليومية، والقوائم المالية الكاملة بإيضاحاتها، ومديونيات المرضى وشركات التأمين، وربحية الأخصائيين. كلها بالعربية الفصحى أو الإنجليزية وبنموذج رسمي، وملف Excel واحد للمحاسب |
| الطباعة · Printing | تقرير حالة، خطاب إنهاء العلاج، تقرير تأمين، فاتورة، إيصال، بيان إحصائي بنشاط المركز |

Many clinics share one platform. Each clinic only ever sees its own data.

## How it is built

- **Front end:** React + Vite + Tailwind, hosted on GitHub Pages as a static site. Installable as an app (PWA).
- **Back end:** Supabase: Postgres, Auth, Storage and one Edge Function (`staff-invite`).
- **Security:** every rule lives in the database (`supabase/migrations`), not in the browser:
  row level security per clinic and per permission, locked signed notes, private salaries,
  an activity log, and private storage buckets. The publishable key in the app is public by design.
- **Offline:** `src/lib/sync.js` keeps a copy of the clinic on the device (IndexedDB) and an outbox of
  changes that is sent in order when the connection returns. The server still checks every change.

## Run it locally

```bash
npm ci
npm run dev           # http://localhost:5173
npm run build         # production build in dist/
npm run test:db       # database security tests (needs a local Postgres, see supabase/tests/run.sh)
```

Copy `.env.example` to `.env` to point at another Supabase project.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds and publishes to GitHub Pages
(in the repository settings, Pages uses GitHub Actions as its source). Database changes go in a new file in `supabase/migrations`.

See `docs/PILOT.md` before using it with real patients, and `SECURITY.md` for how data is protected.

## Design

The visual identity comes from the Physiolize Design System (`docs/design-system`):
Deep Navy, Soft Ivory, Healing Teal and Vital Crimson, with Readex Pro for Arabic and Latin.
