import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, CalendarDays, ClipboardCheck, Activity, Receipt, WifiOff, Languages, ShieldCheck,
  Stethoscope, Package, Building2, Printer, Smartphone, History, Lock, CloudUpload, Check, ChevronDown, Menu, X,
  FileSignature, AlertTriangle, Wallet, UserRound, Calculator, BadgeCheck, Mail, Globe,
} from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { asset } from '../components/ui.jsx';

const C = {
  ar: {
    nav: [['features', 'المميزات'], ['how', 'كيف يعمل'], ['pricing', 'الأسعار'], ['faq', 'الأسئلة الشائعة']],
    login: 'تسجيل الدخول', start: 'أنشئ حسابًا', other: 'English', skip: 'تخطَّ إلى المحتوى',
    hero_kicker: 'لعيادات العلاج الطبيعي',
    hero_1: 'عيادتك في شاشة واحدة، ولا جلسة ', hero_hl: 'تمرّ دون فاتورة', hero_2: '.',
    hero_sub: 'المواعيد وملفات المرضى والجلسات والفواتير مترابطة، ولوحة اليوم تُظهر الزيارات التي انتهت ولم تصدر لها فاتورة.',
    hero_cta: 'أنشئ حساب عيادتك', hero_cta2: 'لدي حساب',
    hero_note: ['من 399 ج.م شهريًا', 'بالعربية والإنجليزية', 'يعمل بدون إنترنت'],
    mock_day: 'مواعيد الثلاثاء', mock_visits: '4 مواعيد',
    mock_appts: [['09:00', 'ياسمين فؤاد', 'آلام أسفل الظهر', 'done', 'تمت'], ['10:30', 'محمد علي', 'بعد جراحة الركبة', 'in', 'وصل'], ['12:00', 'منى حسن', 'كتف متجمّد', 'ok', 'مؤكد'], ['13:30', 'كريم سامي', 'إصابة رياضية', 'ok', 'مؤكد']],
    mock_note: 'ملاحظة الجلسة 6', mock_pain: 'الألم', mock_signed: 'موقّعة', mock_alert: 'زيارة انتهت ولم تصدر لها فاتورة',
    spec_title: 'نماذج تقييم جاهزة لـ 6 تخصصات',
    specs: ['العظام والعضلات', 'الأعصاب', 'الإصابات الرياضية', 'ما بعد الجراحة', 'الأطفال', 'صحة المرأة'],
    how_kicker: 'كيف يعمل', how_title: 'كيف تمر الزيارة داخل Physiolize',
    how_sub: 'الحجز والتقييم والجلسة والفاتورة مرتبطة ببعضها. ولوحة اليوم تعرض الزيارات التي انتهت ولم تصدر لها فاتورة.',
    steps: [
      ['احجز', 'يرى الاستقبال مواعيد كل الأخصائيين في صفحة واحدة، والتعارض يظهر أمامك قبل تأكيد الحجز.'],
      ['قيّم بأمان', 'لكل تخصص نموذج تقييم. ولا تُوقَّع الملاحظة قبل إكمال فحص علامات الخطر.'],
      ['تابع التحسّن', 'تسجّل كل ملاحظة جلسة درجة الألم من 0 إلى 10. وإذا أُغلقت الصفحة قبل الحفظ تبقى المسودّة على الجهاز.'],
      ['حاسب وأغلق اليوم', 'فواتير بالضريبة، وباقات جلسات، ونصيب التأمين، ومرتجعات، وإغلاق يومي للخزينة.'],
    ],
    m_week: ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء'], m_busy: 'هذا الأخصائي محجوز في هذا الموعد',
    m_screen: 'فحص علامات الخطر', m_flags: ['ألم ليلي مستمر', 'فقدان وزن غير مبرَّر', 'تنميل في المنطقة السرجية', 'لا يوجد'], m_sign: 'وقّع الملاحظة',
    m_progress: 'الألم عبر الجلسات', m_sessions: 'جلسة',
    m_inv: 'فاتورة', m_lines: [['جلسة علاج طبيعي', '400'], ['باقة 10 جلسات', '3,500'], ['خصم الباقة', '−350']], m_vat: 'ضريبة 14%', m_total: 'الإجمالي', m_ins: 'نصيب التأمين', m_cur: 'ج.م',
    screen_kicker: 'شاشة واحدة', screen_t1: 'ليست شاشة واحدة — ', screen_hl: 'طبقات تعمل معًا', screen_t2: '.',
    screen_sub: 'المواعيد فوق، والأرقام بجوارها، والتنبيه تحتها. كلها تقرأ من الزيارة نفسها، فلا شيء يُكتب مرتين.',
    collected: 'محصّل اليوم', theme_label: 'لون الواجهة',
    themes: [['blue', 'أزرق إكلينيكي'], ['green', 'أخضر شفاء'], ['pink', 'وردي هادئ'], ['violet', 'بنفسجي فاتح']],
    price_badge: 'الأكثر اختيارًا',
    role_rows: [
      [['إيراد الشهر', '128,400'], ['زيارات', '312'], ['مستحق', '9,300']],
      [['09:00 ياسمين فؤاد', 'الجلسة 6'], ['10:30 محمد علي', 'بعد جراحة الركبة'], ['12:00 منى حسن', 'كتف متجمّد']],
      [['وصل الآن', 'محمد علي'], ['في الانتظار', '3'], ['تأكيدات الغد', '7']],
      [['فواتير اليوم', '4,200'], ['أقساط مستحقة', '2,100'], ['مطالبات تأمين', '5']],
    ],
    sess: 'الجلسة', ready_sign: 'جاهزة للتوقيع', no: 'لا',
    roles_kicker: 'لكل فرد في الفريق', roles_title: 'كل دور يرى ما يحتاجه فقط',
    roles: [
      ['مدير العيادة', 'تقارير الإيراد والأداء، وصلاحيات لكل دور، وسجل بكل تعديل.'],
      ['الأخصائي', 'مواعيد اليوم، وزر "اكتب الملاحظة" قبل الجلسة بساعة، وتوقيع المشرف للأخصائيين الجدد.'],
      ['الاستقبال', 'الحجز والتأكيد وتسجيل الوصول، دون الوصول إلى الملاحظات الطبية.'],
      ['المحاسب', 'الفواتير والمدفوعات والأقساط ومطالبات التأمين والمصروفات والمرتبات.'],
    ],
    feat_kicker: 'المميزات', feat_title: 'المتاح من أول يوم',
    feats: [
      ['باقات الجلسات', 'بِع باقة واخصم منها جلسة مع كل زيارة. لا تُخصم الزيارة الواحدة مرتين.'],
      ['التأمين والتقسيط', 'يحسب البرنامج نصيب شركة التأمين من نسبة التغطية، ويتابع الأقساط بتواريخ استحقاقها.'],
      ['علامات الخطر', 'يظهر أعلى ملف المريض شريط بالاحتياطات والحساسية وعلامات الخطر.'],
      ['توقيع المشرف', 'تنتظر ملاحظات الأخصائيين الجدد مراجعة المشرف، فيوقّعها أو يعيدها بتعليق.'],
      ['طباعة جاهزة', 'تُطبع التقارير والتقييمات والفواتير وخطابات الخروج باسم العيادة وعنوانها ورقمها الضريبي.'],
      ['أكثر من فرع', 'لكل فرع بياناته وفريقه وصلاحياته، وتتنقّل بينها من الحساب نفسه.'],
      ['عربي وإنجليزي', 'بدّل لغة الواجهة في أي وقت، واطبع بأي من اللغتين.'],
      ['تطبيق على الموبايل', 'ثبّته من المتصفح على الموبايل أو التابلت أو الكمبيوتر، دون متجر تطبيقات.'],
      ['يعمل بدون إنترنت', 'واصل الحجز وكتابة الملاحظات عند انقطاع الإنترنت. تُرفع التغييرات تلقائيًا عند عودته.'],
    ],
    trust_kicker: 'الأمان', trust_title: 'كيف نحمي بيانات المرضى',
    trust: [
      ['صلاحيات في قاعدة البيانات', 'يقرأ كل مستخدم ويعدّل ما يسمح به دوره فقط. قاعدة البيانات هي التي تفرض ذلك، لا الشاشة وحدها.'],
      ['الملاحظة الموقّعة لا تتغيّر', 'تُقفل الملاحظة بعد التوقيع. ولا تُحذف المدفوعات، ويُصحَّح الخطأ بمرتجع.'],
      ['نسخ احتياطي مشفّر يوميًا', 'نسخة داخلية تُحفظ 7 أيام، ونسخة مشفّرة خارج قاعدة البيانات تُحفظ 30 يومًا.'],
      ['سجل لكل تعديل', 'يسجّل النظام من غيّر ماذا ومتى.'],
      ['بيانات كل عيادة منفصلة', 'كل صف في قاعدة البيانات مربوط بعيادته، ولا ترى عيادة بيانات غيرها.'],
      ['خوادم داخل الاتحاد الأوروبي', 'على خوادم Supabase في فرانكفورت، مشفّرة أثناء النقل والتخزين.'],
    ],
    price_kicker: 'الأسعار', price_title: 'سعر واحد للعيادة حسب عدد الأخصائيين',
    price_sub: 'كل المميزات في كل الباقات، وحسابات الاستقبال والمحاسبة مجانية. الأسعار بالجنيه المصري شهريًا.',
    per: 'ج.م شهريًا', choose: 'اختر هذه الباقة',
    plans: [['فردي', '399', 'أخصائي واحد'], ['عيادة', '899', 'حتى 5 أخصائيين'], ['مركز', '1,799', 'حتى 15 أخصائيًا']],
    annual: 'ادفع سنويًا واحصل على 12 شهرًا بسعر 10.', bigger: 'أكثر من 15 أخصائيًا؟ راسلنا.',
    included_title: 'في كل الباقات', included: ['المواعيد والجدول', 'ملفات المرضى والتقييمات والجلسات', 'الفواتير والباقات والتأمين', 'التقارير والمخزن والمصروفات', 'الموظفون والمرتبات والصلاحيات', 'العمل بدون إنترنت', 'أكثر من فرع'],
    faq_kicker: 'الأسئلة الشائعة', faq_title: 'أسئلة قبل أن تبدأ',
    faqs: [
      ['كيف أدفع، وكيف أستخدم كود الخصم؟', 'الدفع حاليًا بالتواصل معنا عبر البريد الإلكتروني. وإذا كان معك كود خصم، أضفه عند إنشاء العيادة أو من الإعدادات، الاشتراك.'],
      ['هل يمكن استخدامه على الموبايل؟', 'نعم. افتح الموقع من الموبايل أو التابلت واختر "إضافة إلى الشاشة الرئيسية"، فيعمل كتطبيق.'],
      ['ماذا يرى كل موظف بالضبط؟', 'لكل دور صلاحيات محددة. الاستقبال مثلًا يرى المواعيد وبيانات التواصل، ولا يرى الملاحظات الطبية ولا المرتبات.'],
      ['لدي أكثر من فرع، فهل يناسبني؟', 'نعم. لكل فرع بياناته وفريقه وإعداداته، وتتنقّل بينها من الحساب نفسه.'],
      ['هل تُراجَع ملاحظات الأخصائيين الجدد؟', 'نعم. تحدد من يحتاج إلى توقيع مشرف. تنتظر ملاحظته المراجعة، ثم يوقّعها المشرف أو يعيدها بتعليق.'],
      ['أين تُحفظ البيانات؟', 'على خوادم Supabase في فرانكفورت بالاتحاد الأوروبي، مشفّرة أثناء النقل والتخزين، مع نسخة احتياطية مشفّرة كل يوم.'],
      ['هل يعمل فعلًا بدون إنترنت؟', 'نعم. تُحفظ البيانات على الجهاز، فتستطيع الحجز وكتابة الملاحظات وإصدار الفواتير دون إنترنت. عند عودة الاتصال تُرفع التغييرات تلقائيًا. وإذا بقي تغيير لم يُرفع، يظهر تنبيه قبل تسجيل الخروج.'],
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
    hero_1: 'Your clinic on one screen, and no visit ', hero_hl: 'leaves without an invoice', hero_2: '.',
    hero_sub: 'Appointments, patient records, sessions and invoices all joined up. The day board shows every visit that ended with no invoice raised.',
    hero_cta: 'Create your clinic account', hero_cta2: 'I have an account',
    hero_note: ['From EGP 399 a month', 'Arabic and English', 'Works offline'],
    mock_day: "Tuesday's visits", mock_visits: '4 visits',
    mock_appts: [['09:00', 'Yasmin Fouad', 'Low back pain', 'done', 'Done'], ['10:30', 'Mohamed Ali', 'Post knee surgery', 'in', 'Arrived'], ['12:00', 'Mona Hassan', 'Frozen shoulder', 'ok', 'Confirmed'], ['13:30', 'Karim Samy', 'Sports injury', 'ok', 'Confirmed']],
    mock_note: 'Session note 6', mock_pain: 'Pain', mock_signed: 'Signed', mock_alert: 'A visit ended with no invoice',
    spec_title: 'Ready assessment templates for 6 specialties',
    specs: ['Musculoskeletal', 'Neurology', 'Sports injuries', 'Post-surgical', 'Paediatrics', "Women's health"],
    how_kicker: 'How it works', how_title: 'How a visit moves through Physiolize',
    how_sub: 'Booking, assessment, session note and invoice are linked. The dashboard lists finished visits that have no invoice yet.',
    steps: [
      ['Book', "Reception sees every therapist's day on one page, and a clash is shown before you confirm the booking."],
      ['Assess safely', 'Each specialty has its own assessment template. A note cannot be signed until the red-flag screening is complete.'],
      ['Track progress', 'Each session note records pain from 0 to 10. If the page closes before saving, the draft stays on the device.'],
      ['Bill and close the day', 'Invoices with VAT, session packages, insurer shares, refunds and a daily cash close.'],
    ],
    m_week: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'], m_busy: 'This therapist is already booked at this time',
    m_screen: 'Red-flag screening', m_flags: ['Constant night pain', 'Unexplained weight loss', 'Saddle numbness', 'None'], m_sign: 'Sign note',
    m_progress: 'Pain across sessions', m_sessions: 'Session',
    m_inv: 'Invoice', m_lines: [['Physiotherapy session', '400'], ['10-session package', '3,500'], ['Package discount', '−350']], m_vat: 'VAT 14%', m_total: 'Total', m_ins: 'Insurer share', m_cur: 'EGP',
    screen_kicker: 'One screen', screen_t1: 'Not one screen — ', screen_hl: 'layers working together', screen_t2: '.',
    screen_sub: 'Appointments on top, the numbers beside them, the alert underneath. All read from the same visit, so nothing is typed twice.',
    collected: 'Collected today', theme_label: 'Interface colour',
    themes: [['blue', 'Clinical blue'], ['green', 'Healing green'], ['pink', 'Calm pink'], ['violet', 'Soft violet']],
    price_badge: 'Most chosen',
    role_rows: [
      [['Revenue this month', '128,400'], ['Visits', '312'], ['Outstanding', '9,300']],
      [['09:00 Yasmin Fouad', 'Session 6'], ['10:30 Mohamed Ali', 'Post knee surgery'], ['12:00 Mona Hassan', 'Frozen shoulder']],
      [['Just arrived', 'Mohamed Ali'], ['Waiting', '3'], ["Tomorrow's confirmations", '7']],
      [["Today's invoices", '4,200'], ['Instalments due', '2,100'], ['Insurance claims', '5']],
    ],
    sess: 'Session', ready_sign: 'Ready to sign', no: 'No',
    roles_kicker: 'For everyone on the team', roles_title: 'Each role sees only what it needs',
    roles: [
      ['Clinic manager', 'Revenue and performance reports, permissions per role, and a log of every change.'],
      ['Therapist', "Today's visits, a \"Write note\" button an hour before each session, and supervisor co-sign for new therapists."],
      ['Reception', 'Booking, confirming and checking in, with no access to clinical notes.'],
      ['Accountant', 'Invoices, payments, instalments, insurance claims, expenses and payroll.'],
    ],
    feat_kicker: 'Features', feat_title: 'Available from day one',
    feats: [
      ['Session packages', 'Sell a package and use one session per visit. A visit is never charged to a package twice.'],
      ['Insurance and instalments', "The app works out the insurer's share from the coverage rate and tracks instalments by due date."],
      ['Red flags', 'A bar at the top of the patient record shows precautions, allergies and red flags.'],
      ['Supervisor co-sign', 'Notes by new therapists wait for the supervisor, who signs them or returns them with a comment.'],
      ['Ready to print', "Reports, assessments, invoices and discharge letters print with the clinic's name, address and tax number."],
      ['Multiple branches', 'Each branch has its own data, team and permissions. Switch between them from one account.'],
      ['Arabic and English', 'Switch the interface language at any time, and print in either language.'],
      ['Installs as an app', 'Install it from the browser on a phone, tablet or computer, with no app store.'],
      ['Works offline', 'Keep booking and writing notes when the connection drops. Changes upload automatically when it returns.'],
    ],
    trust_kicker: 'Security', trust_title: 'How patient data is protected',
    trust: [
      ['Permissions in the database', 'Each user reads and edits only what their role allows. The database enforces this, not just the screen.'],
      ['Signed notes stay signed', 'A note is locked once signed. Payments are never deleted, and a mistake is corrected with a refund.'],
      ['Encrypted daily backups', 'An internal copy kept for 7 days, and an encrypted copy outside the database kept for 30 days.'],
      ['A log of every change', 'The system records who changed what, and when.'],
      ['Each clinic kept apart', "Every row in the database belongs to its clinic, and no clinic sees another's data."],
      ['Servers inside the EU', 'On Supabase servers in Frankfurt, encrypted in transit and at rest.'],
    ],
    price_kicker: 'Pricing', price_title: 'One price per clinic, by number of therapists',
    price_sub: 'Every plan has every feature, and reception and accounting seats are free. Prices in Egyptian pounds per month.',
    per: 'EGP / month', choose: 'Choose this plan',
    plans: [['Solo', '399', '1 therapist'], ['Clinic', '899', 'Up to 5 therapists'], ['Center', '1,799', 'Up to 15 therapists']],
    annual: 'Pay yearly and get 12 months for the price of 10.', bigger: 'More than 15 therapists? Email us.',
    included_title: 'In every plan', included: ['Appointments and schedule', 'Patient records, assessments and sessions', 'Invoices, packages and insurance', 'Reports, inventory and expenses', 'Staff, payroll and permissions', 'Offline use', 'Multiple branches'],
    faq_kicker: 'FAQ', faq_title: 'Questions before you start',
    faqs: [
      ['How do I pay, and how do I use a promo code?', 'For now, payment is arranged by email. If you have a promo code, add it when you create the clinic or later in Settings, Subscription.'],
      ['Can I use it on my phone?', 'Yes. Open the site on a phone or tablet and choose "Add to Home Screen". It then runs as an app.'],
      ['What exactly can each staff member see?', 'Each role has set permissions. Reception, for example, sees appointments and contact details but not clinical notes or payroll.'],
      ['I have more than one branch. Will it work?', 'Yes. Each branch has its own data, team and settings, and you switch between them from the same account.'],
      ["Are new therapists' notes reviewed?", 'Yes. You choose who needs a supervisor co-sign. Their notes wait for review, and the supervisor signs them or returns them with a comment.'],
      ['Where is the data stored?', 'On Supabase servers in Frankfurt, in the EU. Data is encrypted in transit and at rest, with an encrypted backup every day.'],
      ['Does it really work offline?', 'Yes. Data is kept on the device, so you can book, write notes and issue invoices offline. When the connection returns, changes upload automatically. If a change has not uploaded yet, you see a warning before signing out.'],
    ],
    cta_title: 'Set up your clinic on Physiolize', cta_sub: 'Add your clinic and your team, then book the first visit. Have a promo code? Add it when you create the clinic.',
    foot_tag: 'Clinical records and practice management for physiotherapy clinics.',
    foot_cols: [['Product', [['features', 'Features'], ['how', 'How it works'], ['pricing', 'Pricing'], ['faq', 'FAQ']]], ['Account', [['/login', 'Log in'], ['/subscribe', 'Subscribe'], ['/forgot-password', 'Forgot password']]]],
    contact: 'Contact us', rights: 'All rights reserved.', menu: 'Menu',
  },
};

const FEAT_ICONS = [Package, Wallet, AlertTriangle, FileSignature, Printer, Building2, Languages, Smartphone, WifiOff];
const TRUST_ICONS = [Lock, ShieldCheck, CloudUpload, History, Building2, Globe];
const ROLE_ICONS = [BadgeCheck, Stethoscope, UserRound, Calculator];
const STEP_ICONS = [CalendarDays, ClipboardCheck, Activity, Receipt];
const EMAIL = 'physiolizems@gmail.com';

const LONE_PUNCT = /^[.،؛:!؟…·]+$/;

/** Splits a heading into whole words so each can fall on its own beat. Never into
 *  letters: Arabic letters join, and splitting them would break the word apart.
 *  Segments are [text, className]; a stray full stop joins the word before it. */
function words(segments) {
  const out = [];
  let i = 0;
  segments.forEach(([text, cls], seg) => {
    String(text).split(/\s+/).filter(Boolean).forEach((w, k) => {
      const last = out[out.length - 1];
      if (LONE_PUNCT.test(w) && last) { out[out.length - 1] = { ...last, w: last.w + w }; return; }
      out.push({ key: `${seg}-${k}`, w, cls, i: i++ });
    });
  });
  return out.map(({ key, w, cls, i: n }) => (
    <i key={key} className={`w ${cls || ''}`} style={{ '--w': n }}>{w}{' '}</i>
  ));
}

/** Brings a block down out of nothing once it scrolls into view. Off when the person asks for less motion. */
function Reveal({ children, className = '', delay = 0, as: Tag = 'div' }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setShown(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} style={{ transitionDelay: `${delay}ms` }} className={`lp-reveal ${shown ? 'lp-in' : ''} ${className}`}>{children}</Tag>;
}

function SectionHead({ kicker, title, sub, center = true, light }) {
  return (
    <Reveal className={center ? 'lp-head' : 'max-w-[640px] mb-10 md:mb-14'}>
      <p className={`lp-kicker ${light ? '!text-brand-300' : ''}`}>{kicker}</p>
      <h2 className={`lp-h2 ${light ? '!text-white' : ''}`}>
        {typeof title === 'string' ? words([[title]]) : title}
      </h2>
      {sub && <p className={`lp-lead mt-5 ${light ? '!text-brand-200' : ''}`}>{sub}</p>}
    </Reveal>
  );
}

/** The sunken strip inside a card: a few label/value lines from a real screen. */
function Mini({ rows, lastBold = false }) {
  return (
    <div className="mt-4 rounded-2xl px-4 py-2" style={{ boxShadow: 'var(--press)' }}>
      {rows.map(([k, v], i) => (
        <div key={k} className={`flex items-center justify-between gap-3 py-2 text-[13px] ${i < rows.length - 1 ? 'border-b border-ink-200' : ''} ${lastBold && i === rows.length - 1 ? 'font-semibold' : ''}`}>
          <span className="text-ink-900">{k}</span>
          <span className="text-ink-500 ltr tabular">{v}</span>
        </div>
      ))}
    </div>
  );
}

const STATUS = { done: 'bg-ok-50 text-ok-700', in: 'bg-brand-100 text-brand-700', ok: 'bg-ink-100 text-ink-700' };

/** The product, as three cards that sit at different depths. */
function HeroMock({ c }) {
  const pain = [8, 7, 7, 6, 5, 4];
  return (
    <div className="relative mx-auto w-full max-w-[480px] lg:max-w-[520px] pt-10 pb-20 min-h-[420px]" aria-hidden="true">
      <Reveal className="relative lp-card p-5 md:p-5 me-0 sm:me-10" delay={60}>
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="font-semibold text-[15px] text-ink-900">{c.mock_day}</p>
            <p className="text-xs text-ink-500">{c.mock_visits}</p>
          </div>
          <span className="lp-icon-sm bg-brand-50 text-brand-600"><CalendarDays size={18} /></span>
        </div>
        <ul>
          {c.mock_appts.map(([time, name, why, tone, label]) => (
            <li key={time} className="flex items-center gap-3 py-2 border-b border-ink-200 last:border-0">
              <span className="text-xs text-ink-500 ltr tabular w-11 shrink-0">{time}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-medium text-ink-900 truncate">{name}</span>
                <span className="block text-[11px] text-ink-500 truncate">{why}</span>
              </span>
              <span className={`lp-chip ${STATUS[tone]}`}>{label}</span>
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal className="absolute bottom-6 end-0 w-52 lp-card rounded-2xl p-4 md:p-4" delay={200}>
        <p className="text-[11px] text-ink-500 mb-1">{c.m_progress}</p>
        <div className="flex items-end gap-1 h-12">
          {pain.map((v, i) => (
            <span key={i} className={`flex-1 rounded-t ${i === pain.length - 1 ? 'bg-brand-600' : 'bg-brand-300'}`} style={{ height: `${v * 11}%` }} />
          ))}
        </div>
        <p className="mt-2 text-[12px] font-semibold text-brand-700 ltr tabular">8/10 → 4/10</p>
      </Reveal>

      <Reveal className="absolute top-0 start-0 inline-flex items-center gap-2 bg-brand-600 text-white text-xs rounded-full ps-3 pe-4 py-2 max-w-[260px]" delay={330}>
        <AlertTriangle size={14} className="shrink-0" />{c.mock_alert}
      </Reveal>
    </div>
  );
}

/** The same product again, this time pulled apart so the layers show. */
function LayerMock({ c }) {
  return (
    <div className="relative mx-auto w-full max-w-[460px] min-h-[340px]" aria-hidden="true">
      <Reveal className="absolute inset-x-0 top-6 bottom-0 rounded-[32px]" delay={0}>
        <div className="w-full h-full rounded-[32px]" style={{ background: 'rgb(var(--surface))', boxShadow: 'var(--lift)' }} />
      </Reveal>
      <Reveal className="relative lp-card p-5 md:p-5 me-0 sm:me-12" delay={110}>
        <p className="font-semibold text-[15px] text-ink-900 mb-3">{c.mock_day}</p>
        <ul>
          {c.mock_appts.slice(0, 3).map(([time, name, , tone, label]) => (
            <li key={time} className="flex items-center gap-3 py-2 border-b border-ink-200 last:border-0">
              <span className="text-xs text-ink-500 ltr tabular w-11">{time}</span>
              <span className="flex-1 text-[13px] text-ink-900 truncate">{name}</span>
              <span className={`lp-chip ${STATUS[tone]}`}>{label}</span>
            </li>
          ))}
        </ul>
      </Reveal>
      <Reveal className="absolute -bottom-4 end-0 w-44 lp-card rounded-2xl p-4 md:p-4" delay={240}>
        <p className="text-[11px] text-ink-500">{c.collected}</p>
        <p className="text-2xl font-bold text-brand-600 ltr tabular">4,200</p>
      </Reveal>
    </div>
  );
}

export default function Landing() {
  const { prefs, setPrefs } = useApp();
  const ar = prefs.lang !== 'en';
  const c = C[ar ? 'ar' : 'en'];
  const Arrow = ar ? ArrowLeft : ArrowRight;
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const theme = prefs.theme === 'light' || !prefs.theme ? 'blue' : prefs.theme;

  useEffect(() => {
    // The public page is always light; the app restores the person's own mode on the way out.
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
  const swatch = { blue: '#1565a3', green: '#1a6e4a', pink: '#a8386e', violet: '#5a4bab' };

  const Themes = ({ size = 18 }) => (
    <div className="flex items-center gap-1.5 p-1 rounded-full" style={{ boxShadow: 'var(--press)' }} role="group" aria-label={c.theme_label}>
      {c.themes.map(([id, label]) => (
        <button key={id} type="button" onClick={() => setPrefs({ theme: id })} aria-pressed={theme === id} aria-label={label}
          className="rounded-full block" style={{ width: size, height: size, background: swatch[id], outline: theme === id ? '2px solid var(--primary-text)' : 'none', outlineOffset: 2 }} />
      ))}
    </div>
  );

  return (
    <div className="lp min-h-screen overflow-x-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 bg-surface px-4 py-2 rounded-xl">{c.skip}</a>

      <header className={`sticky top-0 z-40 transition-all ${scrolled ? 'lp-bar' : ''}`}>
        <div className="lp-wrap h-[72px] flex items-center gap-8">
          <Link to="/" className="shrink-0" aria-label="Physiolize"><img src={asset('brand/physiolize-horizontal-crimson-navy.svg')} alt="Physiolize" className="h-7 w-auto" /></Link>
          <nav className="hidden lg:flex items-center gap-7 text-ink-700" aria-label={c.menu}>
            {c.nav.map(([id, label]) => <button key={id} type="button" onClick={() => go(id)} className="hover:text-brand-600">{label}</button>)}
          </nav>
          <div className="ms-auto hidden lg:flex items-center gap-5">
            <Themes />
            <button type="button" onClick={toggleLang} className="inline-flex items-center gap-2 text-ink-700 hover:text-brand-600"><Languages size={16} />{c.other}</button>
            <Link to="/login" className="font-medium text-ink-900 hover:text-brand-600">{c.login}</Link>
            <Link to="/subscribe" className="lp-btn-sm lp-primary">{c.start}</Link>
          </div>
          <button type="button" className="ms-auto lg:hidden w-11 h-11 grid place-items-center rounded-full hover:bg-ink-100" onClick={() => setMenu(!menu)} aria-label={c.menu} aria-expanded={menu}>
            {menu ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
        {menu && (
          <div className="lg:hidden bg-surface border-t border-ink-200 px-5 py-4">
            {c.nav.map(([id, label]) => <button key={id} type="button" onClick={() => go(id)} className="block w-full text-start py-3 text-lg text-ink-900">{label}</button>)}
            <div className="flex items-center justify-between py-3">
              <button type="button" onClick={toggleLang} className="flex items-center gap-2 text-lg text-ink-700"><Languages size={20} />{c.other}</button>
              <Themes size={22} />
            </div>
            <div className="grid grid-cols-2 gap-4 pt-2">
              <Link to="/login" className="lp-btn-md lp-ghost">{c.login}</Link>
              <Link to="/subscribe" className="lp-btn-md lp-primary">{c.start}</Link>
            </div>
          </div>
        )}
      </header>

      <main id="main">
        {/* Hero. The promise first, the product beside it. */}
        <section className="lp-wrap pt-8 md:pt-16 pb-10 md:pb-20 grid lg:grid-cols-2 gap-8 lg:gap-14 items-center">
          <div className="max-w-[620px]">
            <span className="lp-enter inline-flex items-center gap-2 rounded-full bg-brand-50 lp-accent text-sm font-medium px-4 py-2 mb-5">
              <Stethoscope size={16} />{c.hero_kicker}
            </span>
            <h1 className="lp-h1 lp-enter">{words([[c.hero_1], [c.hero_hl, 'lp-accent'], [c.hero_2]])}</h1>
            <p className="lp-lead mt-5 lp-enter" style={{ animationDelay: '260ms' }}>{c.hero_sub}</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 lp-enter" style={{ animationDelay: '340ms' }}>
              <Link to="/subscribe" className="lp-btn-lg lp-primary !px-6 sm:!px-8">{c.hero_cta}<Arrow size={20} /></Link>
              <Link to="/login" className="font-medium lp-accent hover:underline">{c.hero_cta2}</Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600 lp-enter" style={{ animationDelay: '420ms' }}>
              {c.hero_note.map((n) => <li key={n} className="inline-flex items-center gap-2"><Check size={16} className="lp-accent" />{n}</li>)}
            </ul>
          </div>
          <HeroMock c={c} />
        </section>

        {/* Specialties: one raised strip. */}
        <section className="lp-wrap pb-14">
          <Reveal className="lp-card p-6 md:p-7">
            <h2 className="lp-h3 mb-4">{c.spec_title}</h2>
            <ul className="flex flex-wrap gap-2.5">
              {c.specs.map((sp) => (
                <li key={sp} className="text-sm text-ink-600 px-4 py-2 rounded-full" style={{ boxShadow: 'var(--press)' }}>{sp}</li>
              ))}
            </ul>
          </Reveal>
        </section>

        {/* Everything that is there on day one. */}
        <section id="features" className="lp-section lp-wrap !pt-10">
          <SectionHead kicker={c.feat_kicker} title={c.feat_title} />
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {c.feats.map(([title, body], i) => {
              const Icon = FEAT_ICONS[i];
              return (
                <Reveal key={title} className="lp-card !p-6" delay={i * 55}>
                  <span className="lp-icon bg-brand-600 text-white mb-5"><Icon size={22} /></span>
                  <h3 className="lp-h3 mb-2">{title}</h3>
                  <p className="lp-text text-[15px]">{body}</p>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* How a visit moves: four cards, each showing the screen it happens on. */}
        <section id="how" className="lp-section" style={{ background: 'rgb(var(--brand-50))' }}>
          <div className="lp-wrap">
            <SectionHead kicker={c.how_kicker} title={c.how_title} sub={c.how_sub} />
            <div className="grid md:grid-cols-2 gap-5">
              {c.steps.map(([title, body], i) => {
                const Icon = STEP_ICONS[i];
                const rows = [
                  c.mock_appts.slice(0, 3).map(([t, n, , , label]) => [`${t} · ${n}`, label]),
                  [[c.m_flags[0], c.no], [c.m_flags[1], c.no], [c.m_screen, c.ready_sign]],
                  [[`${c.sess} 1`, '8 / 10'], [`${c.sess} 6`, '4 / 10'], [`${c.sess} 10`, '2 / 10']],
                  [...c.m_lines.slice(0, 2).map(([k, v]) => [k, v]), [c.m_total, `3,591 ${c.m_cur}`]],
                ][i];
                return (
                  <Reveal key={title} className="lp-card !p-6" delay={i * 70}>
                    <div className="flex items-start gap-4">
                      <span className="lp-icon-sm bg-brand-600 text-white shrink-0"><Icon size={18} /></span>
                      <div>
                        <h3 className="lp-h3 mb-1">{title}</h3>
                        <p className="lp-text text-[15px]">{body}</p>
                      </div>
                    </div>
                    <Mini rows={rows} lastBold />
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* One screen, pulled apart. */}
        <section className="lp-section lp-wrap grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          <div>
            <SectionHead center={false} kicker={c.screen_kicker}
              title={words([[c.screen_t1], [c.screen_hl, 'lp-accent'], [c.screen_t2]])} sub={c.screen_sub} />
            <Reveal delay={120}><Link to="/subscribe" className="lp-btn-md lp-primary">{c.hero_cta}<Arrow size={18} /></Link></Reveal>
          </div>
          <LayerMock c={c} />
        </section>

        {/* What each role sees. */}
        <section id="roles" className="lp-section" style={{ background: 'rgb(var(--brand-50))' }}>
          <div className="lp-wrap">
            <SectionHead kicker={c.roles_kicker} title={c.roles_title} />
            <div className="grid md:grid-cols-2 gap-5">
              {c.roles.map(([title, body], i) => {
                const Icon = ROLE_ICONS[i];
                return (
                  <Reveal key={title} className="lp-card !p-6" delay={i * 70}>
                    <div className="flex items-start justify-between mb-4">
                      <span className="lp-icon-sm bg-brand-600 text-white"><Icon size={18} /></span>
                      <span aria-hidden="true" className="text-3xl font-bold text-ink-200 ltr tabular leading-none">{`0${i + 1}`}</span>
                    </div>
                    <h3 className="lp-h3 mb-1">{title}</h3>
                    <p className="lp-text text-[15px] max-w-[44ch]">{body}</p>
                    <Mini rows={c.role_rows[i]} />
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Security: the one deep panel on the page. */}
        <section id="security" className="lp-section lp-wrap">
          <div className="relative overflow-hidden rounded-[32px] bg-brand-800 text-white px-6 py-14 md:px-14 md:py-16">
            <div className="absolute -top-24 -end-24 w-80 h-80 rounded-full bg-brand-700 opacity-60" />
            <div className="relative">
              <SectionHead light kicker={c.trust_kicker} title={c.trust_title} />
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {c.trust.map(([title, body], i) => {
                  const Icon = TRUST_ICONS[i];
                  return (
                    <Reveal key={title} className="rounded-2xl bg-brand-700 p-5" delay={i * 60}>
                      <span className="lp-icon-sm bg-brand-800 text-white mb-3"><Icon size={18} /></span>
                      <h3 className="font-semibold mb-1.5">{title}</h3>
                      <p className="text-[14px] leading-relaxed text-brand-200">{body}</p>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Pricing. */}
        <section id="pricing" className="lp-section" style={{ background: 'rgb(var(--brand-50))' }}>
          <div className="lp-wrap">
            <SectionHead kicker={c.price_kicker} title={c.price_title} sub={c.price_sub} />
            <div className="grid md:grid-cols-3 gap-5">
              {c.plans.map(([name, price, who], i) => (
                <Reveal key={name} className={`lp-card !p-7 flex flex-col gap-2 relative ${i === 1 ? 'outline outline-2 -outline-offset-2 outline-brand-600' : ''}`} delay={i * 80}>
                  {i === 1 && <span className="absolute -top-3 end-6 bg-brand-600 text-white text-[11px] font-semibold px-3 py-1 rounded-full">{c.price_badge}</span>}
                  <span className="font-semibold text-ink-900">{name}</span>
                  <span className="text-[32px] font-bold text-brand-600 leading-tight ltr tabular">{price} <span className="text-[13px] font-medium text-ink-500">{c.per}</span></span>
                  <span className="text-sm text-ink-500">{who}</span>
                  <Link to="/subscribe" className={`lp-btn-md mt-3 ${i === 1 ? 'lp-primary' : 'lp-ghost'}`}>{c.choose}</Link>
                </Reveal>
              ))}
            </div>
            <Reveal className="text-center text-sm text-ink-500 mt-6" delay={120}>{c.annual} &nbsp;·&nbsp; {c.bigger}</Reveal>
            <Reveal className="lp-card !p-7 mt-7" delay={180}>
              <h3 className="lp-h3 mb-4">{c.included_title}</h3>
              <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {c.included.map((it) => (
                  <li key={it} className="flex items-start gap-2 text-[15px] text-ink-600"><Check size={18} className="lp-accent shrink-0 mt-0.5" />{it}</li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* Questions people ask before they start. */}
        <section id="faq" className="lp-section lp-wrap">
          <SectionHead kicker={c.faq_kicker} title={c.faq_title} />
          <div className="max-w-[820px] mx-auto grid gap-3">
            {c.faqs.map(([q, a], i) => (
              <Reveal key={q} delay={i * 45}>
                <details className="lp-card !p-0 overflow-hidden group">
                  <summary className="flex items-center gap-4 cursor-pointer px-6 py-5 font-semibold text-ink-900 list-none [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{q}</span>
                    <ChevronDown size={20} className="lp-accent shrink-0 transition-transform duration-300 group-open:rotate-180" />
                  </summary>
                  <p className="px-6 pb-5 lp-text text-[15px]">{a}</p>
                </details>
              </Reveal>
            ))}
          </div>
        </section>

        {/* The last ask. */}
        <section className="lp-wrap pb-20">
          <Reveal className="lp-card !p-10 md:!p-14 text-center">
            <h2 className="lp-h2">{words([[c.cta_title]])}</h2>
            <p className="lp-lead mt-4 mx-auto max-w-[46ch]">{c.cta_sub}</p>
            <div className="mt-7 flex flex-wrap justify-center gap-4">
              <Link to="/subscribe" className="lp-btn-lg lp-primary">{c.hero_cta}<Arrow size={20} /></Link>
              <Link to="/login" className="lp-btn-lg lp-ghost">{c.hero_cta2}</Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="bg-brand-800 text-brand-200">
        <div className="lp-wrap py-14">
          <div className="grid gap-10 md:grid-cols-[2fr_1fr_1fr]">
            <div>
              <img src={asset('brand/physiolize-horizontal-ivory.svg')} alt="Physiolize" className="h-7 w-auto mb-3" />
              <p className="text-sm max-w-[34ch]">{c.foot_tag}</p>
            </div>
            {c.foot_cols.map(([heading, links]) => (
              <div key={heading}>
                <h3 className="text-white font-semibold text-sm mb-3">{heading}</h3>
                <ul className="grid gap-2 text-sm">
                  {links.map(([href, label]) => (
                    <li key={label}>
                      {href.startsWith('/')
                        ? <Link to={href} className="hover:text-white">{label}</Link>
                        : <button type="button" onClick={() => go(href)} className="hover:text-white">{label}</button>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-10 pt-6 border-t border-brand-700 flex flex-wrap justify-between gap-3 text-sm">
            <span>© {new Date().getFullYear()} Physiolize — {c.rights}</span>
            <span className="inline-flex gap-4">
              <Link to="/privacy" className="hover:text-white">{prefs.lang === 'en' ? 'Privacy policy' : 'سياسة الخصوصية'}</Link>
              <Link to="/terms" className="hover:text-white">{prefs.lang === 'en' ? 'Terms of service' : 'شروط الاستخدام'}</Link>
            </span>
            <a href={`mailto:${EMAIL}`} className="inline-flex items-center gap-2 hover:text-white"><Mail size={15} />{c.contact}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
