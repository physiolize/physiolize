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
    login: 'تسجيل الدخول', start: 'أنشئ حسابًا', other: 'English', skip: 'تخطَّ إلى المحتوى',
    hero_kicker: 'لعيادات العلاج الطبيعي',
    hero_1: 'نظام العيادة الذي يعمل ', hero_hl: 'حتى بدون إنترنت', hero_2: '.',
    hero_sub: 'المواعيد والتقييمات وملاحظات الجلسات والفواتير لكل أخصائي في العيادة، بالعربية والإنجليزية. ما تسجّله أثناء انقطاع الإنترنت يُرفع تلقائيًا عند عودته.',
    hero_cta: 'أنشئ حساب عيادتك', hero_cta2: 'لدي حساب',
    hero_note: ['من 399 ج.م شهريًا للعيادة', 'يعمل على الموبايل والكمبيوتر'],
    mock_day: 'مواعيد الثلاثاء', mock_visits: '4 مواعيد',
    mock_appts: [['09:00', 'سارة أحمد', 'آلام أسفل الظهر', 'done', 'تمت'], ['10:30', 'محمد علي', 'بعد جراحة الركبة', 'in', 'وصل'], ['12:00', 'منى حسن', 'كتف متجمّد', 'ok', 'مؤكد'], ['13:30', 'كريم سامي', 'إصابة رياضية', 'ok', 'مؤكد']],
    mock_note: 'ملاحظة الجلسة 6', mock_pain: 'الألم', mock_signed: 'موقّعة', mock_offline: 'محفوظ على الجهاز، ويُرفع عند عودة الإنترنت',
    spec_title: 'نماذج تقييم جاهزة لـ 6 تخصصات',
    specs: ['العظام والعضلات', 'الأعصاب', 'الإصابات الرياضية', 'ما بعد الجراحة', 'الأطفال', 'صحة المرأة'],
    how_kicker: 'كيف يعمل', how_title: 'كيف تمر الزيارة داخل Physiolize',
    how_sub: 'الحجز والتقييم والجلسة والفاتورة مرتبطة ببعضها. ولوحة اليوم تعرض الزيارات التي انتهت ولم تصدر لها فاتورة.',
    steps: [
      ['احجز دون تضارب', 'يرفض الجدول حجز الأخصائي مرتين في الموعد نفسه. ويرى الاستقبال مواعيد كل الأخصائيين في صفحة واحدة.'],
      ['قيّم بأمان', 'لكل تخصص نموذج تقييم. ولا تُوقَّع الملاحظة قبل إكمال فحص علامات الخطر.'],
      ['تابع التحسّن', 'تسجّل كل ملاحظة جلسة درجة الألم من 0 إلى 10. وإذا أُغلقت الصفحة قبل الحفظ تبقى المسودّة على الجهاز.'],
      ['حاسب وأغلق اليوم', 'فواتير بالضريبة، وباقات جلسات، ونصيب التأمين، ومرتجعات، وإغلاق يومي للخزينة.'],
    ],
    m_week: ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء'], m_busy: 'هذا الأخصائي محجوز في هذا الموعد',
    m_screen: 'فحص علامات الخطر', m_flags: ['ألم ليلي مستمر', 'فقدان وزن غير مبرَّر', 'تنميل في المنطقة السرجية', 'لا يوجد'], m_sign: 'وقّع الملاحظة',
    m_progress: 'الألم عبر الجلسات', m_sessions: 'جلسة',
    m_inv: 'فاتورة', m_lines: [['جلسة علاج طبيعي', '400'], ['باقة 10 جلسات', '3,500'], ['خصم الباقة', '−350']], m_vat: 'ضريبة 14%', m_total: 'الإجمالي', m_ins: 'نصيب التأمين', m_cur: 'ج.م',
    roles_kicker: 'لكل فرد في الفريق', roles_title: 'كل دور يرى ما يحتاجه فقط',
    roles: [
      ['مدير العيادة', 'تقارير الإيراد والأداء، وصلاحيات لكل دور، وسجل بكل تعديل.'],
      ['الأخصائي', 'مواعيد اليوم، وزر "اكتب الملاحظة" قبل الجلسة بساعة، وتوقيع المشرف للأخصائيين الجدد.'],
      ['الاستقبال', 'الحجز والتأكيد وتسجيل الوصول، دون الوصول إلى الملاحظات الطبية.'],
      ['المحاسب', 'الفواتير والمدفوعات والأقساط ومطالبات التأمين والمصروفات والمرتبات.'],
    ],
    feat_kicker: 'المميزات', feat_title: 'المتاح من أول يوم',
    feats: [
      ['يعمل بدون إنترنت', 'واصل الحجز وكتابة الملاحظات عند انقطاع الإنترنت. تُرفع التغييرات تلقائيًا عند عودته.'],
      ['عربي وإنجليزي', 'بدّل لغة الواجهة في أي وقت، واطبع بأي من اللغتين.'],
      ['علامات الخطر', 'يظهر أعلى ملف المريض شريط بالاحتياطات والحساسية وعلامات الخطر.'],
      ['توقيع المشرف', 'تنتظر ملاحظات الأخصائيين الجدد مراجعة المشرف، فيوقّعها أو يعيدها بتعليق.'],
      ['باقات الجلسات', 'بِع باقة واخصم منها جلسة مع كل زيارة. لا تُخصم الزيارة الواحدة مرتين.'],
      ['التأمين والتقسيط', 'يحسب البرنامج نصيب شركة التأمين من نسبة التغطية، ويتابع الأقساط بتواريخ استحقاقها.'],
      ['أكثر من فرع', 'لكل فرع بياناته وفريقه وصلاحياته، وتتنقّل بينها من الحساب نفسه.'],
      ['طباعة جاهزة', 'تُطبع التقارير والتقييمات والفواتير وخطابات الخروج باسم العيادة وعنوانها ورقمها الضريبي.'],
      ['تطبيق على الموبايل', 'ثبّته من المتصفح على الموبايل أو التابلت أو الكمبيوتر، دون متجر تطبيقات.'],
    ],
    trust_kicker: 'الأمان', trust_title: 'كيف نحمي بيانات المرضى',
    trust: [
      ['صلاحيات في قاعدة البيانات', 'يقرأ كل مستخدم ويعدّل ما يسمح به دوره فقط. قاعدة البيانات هي التي تفرض ذلك، لا الشاشة وحدها.'],
      ['الملاحظة الموقّعة لا تتغيّر', 'تُقفل الملاحظة بعد التوقيع. ولا تُحذف المدفوعات، ويُصحَّح الخطأ بمرتجع.'],
      ['نسخ احتياطي مشفّر يوميًا', 'نسخة داخلية تُحفظ 7 أيام، ونسخة مشفّرة خارج قاعدة البيانات تُحفظ 30 يومًا.'],
      ['سجل لكل تعديل', 'يسجّل النظام من غيّر ماذا ومتى.'],
    ],
    price_kicker: 'الأسعار', price_title: 'سعر واحد للعيادة حسب عدد الأخصائيين',
    price_sub: 'كل المميزات في كل الباقات، وحسابات الاستقبال والمحاسبة مجانية. الأسعار بالجنيه المصري شهريًا.',
    per: 'ج.م شهريًا', choose: 'اختر هذه الباقة',
    plans: [['فردي', '399', 'أخصائي واحد'], ['عيادة', '899', 'حتى 5 أخصائيين'], ['مركز', '1,799', 'حتى 15 أخصائيًا']],
    annual: 'ادفع سنويًا واحصل على 12 شهرًا بسعر 10.', bigger: 'أكثر من 15 أخصائيًا؟ راسلنا.',
    included_title: 'في كل الباقات', included: ['المواعيد والجدول', 'ملفات المرضى والتقييمات والجلسات', 'الفواتير والباقات والتأمين', 'التقارير والمخزن والمصروفات', 'الموظفون والمرتبات والصلاحيات', 'العمل بدون إنترنت', 'أكثر من فرع'],
    soon_title: 'قريبًا', soon_note: 'تُعلن أسعار الإضافات عند إطلاقها.', soon: ['تذكير تلقائي على واتساب', 'برنامج تمارين منزلية', 'استبيانات قياس النتائج', 'صفحة حجز أونلاين', 'روابط دفع', 'مساعد كتابة الملاحظات بالذكاء الاصطناعي', 'الإيصالات الإلكترونية لمصلحة الضرائب'],
    faq_kicker: 'الأسئلة الشائعة', faq_title: 'أسئلة قبل أن تبدأ',
    faqs: [
      ['هل يعمل فعلًا بدون إنترنت؟', 'نعم. تُحفظ البيانات على الجهاز، فتستطيع الحجز وكتابة الملاحظات وإصدار الفواتير دون إنترنت. عند عودة الاتصال تُرفع التغييرات تلقائيًا. وإذا بقي تغيير لم يُرفع، يظهر تنبيه قبل تسجيل الخروج.'],
      ['أين تُحفظ البيانات؟', 'على خوادم Supabase في فرانكفورت بالاتحاد الأوروبي، مشفّرة أثناء النقل والتخزين، مع نسخة احتياطية مشفّرة كل يوم.'],
      ['هل يمكن استخدامه على الموبايل؟', 'نعم. افتح الموقع من الموبايل أو التابلت واختر "إضافة إلى الشاشة الرئيسية"، فيعمل كتطبيق.'],
      ['لدي أكثر من فرع، فهل يناسبني؟', 'نعم. لكل فرع بياناته وفريقه وإعداداته، وتتنقّل بينها من الحساب نفسه.'],
      ['هل تُراجَع ملاحظات الأخصائيين الجدد؟', 'نعم. تحدد من يحتاج إلى توقيع مشرف. تنتظر ملاحظته المراجعة، ثم يوقّعها المشرف أو يعيدها بتعليق.'],
      ['كيف أدفع، وكيف أستخدم كود الخصم؟', 'الدفع حاليًا بالتواصل معنا عبر البريد الإلكتروني. وإذا كان معك كود خصم، أضفه عند إنشاء العيادة أو من الإعدادات، الاشتراك.'],
      ['ماذا يرى كل موظف بالضبط؟', 'لكل دور صلاحيات محددة. الاستقبال مثلًا يرى المواعيد وبيانات التواصل، ولا يرى الملاحظات الطبية ولا المرتبات.'],
    ],
    cta_title: 'جهّز عيادتك على Physiolize', cta_sub: 'أضف العيادة وفريقك، ثم احجز أول زيارة. ومعك كود خصم؟ أضفه عند إنشاء العيادة.',
    foot_tag: 'السجلات الطبية وإدارة عيادات العلاج الطبيعي.',
    foot_cols: [['المنتج', [['features', 'المميزات'], ['how', 'كيف يعمل'], ['pricing', 'الأسعار'], ['faq', 'الأسئلة الشائعة']]], ['الحساب', [['/login', 'تسجيل الدخول'], ['/subscribe', 'الاشتراك'], ['/forgot-password', 'نسيت كلمة المرور']]]],
    contact: 'تواصل معنا', rights: 'جميع الحقوق محفوظة.', menu: 'القائمة',
  },
  en: {
    nav: [['features', 'Features'], ['how', 'How it works'], ['pricing', 'Pricing'], ['faq', 'FAQ']],
    login: 'Log in', start: 'Sign up', other: 'العربية', skip: 'Skip to content',
    hero_kicker: 'For physiotherapy clinics',
    hero_1: 'The clinic system that works ', hero_hl: 'even offline', hero_2: '.',
    hero_sub: 'Appointments, assessments, session notes and invoices for every therapist in the clinic, in Arabic and English. Anything you record offline uploads when the connection returns.',
    hero_cta: 'Create your clinic account', hero_cta2: 'I have an account',
    hero_note: ['From EGP 399 a month per clinic', 'Works on phone and desktop'],
    mock_day: "Tuesday's visits", mock_visits: '4 visits',
    mock_appts: [['09:00', 'Sara Ahmed', 'Low back pain', 'done', 'Done'], ['10:30', 'Mohamed Ali', 'Post knee surgery', 'in', 'Arrived'], ['12:00', 'Mona Hassan', 'Frozen shoulder', 'ok', 'Confirmed'], ['13:30', 'Karim Samy', 'Sports injury', 'ok', 'Confirmed']],
    mock_note: 'Session note 6', mock_pain: 'Pain', mock_signed: 'Signed', mock_offline: 'Saved on this device. Uploads when you reconnect.',
    spec_title: 'Ready assessment templates for 6 specialties',
    specs: ['Musculoskeletal', 'Neurology', 'Sports injuries', 'Post-surgical', 'Paediatrics', "Women's health"],
    how_kicker: 'How it works', how_title: 'How a visit moves through Physiolize',
    how_sub: 'Booking, assessment, session note and invoice are linked. The dashboard lists finished visits that have no invoice yet.',
    steps: [
      ['Book without clashes', "The schedule refuses a second booking for the same therapist at the same time. Reception sees every therapist's day on one page."],
      ['Assess safely', 'Each specialty has its own assessment template. A note cannot be signed until the red-flag screening is complete.'],
      ['Track progress', 'Each session note records pain from 0 to 10. If the page closes before saving, the draft stays on the device.'],
      ['Bill and close the day', 'Invoices with VAT, session packages, insurer shares, refunds and a daily cash close.'],
    ],
    m_week: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'], m_busy: 'This therapist is already booked at this time',
    m_screen: 'Red-flag screening', m_flags: ['Constant night pain', 'Unexplained weight loss', 'Saddle numbness', 'None'], m_sign: 'Sign note',
    m_progress: 'Pain across sessions', m_sessions: 'Session',
    m_inv: 'Invoice', m_lines: [['Physiotherapy session', '400'], ['10-session package', '3,500'], ['Package discount', '−350']], m_vat: 'VAT 14%', m_total: 'Total', m_ins: 'Insurer share', m_cur: 'EGP',
    roles_kicker: 'For everyone on the team', roles_title: 'Each role sees only what it needs',
    roles: [
      ['Clinic manager', 'Revenue and performance reports, permissions per role, and a log of every change.'],
      ['Therapist', "Today's visits, a \"Write note\" button an hour before each session, and supervisor co-sign for new therapists."],
      ['Reception', 'Booking, confirming and checking in, with no access to clinical notes.'],
      ['Accountant', 'Invoices, payments, instalments, insurance claims, expenses and payroll.'],
    ],
    feat_kicker: 'Features', feat_title: 'Available from day one',
    feats: [
      ['Works offline', 'Keep booking and writing notes when the connection drops. Changes upload automatically when it returns.'],
      ['Arabic and English', 'Switch the interface language at any time, and print in either language.'],
      ['Red flags', 'A bar at the top of the patient record shows precautions, allergies and red flags.'],
      ['Supervisor co-sign', 'Notes by new therapists wait for the supervisor, who signs them or returns them with a comment.'],
      ['Session packages', 'Sell a package and use one session per visit. A visit is never charged to a package twice.'],
      ['Insurance and instalments', "The app works out the insurer's share from the coverage rate and tracks instalments by due date."],
      ['Multiple branches', 'Each branch has its own data, team and permissions. Switch between them from one account.'],
      ['Ready to print', "Reports, assessments, invoices and discharge letters print with the clinic's name, address and tax number."],
      ['Installs as an app', 'Install it from the browser on a phone, tablet or computer, with no app store.'],
    ],
    trust_kicker: 'Security', trust_title: 'How patient data is protected',
    trust: [
      ['Permissions in the database', 'Each user reads and edits only what their role allows. The database enforces this, not just the screen.'],
      ['Signed notes stay signed', 'A note is locked once signed. Payments are never deleted, and a mistake is corrected with a refund.'],
      ['Encrypted daily backups', 'An internal copy kept for 7 days, and an encrypted copy outside the database kept for 30 days.'],
      ['A log of every change', 'The system records who changed what, and when.'],
    ],
    price_kicker: 'Pricing', price_title: 'One price per clinic, by number of therapists',
    price_sub: 'Every plan has every feature, and reception and accounting seats are free. Prices in Egyptian pounds per month.',
    per: 'EGP / month', choose: 'Choose this plan',
    plans: [['Solo', '399', '1 therapist'], ['Clinic', '899', 'Up to 5 therapists'], ['Center', '1,799', 'Up to 15 therapists']],
    annual: 'Pay yearly and get 12 months for the price of 10.', bigger: 'More than 15 therapists? Email us.',
    included_title: 'In every plan', included: ['Appointments and schedule', 'Patient records, assessments and sessions', 'Invoices, packages and insurance', 'Reports, inventory and expenses', 'Staff, payroll and permissions', 'Offline use', 'Multiple branches'],
    soon_title: 'Soon', soon_note: 'Add-on prices are announced at launch.', soon: ['Automatic WhatsApp reminders', 'Home exercise programmes', 'Outcome questionnaires', 'Online booking page', 'Payment links', 'AI note-writing assistant', 'Electronic receipts for the Tax Authority'],
    faq_kicker: 'FAQ', faq_title: 'Questions before you start',
    faqs: [
      ['Does it really work offline?', 'Yes. Data is kept on the device, so you can book, write notes and issue invoices offline. When the connection returns, changes upload automatically. If a change has not uploaded yet, you see a warning before signing out.'],
      ['Where is the data stored?', 'On Supabase servers in Frankfurt, in the EU. Data is encrypted in transit and at rest, with an encrypted backup every day.'],
      ['Can I use it on my phone?', 'Yes. Open the site on a phone or tablet and choose "Add to Home Screen". It then runs as an app.'],
      ['I have more than one branch. Will it work?', 'Yes. Each branch has its own data, team and settings, and you switch between them from the same account.'],
      ["Are new therapists' notes reviewed?", 'Yes. You choose who needs a supervisor co-sign. Their notes wait for review, and the supervisor signs them or returns them with a comment.'],
      ['How do I pay, and how do I use a promo code?', 'For now, payment is arranged by email. If you have a promo code, add it when you create the clinic or later in Settings, Subscription.'],
      ['What exactly can each staff member see?', 'Each role has set permissions. Reception, for example, sees appointments and contact details but not clinical notes or payroll.'],
    ],
    cta_title: 'Set up your clinic on Physiolize', cta_sub: 'Add your clinic and your team, then book the first visit. Have a promo code? Add it when you create the clinic.',
    foot_tag: 'Clinical records and practice management for physiotherapy clinics.',
    foot_cols: [['Product', [['features', 'Features'], ['how', 'How it works'], ['pricing', 'Pricing'], ['faq', 'FAQ']]], ['Account', [['/login', 'Log in'], ['/subscribe', 'Subscribe'], ['/forgot-password', 'Forgot password']]]],
    contact: 'Contact us', rights: 'All rights reserved.', menu: 'Menu',
  },
};

const STEP_ICONS = [CalendarDays, ClipboardCheck, Activity, Receipt];
const ROLE_ICONS = [Building2, Stethoscope, UserRound, Calculator];
const FEAT_ICONS = [WifiOff, Languages, AlertTriangle, FileSignature, Package, Wallet, Building2, Printer, Smartphone];
const TRUST_ICONS = [Lock, ShieldCheck, CloudUpload, History];
const EMAIL = 'physiolizems@gmail.com';

/** Fades a block in once it scrolls into view. Off when the person prefers less motion. */
function Reveal({ children, className = '', delay = 0 }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setShown(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { rootMargin: '0px 0px -10% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} style={{ transitionDelay: `${delay}ms` }} className={`lp-reveal ${shown ? 'lp-in' : ''} ${className}`}>{children}</div>;
}

function SectionHead({ kicker, title, sub, center = true, light }) {
  return (
    <Reveal className={center ? 'lp-head' : 'max-w-[640px] mb-12 md:mb-16'}>
      <p className={`lp-kicker ${light ? '!text-brand-300' : ''}`}>{kicker}</p>
      <h2 className={`lp-h2 ${light ? '!text-white' : ''}`}>{title}</h2>
      {sub && <p className="lp-lead mt-6">{sub}</p>}
    </Reveal>
  );
}

const STATUS = { done: 'bg-ok-50 text-ok-700', in: 'bg-brand-100 text-brand-600', ok: 'bg-ink-100 text-ink-700' };

function HeroMock({ c }) {
  const pain = [8, 7, 7, 6, 5, 4];
  return (
    <div className="relative mx-auto w-full max-w-[480px] lg:max-w-[520px] pt-14 pb-16" aria-hidden="true">
      {/* Shapes behind the product. Proportions follow the card: 80% wide, offset by one grid step. */}
      <div className="absolute top-6 -end-8 w-[80%] h-[85%] rounded-[48px] bg-gradient-to-br from-brand-300 via-brand-500 to-brand-400 rotate-3" />
      <div className="absolute bottom-0 -start-8 w-40 h-40 rounded-full bg-brand-600" />
      <div className="absolute top-1/3 -start-4 w-8 h-8 rounded-full bg-accent-500" />

      <div className="relative bg-white rounded-3xl shadow-lifted border border-ink-100 p-6 me-0 sm:me-8 lp-float">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 grid place-items-center"><CalendarDays size={20} /></span>
            <div>
              <div className="font-semibold text-ink-900">{c.mock_day}</div>
              <div className="text-xs text-ink-500">{c.mock_visits}</div>
            </div>
          </div>
          <span className="flex -space-x-2 rtl:space-x-reverse">
            {['bg-brand-500', 'bg-accent-400', 'bg-brand-600'].map((b) => <span key={b} className={`w-8 h-8 rounded-full ${b} ring-2 ring-white`} />)}
          </span>
        </div>
        <ul className="space-y-2">
          {c.mock_appts.map(([time, name, why, st, label], i) => (
            <li key={time} className={`flex items-center gap-3 rounded-2xl border p-3 ${i === 1 ? 'border-brand-300 bg-brand-50' : 'border-ink-100'}`}>
              <span className="text-xs font-medium text-ink-600 w-12 ltr tabular">{time}</span>
              <span className={`w-1 self-stretch rounded-full ${['bg-brand-500', 'bg-brand-600', 'bg-accent-400', 'bg-brand-500'][i]}`} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-ink-900 truncate">{name}</span>
                <span className="block text-xs text-ink-500 truncate">{why}</span>
              </span>
              <span className={`lp-chip ${STATUS[st]}`}>{label}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="absolute bottom-0 end-0 w-60 bg-white rounded-2xl shadow-lifted border border-ink-100 p-4 lp-float-2">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-ink-900">{c.mock_note}</span>
          <span className="lp-chip gap-1 bg-ok-50 text-ok-700"><BadgeCheck size={12} />{c.mock_signed}</span>
        </div>
        <div className="text-xs text-ink-500 mb-2">{c.mock_pain}</div>
        <div className="flex items-end gap-2 h-14" dir="ltr">
          {pain.map((p, i) => <span key={i} className={`flex-1 rounded-t ${i === pain.length - 1 ? 'bg-brand-600' : 'bg-brand-300'}`} style={{ height: `${p * 10}%` }} />)}
        </div>
        <div className="flex justify-between text-xs text-ink-500 mt-1 ltr tabular"><span>8/10</span><span>4/10</span></div>
      </div>

      <div className="absolute top-2 start-6 hidden sm:flex items-center gap-2 bg-brand-600 text-white text-xs rounded-full ps-2 pe-4 py-2 shadow-lifted max-w-[240px] lp-float-3">
        <span className="w-6 h-6 shrink-0 rounded-full bg-white/15 grid place-items-center"><WifiOff size={12} /></span>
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
            return <span key={i} className={`h-10 rounded-lg ${i === 8 ? 'bg-accent-50 ring-2 ring-accent-500' : busy ? 'bg-brand-500' : 'bg-brand-50'}`} />;
          })}
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm text-accent-600 bg-accent-50 rounded-xl px-4 py-3"><AlertTriangle size={16} className="shrink-0" />{c.m_busy}</div>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className={card}>
        <div className="flex items-center gap-2 font-semibold text-ink-900 mb-4"><ShieldCheck size={20} className="text-teal-strong" />{c.m_screen}</div>
        <ul className="space-y-2">
          {c.m_flags.map((f, i) => (
            <li key={f} className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${i === 3 ? 'border-brand-500 bg-brand-50 text-ink-900' : 'border-ink-100 text-ink-700'}`}>
              <span className={`w-5 h-5 rounded-md grid place-items-center ${i === 3 ? 'bg-brand-600 text-white' : 'border border-ink-300'}`}>{i === 3 && <Check size={12} />}</span>{f}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex justify-end"><span className="lp-btn h-10 px-4 text-sm bg-brand-600 text-white"><FileSignature size={16} />{c.m_sign}</span></div>
      </div>
    );
  }
  if (step === 2) {
    const pts = [8, 7.5, 7, 6, 5.5, 4.5, 4, 3];
    const w = 320; const h = 160; const pad = 16;
    const pos = pts.map((p, i) => [pad + (i * (w - 2 * pad)) / (pts.length - 1), h - pad - (p / 10) * (h - 2 * pad)]);
    const d = pos.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
    return (
      <div className={card}>
        <div className="font-semibold text-ink-900 mb-4">{c.m_progress}</div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" dir="ltr">
          {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={w} y1={h * g} y2={h * g} stroke="#ebeff1" />)}
          <path d={`${d} L${pos[pos.length - 1][0]},${h} L${pos[0][0]},${h} Z`} fill="#e5f0ef" />
          <path d={d} fill="none" stroke="#0b3954" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {pos.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === pos.length - 1 ? 6 : 4} fill={i === pos.length - 1 ? '#93032e' : '#5da399'} />)}
        </svg>
        <div className="flex justify-between text-xs text-ink-500 mt-2">{[1, 4, 8].map((n) => <span key={n}>{c.m_sessions} {n}</span>)}</div>
      </div>
    );
  }
  return (
    <div className={card}>
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-ink-900">{c.m_inv} <span className="ltr tabular text-ink-500 font-normal">#1042</span></span>
        <Receipt size={20} className="text-teal-strong" />
      </div>
      <ul className="space-y-2 text-sm">
        {c.m_lines.map(([l, v]) => <li key={l} className="flex justify-between text-ink-700"><span>{l}</span><span className="ltr tabular">{v}</span></li>)}
        <li className="flex justify-between text-ink-700"><span>{c.m_vat}</span><span className="ltr tabular">497</span></li>
      </ul>
      <div className="border-t border-ink-100 mt-4 pt-4 flex justify-between font-semibold text-ink-900"><span>{c.m_total}</span><span className="ltr tabular">4,047 {c.m_cur}</span></div>
      <div className="mt-4 flex justify-between text-sm bg-brand-50 text-brand-600 rounded-xl px-4 py-3"><span>{c.m_ins} 30%</span><span className="ltr tabular">1,214</span></div>
    </div>
  );
}

function Faq({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-ink-200">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-6 py-6 text-start text-lg font-medium text-ink-900 hover:text-brand-600">
        {q}<ChevronDown size={20} className={`shrink-0 text-ink-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid transition-all duration-300 ${open ? 'grid-rows-[1fr] opacity-100 pb-6' : 'grid-rows-[0fr] opacity-0'}`}>
        <p className="overflow-hidden lp-text max-w-[640px]">{a}</p>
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
    const wasDark = document.documentElement.classList.contains('dark');
    document.documentElement.classList.remove('dark');
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (wasDark) document.documentElement.classList.add('dark'); };
  }, []);
  useEffect(() => { document.title = ar ? 'Physiolize: إدارة عيادات العلاج الطبيعي' : 'Physiolize: physiotherapy clinic software'; }, [ar]);

  const go = (id) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const toggleLang = () => setPrefs({ lang: ar ? 'en' : 'ar' });

  return (
    <div className="lp min-h-screen overflow-x-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 bg-white px-4 py-2 rounded-xl">{c.skip}</a>

      <header className={`sticky top-0 z-40 transition-all ${scrolled ? 'bg-white/90 backdrop-blur shadow-card' : ''}`}>
        <div className="lp-wrap h-[72px] flex items-center gap-8">
          <Link to="/" className="shrink-0" aria-label="Physiolize"><img src={asset('brand/physiolize-horizontal-crimson-navy.svg')} alt="Physiolize" className="h-8 w-auto" /></Link>
          <nav className="hidden lg:flex items-center gap-8 text-ink-700" aria-label={c.menu}>
            {c.nav.map(([id, label]) => <button key={id} type="button" onClick={() => go(id)} className="hover:text-brand-600">{label}</button>)}
          </nav>
          <div className="ms-auto hidden lg:flex items-center gap-6">
            <button type="button" onClick={toggleLang} className="inline-flex items-center gap-2 text-ink-700 hover:text-brand-600"><Languages size={16} />{c.other}</button>
            <Link to="/login" className="font-medium text-ink-900 hover:text-brand-600">{c.login}</Link>
            <Link to="/subscribe" className="lp-btn-sm lp-primary">{c.start}</Link>
          </div>
          <button type="button" className="ms-auto lg:hidden w-11 h-11 grid place-items-center rounded-full hover:bg-ink-100" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={c.menu}>
            {menu ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
        {menu && (
          <div className="lg:hidden bg-white border-t border-ink-100 shadow-lifted px-5 py-4">
            {c.nav.map(([id, label]) => <button key={id} type="button" onClick={() => go(id)} className="block w-full text-start py-3 text-lg text-ink-900">{label}</button>)}
            <button type="button" onClick={toggleLang} className="flex items-center gap-2 w-full py-3 text-lg text-ink-700"><Languages size={20} />{c.other}</button>
            <div className="grid grid-cols-2 gap-4 pt-4">
              <Link to="/login" className="lp-btn-md lp-ghost">{c.login}</Link>
              <Link to="/subscribe" className="lp-btn-md lp-primary">{c.start}</Link>
            </div>
          </div>
        )}
      </header>

      <main id="main">
        {/* Hero: two equal columns, text capped at 560px so lines stay readable. */}
        <section className="lp-wrap pt-12 md:pt-20 pb-20 md:pb-28 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <Reveal className="max-w-[560px]">
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 text-teal-strong text-sm font-medium px-4 py-2 mb-6">
              <Stethoscope size={16} />{c.hero_kicker}
            </span>
            <h1 className="lp-h1">{c.hero_1}<span className="text-teal-strong whitespace-nowrap">{c.hero_hl}</span>{c.hero_2}</h1>
            <p className="lp-lead mt-6">{c.hero_sub}</p>
            <div className="mt-10 flex flex-col sm:flex-row gap-4">
              <Link to="/subscribe" className="lp-btn-lg lp-primary shadow-card">{c.hero_cta}<Arrow size={20} /></Link>
              <Link to="/login" className="lp-btn-lg lp-ghost">{c.hero_cta2}</Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600">
              {c.hero_note.map((n) => <li key={n} className="inline-flex items-center gap-2"><Check size={16} className="text-teal-strong" />{n}</li>)}
            </ul>
          </Reveal>
          <Reveal delay={120}><HeroMock c={c} /></Reveal>
        </section>

        <section className="border-y border-ink-100 bg-white">
          <div className="lp-wrap py-10">
            <p className="text-center text-sm text-ink-500 mb-6">{c.spec_title}</p>
            <ul className="flex flex-wrap justify-center gap-x-10 gap-y-4 text-lg font-semibold text-ink-400">
              {c.specs.map((s) => <li key={s}>{s}</li>)}
            </ul>
          </div>
        </section>

        <section id="how" className="lp-section scroll-mt-16">
          <div className="lp-wrap">
            <SectionHead kicker={c.how_kicker} title={c.how_title} sub={c.how_sub} />
            <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
              <div role="tablist" aria-orientation="vertical" className="space-y-2">
                {c.steps.map(([title, body], i) => {
                  const Icon = STEP_ICONS[i];
                  const on = step === i;
                  return (
                    <button key={title} type="button" role="tab" aria-selected={on} id={`step-${i}`} aria-controls="step-panel" onClick={() => setStep(i)}
                      className={`w-full text-start flex gap-4 rounded-3xl p-6 border transition-all ${on ? 'bg-white border-brand-200 shadow-card' : 'border-transparent hover:bg-white/70'}`}>
                      <span className={`lp-icon transition-colors ${on ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600'}`}><Icon size={24} /></span>
                      <span className="pt-2">
                        <span className="flex items-center gap-3 lp-h3"><span className="text-sm text-ink-400 ltr tabular">0{i + 1}</span>{title}</span>
                        <span className={`block lp-text overflow-hidden transition-all duration-300 ${on ? 'max-h-40 mt-2 opacity-100' : 'max-h-0 opacity-0'}`}>{body}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div id="step-panel" role="tabpanel" aria-labelledby={`step-${step}`} className="relative py-10 px-6 md:p-12">
                <div className="absolute inset-0 rounded-[48px] bg-gradient-to-br from-brand-100 to-brand-300" aria-hidden="true" />
                <div key={step} className="relative max-w-[400px] mx-auto lp-swap"><StepMock step={step} c={c} /></div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-section bg-white">
          <div className="lp-wrap">
            <SectionHead kicker={c.roles_kicker} title={c.roles_title} center={false} />
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {c.roles.map(([title, body], i) => {
                const Icon = ROLE_ICONS[i];
                return (
                  <Reveal key={title} delay={i * 80} className="lp-card !bg-surface group hover:-translate-y-1 hover:shadow-lifted transition-all duration-300">
                    <span className="lp-icon bg-brand-600 text-white mb-6 group-hover:bg-accent-500 transition-colors"><Icon size={24} /></span>
                    <h3 className="lp-h3 mb-2">{title}</h3>
                    <p className="lp-text">{body}</p>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        <section id="features" className="lp-section scroll-mt-16">
          <div className="lp-wrap">
            <SectionHead kicker={c.feat_kicker} title={c.feat_title} />
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
              {c.feats.map(([title, body], i) => {
                const Icon = FEAT_ICONS[i];
                return (
                  <Reveal key={title} delay={(i % 3) * 80} className="flex gap-4">
                    <span className="lp-icon-sm bg-brand-50 text-teal-strong"><Icon size={20} /></span>
                    <div>
                      <h3 className="text-lg font-semibold text-ink-900 mb-2">{title}</h3>
                      <p className="lp-text">{body}</p>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        <section className="lp-wrap">
          <div className="relative overflow-hidden rounded-[32px] bg-brand-600 text-white px-6 py-16 md:px-16 md:py-20">
            <div className="absolute -top-24 -end-24 w-80 h-80 rounded-full bg-brand-500/25" aria-hidden="true" />
            <div className="absolute -bottom-32 start-1/3 w-72 h-72 rounded-full border-[40px] border-white/5" aria-hidden="true" />
            <div className="relative grid lg:grid-cols-5 gap-12">
              <Reveal className="lg:col-span-2">
                <p className="lp-kicker !text-brand-300">{c.trust_kicker}</p>
                <h2 className="lp-h2 !text-white">{c.trust_title}</h2>
              </Reveal>
              <div className="lg:col-span-3 grid sm:grid-cols-2 gap-x-8 gap-y-10">
                {c.trust.map(([title, body], i) => {
                  const Icon = TRUST_ICONS[i];
                  return (
                    <Reveal key={title} delay={i * 80}>
                      <span className="lp-icon-sm bg-white/10 text-brand-300 mb-4"><Icon size={20} /></span>
                      <h3 className="text-lg font-semibold mb-2">{title}</h3>
                      <p className="text-brand-200">{body}</p>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <section id="pricing" className="lp-section scroll-mt-16">
          <div className="lp-wrap">
            <SectionHead kicker={c.price_kicker} title={c.price_title} sub={c.price_sub} />
            <div className="grid md:grid-cols-3 gap-6 items-stretch">
              {c.plans.map(([name, price, seats], i) => {
                const planId = ['solo', 'clinic', 'center'][i];
                const mid = i === 1;
                return (
                  <Reveal key={name} delay={i * 80} className={`lp-card flex flex-col ${mid ? '!border-2 !border-brand-600 shadow-lifted' : '!border-ink-200'}`}>
                    <h3 className="text-2xl font-bold text-ink-900">{name}</h3>
                    <p className="lp-text mt-2">{seats}</p>
                    <div className="mt-6 flex items-baseline gap-2">
                      <span className="text-5xl font-bold text-brand-600 ltr tabular">{price}</span>
                      <span className="lp-text text-sm">{c.per}</span>
                    </div>
                    <Link to={`/subscribe?plan=${planId}`} className={`lp-btn-md mt-8 ${mid ? 'lp-primary' : 'lp-ghost'}`}>{c.choose}</Link>
                  </Reveal>
                );
              })}
            </div>
            <Reveal className="mt-6 flex flex-col sm:flex-row gap-2 sm:gap-6 justify-center text-center text-sm lp-text">
              <span>{c.annual}</span>
              <a href={`mailto:${EMAIL}`} className="font-medium text-brand-600 hover:underline">{c.bigger}</a>
            </Reveal>
            <div className="mt-12 grid md:grid-cols-2 gap-6">
              <Reveal className="lp-card">
                <h3 className="text-lg font-semibold text-ink-900 mb-6">{c.included_title}</h3>
                <ul className="grid gap-4 text-ink-700">
                  {c.included.map((it) => <li key={it} className="flex gap-3"><Check size={20} className="shrink-0 mt-0.5 text-teal-strong" />{it}</li>)}
                </ul>
              </Reveal>
              <Reveal delay={80} className="rounded-3xl bg-brand-50 p-6 md:p-8">
                <h3 className="text-lg font-semibold text-ink-900 mb-2">{c.soon_title}</h3>
                <p className="lp-text text-sm mb-6">{c.soon_note}</p>
                <ul className="grid gap-4 text-ink-700">
                  {c.soon.map((it) => <li key={it} className="flex gap-3"><span className="lp-chip bg-accent-50 text-accent-600">{c.soon_title}</span>{it}</li>)}
                </ul>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-section scroll-mt-16 bg-white">
          <div className="lp-wrap max-w-[800px]">
            <SectionHead kicker={c.faq_kicker} title={c.faq_title} />
            <div className="border-t border-ink-200">{c.faqs.map(([q, a]) => <Faq key={q} q={q} a={a} />)}</div>
          </div>
        </section>

        <section className="lp-section">
          <Reveal className="lp-wrap max-w-[800px] text-center">
            <h2 className="lp-h2">{c.cta_title}</h2>
            <p className="lp-lead mt-6">{c.cta_sub}</p>
            <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
              <Link to="/subscribe" className="lp-btn-lg lp-primary shadow-card">{c.hero_cta}<Arrow size={20} /></Link>
              <a href={`mailto:${EMAIL}`} className="lp-btn-lg lp-ghost"><Mail size={20} />{c.contact}</a>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="bg-brand-600 text-brand-200">
        <div className="lp-wrap py-16 grid gap-12 md:grid-cols-4">
          <div className="md:col-span-2 max-w-[400px]">
            <img src={asset('brand/physiolize-horizontal-ivory.svg')} alt="Physiolize" className="h-8 w-auto mb-6" />
            <p>{c.foot_tag}</p>
            <a href={`mailto:${EMAIL}`} className="mt-6 inline-flex items-center gap-2 text-white hover:text-brand-300"><Mail size={16} /><span className="ltr">{EMAIL}</span></a>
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
          <div className="lp-wrap py-6 flex flex-col sm:flex-row gap-4 justify-between text-sm">
            <span>© {new Date().getFullYear()} Physiolize. {c.rights}</span>
            <button type="button" onClick={toggleLang} className="inline-flex items-center gap-2 hover:text-white"><Languages size={16} />{c.other}</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
