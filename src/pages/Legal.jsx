import { Link } from 'react-router-dom';
import { Languages } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { asset } from '../components/ui.jsx';

// سياسة الخصوصية وشروط الاستخدام. صفحات عامة (من غير دخول)، وجوجل بيطلب
// لينكها عشان الدخول بحساب جوجل يتفتح لكل الناس.
// النص ده نسخة أولى عملية؛ الأفضل محامي يراجعه قبل ما العيادات تكتر.

const UPDATED = '2026-12-20';
const CONTACT = 'physiolizems@gmail.com';

const TEXT = {
  privacy: {
    ar: {
      title: 'سياسة الخصوصية',
      intro: 'Physiolize برنامج لإدارة عيادات العلاج الطبيعي. الصفحة دي بتشرح البيانات اللي بنحفظها، وبنستخدمها في إيه، ومين يقدر يشوفها.',
      sections: [
        ['مين المسؤول عن البيانات', 'العيادة هي صاحبة بيانات مرضاها وهي المسؤولة عنها قدامهم. Physiolize بيحفظ البيانات دي ويشغّلها نيابةً عن العيادة وبتعليماتها بس.'],
        ['البيانات اللي بنحفظها', 'بيانات العيادة (الاسم، التليفون، العنوان، العملة). بيانات الموظفين (الاسم، الإيميل، التليفون، الدور والصلاحيات). بيانات المرضى اللي العيادة بتسجّلها (الاسم، تاريخ الميلاد، التليفون، التشخيص، التقييمات، نوتس الجلسات، المواعيد، الفواتير والمدفوعات). ولو اخترت الدخول بحساب جوجل، بناخد اسمك وإيميلك وصورتك من جوجل بس، ومش بنوصل لأي حاجة تانية في حسابك.'],
        ['بنستخدمها في إيه', 'عشان نشغّل البرنامج للعيادة: المواعيد، الملفات، الفواتير، التقارير. ومش بنبيع البيانات لأي حد، ومش بنستخدمها في إعلانات.'],
        ['مين يقدر يشوفها', 'موظفين العيادة بس، وكل واحد حسب الصلاحيات اللي صاحب العيادة إداها له. بيانات كل عيادة منفصلة تماماً عن باقي العيادات.'],
        ['الحماية', 'الاتصال مشفّر (HTTPS)، والصلاحيات متطبقة على مستوى قاعدة البيانات نفسها، وفيه سجل بكل تعديل، وتسجيل دخول بخطوتين لمين عايز.'],
        ['مدة الحفظ والحذف', 'البيانات بتفضل محفوظة طول ما اشتراك العيادة شغال. صاحب العيادة يقدر يطلب نسخة من بياناته أو حذفها، على الإيميل اللي تحت.'],
        ['بيانات الأطفال والبيانات الصحية', 'البيانات الصحية وبيانات الأطفال حساسة حسب قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020. العيادة مسؤولة إنها تاخد موافقة المريض، أو ولي أمره لو طفل، قبل ما تسجّل بياناته، والبرنامج فيه مكان لتسجيل الموافقات دي.'],
        ['تواصل معانا', `لأي سؤال أو طلب عن بياناتك: ${CONTACT}`],
      ],
    },
    en: {
      title: 'Privacy policy',
      intro: 'Physiolize is software for running physiotherapy clinics. This page explains what data we keep, what we use it for, and who can see it.',
      sections: [
        ['Who is responsible', 'Each clinic owns its patients’ data and is responsible for it towards them. Physiolize stores and processes that data on the clinic’s behalf and only on its instructions.'],
        ['What we keep', 'Clinic details (name, phone, address, currency). Staff details (name, email, phone, role and permissions). Patient records the clinic enters (name, date of birth, phone, diagnosis, assessments, session notes, appointments, invoices and payments). If you sign in with Google, we receive only your name, email and profile picture from Google, and nothing else from your account.'],
        ['What we use it for', 'To run the software for the clinic: scheduling, records, billing and reports. We do not sell data to anyone and do not use it for advertising.'],
        ['Who can see it', 'Only the clinic’s staff, each according to the permissions the clinic owner gave them. Every clinic’s data is fully separate from every other clinic’s.'],
        ['Security', 'Connections are encrypted (HTTPS), permissions are enforced in the database itself, every change is logged, and two-step sign-in is available.'],
        ['Keeping and deleting', 'Data is kept while the clinic’s subscription is active. The clinic owner can ask for a copy of their data or for it to be deleted at the email below.'],
        ['Children and health data', 'Health data and children’s data are sensitive under Egypt’s Personal Data Protection Law No. 151 of 2020. The clinic must get consent from the patient, or the guardian for a child, before recording their data; the software has a place to record that consent.'],
        ['Contact', `For any question or request about your data: ${CONTACT}`],
      ],
    },
  },
  terms: {
    ar: {
      title: 'شروط الاستخدام',
      intro: 'باستخدامك Physiolize إنت موافق على الشروط دي.',
      sections: [
        ['الحساب', 'صاحب العيادة مسؤول عن حسابه وحسابات موظفيه، وعن إنه يحافظ على الباسوردات وما يشاركهاش.'],
        ['الاشتراك', 'البرنامج باشتراك مدفوع حسب الباقة المختارة. لو الاشتراك وقف، البيانات بتفضل محفوظة والعيادة تقدر ترجع تكمل.'],
        ['الاستخدام المسموح', 'البرنامج لإدارة عيادات العلاج الطبيعي بس. ممنوع استخدامه في أي حاجة مخالفة للقانون، أو محاولة الوصول لبيانات عيادة تانية.'],
        ['البيانات الطبية', 'البرنامج أداة تنظيم وتسجيل، ومش بيدّي تشخيص ولا قرار علاجي. القرار الطبي مسؤولية المعالج والعيادة.'],
        ['أدوات التقييم', 'بعض أدوات التقييم (زي GMFM وPDMS وBayley وAIMS) ليها حقوق نشر عند أصحابها. البرنامج بيحفظ الدرجات اللي المعالج بيطلّعها بس، والعيادة مسؤولة إنها تستخدم نسخ أصلية من الأدوات دي.'],
        ['التوفّر', 'بنعمل أقصى جهدنا إن البرنامج يفضل شغال، وفيه شغل من غير إنترنت يتزامن لما النت يرجع. ممكن يحصل توقف قصير للصيانة.'],
        ['التعديلات', 'ممكن نحدّث الشروط دي، وأي تغيير مهم هنبلّغ بيه أصحاب العيادات.'],
        ['تواصل معانا', CONTACT],
      ],
    },
    en: {
      title: 'Terms of service',
      intro: 'By using Physiolize you agree to these terms.',
      sections: [
        ['Accounts', 'The clinic owner is responsible for their account and their staff’s accounts, and for keeping passwords private.'],
        ['Subscription', 'Physiolize is a paid subscription according to the chosen plan. If a subscription lapses, the data stays saved and the clinic can carry on when it renews.'],
        ['Allowed use', 'Physiolize is for running physiotherapy clinics only. Any unlawful use, or any attempt to reach another clinic’s data, is not allowed.'],
        ['Medical records', 'Physiolize is a tool for organising and recording. It does not diagnose or make treatment decisions; those are the therapist’s and the clinic’s responsibility.'],
        ['Assessment tools', 'Some assessment tools (such as GMFM, PDMS, Bayley and AIMS) are copyrighted by their publishers. Physiolize stores only the scores the therapist obtains, and the clinic is responsible for using genuine copies of those tools.'],
        ['Availability', 'We do our best to keep the service running, and it works offline and syncs when the connection returns. Short maintenance breaks can happen.'],
        ['Changes', 'We may update these terms and will tell clinic owners about any important change.'],
        ['Contact', CONTACT],
      ],
    },
  },
};

export default function Legal({ kind }) {
  const { prefs, setPrefs } = useApp();
  const lang = prefs.lang === 'en' ? 'en' : 'ar';
  const c = TEXT[kind][lang];
  return (
    <div className="lp min-h-screen">
      <header className="lp-wrap h-[72px] flex items-center justify-between gap-4">
        <Link to="/welcome" aria-label="Physiolize"><img src={asset('brand/physiolize-horizontal-crimson-navy.svg')} alt="" className="h-8 w-auto dark:brightness-0 dark:invert" /></Link>
        <button type="button" onClick={() => setPrefs({ lang: lang === 'ar' ? 'en' : 'ar' })} className="lp-btn-sm lp-ghost">
          <Languages size={16} />{lang === 'ar' ? 'English' : 'العربية'}
        </button>
      </header>
      <main className="lp-wrap pb-20">
        <article className="lp-card max-w-3xl mx-auto lp-enter">
          <h1 className="lp-h2">{c.title}</h1>
          <p className="lp-text text-sm mt-2" dir="ltr">{lang === 'ar' ? 'آخر تحديث' : 'Last updated'} · {UPDATED}</p>
          <p className="lp-lead mt-6">{c.intro}</p>
          {c.sections.map(([h, body]) => (
            <section key={h} className="mt-7">
              <h2 className="lp-h3">{h}</h2>
              <p className="lp-text mt-2 leading-relaxed">{body}</p>
            </section>
          ))}
          <p className="lp-text text-sm mt-10 flex gap-4 flex-wrap">
            <Link to="/privacy" className="lp-accent hover:underline">{TEXT.privacy[lang].title}</Link>
            <Link to="/terms" className="lp-accent hover:underline">{TEXT.terms[lang].title}</Link>
            <Link to="/welcome" className="lp-accent hover:underline">Physiolize</Link>
          </p>
        </article>
      </main>
    </div>
  );
}
