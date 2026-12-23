// اختصارات الخطوات: مريض جديد من جوه الحجز، و«حضر» ثم «ابدأ التقييم» من على الجدول نفسه
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, LogIn } from 'lucide-react';
import { useApp, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { localDateOf, patientName, today } from '../lib/format.js';
import { Checkbox, Input } from '../components/ui.jsx';
import { useFlowSteps } from '../components/VisitFlow.jsx';
import { Chips } from './parts.jsx';
import { splitName } from './front.js';
import { useSheet } from './visit.jsx';
import { T } from './catalog.js';

const digits = (s) => (s || '').replace(/\D/g, '');
/** اللي اتكتب في البحث بيتنقل للمريض الجديد: رقم يبقى تليفون، وكلام يبقى اسم. */
export const newPatient = (typed = '') => ({ name: digits(typed).length > 5 ? '' : typed.trim(), phone: digits(typed).length > 5 ? typed.trim() : '', gender: '', consent: false });
export function newPatientErrors(np) {
  const er = {};
  if (!np.name.trim()) er.np_name = t('required'); else if (!splitName(np.name).last) er.np_name = T('Write the first name and the family name', 'اكتب الاسم الأول واسم العائلة');
  if (!np.phone.trim()) er.np_phone = t('required');
  if (!np.consent) er.np_consent = t('consent_needed');
  return er;
}
/** بيفتح ملف للمريض ويرجّع رقمه. باقي البيانات بتتكمّل من الملف بعدين. */
export function addPatient(np, therapistId) {
  const { first, last } = splitName(np.name); const latin = /^[\x20-\x7e]+$/.test(np.name.trim());
  return sync.insert('patients', { first_name_en: first, last_name_en: last, ...(latin ? {} : { first_name_ar: first, last_name_ar: last }), phone: np.phone.trim(), gender: np.gender || null, status: 'active',
    primary_therapist_id: therapistId || null, consent_given_at: new Date().toISOString() }).id;
}

export function NewPatientFields({ np, setNp, errors, onExisting }) {
  const { patients } = useLookups();
  const twin = useMemo(() => { const d = digits(np.phone); return d.length > 6 && patients.find((p) => digits(p.phone) === d); }, [np.phone, patients]);
  return (
    <div className="rounded-field border line p-3 sm:p-4 space-y-3" data-new-patient>
      <div className="grid sm:grid-cols-2 gap-3">
        <Input label={T('Patient name', 'اسم المريض')} dir="auto" autoFocus value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} error={errors.np_name} required />
        <Input label={t('phone')} type="tel" dir="ltr" value={np.phone} onChange={(e) => setNp({ ...np, phone: e.target.value })} error={errors.np_phone} required />
      </div>
      {twin && <p className="chip chip-warn whitespace-normal">{T(`This number belongs to ${patientName(twin)}.`, `الرقم ده متسجل باسم ${patientName(twin)}.`)} <button type="button" className="underline" onClick={() => onExisting(twin)}>{T('Same person, book for them', 'هو نفسه، احجز له')}</button></p>}
      <Chips label={t('gender')} options={[['male', 'Male', 'ذكر'], ['female', 'Female', 'أنثى']]} value={np.gender} onChange={(v) => setNp({ ...np, gender: v || '' })} />
      <div><Checkbox label={t('consent_label')} checked={np.consent} onChange={(v) => setNp({ ...np, consent: v })} />{errors.np_consent && <div className="error-text">{errors.np_consent}</div>}</div>
      <p className="hint">{T('The file opens with the booking. Anything else can be added later.', 'الملف بيتفتح مع الحجز، وباقي البيانات تتكمّل بعدين.')}</p>
    </div>
  );
}

/** الخطوة الجاية للميعاد، زرار واحد على الجدول: حضر، وبعدها ابدأ التقييم أو نوت الجلسة. النهارده بس.
 *  المريض الموقوف علاجيًا: onOpen بيفتح نافذة الميعاد عشان التحذير يتقري قبل الشيت. */
export function QuickStep({ a, onOpen, compact, wrap, className = '' }) {
  const { can } = useApp(); const { patientById } = useLookups(); const nav = useNavigate(); const sheets = useSheet(); const step = useFlowSteps(a);
  if (localDateOf(a.starts_at) !== today()) return null;
  const arrive = a.status === 'scheduled' && can('schedule.edit'); const sheet = a.status === 'checked_in' && can('clinical.edit') ? sheets(a).main : null;
  if (!arrive && !sheet) return null;
  const Icon = arrive ? LogIn : ClipboardList; const text = arrive ? T('Arrived', 'حضر') : sheet.label;
  const go = (e) => { e.stopPropagation(); if (arrive) return step.arrive(); if (onOpen && patientById[a.patient_id]?.status === 'on_hold') return onOpen(a); if (!a.started_at && can('schedule.edit')) step.start(); return nav(sheet.to); };
  const button = (
    <button type="button" data-step={a.id} title={text} aria-label={compact ? text : undefined} onPointerDown={(e) => e.stopPropagation()} onClick={go}
      className={`inline-flex items-center gap-1 rounded-md px-2 h-7 text-label-s whitespace-nowrap shadow-card ${arrive ? 'bg-white text-brand-600 border border-brand-600 dark:bg-night-bg dark:text-white' : 'bg-brand-600 text-white'} ${className}`}>
      <Icon size={14} aria-hidden="true" />{!compact && text}</button>
  );
  return wrap ? <div className={wrap}>{button}</div> : button;
}
