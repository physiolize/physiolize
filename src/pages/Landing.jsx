import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, CalendarDays, ClipboardCheck, Activity, Receipt, WifiOff, Languages, ShieldCheck,
  Stethoscope, Package, Building2, Printer, Smartphone, History, Lock, CloudUpload, Check, ChevronDown, Menu, X,
  FileSignature, AlertTriangle, Wallet, UserRound, Calculator, BadgeCheck, Mail,
} from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { asset } from '../components/ui.jsx';

const C = {
  ar: {
    nav: [['features', 'المميزات'], ['how', 'كيف يعمل'], ['pricing', 'الأسعار'], ['faq', 'الأسئلة الشائعة']],
    login: 'تسجيل الدخول', start: 'ابدأ مجانًا', other: 'English',
    hero_kicker: 'لعيادات العلاج الطبيعي',
    hero_1: 'عيادة ', hero_hl: 'منظّمة', hero_2: '، من أول موعد إلى آخر جلسة.',
    hero_sub: 'يجمع Physiolize المواعيد والتقييمات وملاحظات الجلسات والفواتير في مكان واحد. بالعربية والإنجليزية، ويعمل حتى عند انقطاع الإنترنت.',
    hero_cta: 'ابدأ تجربتك المجانية', hero_cta2: 'لدي حساب',
    hero_note: ['دون بطاقة دفع', 'عربي وإنجليزي', 'على الموبايل والكمبيوتر'],
    mock_day: 'اليوم · الثلاثاء', mock_visits: '4 مواعيد',
    mock_appts: [['09:00', 'سارة أحمد', 'آلام أسفل الظهر', 'done', 'تمت'], ['10:30', 'محمد علي', 'بعد جراحة الركبة', 'in', 'وصل'], ['12:00', 'منى حسن', 'كتف متجمّد', 'ok', 'مؤكد'], ['13:30', 'كريم سامي', 'إصابة رياضية', 'ok', 'مؤكد']],
    mock_note: 'ملاحظة الجلسة 6', mock_pain: 'الألم', mock_signed: 'موقّعة', mock_offline: 'محفوظ على الجهاز · يُرفع فور عودة الإنترنت',
    spec_title: 'مصمم لكل تخصصات العلاج الطبيعي',
    specs: ['العظام', 'الأعصاب', 'الإصابات الرياضية', 'ما بعد الجراحة', 'الأطفال', 'كبار السن', 'صحة المرأة'],
    how_kicker: 'كيف يعمل', how_title: 'رحلة المريض كاملة، في شاشة واحدة',
    how_sub: 'من الحجز إلى التقييم والجلسات والحساب. كل خطوة مرتبطة بما قبلها، فلا يضيع شيء.',
    steps: [
      ['احجز دون تضارب', 'يمنع الجدول حجز الأخصائي في الموعد نفسه مرتين، ويرى الاستقبال اليوم كله بنظرة واحدة.'],
      ['قيّم بأمان', 'نماذج تقييم لكل تخصص، وفحص علامات الخطر إلزامي قبل التوقيع.'],
      ['تابع التحسّن', 'ملاحظات جلسات منظّمة، ومقياس ألم يوضّح التقدّم، ومسودّات تُحفظ تلقائيًا.'],
      ['حاسب وأغلق اليوم', 'فواتير بالضريبة، وباقات جلسات، وتأمين، ومرتجعات، وإغلاق يومي للخزينة.'],
    ],
    m_week: ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء'], m_busy: 'هذا الأخصائي محجوز في هذا الموعد',
    m_screen: 'فحص علامات الخطر', m_flags: ['ألم ليلي مستمر', 'فقدان وزن غير مبرَّر', 'تنميل في المنطقة السرجية', 'لا يوجد'], m_sign: 'وقّع الملاحظة',
    m_progress: 'الألم عبر الجلسات', m_sessions: 'جلسة',
    m_inv: 'فاتورة', m_lines: [['جلسة علاج طبيعي', '400'], ['باقة 10 جلسات', '3,500'], ['خصم الباقة', '−350']], m_vat: 'ضريبة 14%', m_total: 'الإجمالي', m_ins: 'نصيب التأمين', m_cur: 'ج.م',
    roles_kicker: 'لكل فرد في الفريق', roles_title: 'كل فرد يرى ما يخصّه فقط',
    roles: [
      ['مدير العيادة', 'تقارير الإيراد والأداء، وصلاحيات لكل دور، وسجل بكل تعديل.'],
      ['الأخصائي', 'مواعيد اليوم، وزر «اكتب الملاحظة» جاهز قبل الجلسة، وتوقيع مشرف للأخصائيين الجدد.'],
      ['الاستقبال', 'حجز وتأكيد وتسجيل وصول، دون الاطلاع على الملاحظات الطبية.'],
      ['المحاسب', 'فواتير ومدفوعات وتقسيط ومطالبات تأمين ومصروفات ومرتبات.'],
    ],
    feat_kicker: 'المميزات', feat_title: 'كل ما تحتاجه العيادة، ولا شيء زائد',
    feats: [
      ['يعمل بدون إنترنت', 'واصل العمل عند انقطاع الإنترنت، وتُرفع كل التغييرات تلقائيًا فور عودته.'],
      ['عربي وإنجليزي', 'بدّل اللغة في أي وقت، واطبع بأيٍّ من اللغتين.'],
      ['علامات الخطر', 'تنبيه أمان واضح في ملف المريض: الاحتياطات والحساسية وعلامات الخطر.'],
      ['توقيع المشرف', 'تنتظر ملاحظات الأخصائيين الجدد المراجعة، ويمكن للمشرف إعادتها بتعليق.'],
      ['باقات الجلسات', 'بِع باقة واخصم منها جلسة مع كل زيارة، دون احتساب الجلسة مرتين.'],
      ['التأمين والتقسيط', 'تُحسب نسبة التأمين تلقائيًا، وتُتابَع الأقساط حسب مواعيد استحقاقها.'],
      ['أكثر من فرع', 'لكل فرع بياناته وصلاحياته، وتتنقّل بينها من الحساب نفسه.'],
      ['طباعة جاهزة', 'تقارير وتقييمات وفواتير وخطابات خروج بشكل احترافي.'],
      ['تطبيق على الموبايل', 'ثبّته على الموبايل أو التابلت أو الكمبيوتر دون متجر تطبيقات.'],
    ],
    trust_kicker: 'الأمان', trust_title: 'بيانات مرضاك أمانة، ونتعامل معها على هذا الأساس',
    trust: [
      ['صلاحيات على مستوى قاعدة البيانات', 'يقرأ كل مستخدم ويعدّل ما يسمح به دوره فقط، وقاعدة البيانات نفسها هي التي تمنع.'],
      ['الملاحظة الموقّعة لا تتغيّر', 'تُقفل الملاحظة بعد التوقيع، ولا تُحذف المدفوعات، ويتم التصحيح بمرتجع واضح.'],
      ['نسخ احتياطي مشفّر يوميًا', 'نسخة داخلية تُحفظ 7 أيام، ونسخة مشفّرة خارجية تُحفظ 30 يومًا.'],
      ['سجل لكل تعديل', 'من فعل ماذا ومتى، في كل جزء من النظام.'],
    ],
    price_kicker: 'الأسعار', price_title: 'سعر واضح لكل أخصائي', price_sub: 'الشهر الأول مجاني ودون بطاقة دفع. الأسعار بالجنيه المصري شهريًا.',
    per: 'لكل أخصائي / شهر', per_clinic: 'لكل عيادة / شهر', soon: 'قريبًا', popular: 'الأنسب للعيادات النشطة',
    plans: [
      ['أساسي', '450', 'كل ما تحتاجه لإدارة العيادة يوميًا (بحد أدنى أخصائيَّين).', ['المواعيد والجدول', 'ملفات المرضى والتقييمات والجلسات', 'الفواتير والباقات والتأمين', 'التقارير والمخزن والمصروفات', 'الموظفون والمرتبات والصلاحيات', 'يعمل بدون إنترنت'], []],
      ['احترافي', '750', 'كل مميزات «أساسي»، مع أدوات للتواصل مع المرضى ومتابعتهم.', ['كل مميزات «أساسي»'], ['تذكير تلقائي على واتساب', 'برنامج تمارين منزلية', 'استبيانات قياس النتائج', 'صفحة حجز أونلاين', 'روابط دفع']],
    ],
    addons_title: 'إضافات اختيارية',
    addons: [['مساعد كتابة الملاحظات بالذكاء الاصطناعي', '350', 'per'], ['الإيصالات الإلكترونية لمصلحة الضرائب', '300', 'per_clinic']],
    choose: 'ابدأ مجانًا',
    faq_kicker: 'الأسئلة الشائعة', faq_title: 'لديك سؤال؟',
    faqs: [
      ['هل يعمل فعلًا بدون إنترنت؟', 'نعم. تُحفظ البيانات على الجهاز، فيمكنك الحجز وكتابة الملاحظات وإصدار الفواتير. وعند عودة الإنترنت تُرفع كل التغييرات تلقائيًا، وإن بقي تغيير لم يُرسل يظهر لك تنبيه قبل تسجيل الخروج.'],
      ['أين تُحفظ البيانات؟', 'على خوادم Supabase في فرانكفورت بالاتحاد الأوروبي، مشفّرة أثناء النقل والتخزين، مع نسخة احتياطية مشفّرة كل يوم.'],
      ['هل يمكن استخدامه على الموبايل؟', 'نعم. افتح الموقع من الموبايل أو التابلت واختر «إضافة إلى الشاشة الرئيسية»، وسيعمل كتطبيق.'],
      ['لدي أكثر من فرع، فهل يناسبني؟', 'نعم. لكل فرع بياناته وفريقه وإعداداته، وتتنقّل بينها من الحساب نفسه.'],
      ['هل تُراجَع ملاحظات الأخصائيين الجدد؟', 'نعم. تحدد من يحتاج إلى توقيع مشرف، فتنتظر ملاحظته المراجعة، ثم يوقّعها المشرف أو يعيدها بتعليق.'],
      ['ماذا يرى كل موظف بالضبط؟', 'لكل دور صلاحيات محددة. الاستقبال مثلًا يرى المواعيد وبيانات التواصل، لكنه لا يرى الملاحظات الطبية ولا المرتبات.'],
    ],
    cta_title: 'جاهز لتنظيم عيادتك؟', cta_sub: 'أنشئ حساب العيادة في دقيقتين، وابدأ أول يوم عمل اليوم.',
    foot_tag: 'السجلات الطبية وإدارة عيادات العلاج الطبيعي.',
    foot_cols: [['المنتج', [['features', 'المميزات'], ['how', 'كيف يعمل'], ['pricing', 'الأسعار'], ['faq', 'الأسئلة الشائعة']]], ['الحساب', [['/login', 'تسجيل الدخول'], ['/signup', 'إنشاء حساب'], ['/forgot-password', 'نسيت كلمة المرور']]]],
    contact: 'تواصل معنا', rights: 'جميع الحقوق محفوظة.', menu: 'القائمة',
  },
  en: {
    nav: [['features', 'Features'], ['how', 'How it works'], ['pricing', 'Pricing'], ['faq', 'FAQ']],
    login: 'Log in', start: 'Start free', other: 'العربية',
    hero_kicker: 'For physiotherapy clinics',
    hero_1: 'An ', hero_hl: 'organized', hero_2: ' clinic, from first booking to last session.',
    hero_sub: 'Physiolize brings appointments, assessments, session notes and billing into one place. In Arabic and English, and it keeps working when the internet drops.',
    hero_cta: 'Start your free trial', hero_cta2: 'I have an account',
    hero_note: ['No card needed', 'Arabic and English', 'Phone and desktop'],
    mock_day: 'Today · Tuesday', mock_visits: '4 visits',
    mock_appts: [['09:00', 'Sara Ahmed', 'Low back pain', 'done', 'Done'], ['10:30', 'Mohamed Ali', 'Post knee surgery', 'in', 'Arrived'], ['12:00', 'Mona Hassan', 'Frozen shoulder', 'ok', 'Confirmed'], ['13:30', 'Karim Samy', 'Sports injury', 'ok', 'Confirmed']],
    mock_note: 'Session note 6', mock_pain: 'Pain', mock_signed: 'Signed', mock_offline: 'Saved on this device · uploads when you are back online',
    spec_title: 'Built for every physiotherapy specialty',
    specs: ['Orthopaedics', 'Neurology', 'Sports injuries', 'Post-surgery', 'Paediatrics', 'Older adults', "Women's health"],
    how_kicker: 'How it works', how_title: 'The whole patient journey, on one screen',
    how_sub: 'From booking to assessment to sessions to billing. Every step is linked to the one before, so nothing slips through.',
    steps: [
      ['Book without clashes', 'The schedule stops a therapist being booked twice at once, and reception sees the whole day at a glance.'],
      ['Assess safely', 'Assessment templates per specialty, with red-flag screening required before signing.'],
      ['Track progress', 'Structured session notes, a pain scale that shows progress, and drafts that save themselves.'],
      ['Bill and close the day', 'Invoices with VAT, session packages, insurance, refunds and a daily cash close.'],
    ],
    m_week: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'], m_busy: 'This therapist is already booked at this time',
    m_screen: 'Red-flag screening', m_flags: ['Constant night pain', 'Unexplained weight loss', 'Saddle numbness', 'None'], m_sign: 'Sign note',
    m_progress: 'Pain across sessions', m_sessions: 'Session',
    m_inv: 'Invoice', m_lines: [['Physiotherapy session', '400'], ['10-session package', '3,500'], ['Package discount', '−350']], m_vat: 'VAT 14%', m_total: 'Total', m_ins: 'Insurer share', m_cur: 'EGP',
    roles_kicker: 'For everyone on the team', roles_title: 'Each person sees only what is theirs',
    roles: [
      ['Clinic manager', 'Revenue and performance reports, permissions per role, and a log of every change.'],
      ['Therapist', "Today's visits, a ready \"Write note\" button before each session, and supervisor co-sign for new therapists."],
      ['Reception', 'Book, confirm and check in, without seeing clinical notes.'],
      ['Accountant', 'Invoices, payments, instalments, insurance claims, expenses and payroll.'],
    ],
    feat_kicker: 'Features', feat_title: 'Everything a clinic needs, and nothing extra',
    feats: [
      ['Works offline', 'Keep working when the connection drops; everything uploads on its own when it is back.'],
      ['Arabic and English', 'Switch language any time, and print in either.'],
      ['Red flags', 'A safety banner on the patient record: precautions, allergies and red flags.'],
      ['Supervisor co-sign', 'Notes by new therapists wait for review, and the supervisor can return them with a comment.'],
      ['Session packages', 'Sell a package and use one session per visit, never counted twice.'],
      ['Insurance and instalments', 'The insurer share is worked out for you, and instalments are tracked by due date.'],
      ['Multiple branches', 'Each branch keeps its own data and permissions; switch from one account.'],
      ['Ready to print', 'Reports, assessments, invoices and discharge letters, looking professional.'],
      ['Installs as an app', 'Install it on a phone, tablet or computer, no app store needed.'],
    ],
    trust_kicker: 'Security', trust_title: "Your patients' data is a trust, and we treat it that way",
    trust: [
      ['Permissions in the database', 'Every user reads and edits only what their role allows, and the database itself enforces it.'],
      ['Signed notes stay signed', 'Once signed, a note is locked; payments are never deleted, and corrections are clear refunds.'],
      ['Encrypted daily backups', 'An internal copy kept 7 days, and an encrypted off-site copy kept 30 days.'],
      ['A log of every change', 'Who did what, and when, across the whole system.'],
    ],
    price_kicker: 'Pricing', price_title: 'Clear pricing per therapist', price_sub: 'First month free, no card needed. Prices in Egyptian pounds per month.',
    per: 'per therapist / month', per_clinic: 'per clinic / month', soon: 'Soon', popular: 'Best for busy clinics',
    plans: [
      ['Basic', '450', 'Everything you need to run the clinic day to day (minimum 2 therapists).', ['Appointments and schedule', 'Patient records, assessments and sessions', 'Invoices, packages and insurance', 'Reports, inventory and expenses', 'Staff, payroll and permissions', 'Works offline'], []],
      ['Pro', '750', 'Everything in Basic, plus tools to stay in touch with patients.', ['Everything in Basic'], ['Automatic WhatsApp reminders', 'Home exercise programmes', 'Outcome questionnaires', 'Online booking page', 'Payment links']],
    ],
    addons_title: 'Optional add-ons',
    addons: [['AI note-writing assistant', '350', 'per'], ['Electronic receipts for the Tax Authority', '300', 'per_clinic']],
    choose: 'Start free',
    faq_kicker: 'FAQ', faq_title: 'Questions?',
    faqs: [
      ['Does it really work offline?', 'Yes. Data is kept on the device, so you can book, write notes and make invoices. When the connection is back everything uploads on its own, and if a change has not been sent yet you are warned before signing out.'],
      ['Where is the data stored?', 'On Supabase servers in Frankfurt (EU), encrypted in transit and at rest, with an encrypted backup every day.'],
      ['Can I use it on my phone?', 'Yes. Open the site on a phone or tablet and choose "Add to Home Screen"; it runs like an app.'],
      ['I have more than one branch. Will it work?', 'Yes. Each branch has its own data, team and settings, and you switch between them from the same account.'],
      ['Are new therapists\' notes reviewed?', 'Yes. You choose who needs a supervisor co-sign. The note waits for review, and the supervisor signs it or returns it with a comment.'],
      ['What exactly can each staff member see?', 'Each role has set permissions. Reception, for example, sees appointments and contact details but not clinical notes or payroll.'],
    ],
    cta_title: 'Ready to organize your clinic?', cta_sub: 'Create your clinic account in two minutes and start your first working day today.',
    foot_tag: 'Clinical records and practice management for physiotherapy clinics.',
    foot_cols: [['Product', [['features', 'Features'], ['how', 'How it works'], ['pricing', 'Pricing'], ['faq', 'FAQ']]], ['Account', [['/login', 'Log in'], ['/signup', 'Create account'], ['/forgot-password', 'Forgot password']]]],
    contact: 'Contact us', rights: 'All rights reserved.', menu: 'Menu',
  },
};

const STEP_ICONS = [CalendarDays, ClipboardCheck, Activity, Receipt];
const ROLE_ICONS = [Building2, Stethoscope, UserRound, Calculator];
const FEAT_ICONS = [WifiOff, Languages, AlertTriangle, FileSignature, Package, Wallet, Building2, Printer, Smartphone];
const TRUST_ICONS = [Lock, ShieldCheck, CloudUpload, History];
const EMAIL = 'physiolizems@gmail.com';

/** Fades a block in once it scrolls into view. Off when the person prefers less motion. */
function Reveal({ children, className = '', delay = 0, as: Tag = 'div' }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setShown(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { rootMargin: '0px 0px -10% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} style={{ transitionDelay: `${delay}ms` }}
      className={`lp-reveal ${shown ? 'lp-in' : ''} ${className}`}>{children}</Tag>
  );
}

function Kicker({ children, light }) {
  return <p className={`text-sm font-semibold tracking-wide mb-3 ${light ? 'text-brand-300' : 'text-teal-strong'}`}>{children}</p>;
}

const STATUS = { done: 'bg-ok-50 text-ok-700', in: 'bg-brand-100 text-brand-600', ok: 'bg-ink-100 text-ink-700' };

function HeroMock({ c }) {
  const pain = [8, 7, 7, 6, 5, 4];
  return (
    <div className="relative mx-auto w-full max-w-[520px] lg:max-w-none" aria-hidden="true">
      {/* Shapes behind the product, in the brand colours. */}
      <div className="absolute -top-10 -end-6 w-[78%] h-[88%] rounded-[56px] bg-gradient-to-br from-brand-300 via-brand-500 to-brand-400 rotate-3" />
      <div className="absolute -bottom-8 -start-6 w-40 h-40 rounded-full bg-brand-600" />
      <div className="absolute top-1/3 -start-4 w-7 h-7 rounded-full bg-accent-500" />

      <div className="relative bg-white rounded-3xl shadow-lifted border border-ink-100 p-5 sm:p-6 me-0 sm:me-10 lp-float">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 grid place-items-center"><CalendarDays size={18} /></span>
            <div>
              <div className="font-semibold text-ink-900 text-[15px]">{c.mock_day}</div>
              <div className="text-xs text-ink-500">{c.mock_visits}</div>
            </div>
          </div>
          <span className="flex -space-x-2 rtl:space-x-reverse">
            {['bg-brand-500', 'bg-accent-400', 'bg-brand-600'].map((b) => <span key={b} className={`w-7 h-7 rounded-full ${b} ring-2 ring-white`} />)}
          </span>
        </div>
        <ul className="space-y-2.5">
          {c.mock_appts.map(([time, name, why, st, label], i) => (
            <li key={time} className={`flex items-center gap-3 rounded-2xl border p-3 ${i === 1 ? 'border-brand-300 bg-brand-50' : 'border-ink-100'}`}>
              <span className="text-xs font-medium text-ink-600 w-11 ltr tabular">{time}</span>
              <span className={`w-1 self-stretch rounded-full ${['bg-brand-500', 'bg-brand-600', 'bg-accent-400', 'bg-brand-500'][i]}`} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-ink-900 truncate">{name}</span>
                <span className="block text-xs text-ink-500 truncate">{why}</span>
              </span>
              <span className={`text-[11px] font-medium rounded-full px-2.5 py-1 ${STATUS[st]}`}>{label}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="absolute -bottom-10 end-0 sm:-end-2 w-60 bg-white rounded-2xl shadow-lifted border border-ink-100 p-4 lp-float-2">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-ink-900">{c.mock_note}</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ok-700 bg-ok-50 rounded-full px-2 py-0.5"><BadgeCheck size={12} />{c.mock_signed}</span>
        </div>
        <div className="text-xs text-ink-500 mb-1.5">{c.mock_pain}</div>
        <div className="flex items-end gap-1.5 h-14" dir="ltr">
          {pain.map((p, i) => (
            <span key={i} className={`flex-1 rounded-t-md ${i === pain.length - 1 ? 'bg-brand-600' : 'bg-brand-300'}`} style={{ height: `${p * 10}%` }} />
          ))}
        </div>
        <div className="flex justify-between text-[10px] text-ink-500 mt-1 ltr tabular"><span>8/10</span><span>4/10</span></div>
      </div>

      <div className={`absolute -top-6 start-4 sm:start-8 hidden sm:flex items-center gap-2 bg-brand-600 text-white text-xs rounded-full ps-2 pe-3.5 py-2 shadow-lifted max-w-[230px] lp-float-3`}>
        <span className="w-6 h-6 shrink-0 rounded-full bg-white/15 grid place-items-center"><WifiOff size={13} /></span>
        <span className="leading-snug">{c.mock_offline}</span>
      </div>
    </div>
  );
}

function StepMock({ step, c }) {
  const card = 'bg-white rounded-3xl shadow-lifted border border-ink-100 p-6';
  if (step === 0) {
    return (
      <div className={card}>
        <div className="grid grid-cols-5 gap-2 text-center text-xs text-ink-500 mb-3">{c.m_week.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: 20 }).map((_, i) => {
            const busy = [0, 2, 6, 7, 11, 13, 17, 19].includes(i);
            const clash = i === 8;
            return <span key={i} className={`h-9 rounded-lg ${clash ? 'bg-accent-50 ring-2 ring-accent-500' : busy ? 'bg-brand-500' : 'bg-brand-50'}`} />;
          })}
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm text-accent-600 bg-accent-50 rounded-xl px-3 py-2.5"><AlertTriangle size={16} className="shrink-0" />{c.m_busy}</div>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className={card}>
        <div className="flex items-center gap-2 font-semibold text-ink-900 mb-4"><ShieldCheck size={18} className="text-teal-strong" />{c.m_screen}</div>
        <ul className="space-y-2.5">
          {c.m_flags.map((f, i) => (
            <li key={f} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm ${i === 3 ? 'border-brand-500 bg-brand-50 text-ink-900' : 'border-ink-100 text-ink-700'}`}>
              <span className={`w-5 h-5 rounded-md grid place-items-center ${i === 3 ? 'bg-brand-600 text-white' : 'border border-ink-300'}`}>{i === 3 && <Check size={13} />}</span>{f}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end"><span className="inline-flex items-center gap-2 bg-brand-600 text-white text-sm font-medium rounded-xl px-4 py-2.5"><FileSignature size={16} />{c.m_sign}</span></div>
      </div>
    );
  }
  if (step === 2) {
    const pts = [8, 7.5, 7, 6, 5.5, 4.5, 4, 3];
    const w = 300; const h = 140;
    // Higher pain sits higher on the chart.
    const pos = pts.map((p, i) => [16 + (i * (w - 32)) / (pts.length - 1), h - 12 - (p / 10) * (h - 24)]);
    const d = pos.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
    return (
      <div className={card}>
        <div className="font-semibold text-ink-900 mb-1">{c.m_progress}</div>
        <div className="text-xs text-ink-500 mb-3 ltr tabular">8/10 → 3/10</div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" dir="ltr">
          {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={w} y1={h * g} y2={h * g} stroke="#ebeff1" />)}
          <path d={`${d} L${pos[pos.length - 1][0]},${h} L${pos[0][0]},${h} Z`} fill="#e5f0ef" />
          <path d={d} fill="none" stroke="#0b3954" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {pos.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === pos.length - 1 ? 5.5 : 3.5} fill={i === pos.length - 1 ? '#93032e' : '#5da399'} />)}
        </svg>
        <div className="flex justify-between text-[11px] text-ink-500 mt-1">{[1, 4, 8].map((n) => <span key={n}>{c.m_sessions} {n}</span>)}</div>
      </div>
    );
  }
  return (
    <div className={card}>
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-ink-900">{c.m_inv} <span className="ltr tabular text-ink-500 font-normal">#1042</span></span>
        <Receipt size={18} className="text-teal-strong" />
      </div>
      <ul className="space-y-2 text-sm">
        {c.m_lines.map(([l, v]) => <li key={l} className="flex justify-between text-ink-700"><span>{l}</span><span className="ltr tabular">{v}</span></li>)}
        <li className="flex justify-between text-ink-700"><span>{c.m_vat}</span><span className="ltr tabular">497</span></li>
      </ul>
      <div className="border-t border-ink-100 mt-3 pt-3 flex justify-between font-semibold text-ink-900"><span>{c.m_total}</span><span className="ltr tabular">4,047 {c.m_cur}</span></div>
      <div className="mt-3 flex justify-between text-sm bg-brand-50 text-brand-600 rounded-xl px-3 py-2"><span>{c.m_ins} 30%</span><span className="ltr tabular">1,214</span></div>
    </div>
  );
}

function Faq({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-ink-200">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-4 py-5 text-start text-lg font-medium text-ink-900 hover:text-brand-600">
        {q}<ChevronDown size={20} className={`shrink-0 text-ink-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid transition-all duration-300 ${open ? 'grid-rows-[1fr] opacity-100 pb-5' : 'grid-rows-[0fr] opacity-0'}`}>
        <p className="overflow-hidden text-ink-600 leading-relaxed">{a}</p>
      </div>
    </div>
  );
}

export default function Landing() {
  const { prefs, setPrefs } = useApp();
  const ar = prefs.lang !== 'en';
  const c = C[ar ? 'ar' : 'en'];
  const Arrow = ar ? ArrowLeft : ArrowRight;
  const [step, setStep] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const prevTheme = document.documentElement.classList.contains('dark');
    document.documentElement.classList.remove('dark');
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (prevTheme) document.documentElement.classList.add('dark'); };
  }, []);
  useEffect(() => { document.title = ar ? 'Physiolize · إدارة عيادات العلاج الطبيعي' : 'Physiolize · Physiotherapy clinic software'; }, [ar]);

  const go = (id) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const toggleLang = () => setPrefs({ lang: ar ? 'en' : 'ar' });
  const primary = 'inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 text-white font-medium hover:bg-brand-700 transition-colors';
  const ghost = 'inline-flex items-center justify-center gap-2 rounded-full border border-ink-300 text-ink-900 font-medium hover:border-brand-600 hover:text-brand-600 transition-colors';

  return (
    <div className="min-h-screen bg-surface text-ink-900 overflow-x-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 bg-white px-3 py-2 rounded">{ar ? 'تخطَّ إلى المحتوى' : 'Skip to content'}</a>

      {/* Header */}
      <header className={`sticky top-0 z-40 transition-all ${scrolled ? 'bg-white/90 backdrop-blur shadow-card' : 'bg-transparent'}`}>
        <div className="max-w-7xl mx-auto px-5 lg:px-8 h-[72px] flex items-center gap-8">
          <Link to="/" className="shrink-0" aria-label="Physiolize"><img src={asset('brand/physiolize-horizontal-crimson-navy.svg')} alt="Physiolize" className="h-8 w-auto" /></Link>
          <nav className="hidden lg:flex items-center gap-7 text-[15px] text-ink-700" aria-label={c.menu}>
            {c.nav.map(([id, label]) => <button key={id} type="button" onClick={() => go(id)} className="hover:text-brand-600">{label}</button>)}
          </nav>
          <div className="ms-auto hidden lg:flex items-center gap-5">
            <button type="button" onClick={toggleLang} className="inline-flex items-center gap-1.5 text-[15px] text-ink-700 hover:text-brand-600"><Languages size={17} />{c.other}</button>
            <Link to="/login" className="text-[15px] font-medium text-ink-900 hover:text-brand-600">{c.login}</Link>
            <Link to="/signup" className={`${primary} h-11 px-6 text-[15px]`}>{c.start}</Link>
          </div>
          <button type="button" className="ms-auto lg:hidden w-11 h-11 grid place-items-center rounded-full hover:bg-ink-100" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={c.menu}>
            {menu ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {menu && (
          <div className="lg:hidden bg-white border-t border-ink-100 shadow-lifted px-5 py-4 space-y-1">
            {c.nav.map(([id, label]) => <button key={id} type="button" onClick={() => go(id)} className="block w-full text-start py-3 text-lg text-ink-900">{label}</button>)}
            <button type="button" onClick={toggleLang} className="flex items-center gap-2 w-full py-3 text-lg text-ink-700"><Languages size={18} />{c.other}</button>
            <div className="grid grid-cols-2 gap-3 pt-3">
              <Link to="/login" className={`${ghost} h-12`}>{c.login}</Link>
              <Link to="/signup" className={`${primary} h-12`}>{c.start}</Link>
            </div>
          </div>
        )}
      </header>

      <main id="main">
        {/* Hero */}
        <section className="relative">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 pt-10 sm:pt-16 pb-28 lg:pb-32 grid lg:grid-cols-2 gap-16 lg:gap-12 items-center">
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 text-teal-strong text-sm font-medium px-3.5 py-1.5 mb-6">
                <Stethoscope size={15} />{c.hero_kicker}
              </span>
              <h1 className={`font-bold text-brand-600 text-[40px] sm:text-[56px] lg:text-[64px] ${ar ? 'leading-[1.25]' : 'leading-[1.05] tracking-tight'}`}>
                {c.hero_1}<span className="text-teal-strong">{c.hero_hl}</span>{c.hero_2}
              </h1>
              <p className="mt-6 text-lg sm:text-xl text-ink-600 leading-relaxed max-w-xl">{c.hero_sub}</p>
              <div className="mt-9 flex flex-col sm:flex-row gap-3">
                <Link to="/signup" className={`${primary} h-14 px-8 text-lg shadow-card`}>{c.hero_cta}<Arrow size={20} /></Link>
                <Link to="/login" className={`${ghost} h-14 px-8 text-lg`}>{c.hero_cta2}</Link>
              </div>
              <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600">
                {c.hero_note.map((n) => <li key={n} className="inline-flex items-center gap-1.5"><Check size={16} className="text-teal-strong" />{n}</li>)}
              </ul>
            </Reveal>
            <Reveal delay={120}><HeroMock c={c} /></Reveal>
          </div>
        </section>

        {/* Specialties strip (where Calendly shows customer logos) */}
        <section className="border-y border-ink-100 bg-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 py-9">
            <p className="text-center text-sm text-ink-500 mb-5">{c.spec_title}</p>
            <ul className="flex flex-wrap justify-center gap-x-10 gap-y-3 text-lg font-semibold text-ink-400">
              {c.specs.map((s) => <li key={s}>{s}</li>)}
            </ul>
          </div>
        </section>

        {/* How it works: tabs with a live preview, like Calendly's steps */}
        <section id="how" className="scroll-mt-20 py-24 lg:py-32">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <Reveal className="max-w-2xl mx-auto text-center mb-14">
              <Kicker>{c.how_kicker}</Kicker>
              <h2 className="text-3xl sm:text-[44px] font-bold text-brand-600 leading-tight">{c.how_title}</h2>
              <p className="mt-5 text-lg text-ink-600">{c.how_sub}</p>
            </Reveal>
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div role="tablist" aria-orientation="vertical" className="space-y-3">
                {c.steps.map(([title, body], i) => {
                  const Icon = STEP_ICONS[i];
                  const on = step === i;
                  return (
                    <button key={title} type="button" role="tab" aria-selected={on} id={`step-${i}`} aria-controls="step-panel" onClick={() => setStep(i)}
                      className={`w-full text-start flex gap-4 rounded-3xl p-5 sm:p-6 border transition-all ${on ? 'bg-white border-brand-200 shadow-card' : 'border-transparent hover:bg-white/70'}`}>
                      <span className={`w-12 h-12 shrink-0 rounded-2xl grid place-items-center transition-colors ${on ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600'}`}><Icon size={22} /></span>
                      <span>
                        <span className="flex items-center gap-2 text-xl font-semibold text-ink-900"><span className="text-sm text-ink-400 ltr tabular">0{i + 1}</span>{title}</span>
                        <span className={`block text-ink-600 leading-relaxed overflow-hidden transition-all duration-300 ${on ? 'max-h-40 mt-2 opacity-100' : 'max-h-0 opacity-0'}`}>{body}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div id="step-panel" role="tabpanel" aria-labelledby={`step-${step}`} className="relative">
                <div className="absolute inset-0 -m-6 sm:-m-10 rounded-[48px] bg-gradient-to-br from-brand-100 to-brand-300" aria-hidden="true" />
                <div key={step} className="relative max-w-md mx-auto lp-swap"><StepMock step={step} c={c} /></div>
              </div>
            </div>
          </div>
        </section>

        {/* Roles */}
        <section className="py-24 lg:py-28 bg-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <Reveal className="max-w-2xl mb-12">
              <Kicker>{c.roles_kicker}</Kicker>
              <h2 className="text-3xl sm:text-[44px] font-bold text-brand-600 leading-tight">{c.roles_title}</h2>
            </Reveal>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {c.roles.map(([title, body], i) => {
                const Icon = ROLE_ICONS[i];
                return (
                  <Reveal key={title} delay={i * 80} className="group rounded-3xl bg-surface border border-ink-100 p-7 hover:-translate-y-1 hover:shadow-lifted transition-all duration-300">
                    <span className="w-12 h-12 rounded-2xl bg-brand-600 text-white grid place-items-center mb-6 group-hover:bg-accent-500 transition-colors"><Icon size={22} /></span>
                    <h3 className="text-xl font-semibold text-ink-900 mb-2">{title}</h3>
                    <p className="text-ink-600 leading-relaxed">{body}</p>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 py-24 lg:py-32">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <Reveal className="max-w-2xl mx-auto text-center mb-14">
              <Kicker>{c.feat_kicker}</Kicker>
              <h2 className="text-3xl sm:text-[44px] font-bold text-brand-600 leading-tight">{c.feat_title}</h2>
            </Reveal>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12">
              {c.feats.map(([title, body], i) => {
                const Icon = FEAT_ICONS[i];
                return (
                  <Reveal key={title} delay={(i % 3) * 80} className="flex gap-4">
                    <span className="w-11 h-11 shrink-0 rounded-xl bg-brand-50 text-teal-strong grid place-items-center"><Icon size={21} /></span>
                    <div>
                      <h3 className="text-lg font-semibold text-ink-900 mb-1.5">{title}</h3>
                      <p className="text-ink-600 leading-relaxed">{body}</p>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Security */}
        <section className="px-3 sm:px-5">
          <div className="max-w-7xl mx-auto rounded-[40px] bg-brand-600 text-white px-6 sm:px-12 lg:px-16 py-20 relative overflow-hidden">
            <div className="absolute -top-24 -end-24 w-80 h-80 rounded-full bg-brand-500/25" aria-hidden="true" />
            <div className="absolute -bottom-32 start-1/3 w-72 h-72 rounded-full border-[40px] border-white/5" aria-hidden="true" />
            <div className="relative grid lg:grid-cols-5 gap-12">
              <Reveal className="lg:col-span-2">
                <Kicker light>{c.trust_kicker}</Kicker>
                <h2 className="text-3xl sm:text-[40px] font-bold leading-tight">{c.trust_title}</h2>
              </Reveal>
              <div className="lg:col-span-3 grid sm:grid-cols-2 gap-x-8 gap-y-10">
                {c.trust.map(([title, body], i) => {
                  const Icon = TRUST_ICONS[i];
                  return (
                    <Reveal key={title} delay={i * 80}>
                      <span className="w-11 h-11 rounded-xl bg-white/10 text-brand-300 grid place-items-center mb-4"><Icon size={21} /></span>
                      <h3 className="text-lg font-semibold mb-1.5">{title}</h3>
                      <p className="text-brand-200 leading-relaxed">{body}</p>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20 py-24 lg:py-32">
          <div className="max-w-5xl mx-auto px-5 lg:px-8">
            <Reveal className="max-w-2xl mx-auto text-center mb-14">
              <Kicker>{c.price_kicker}</Kicker>
              <h2 className="text-3xl sm:text-[44px] font-bold text-brand-600 leading-tight">{c.price_title}</h2>
              <p className="mt-5 text-lg text-ink-600">{c.price_sub}</p>
            </Reveal>
            <div className="grid md:grid-cols-2 gap-6 items-stretch">
              {c.plans.map(([name, price, blurb, items, soonItems], i) => {
                const pro = i === 1;
                return (
                  <Reveal key={name} delay={i * 100} className={`relative rounded-[32px] p-8 sm:p-10 flex flex-col ${pro ? 'bg-white border-2 border-brand-600 shadow-lifted' : 'bg-white border border-ink-200'}`}>
                    {pro && <span className="absolute -top-3.5 start-8 bg-accent-500 text-white text-xs font-semibold rounded-full px-3.5 py-1.5">{c.popular}</span>}
                    <h3 className="text-2xl font-bold text-ink-900">{name}</h3>
                    <p className="mt-2 text-ink-600 min-h-[48px]">{blurb}</p>
                    <div className="mt-6 flex items-baseline gap-2">
                      <span className="text-5xl font-bold text-brand-600 ltr tabular">{price}</span>
                      <span className="text-ink-600">{c.m_cur} <span className="text-sm">{c.per}</span></span>
                    </div>
                    <Link to="/signup" className={`${pro ? primary : ghost} h-12 mt-8 text-[15px]`}>{c.choose}</Link>
                    <ul className="mt-8 space-y-3.5 text-ink-700">
                      {items.map((it) => <li key={it} className="flex gap-3"><Check size={19} className="shrink-0 mt-0.5 text-teal-strong" />{it}</li>)}
                      {soonItems.map((it) => (
                        <li key={it} className="flex gap-3 items-start">
                          <Check size={19} className="shrink-0 mt-0.5 text-ink-300" />
                          <span className="flex-1">{it}</span>
                          <span className="text-[11px] font-medium rounded-full bg-accent-50 text-accent-600 px-2 py-0.5 shrink-0">{c.soon}</span>
                        </li>
                      ))}
                    </ul>
                  </Reveal>
                );
              })}
            </div>
            <Reveal className="mt-8 rounded-[28px] bg-brand-50 p-7 sm:p-8">
              <h3 className="font-semibold text-ink-900 mb-4">{c.addons_title}</h3>
              <ul className="grid sm:grid-cols-2 gap-4">
                {c.addons.map(([name, price, unit]) => (
                  <li key={name} className="bg-white rounded-2xl p-5 flex flex-col gap-2">
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-medium text-ink-900">{name}</span>
                      <span className="text-[11px] font-medium rounded-full bg-accent-50 text-accent-600 px-2 py-0.5 shrink-0">{c.soon}</span>
                    </span>
                    <span className="text-ink-600"><span className="text-xl font-bold text-brand-600 ltr tabular">{price}</span> {c.m_cur} <span className="text-sm">{c[unit]}</span></span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 py-24 lg:py-28 bg-white">
          <div className="max-w-3xl mx-auto px-5 lg:px-8">
            <Reveal className="text-center mb-10">
              <Kicker>{c.faq_kicker}</Kicker>
              <h2 className="text-3xl sm:text-[44px] font-bold text-brand-600 leading-tight">{c.faq_title}</h2>
            </Reveal>
            <div className="border-t border-ink-200">{c.faqs.map(([q, a]) => <Faq key={q} q={q} a={a} />)}</div>
          </div>
        </section>

        {/* Final call to action */}
        <section className="py-24 lg:py-28">
          <Reveal className="max-w-4xl mx-auto px-5 text-center">
            <h2 className="text-4xl sm:text-[52px] font-bold text-brand-600 leading-tight">{c.cta_title}</h2>
            <p className="mt-5 text-lg sm:text-xl text-ink-600">{c.cta_sub}</p>
            <div className="mt-9 flex flex-col sm:flex-row gap-3 justify-center">
              <Link to="/signup" className={`${primary} h-14 px-9 text-lg shadow-card`}>{c.hero_cta}<Arrow size={20} /></Link>
              <a href={`mailto:${EMAIL}`} className={`${ghost} h-14 px-9 text-lg`}><Mail size={19} />{c.contact}</a>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-brand-600 text-brand-200">
        <div className="max-w-7xl mx-auto px-5 lg:px-8 py-16 grid gap-12 md:grid-cols-4">
          <div className="md:col-span-2 max-w-sm">
            <img src={asset('brand/physiolize-horizontal-ivory.svg')} alt="Physiolize" className="h-8 w-auto mb-5" />
            <p className="leading-relaxed">{c.foot_tag}</p>
            <a href={`mailto:${EMAIL}`} className="mt-5 inline-flex items-center gap-2 text-white hover:text-brand-300"><Mail size={17} /><span className="ltr">{EMAIL}</span></a>
          </div>
          {c.foot_cols.map(([title, links]) => (
            <div key={title}>
              <h3 className="text-white font-semibold mb-4">{title}</h3>
              <ul className="space-y-3">
                {links.map(([to, label]) => (
                  <li key={to}>{to.startsWith('/')
                    ? <Link to={to} className="hover:text-white">{label}</Link>
                    : <button type="button" onClick={() => go(to)} className="hover:text-white">{label}</button>}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 py-6 flex flex-col sm:flex-row gap-3 justify-between text-sm">
            <span>© {new Date().getFullYear()} Physiolize. {c.rights}</span>
            <button type="button" onClick={toggleLang} className="inline-flex items-center gap-1.5 hover:text-white"><Languages size={15} />{c.other}</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
