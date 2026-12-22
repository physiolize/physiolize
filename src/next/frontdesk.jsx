// حاجات الاستقبال: وقت محجوز، قائمة انتظار، طلبات الحجز، إلغاء بسبب، وزيادات كارت الميعاد
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ban, CalendarPlus, Coffee, Hourglass, MessageCircle, Printer, Repeat, Trash2, UserPlus, UserX, X } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { addDays, fmtDate, fmtDateTime, fmtTime, hhmmOf, localDateOf, money, patientName, personName, relDay, today, toTimestamp, waLink } from '../lib/format.js';
import { Empty, Input, Modal, Select, useToast, firstClick } from '../components/ui.jsx';
import { WEEK_ORDER } from '../lib/workdays.js';
import { openPackage, recordPackageSession } from '../pages/Billing.jsx';
import { isBilled } from '../lib/billing.js';
import { Chips, chipBtn } from './parts.jsx';
import { CANCEL_REASONS, clashOf, kindOf, samePhone } from './front.js';
import { Dialog, WaButton, confirmText, firstName } from './shared.jsx';
import { T } from './catalog.js';

const nowIso = () => new Date().toISOString();
const DayChips = ({ value, onChange }) => <div className="flex flex-wrap gap-1.5" role="group">{WEEK_ORDER.map((d) => <button key={d} type="button" aria-pressed={value.includes(d)} className={chipBtn(value.includes(d))} onClick={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d])}>{t(`weekday_${d}`)}</button>)}</div>;
export { DayChips };

// ---------------------------------------------------------------- وقت محجوز
export function BlockModal({ block, day, onClose }) {
  const { me, can } = useApp(); const { staff, staffById } = useLookups(); const toast = useToast(); const any = can('schedule.edit');
  const [f, setF] = useState(() => (block ? null : { member: me?.id || '', day: day || today(), from: '13:00', to: '14:00', title: '', repeat: 'none', until: addDays(day || today(), 28) })); const [error, setError] = useState('');
  if (block) return (
    <Dialog title={block.title || T('Blocked time', 'وقت محجوز')} onClose={onClose} danger saveLabel={T('Free this time', 'فضّي الوقت')} onSave={any || block.membership_id === me?.id ? () => { sync.softDelete('staff_blocks', block.id); toast(t('saved')); onClose(); } : null}>
      <p className="text-body">{personName(staffById[block.membership_id])} · {fmtDate(block.starts_at)} · <bdi>{fmtTime(block.starts_at)}–{fmtTime(block.ends_at)}</bdi></p></Dialog>);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const save = () => {
    if (!f.member) return setError(t('required')); if (!(f.to > f.from)) return setError(T('The end must be after the start', 'النهاية لازم تكون بعد البداية'));
    if (!firstClick('block')) return; const step = f.repeat === 'day' ? 1 : 7; const last = f.repeat === 'none' ? f.day : f.until < addDays(f.day, 180) ? f.until : addDays(f.day, 180);
    for (let d = f.day; d <= last; d = addDays(d, step)) sync.insert('staff_blocks', { membership_id: f.member, starts_at: toTimestamp(d, f.from), ends_at: toTimestamp(d, f.to), title: f.title.trim() || null });
    toast(t('saved')); onClose();
  };
  return (
    <Dialog title={T('Block time', 'احجز وقت')} onClose={onClose} onSave={save}>
      <div className="grid grid-cols-2 gap-3">
        <Select className="col-span-2" label={T('For', 'لمين')} value={f.member} disabled={!any} onChange={set('member')} options={staff.filter((s) => s.active).map((s) => ({ value: s.id, label: personName(s) }))} />
        <Input className="col-span-2" label={T('What for (optional)', 'عشان إيه (اختياري)')} value={f.title} maxLength={120} onChange={set('title')} placeholder={T('Break, meeting…', 'بريك، اجتماع…')} />
        <Input label={t('date')} type="date" value={f.day} onChange={set('day')} /><span />
        <Input label={T('From', 'من')} type="time" step="300" value={f.from} onChange={set('from')} /><Input label={T('To', 'لحد')} type="time" step="300" value={f.to} onChange={set('to')} />
        <Select label={T('Repeat', 'يتكرر')} value={f.repeat} onChange={set('repeat')} options={[{ value: 'none', label: T('Once', 'مرة واحدة') }, { value: 'day', label: T('Every day', 'كل يوم') }, { value: 'week', label: T('Every week', 'كل أسبوع') }]} />
        {f.repeat !== 'none' && <Input label={T('Until', 'لحد يوم')} type="date" value={f.until} min={f.day} max={addDays(f.day, 180)} onChange={set('until')} />}
      </div>
      {error && <p className="error-text mt-2" role="alert">{error}</p>}
    </Dialog>
  );
}

// ---------------------------------------------------------------- قائمة الانتظار
const fits = (w, a) => { const d = new Date(a.starts_at).getDay(); const h = hhmmOf(a.starts_at); return (!w.therapist_id || w.therapist_id === a.therapist_id) && (!w.weekdays?.length || w.weekdays.includes(d)) && (!w.from_time || h >= w.from_time.slice(0, 5)) && (!w.to_time || h <= w.to_time.slice(0, 5)); };
export function Waitlist({ slot, onClose }) {
  const rows = useTable('waitlist').filter((w) => w.status === 'waiting'); const { patientById, patients, therapists, staffById } = useLookups(); const { can, clinic } = useApp(); const nav = useNavigate();
  const [add, setAdd] = useState(false); const [f, setF] = useState({ patient_id: '', therapist_id: '', weekdays: [], from_time: '', to_time: '', note: '' }); const [error, setError] = useState('');
  const list = [...rows].filter((w) => !slot || fits(w, slot)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const save = () => { if (!f.patient_id) return setError(t('required')); if (rows.some((w) => w.patient_id === f.patient_id)) return setError(T('Already on the list', 'موجود في القايمة بالفعل')); if (!firstClick('wait')) return;
    sync.insert('waitlist', { patient_id: f.patient_id, therapist_id: f.therapist_id || null, weekdays: f.weekdays, from_time: f.from_time || null, to_time: f.to_time || null, note: f.note.trim() || null }); setAdd(false); setF({ patient_id: '', therapist_id: '', weekdays: [], from_time: '', to_time: '', note: '' }); };
  const when = (w) => [w.weekdays?.length ? w.weekdays.map((d) => t(`weekday_${d}`)).join('، ') : T('Any day', 'أي يوم'), (w.from_time || w.to_time) && `${(w.from_time || '').slice(0, 5)}–${(w.to_time || '').slice(0, 5)}`, w.therapist_id && personName(staffById[w.therapist_id]), w.note].filter(Boolean).join(' · ');
  const book = (w) => { const q = new URLSearchParams({ patient: w.patient_id, wait: w.id }); if (slot) { q.set('date', localDateOf(slot.starts_at)); q.set('time', hhmmOf(slot.starts_at)); if (slot.therapist_id) q.set('therapist', slot.therapist_id); } nav(`/schedule/new?${q}`); onClose(); };
  return (
    <Modal title={slot ? T(`Who wants ${fmtDateTime(slot.starts_at)}?`, `مين يحب ميعاد ${fmtDateTime(slot.starts_at)}؟`) : T('Waiting list', 'قائمة الانتظار')} onClose={onClose} wide footer={!slot && !add && can('schedule.edit') ? <button type="button" className="btn-primary btn-md" onClick={() => setAdd(true)}><UserPlus size={16} />{T('Add a patient', 'ضيف مريض')}</button> : undefined}>
      {add && <div className="panel panel-pad mb-4 space-y-3">
        <PatientPick patients={patients} value={f.patient_id} onChange={(id) => { setF({ ...f, patient_id: id }); setError(''); }} error={error} />
        <div><span className="label">{T('Days that suit', 'الأيام المناسبة')}</span><DayChips value={f.weekdays} onChange={(v) => setF({ ...f, weekdays: v })} /></div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><Input label={T('From', 'من الساعة')} type="time" value={f.from_time} onChange={(e) => setF({ ...f, from_time: e.target.value })} /><Input label={T('To', 'لحد الساعة')} type="time" value={f.to_time} onChange={(e) => setF({ ...f, to_time: e.target.value })} />
          <Select label={t('therapist')} value={f.therapist_id} placeholder={T('Anyone', 'أي حد')} onChange={(e) => setF({ ...f, therapist_id: e.target.value })} options={therapists.map((s) => ({ value: s.id, label: personName(s) }))} /></div>
        <Input label={t('notes')} value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-secondary btn-sm" onClick={() => setAdd(false)}>{t('cancel')}</button><button type="button" className="btn-primary btn-sm" onClick={save}>{t('save')}</button></div></div>}
      {list.length ? <ul className="divide-y line">{list.map((w) => { const p = patientById[w.patient_id]; return (
        <li key={w.id} className="py-3 flex flex-wrap items-center gap-2"><div className="flex-1 min-w-[200px]"><div className="text-label title">{patientName(p)}</div><div className="text-caption muted">{when(w)}</div></div>
          {slot && <WaButton patient={p} kind="waitlist" className="btn-secondary btn-sm" text={T(`Hello ${firstName(p)}, a visit opened up at ${L(clinic)} on ${fmtDate(slot.starts_at, 'long')} at ${fmtTime(slot.starts_at)}. Would you like it?`, `أهلًا ${firstName(p)}، فضي ميعاد في ${L(clinic)} يوم ${fmtDate(slot.starts_at, 'long')} الساعة ${fmtTime(slot.starts_at)}. تحب نحجزهولك؟`)} />}
          {can('schedule.edit') && <><button type="button" className="btn-primary btn-sm" onClick={() => book(w)}><CalendarPlus size={15} />{T('Book', 'احجز')}</button>
            <button type="button" className="btn-ghost btn-icon" aria-label={t('remove')} onClick={() => sync.update('waitlist', w.id, { status: 'removed' })}><Trash2 size={16} /></button></>}</li>); })}</ul>
        : !add && <Empty title={slot ? T('Nobody on the waiting list fits this time', 'مفيش حد في الانتظار يناسبه الوقت ده') : T('Nobody is waiting', 'مفيش حد في الانتظار')} />}
    </Modal>
  );
}

export function PatientPick({ patients, value, onChange, error, label, exclude = [] }) {
  const [q, setQ] = useState(''); const sel = patients.find((p) => p.id === value);
  const found = useMemo(() => { const s = q.trim().toLowerCase(); return s ? patients.filter((p) => !exclude.includes(p.id) && [p.first_name_ar, p.last_name_ar, p.first_name_en, p.last_name_en, `${p.first_name_ar || ''} ${p.last_name_ar || ''}`, p.file_number, p.phone].some((v) => v && String(v).toLowerCase().includes(s))).slice(0, 6) : []; }, [q, patients, exclude]);
  return (
    <div><span className="label">{label || t('patient')}</span>
      {sel ? <div className="flex items-center justify-between gap-2 field min-h-11 py-2"><span className="truncate">{patientName(sel)} <span className="muted ltr">{sel.file_number}</span></span><button type="button" className="btn-ghost btn-sm" onClick={() => onChange('')}>{t('edit')}</button></div>
        : <><input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('find_patient')} aria-label={label || t('patient')} />
          {found.length > 0 && <ul className="panel mt-1 divide-y line max-h-56 overflow-y-auto">{found.map((p) => <li key={p.id}><button type="button" className="w-full text-start px-3 py-2 hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => { onChange(p.id); setQ(''); }}>{patientName(p)} <span className="muted ltr text-caption">{p.file_number} · {p.phone}</span></button></li>)}</ul>}</>}
      {error && <div className="error-text" role="alert">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- طلبات صفحة الحجز
export function BookingRequests() {
  const { can, me, clinic } = useApp(); const rows = useTable('booking_requests'); const appts = useTable('appointments'); const staffRows = useTable('appointment_staff'); const blocks = useTable('staff_blocks'); const { patients, therapists, serviceById } = useLookups(); const toast = useToast();
  const [who, setWho] = useState({}); const [sent, setSent] = useState(null);
  if (!can('schedule.edit')) return null;
  const list = rows.filter((r) => r.status === 'new').sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  if (!list.length && !sent) return null;
  const minutes = (r) => serviceById[r.service_id]?.default_minutes || clinic?.default_session_minutes || 45;
  const accept = (r, p, member) => {
    if (!firstClick('accept')) return; const e = new Date(new Date(r.starts_at).getTime() + minutes(r) * 60000);
    const a = sync.insert('appointments', { patient_id: p.id, therapist_id: member || null, service_id: r.service_id, kind: kindOf(serviceById[r.service_id]), status: 'scheduled', starts_at: r.starts_at, ends_at: e.toISOString(), notes: r.note, allow_overlap: !!clashOf({ appts, staffRows, blocks, member, s: new Date(r.starts_at), e }) });
    sync.update('booking_requests', r.id, { status: 'accepted', patient_id: p.id, appointment_id: a.id, handled_by: me.id }); toast(t('visit_booked')); setSent({ a, p });
  };
  return (
    <section className="panel panel-pad mb-4 border-accent-200" aria-label={T('Online requests', 'طلبات من صفحة الحجز')}>
      {sent && <div className="flex flex-wrap items-center gap-2 mb-3"><span className="chip chip-ok">{T(`Booked for ${patientName(sent.p)}`, `اتحجز لـ ${patientName(sent.p)}`)}</span><WaButton patient={sent.p} kind="confirm" className="btn-primary btn-sm" text={confirmText(sent.a, sent.p, clinic)} onSent={() => { sync.update('appointments', sent.a.id, { confirm_sent_at: nowIso() }); setSent(null); }}>{T('Send the confirmation', 'ابعت التأكيد')}</WaButton></div>}
      {list.length > 0 && <><h2 className="text-label title mb-2">{T('Online requests', 'طلبات من صفحة الحجز')} ({list.length})</h2>
        <ul className="divide-y line">{list.map((r) => {
          const match = patients.filter((p) => samePhone(p.phone, r.phone)); const p = match.find((x) => x.status !== 'discharged') || match[0]; const s = new Date(r.starts_at); const e = new Date(s.getTime() + minutes(r) * 60000);
          const free = therapists.filter((m) => !clashOf({ appts, staffRows, blocks, member: m.id, s, e })); const member = who[r.id] ?? (free.find((m) => m.id === p?.primary_therapist_id) || free[0])?.id ?? '';
          return (
            <li key={r.id} className="py-3 flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[220px]"><div className="text-label title"><bdi>{r.name}</bdi> <span className="muted ltr text-caption">{r.phone}</span></div>
                <div className="text-body-s">{relDay(localDateOf(r.starts_at))} · <bdi>{fmtTime(r.starts_at)}</bdi> · {L(serviceById[r.service_id])}{s < new Date() && <span className="chip chip-bad ms-2">{T('This time has passed', 'الوقت ده فات')}</span>}</div>
                {r.note && <div className="text-caption muted" dir="auto">{r.note}</div>}
                <div className="text-caption">{p ? <Link className="text-teal-strong hover:underline" to={`/patients/${p.id}`}>{T('Has a file: ', 'ليه ملف: ')}{patientName(p)}</Link> : T('No file with this number', 'مفيش ملف بالرقم ده')}{p?.status === 'discharged' && ` · ${t('status_discharged')}`}</div></div>
              {p && p.status !== 'discharged' ? <><select className="field w-auto min-h-9 h-9" aria-label={t('therapist')} value={member} onChange={(ev) => setWho({ ...who, [r.id]: ev.target.value })}><option value="">{t('unassigned')}</option>{therapists.map((m) => <option key={m.id} value={m.id}>{personName(m)}{free.includes(m) ? '' : T(' (busy)', ' (مشغول)')}</option>)}</select>
                <button type="button" className="btn-primary btn-sm" onClick={() => accept(r, p, member)}>{T('Confirm', 'أكّد')}</button></>
                : !p && can('patients.edit') && <Link className="btn-primary btn-sm" to={`/patients/new?request=${r.id}`}><UserPlus size={15} />{T('Open a file', 'افتح ملف')}</Link>}
              <button type="button" className="btn-ghost btn-sm" onClick={() => sync.update('booking_requests', r.id, { status: 'declined', handled_by: me.id })}><X size={15} />{T('Decline', 'ارفض')}</button>
              <a className="btn-ghost btn-icon" aria-label={t('whatsapp')} href={waLink(r.phone, '')} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /></a>
            </li>); })}</ul></>}
    </section>
  );
}

// ---------------------------------------------------------------- إلغاء بسبب، ورسوم الغياب
function feeOf(clinic, price) { const v = Number(clinic?.noshow_fee_value || 0); return clinic?.noshow_fee_kind === 'amount' ? v : clinic?.noshow_fee_kind === 'percent' ? Math.round(price * v) / 100 : 0; }
export function EndVisit({ a, kind, onClose, onDone }) {
  const { clinic, can } = useApp(); const { serviceById } = useLookups(); const pkgs = useTable('patient_packages'); const invoices = useTable('invoices'); const usages = useTable('package_usages'); const all = useTable('appointments'); const toast = useToast();
  const [reason, setReason] = useState(null); const [charge, setCharge] = useState('none'); const [series, setSeries] = useState(false); const [error, setError] = useState('');
  const hours = (new Date(a.starts_at) - new Date()) / 3600000; const late = kind === 'no_show' || (Number(clinic?.late_cancel_hours) > 0 && hours < clinic.late_cancel_hours);
  const pkg = openPackage(pkgs, a.patient_id); const fee = feeOf(clinic, Number(serviceById[a.service_id]?.price || 0)); const canCharge = late && can('billing.edit') && clinic?.noshow_fee_kind !== 'none' && !isBilled(a.id, invoices, usages) && (fee > 0 || pkg);
  const rest = a.series_id ? all.filter((x) => x.series_id === a.series_id && x.id !== a.id && x.status === 'scheduled' && x.starts_at > a.starts_at) : [];
  const save = () => {
    if (kind === 'cancelled' && !reason) return setError(t('required')); if (!firstClick('end')) return;
    for (const x of [a, ...(series ? rest : [])]) sync.update('appointments', x.id, kind === 'cancelled' ? { status: kind, cancel_reason: reason, cancelled_at: nowIso() } : { status: kind });
    if (charge === 'package' && pkg) recordPackageSession(pkg, a.id);
    if (charge === 'fee') sync.insert('invoices', { patient_id: a.patient_id, issued_on: today(), currency: clinic?.currency || 'EGP', items: [{ type: 'fee', name_en: 'Missed visit fee', name_ar: 'رسوم غياب أو إلغاء متأخر', qty: 1, price: fee, taxable: false }], subtotal: fee, total: fee, patient_share: fee, insurer_share: 0, status: 'issued', appointment_id: a.id });
    toast(kind === 'cancelled' ? t('appt_cancelled') : t('appt_no_show')); onDone(a, kind);
  };
  return (
    <Dialog title={kind === 'cancelled' ? T('Cancel the visit', 'إلغاء الميعاد') : T('Did not come', 'المريض ما جاش')} onClose={onClose} onSave={save} danger saveLabel={kind === 'cancelled' ? T('Cancel the visit', 'الغي الميعاد') : t('save')}>
      <div className="space-y-4">
        {kind === 'cancelled' && <div><span className="label">{T('Why?', 'ليه؟')} *</span><Chips label={T('Why?', 'ليه؟')} options={CANCEL_REASONS} value={reason} onChange={(v) => { setReason(v); setError(''); }} />{error && <div className="error-text mt-1" role="alert">{error}</div>}</div>}
        {rest.length > 0 && kind === 'cancelled' && <label className="flex items-center gap-2 text-body-s"><input type="checkbox" className="h-4 w-4" checked={series} onChange={(e) => setSeries(e.target.checked)} />{T(`Also cancel the ${rest.length} later visits of this series`, `الغي كمان الـ${rest.length} مواعيد اللي بعده في نفس السلسلة`)}</label>}
        {canCharge && <div><span className="label">{kind === 'cancelled' ? T('Late cancellation', 'إلغاء متأخر') : T('Missed visit', 'غياب')}</span>
          <Chips label={T('Charge', 'تحصيل')} value={charge} onChange={(v) => setCharge(v || 'none')} options={[['none', 'No charge', 'من غير رسوم'], ...(fee > 0 ? [['fee', `Fee ${money(fee, clinic?.currency)}`, `رسوم ${money(fee, clinic?.currency)}`]] : []), ...(pkg ? [['package', 'Take a package session', 'اخصم جلسة من الباقة']] : [])]} /></div>}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- زيادات كارت الميعاد
export function ApptExtras({ a, onClose, onEnd }) {
  const { can, clinic } = useApp(); const { patientById, staffById } = useLookups(); const rooms = useTable('resources'); const nav = useNavigate(); const p = patientById[a.patient_id]; const edit = can('schedule.edit');
  const who = a.cancelled_by && personName(staffById[a.cancelled_by]); const why = CANCEL_REASONS.find((r) => r[0] === a.cancel_reason);
  const by = staffById && Object.values(staffById).find((m) => m.user_id && m.user_id === a.created_by);
  return (
    <>
      {(a.resource_ids || []).length > 0 && <p className="text-body-s mt-2">{a.resource_ids.map((id) => L(rooms.find((r) => r.id === id))).filter(Boolean).join('، ')}</p>}
      <p className="text-caption muted mt-2">{T('Booked', 'اتحجز')} {by && T(`by ${personName(by)} `, `من ${personName(by)} `)}{fmtDateTime(a.created_at)}
        {a.status === 'cancelled' && a.cancelled_at && <> · {T('cancelled', 'اتلغى')} {who && T(`by ${who} `, `من ${who} `)}{fmtDateTime(a.cancelled_at)}{why && ` (${T(why[1], why[2])})`}</>}</p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        {edit && ['scheduled', 'requested'].includes(a.status) && <WaButton patient={p} kind="confirm" text={confirmText(a, p, clinic)} onSent={() => sync.update('appointments', a.id, { confirm_sent_at: nowIso() })}>{a.confirm_sent_at ? T('Confirmation sent', 'التأكيد اتبعت') : T('Send confirmation', 'ابعت تأكيد')}</WaButton>}
        {edit && p?.status !== 'discharged' && <button type="button" className="btn-secondary btn-md" onClick={() => { nav(`/schedule/new?copy=${a.id}`); onClose(); }}><Repeat size={16} />{T('Same time next week', 'زيه الأسبوع الجاي')}</button>}
        {edit && a.status === 'scheduled' && <button type="button" className="btn-secondary btn-md" onClick={() => onEnd('no_show')}><UserX size={16} />{t('mark_no_show')}</button>}
        {edit && ['scheduled', 'requested'].includes(a.status) && <button type="button" className="btn-danger btn-md" onClick={() => onEnd('cancelled')}><Ban size={16} />{t('cancel_visit')}</button>}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- شريط الأدوات فوق الجدول
export function ScheduleTools({ day, mode, by, set }) {
  const { can } = useApp(); const waiting = useTable('waitlist').filter((w) => w.status === 'waiting').length; const rooms = useTable('resources').some((r) => r.active); const [block, setBlock] = useState(false); const [wait, setWait] = useState(false);
  const seg = (on, label, fn) => <button type="button" aria-pressed={on} className={chipBtn(on)} onClick={fn}>{label}</button>;
  return (
    <>
      <span className="hidden md:flex gap-1.5">{seg(mode !== 'week', T('Day', 'يوم'), () => set('view', ''))}{seg(mode === 'week', T('Week', 'أسبوع'), () => set('view', 'week'))}</span>
      {rooms && mode !== 'week' && <span className="hidden md:flex gap-1.5">{seg(by !== 'room', T('Therapists', 'الأخصائيين'), () => set('by', ''))}{seg(by === 'room', T('Rooms', 'الغرف'), () => set('by', 'room'))}</span>}
      <button type="button" className="btn-secondary btn-sm" onClick={() => setBlock(true)}><Coffee size={15} />{T('Block time', 'احجز وقت')}</button>
      {can('schedule.edit') && <button type="button" className="btn-secondary btn-sm" onClick={() => setWait(true)}><Hourglass size={15} />{T('Waiting', 'الانتظار')} <span className="tabular">({waiting})</span></button>}
      <a className="btn-secondary btn-sm" href={`${import.meta.env.BASE_URL}print/day/${day}`} target="_blank" rel="noopener noreferrer"><Printer size={15} />{T('Print the day', 'اطبع اليوم')}</a>
      {block && <BlockModal day={day} onClose={() => setBlock(false)} />}{wait && <Waitlist onClose={() => setWait(false)} />}
    </>
  );
}
