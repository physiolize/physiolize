// صفحتين من غير حساب: طلب حجز، وبيانات قبل الزيارة. السيرفر هو اللي بيقرر يفتحهم ولا لأ.
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { t, L } from '../lib/i18n.js';
import { addDays, fmtDate, fmtTime, toLatinDigits } from '../lib/format.js';
import { useApp } from '../lib/app.jsx';
import { Checkbox, Input, TextArea, clinicLogoUrl, firstClick } from '../components/ui.jsx';
import { chipBtn } from './parts.jsx';
import { INTAKE } from './patient.jsx';
import { T, nm } from './catalog.js';

function Page({ clinic, children }) {
  const { prefs, setPrefs } = useApp(); const logo = clinicLogoUrl(clinic?.logo_path);
  return <div className="min-h-screen bg-surface-soft dark:bg-night-bg px-4 py-6 sm:py-10"><main className="max-w-xl mx-auto"><header className="flex items-center justify-between gap-3 mb-5"><div className="flex items-center gap-3 min-w-0">{logo && <img src={logo} alt="" className="object-contain" style={{ maxHeight: 48, maxWidth: 120 }} />}<h1 className="text-title-2 title truncate">{clinic ? L(clinic) : ''}</h1></div><button type="button" className="btn-ghost btn-sm" onClick={() => setPrefs({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })}>{t('lang_short')}</button></header>{children}</main></div>;
}
const dayName = (d) => t(`weekday_${new Date(`${d}T12:00:00`).getDay()}`);
const Done = ({ title, text }) => <div className="panel panel-pad text-center py-10" role="status"><CheckCircle2 size={44} className="mx-auto text-ok-600 mb-3" /><h2 className="text-title-2 title">{title}</h2><p className="text-body muted mt-2">{text}</p></div>;
const Shut = () => <div className="panel panel-pad text-center py-10"><p className="text-body">{T('This page is not open.', 'الصفحة دي مش مفتوحة.')}</p></div>;
const Wait = () => <p className="muted text-center py-10" role="status">{t('loading')}</p>;

export function BookPage() {
  const { slug } = useParams(); const [params] = useSearchParams(); const [c, setC] = useState(undefined); const [f, setF] = useState({ service: '', day: '', at: '', name: '', phone: '', returning: false, note: '' }); const [slots, setSlots] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false); const [failed, setFailed] = useState(false);
  useEffect(() => { let live = true; supabase.rpc('booking_page', { p_slug: slug }).then(({ data, error: e }) => { if (!live) return; if (e) setFailed(true); setC(data || null); if (data) setF((x) => ({ ...x, service: data.services.length === 1 ? data.services[0].id : '' })); }); return () => { live = false; }; }, [slug]);
  useEffect(() => { if (!f.service || !f.day) return undefined; let live = true; supabase.rpc('booking_slots', { p_slug: slug, p_service: f.service, p_day: f.day }).then(({ data }) => { if (live) setSlots(data || []); }); return () => { live = false; }; }, [slug, f.service, f.day, done]);
  const days = useMemo(() => { if (!c) return []; const out = []; for (let d = c.today; d <= c.last_day; d = addDays(d, 1)) out.push(d); return out; }, [c]);
  const pick = (patch) => { setF({ ...f, at: '', ...patch }); setSlots(null); setError(''); };
  const WHY = { taken: T('Someone just took this time. Choose another.', 'الوقت ده لسه متاخد. اختار وقت تاني.'), too_many: T('You already have a request with us. We will contact you.', 'ليك طلب عندنا بالفعل، وهنكلمك.'), busy: T('Too many requests now. Try again later or call us.', 'الطلبات كتير دلوقتي. جرّب بعد شوية أو كلّمنا.'), closed: T('This page is not open.', 'الصفحة دي مش مفتوحة.'), returning_only: T('We are taking only current patients now.', 'بنستقبل المرضى الحاليين بس دلوقتي.'), bad_input: T('Check the name and the phone number.', 'راجع الاسم ورقم التليفون.') };
  const send = async (e) => { e.preventDefault(); const phone = toLatinDigits(f.phone).replace(/[^\d+]/g, ''); if (!f.at) return setError(T('Choose a time', 'اختار وقت')); if (f.name.trim().length < 2 || !/^\+?\d{8,15}$/.test(phone)) return setError(WHY.bad_input); if (!firstClick('request', 3000)) return; setBusy(true); setError('');
    const { data, error: bad } = await supabase.rpc('request_booking', { p_slug: slug, p_name: f.name.trim(), p_phone: phone, p_service: f.service, p_start: f.at, p_returning: f.returning || !c.accept_new, p_note: f.note, p_source: params.get('src') }); setBusy(false);
    if (bad) return setError(T('Could not send. Check your connection.', 'الطلب ما اتبعتش. راجع النت.')); if (data === 'ok') return setDone(true); setError(WHY[data] || WHY.busy); if (data === 'taken') pick({ day: f.day }); setError(WHY[data] || WHY.busy); };
  if (c === undefined) return <Page><Wait /></Page>; if (!c) return <Page>{failed ? <p className="panel panel-pad">{T('Could not load. Check your connection.', 'الصفحة ما فتحتش. راجع النت.')}</p> : <Shut />}</Page>;
  if (done) return <Page clinic={c}><Done title={T('Your request was sent', 'طلبك وصل')} text={T(`${fmtDate(f.at, 'long')}, ${fmtTime(f.at)}. This is not a confirmed visit yet: we will contact you to confirm.`, `${fmtDate(f.at, 'long')}، ${fmtTime(f.at)}. ده لسه مش ميعاد مؤكد: هنكلمك نأكد عليك.`)} /></Page>;
  return (
    <Page clinic={c}><form onSubmit={send} className="panel panel-pad space-y-6" noValidate>
      {(c.message || c.address || c.phone) && <div className="text-body-s muted space-y-1">{c.message && <p className="text-body title whitespace-pre-line">{c.message}</p>}{c.address && <p>{c.address}</p>}{c.phone && <p><a className="ltr hover:underline" href={`tel:${c.phone}`}>{c.phone}</a></p>}</div>}
      <fieldset className="min-w-0"><legend className="label">{T('What do you need?', 'محتاج إيه؟')}</legend><div className="flex flex-wrap gap-2">{c.services.map((s) => <button key={s.id} type="button" aria-pressed={f.service === s.id} className={chipBtn(f.service === s.id)} onClick={() => pick({ service: s.id })}>{L(s)}</button>)}</div></fieldset>
      {f.service && <fieldset className="min-w-0"><legend className="label">{T('Which day?', 'أنهي يوم؟')}</legend><div className="flex gap-2 overflow-x-auto pb-2">{days.map((d) => <button key={d} type="button" aria-pressed={f.day === d} className={`${chipBtn(f.day === d)} shrink-0`} onClick={() => pick({ day: d })}>{dayName(d)} {fmtDate(d, 'short')}</button>)}</div></fieldset>}
      {f.day && f.service && <fieldset className="min-w-0"><legend className="label">{T('What time?', 'الساعة كام؟')}</legend>{slots === null ? <p className="muted">{t('loading')}</p> : slots.length ? <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">{slots.map((s) => <button key={s} type="button" aria-pressed={f.at === s} className={`${chipBtn(f.at === s)} justify-center`} onClick={() => { setF({ ...f, at: s }); setError(''); }}>{fmtTime(s)}</button>)}</div> : <p className="muted">{T('No free times this day. Try another.', 'مفيش وقت فاضي اليوم ده. جرّب يوم تاني.')}</p>}</fieldset>}
      {f.at && <div className="space-y-4"><Input label={T('Your name', 'اسمك')} value={f.name} maxLength={120} autoComplete="name" onChange={(e) => setF({ ...f, name: e.target.value })} /><Input label={T('Mobile number', 'رقم الموبايل')} type="tel" dir="ltr" value={f.phone} maxLength={20} autoComplete="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} />
        {c.accept_new && <Checkbox label={T('I have been here before', 'جيت هنا قبل كده')} checked={f.returning} onChange={(v) => setF({ ...f, returning: v })} />}<TextArea label={T('Anything we should know? (optional)', 'حاجة نعرفها؟ (اختياري)')} rows={2} maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>}
      {error && <p className="error-text" role="alert">{error}</p>}{f.at && <button type="submit" className="btn-primary btn-lg w-full justify-center" disabled={busy}>{busy ? t('loading') : T('Send the request', 'ابعت الطلب')}</button>}
    </form></Page>
  );
}
export function IntakePage() {
  const { token } = useParams(); const [c, setC] = useState(undefined); const [f, setF] = useState({}); const [ok, setOk] = useState(false); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { let live = true; supabase.rpc('intake_page', { p_token: token }).then(({ data }) => { if (live) setC(data || null); }); return () => { live = false; }; }, [token]);
  const send = async (e) => { e.preventDefault(); if (!f.complaint?.trim()) return setError(T('Tell us what brings you.', 'اكتب بتشتكي من إيه.')); if (!ok) return setError(T('Please tick the agreement first.', 'علّم على الموافقة الأول.')); if (!firstClick('intake', 3000)) return; setBusy(true); setError(''); const { data, error: bad } = await supabase.rpc('submit_intake', { p_token: token, p_data: f }); setBusy(false); if (bad) return setError(T('Could not send. Check your connection.', 'ما اتبعتش. راجع النت.')); if (data) setDone(true); else setC(null); };
  const clinic = c && { name_ar: c.clinic_ar, name_en: c.clinic_en, logo_path: c.logo_path }; if (c === undefined) return <Page><Wait /></Page>;
  if (!c) return <Page><div className="panel panel-pad text-center py-10"><p>{T('This link has ended. Ask the clinic for a new one.', 'الرابط ده خلص. اطلب من المركز رابط جديد.')}</p></div></Page>; if (done || c.done) return <Page clinic={clinic}><Done title={T('Thank you', 'شكرًا ليك')} text={T('We have your answers. See you at your visit.', 'بياناتك وصلت. نشوفك في ميعادك.')} /></Page>;
  return (
    <Page clinic={clinic}><form className="panel panel-pad space-y-4" onSubmit={send} noValidate><p className="text-body muted">{T('A few questions before your visit. Only the clinic sees your answers.', 'كام سؤال قبل زيارتك. المركز بس هو اللي بيشوف إجاباتك.')}</p>
      <TextArea label={nm(INTAKE[0])} rows={3} value={f.complaint || ''} maxLength={1000} onChange={(e) => { setF({ ...f, complaint: e.target.value }); setError(''); }} />
      <fieldset className="min-w-0"><legend className="label">{T('Your pain now, from 0 to 10', 'الألم دلوقتي من 0 لـ10')}</legend><div className="flex flex-wrap gap-1.5">{Array.from({ length: 11 }, (_, i) => <button key={i} type="button" aria-pressed={f.pain === i} className={`${chipBtn(f.pain === i)} min-w-10 justify-center`} onClick={() => setF({ ...f, pain: i })}>{i}</button>)}</div></fieldset>
      {INTAKE.slice(1).map((q) => <TextArea key={q[0]} label={nm(q)} rows={q[3]} maxLength={1000} value={f[q[0]] || ''} onChange={(e) => setF({ ...f, [q[0]]: e.target.value })} />)}
      <div className="grid sm:grid-cols-2 gap-4"><Input label={T('Someone to call in an emergency', 'حد نكلمه في الطوارئ')} value={f.emergency_name || ''} maxLength={120} onChange={(e) => setF({ ...f, emergency_name: e.target.value })} /><Input label={T('Their number', 'رقمه')} type="tel" dir="ltr" value={f.emergency_phone || ''} maxLength={20} onChange={(e) => setF({ ...f, emergency_phone: e.target.value })} /></div>
      <Checkbox label={T('I agree that the clinic keeps these answers in my file', 'موافق إن المركز يحفظ الإجابات دي في ملفي')} checked={ok} onChange={(v) => { setOk(v); setError(''); }} />{error && <p className="error-text" role="alert">{error}</p>}<button type="submit" className="btn-primary btn-lg w-full justify-center" disabled={busy}>{busy ? t('loading') : T('Send', 'ابعت')}</button></form></Page>
  );
}
