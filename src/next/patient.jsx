// زيادات ملف المريض: أرقام فوق الملف، ملاحظة إدارية، عيلة، حالات، موافقة التأمين، بيانات قبل الزيارة، ودمج المكرر
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, Plus, StickyNote, Trash2, Undo2 } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fmtDate, fmtDateTime, money, patientName, personName, today } from '../lib/format.js';
import { patientDueOn } from '../lib/ledger.js';
import { directError } from '../components/Closing.jsx';
import { ConfirmButton, Input, Select, TextArea, useToast, firstClick } from '../components/ui.jsx';
import { PatientPick } from './frontdesk.jsx';
import { chipBtn } from './parts.jsx';
import { RELATIONS, approvalState, creditBalance, currentApproval, familyOf, samePhone } from './front.js';
import { Dialog, WaButton, firstName, opts, pageUrl } from './shared.jsx';
import { T, nm } from './catalog.js';

const rel = (k) => nm(RELATIONS.find((r) => r[0] === k));

export function PatientTop({ p, onTab, caseId, setCase }) {
  const { can, clinic } = useApp(); const appts = useTable('appointments'); const invoices = useTable('invoices'); const payments = useTable('payments'); const credits = useTable('patient_credits'); const links = useTable('patient_links'); const approvals = useTable('insurance_approvals'); const intakes = useTable('intake_links'); const cases = useTable('patient_cases'); const { patientById } = useLookups();
  const [note, setNote] = useState(null); const [dialog, setDialog] = useState(null); const cur = clinic?.currency || 'EGP';
  const n = useMemo(() => { const mine = appts.filter((a) => a.patient_id === p.id); const now = new Date(); return { done: mine.filter((a) => a.status === 'completed').length, next: mine.filter((a) => ['scheduled', 'requested'].includes(a.status) && new Date(a.starts_at) >= now).length, missed: mine.filter((a) => a.status === 'no_show').length,
    due: invoices.filter((i) => i.patient_id === p.id && i.status !== 'void').reduce((s, i) => s + Math.max(0, patientDueOn(i, payments)), 0) }; }, [appts, invoices, payments, p.id]);
  const credit = creditBalance(credits, p.id); const family = familyOf(links, p.id).filter((x) => patientById[x.id]); const ap = currentApproval(approvals, p.id, today()); const st = ap && approvalState(ap, appts, today());
  const mineCases = cases.filter((c) => c.patient_id === p.id).sort((a, b) => a.opened_on.localeCompare(b.opened_on)); const intake = intakes.filter((x) => x.patient_id === p.id && x.submitted_at && !x.reviewed_at)[0];
  const card = (k, v, tab, tone = '') => <button type="button" className="panel panel-pad text-start hover:border-brand-400" onClick={() => onTab(tab)}><span className="block text-caption muted">{k}</span><span className={`block text-title-2 title tabular ${tone}`}>{v}</span></button>;
  return (
    <div className="space-y-3 mb-5">
      {(p.admin_note || note !== null) && (note === null
        ? <button type="button" disabled={!can('patients.edit')} onClick={() => setNote(p.admin_note || '')} className={`w-full text-start rounded-field border line px-3 py-2 flex items-start gap-2 ${p.admin_note ? 'bg-warn-50 text-warn-700 dark:bg-[#3a2e12] dark:text-warn-400' : 'muted'}`}><StickyNote size={16} className="mt-0.5 shrink-0" /><span className="text-body-s whitespace-pre-line" dir="auto">{p.admin_note}</span></button>
        : <div className="panel panel-pad space-y-2"><TextArea label={T('Office note', 'ملاحظة إدارية')} hint={T('Not printed, and the patient does not see it.', 'ما بتتطبعش، والمريض ما بيشوفهاش.')} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /><div className="flex justify-end gap-2"><button type="button" className="btn-secondary btn-sm" onClick={() => setNote(null)}>{t('cancel')}</button><button type="button" className="btn-primary btn-sm" onClick={() => { sync.update('patients', p.id, { admin_note: note.trim() || null }); setNote(null); }}>{t('save')}</button></div></div>)}
      {intake && <button type="button" className="w-full text-start chip chip-brand whitespace-normal py-2 h-auto" onClick={() => setDialog('intake')}>{T('The patient sent the pre-visit form. Review it.', 'المريض بعت بيانات قبل الزيارة. راجعها.')}</button>}
      <div className={`grid gap-3 ${can('billing.view') ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3'}`}>
        {can('schedule.view') && <>{card(T('Visits done', 'جلسات حضرها'), n.done, 'visits')}{card(T('Upcoming', 'مواعيد جاية'), n.next, 'visits', n.next ? '' : 'text-warn-600')}{card(T('Missed', 'غاب'), n.missed, 'visits', n.missed ? 'text-bad-600' : '')}</>}
        {can('billing.view') && card(credit > 0 && !n.due ? T('In credit', 'ليه رصيد') : T('Owes', 'عليه'), money(credit > 0 && !n.due ? credit : n.due, cur), 'billing', n.due ? 'text-bad-600' : credit > 0 ? 'text-ok-600' : '')}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {family.map((x) => <span key={x.link.id} className="inline-flex items-center"><Link className="chip chip-grey h-9 px-3" to={`/patients/${x.id}`}>{rel(x.relation)}: {patientName(patientById[x.id])}</Link></span>)}
        {can('patients.edit') && <button type="button" className="chip h-9 px-3 border line muted" onClick={() => setDialog('family')}><Plus size={14} />{T('Family', 'العيلة')}</button>}
        {ap && <button type="button" onClick={() => setDialog('approval')} className={`chip h-9 px-3 ${st.low ? 'chip-warn' : 'chip-ok'}`}>{T(`Approval: ${st.left} of ${ap.sessions_approved} left`, `الموافقة: باقي ${st.left} من ${ap.sessions_approved}`)}{ap.valid_to && ` · ${fmtDate(ap.valid_to, 'short')}`}</button>}
        {!ap && p.insurer_id && (can('insurance.manage') || can('billing.edit')) && <button type="button" className="chip chip-warn h-9 px-3" onClick={() => setDialog('approval')}>{T('No insurance approval', 'مفيش موافقة تأمين')}</button>}
        {!mineCases.length && can('clinical.edit') && <button type="button" className="chip h-9 px-3 border line muted" onClick={() => setDialog('case')}><Plus size={14} />{T('Another case', 'حالة تانية')}</button>}
        {!p.admin_note && note === null && can('patients.edit') && <button type="button" className="chip h-9 px-3 border line muted" onClick={() => setNote('')}><Plus size={14} />{T('Office note', 'ملاحظة إدارية')}</button>}
      </div>
      {mineCases.length > 0 && <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={T('Cases', 'الحالات')}>
        <button type="button" aria-pressed={caseId === 'all'} className={chipBtn(caseId === 'all')} onClick={() => setCase('all')}>{T('All cases', 'كل الحالات')}</button><button type="button" aria-pressed={caseId === ''} className={chipBtn(caseId === '')} onClick={() => setCase('')}>{T('First case', 'الحالة الأولى')}</button>
          {mineCases.map((c) => <button key={c.id} type="button" aria-pressed={caseId === c.id} className={`${chipBtn(caseId === c.id)} ${c.closed_on ? 'opacity-60' : ''}`} onClick={() => setCase(c.id)}>{c.title}{c.closed_on && T(' (closed)', ' (اتقفلت)')}</button>)}
        {can('clinical.edit') && <button type="button" className="chip h-9 px-3 border line muted" onClick={() => setDialog('case')}><Plus size={14} />{T('Another case', 'حالة تانية')}</button>}
        {mineCases.some((c) => c.id === caseId) && can('clinical.edit') && <button type="button" className="btn-ghost btn-sm" onClick={() => { const c = mineCases.find((x) => x.id === caseId); sync.update('patient_cases', c.id, { closed_on: c.closed_on ? null : today() }); }}>{mineCases.find((c) => c.id === caseId).closed_on ? T('Reopen this case', 'افتح الحالة تاني') : T('Close this case', 'اقفل الحالة')}</button>}</div>}
      {dialog === 'family' && <FamilyDialog p={p} family={family} onClose={() => setDialog(null)} />}
      {dialog === 'case' && <CaseDialog p={p} onClose={() => setDialog(null)} onDone={(id) => { setDialog(null); setCase(id); }} />}
      {dialog === 'approval' && <ApprovalDialog p={p} onClose={() => setDialog(null)} />}
      {dialog === 'intake' && <IntakeReview p={p} intake={intake} onClose={() => setDialog(null)} />}
    </div>
  );
}

function FamilyDialog({ p, family, onClose }) {
  const { patients, patientById } = useLookups(); const [f, setF] = useState({ id: '', relation: 'child' }); const [error, setError] = useState('');
  const skip = [p.id, ...family.map((x) => x.id)]; const same = patients.filter((x) => !skip.includes(x.id) && samePhone(x.phone, p.phone));
  const save = () => { if (!f.id) return setError(t('required')); if (!firstClick('family')) return; sync.insert('patient_links', { patient_id: p.id, related_id: f.id, relation: f.relation }); onClose(); };
  return (
    <Dialog title={T('Family', 'العيلة')} onClose={onClose} onSave={save}>
      {family.length > 0 && <ul className="divide-y line mb-4">{family.map((x) => <li key={x.link.id} className="py-2 flex items-center justify-between gap-2"><span>{rel(x.relation)} · {patientName(patientById[x.id])}</span><button type="button" className="btn-ghost btn-icon" aria-label={t('remove')} onClick={() => sync.softDelete('patient_links', x.link.id)}><Trash2 size={16} /></button></li>)}</ul>}
      <div className="space-y-3">{same.length > 0 && !f.id && <div><span className="label">{T('Same phone number', 'نفس رقم التليفون')}</span><div className="flex flex-wrap gap-1.5">{same.slice(0, 5).map((x) => <button key={x.id} type="button" className={chipBtn(false)} onClick={() => setF({ ...f, id: x.id })}>{patientName(x)}</button>)}</div></div>}
        <PatientPick patients={patients} exclude={skip} value={f.id} onChange={(id) => { setF({ ...f, id }); setError(''); }} error={error} label={T('Who', 'مين')} />
        <Select label={T(`To ${patientName(p)} they are`, `يقرب لـ ${patientName(p)} إيه`)} value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} options={opts(RELATIONS)} />
        <p className="hint">{T('You can then pay for the whole family at once, from the billing tab.', 'بعدها تقدر تدفع للعيلة كلها مرة واحدة من تبويب الحسابات.')}</p></div>
    </Dialog>
  );
}
function CaseDialog({ p, onClose, onDone }) {
  const [title, setTitle] = useState(''); const [error, setError] = useState('');
  return <Dialog title={T('Another case for this patient', 'حالة تانية لنفس المريض')} onClose={onClose} onSave={() => { if (!title.trim()) return setError(t('required')); if (!firstClick('case')) return; onDone(sync.insert('patient_cases', { patient_id: p.id, title: title.trim(), opened_on: today() }).id); }}>
    <Input label={T('Name it', 'اسم الحالة')} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} error={error} placeholder={T('Right shoulder', 'الكتف اليمين')} hint={T('Assessments, notes and the plan of each case stay apart. What is already on file stays in the first case.', 'تقييمات ونوت وخطة كل حالة بيفضلوا لوحدهم. اللي متسجل قبل كده بيفضل في الحالة الأولى.')} /></Dialog>;
}

export function ApprovalDialog({ p, onClose }) {
  const rows = useTable('insurance_approvals').filter((r) => r.patient_id === p.id).sort((a, b) => b.valid_from.localeCompare(a.valid_from)); const appts = useTable('appointments'); const files = useTable('patient_files').filter((f) => f.patient_id === p.id); const { insurers, insurerById } = useLookups(); const { can } = useApp(); const edit = can('insurance.manage') || can('billing.edit');
  const [f, setF] = useState({ insurer_id: p.insurer_id || '', approval_number: '', sessions_approved: 12, valid_from: today(), valid_to: '', file_id: '', note: '' }); const [error, setError] = useState(''); const [adding, setAdding] = useState(!rows.length && edit); const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const save = () => { const n = Number(f.sessions_approved); if (!Number.isInteger(n) || n < 1 || n > 500) return setError(t('between', { min: 1, max: 500 })); if (f.valid_to && f.valid_to < f.valid_from) return setError(T('The end is before the start', 'تاريخ النهاية قبل البداية')); if (!firstClick('approval')) return;
    sync.insert('insurance_approvals', { patient_id: p.id, insurer_id: f.insurer_id || null, approval_number: f.approval_number.trim() || null, sessions_approved: n, valid_from: f.valid_from, valid_to: f.valid_to || null, file_id: f.file_id || null, note: f.note.trim() || null }); setAdding(false); };
  return (
    <Dialog title={T('Insurance approvals', 'موافقات التأمين')} onClose={onClose} onSave={adding ? save : null}>
      {rows.map((r) => { const s = approvalState(r, appts, today()); return <div key={r.id} className="border-b line py-2.5 flex items-start justify-between gap-2"><div><div className="text-label title">{L(insurerById[r.insurer_id])} <span className="ltr muted">{r.approval_number}</span></div>
        <div className="text-body-s">{T(`${s.used} used, ${s.booked} booked, ${Math.max(0, s.left)} left of ${r.sessions_approved}`, `اتعمل ${s.used}، محجوز ${s.booked}، باقي ${Math.max(0, s.left)} من ${r.sessions_approved}`)}</div><div className="text-caption muted">{fmtDate(r.valid_from)} → {r.valid_to ? fmtDate(r.valid_to) : '—'}{s.expired && ` · ${T('ended', 'خلصت')}`}{r.note && ` · ${r.note}`}</div></div>
        {edit && <button type="button" className="btn-ghost btn-icon" aria-label={t('remove')} onClick={() => sync.softDelete('insurance_approvals', r.id)}><Trash2 size={16} /></button>}</div>; })}
      {edit && !adding && <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setAdding(true)}><Plus size={15} />{T('New approval', 'موافقة جديدة')}</button>}
      {adding && <div className="grid grid-cols-2 gap-3 mt-3">
        <Select label={t('insurer')} value={f.insurer_id} placeholder="—" onChange={set('insurer_id')} options={insurers.map((i) => ({ value: i.id, label: L(i) }))} /><Input label={T('Approval number', 'رقم الموافقة')} value={f.approval_number} dir="ltr" onChange={set('approval_number')} />
        <Input label={T('Sessions approved', 'عدد الجلسات')} type="number" min="1" max="500" value={f.sessions_approved} onChange={set('sessions_approved')} /><Input label={T('Starts', 'من يوم')} type="date" value={f.valid_from} onChange={set('valid_from')} />
        <Input label={T('Ends (optional)', 'لحد يوم (اختياري)')} type="date" value={f.valid_to} onChange={set('valid_to')} />{files.length > 0 && <Select label={T('The letter', 'خطاب الموافقة')} value={f.file_id} placeholder="—" onChange={set('file_id')} options={files.map((x) => ({ value: x.id, label: x.title }))} />}
        {error && <p className="error-text col-span-2" role="alert">{error}</p>}</div>}
    </Dialog>
  );
}

// ---------------------------------------------------------------- بيانات قبل الزيارة
/** زراير القائمة بس. النوافذ بتتفتح من الصفحة نفسها، لأن القائمة بتقفل مع أول ضغطة. */
export function PatientMenu({ onPick }) {
  const { can } = useApp();
  return <>{(can('patients.edit') || can('clinical.edit')) && <button type="button" className="menu-item" onClick={() => onPick('link')}><Copy size={17} />{T('Pre-visit form link', 'رابط بيانات قبل الزيارة')}</button>}
    {can('staff.manage') && can('patients.edit') && <button type="button" className="menu-item" onClick={() => onPick('merge')}><Copy size={17} />{T('Merge a duplicate file', 'دمج ملف مكرر')}</button>}</>;
}
export const PatientDialog = ({ which, ...rest }) => (which === 'merge' ? <MergeDialog {...rest} /> : <IntakeLinkDialog {...rest} />);
function IntakeLinkDialog({ p, onClose }) {
  const { clinic } = useApp(); const toast = useToast(); const [url, setUrl] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const make = async () => { setBusy(true); setError(''); try { setUrl(pageUrl(`intake/${await sync.direct('create_intake_link', { p_patient: p.id })}`)); } catch (e) { setError(directError(e)); } setBusy(false); };
  return (
    <>
      {!url && <Dialog title={T('Pre-visit form', 'بيانات قبل الزيارة')} onClose={onClose} onSave={make} busy={busy} saveLabel={T('Make the link', 'اعمل الرابط')}><p className="text-body">{T('A short form the patient fills at home: complaint, pain, illnesses, medicines and allergies. Opens once, for 7 days. A new link closes the old one.', 'أسئلة قصيرة المريض يملاها من بيته: الشكوى والألم والأمراض والأدوية والحساسية. الرابط بيتملي مرة واحدة وشغال 7 أيام، والجديد بيقفل القديم.')}</p>{error && <p className="error-text mt-3" role="alert">{error}</p>}</Dialog>}
      {url && <Dialog title={T('Pre-visit form', 'بيانات قبل الزيارة')} onClose={onClose}>
        <p className="text-body-s muted mb-3">{T('Opens once, for this patient only, for 7 days. A new link closes the old one.', 'للمريض ده بس، بيتملي مرة واحدة، وشغال 7 أيام. أي رابط جديد بيقفل القديم.')}</p><input className="field ltr mb-3" readOnly value={url} onFocus={(e) => e.target.select()} aria-label={T('Link', 'الرابط')} />
        <div className="flex flex-wrap gap-2"><button type="button" className="btn-secondary btn-md" onClick={async () => { await navigator.clipboard.writeText(url); toast(T('Copied', 'اتنسخ')); }}><Copy size={16} />{T('Copy', 'انسخ')}</button>
          <WaButton patient={p} kind="intake" className="btn-primary btn-md" text={T(`Hello ${firstName(p)}, please fill this short form before your visit to ${L(clinic)}: ${url}`, `أهلًا ${firstName(p)}، من فضلك املا البيانات دي قبل زيارتك لـ ${L(clinic)}: ${url}`)} /></div></Dialog>}
    </>
  );
}
export const INTAKE = [['complaint', 'What brings you to us?', 'بتشتكي من إيه؟', 3], ['since', 'Since when?', 'من إمتى؟', 1], ['worse', 'What makes it worse?', 'إيه اللي بيزوّد الألم؟', 2], ['better', 'What eases it?', 'إيه اللي بيريّحه؟', 2], ['goal', 'What do you want to get back to?', 'نفسك ترجع تعمل إيه؟', 2],
  ['chronic_conditions', 'Chronic illnesses (pressure, sugar, heart…)', 'أمراض مزمنة (ضغط، سكر، قلب…)', 2], ['past_surgeries', 'Operations', 'عمليات قبل كده', 2], ['medications', 'Medicines you take', 'أدوية بتاخدها', 2], ['allergies', 'Allergies', 'حساسية من أي حاجة', 2]];
function IntakeReview({ p, intake, onClose }) {
  const { me, can } = useApp(); const h = useRow('medical_history', p.id); const toast = useToast(); const d = intake.data || {}; const HIST = ['chronic_conditions', 'past_surgeries', 'medications', 'allergies'];
  const done = () => sync.update('intake_links', intake.id, { reviewed_at: new Date().toISOString(), reviewed_by: me.id });
  const apply = () => {
    if (!firstClick('intake')) return; const patch = {};
    // اللي كتبه الأخصائي بيفضل، وكلام المريض بيتزاد تحته
    for (const k of HIST) if (d[k]?.trim() && !(h?.[k] || '').includes(d[k].trim())) patch[k] = [h?.[k], d[k].trim()].filter(Boolean).join('\n');
    if (can('clinical.edit') && Object.keys(patch).length) { if (h) sync.update('medical_history', p.id, patch); else sync.insert('medical_history', { patient_id: p.id, ...patch }); }
    if (can('patients.edit') && !p.emergency_contact_name && d.emergency_name) sync.update('patients', p.id, { emergency_contact_name: d.emergency_name, emergency_contact_phone: d.emergency_phone || null });
    done(); toast(t('saved')); onClose();
  };
  return (
    <Dialog title={T('What the patient wrote', 'اللي المريض كتبه')} onClose={onClose} onSave={apply} saveLabel={can('clinical.edit') ? T('Add to the file', 'ضيفه للملف') : T('Reviewed', 'راجعته')}>
      <p className="text-caption muted mb-3">{fmtDateTime(intake.submitted_at)}</p>
      <dl className="space-y-3">{d.pain != null && <div><dt className="text-caption muted">{T('Pain out of 10', 'الألم من 10')}</dt><dd className="title">{d.pain}/10</dd></div>}{INTAKE.filter((q) => d[q[0]]).map((q) => <div key={q[0]}><dt className="text-caption muted">{nm(q)}</dt><dd className="text-body whitespace-pre-line" dir="auto">{d[q[0]]}</dd></div>)}
        {d.emergency_name && <div><dt className="text-caption muted">{t('emergency_contact')}</dt><dd>{d.emergency_name} <span className="ltr">{d.emergency_phone}</span></dd></div>}</dl>
      <p className="hint mt-4">{T('Illnesses, operations, medicines and allergies are added under what is already in the medical history.', 'الأمراض والعمليات والأدوية والحساسية بيتزادوا تحت المكتوب في التاريخ المرضي.')}</p>
    </Dialog>
  );
}

// ---------------------------------------------------------------- دمج ملف مكرر
function MergeDialog({ p, onClose }) {
  const { patients, patientById, staffById } = useLookups(); const merges = useTable('patient_merges').filter((m) => m.kept_id === p.id && !m.undone_at); const nav = useNavigate(); const toast = useToast(); const [other, setOther] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const same = patients.filter((x) => x.id !== p.id && (samePhone(x.phone, p.phone) || (p.national_id && x.national_id === p.national_id))); const o = patientById[other];
  const run = async (fn, args, msg) => { setBusy(true); setError(''); try { await sync.direct(fn, args); await sync.settle(); toast(msg); onClose(); nav(`/patients/${p.id}`); } catch (e) { setError(directError(e)); } setBusy(false); };
  return (
      <Dialog title={T('Merge a duplicate file', 'دمج ملف مكرر')} onClose={onClose}>
        {merges.map((m) => <div key={m.id} className="flex items-center justify-between gap-2 border-b line pb-3 mb-3"><span className="text-body-s">{T('Merged', 'اتدمج')} {fmtDate(m.created_at)} · {personName(staffById[m.merged_by])}</span><ConfirmButton className="btn-secondary btn-sm" disabled={busy} message={T('Separate the two files again?', 'نرجّع الملفين زي ما كانوا؟')} onConfirm={() => run('undo_merge', { p_merge: m.id }, T('Separated', 'اترجّعوا'))}><Undo2 size={15} />{T('Undo', 'رجّعه')}</ConfirmButton></div>)}
        <p className="text-body mb-3">{T('This file stays:', 'الملف ده هيفضل:')} <b>{patientName(p)}</b> <span className="ltr muted">{p.file_number}</span></p>
        {same.length > 0 && !other && <div className="mb-3"><span className="label">{T('Same phone or ID', 'نفس التليفون أو البطاقة')}</span><div className="flex flex-wrap gap-1.5">{same.slice(0, 6).map((x) => <button key={x.id} type="button" className={chipBtn(false)} onClick={() => setOther(x.id)}>{patientName(x)} · <span className="ltr">{x.file_number}</span></button>)}</div></div>}
        <PatientPick patients={patients} exclude={[p.id]} value={other} onChange={setOther} label={T('The duplicate', 'الملف المكرر')} />
        {o && <div className="mt-4 space-y-3"><p className="chip chip-warn whitespace-normal h-auto py-2">{T(`Visits, notes, files, invoices and payments of ${patientName(o)} (${o.file_number}) move here, and that file disappears. You can undo it.`, `مواعيد ونوت وملفات وفواتير ودفعات ${patientName(o)} (${o.file_number}) هتتنقل هنا، والملف التاني هيختفي. وتقدر ترجّعه.`)}</p>
          <ConfirmButton className="btn-danger btn-md" disabled={busy} message={T('Are these the same person?', 'متأكد إن الاتنين نفس الشخص؟')} onConfirm={() => run('merge_patients', { p_keep: p.id, p_drop: o.id }, T('Merged', 'اتدمجوا'))}>{T('Merge', 'ادمج')}</ConfirmButton></div>}
        {error && <p className="error-text mt-3" role="alert">{error}</p>}</Dialog>
  );
}
