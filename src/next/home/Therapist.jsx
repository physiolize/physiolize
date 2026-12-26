// شاشة الأخصائي: المريض اللي قدامه دلوقتي، وزرار واحد. النوت 3 لمسات وتوقيع.
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { getLang, L, t } from '../../lib/i18n.js';
import { addDays, age, arCount, fmtDate, fmtTime, localDateOf, patientName, personName, today } from '../../lib/format.js';
import { showVisitDone } from '../../lib/visits.js';
import { MyAdvancesNotice } from '../../components/Advance.jsx';
import { useFlowSteps, useNow } from '../../components/VisitFlow.jsx';
import { StatusChip, TextArea, firstClick, useToast } from '../../components/ui.jsx';
import { clearAutosave, readAutosave, useAutosave, useSafety } from '../../pages/Clinical.jsx';
import { activePlan } from '../parts.jsx';
import { useSheet } from '../visit.jsx';
import { exerciseName, T } from '../catalog.js';
import { Card, Clock, HomeHead, Task } from './parts.jsx';
import { dayTitle, since, useVisits } from './day.jsx';

// أجهزة ما بتتعملش مع احتياط معيّن. بتتقفل هنا بس، واللي شايف غير كده يكتبها من النوت الكاملة.
const NOT_WITH = { pacemaker: /tens|interfer|electr|magnet|shock|كهرب|متداخل|مغناط|تصادم/i, pregnancy: /shock|magnet|traction|تصادم|مغناط|شد/i, cancer: /ultraso|laser|shock|magnet|صوت|ليزر|تصادم|مغناط/i, dvt: /ultraso|shock|hot|صوت|تصادم|ساخن/i, anticoagulants: /needl|shock|إبر|تصادم/i, metal_implant: /magnet|مغناط/i, osteoporosis: /traction|الشد/i };
const blockedBy = (m, flags) => flags.find((f) => NOT_WITH[f]?.test(`${m.name_en} ${m.name_ar}`));

/** آخر نوت اتقفلت للمريض، والخطة الشغالة، وترتيب الجلسة. */
export function usePatientBrief(pid, caseId = '') {
  const sessions = useTable('treatment_sessions'); const plans = useTable('treatment_plans'); const appts = useTable('appointments'); const { modalityById } = useLookups();
  return useMemo(() => {
    const last = sessions.filter((s) => s.patient_id === pid && s.status !== 'draft' && (s.case_id || '') === (caseId || '')).sort((a, b) => b.session_date.localeCompare(a.session_date) || String(b.created_at).localeCompare(String(a.created_at)))[0];
    const plan = activePlan(plans, pid, caseId || ''); const total = plan?.visits_per_week && plan?.weeks ? plan.visits_per_week * plan.weeks : null;
    const done = appts.filter((a) => a.patient_id === pid && a.status === 'completed' && (!plan || !total || localDateOf(a.starts_at) >= localDateOf(plan.created_at))).length;
    const did = last ? [...(last.modality_ids || []).map((id) => L(modalityById[id])), ...(last.exercises || []).map(exerciseName)].filter(Boolean) : [];
    return { last, plan, pain: last ? last.pain_after ?? last.pain_before : null, did, nth: total ? T(`session ${done + 1} of ${total}`, `جلسة ${done + 1} من ${total}`) : done ? T(`session ${done + 1}`, `الجلسة رقم ${done + 1}`) : T('first time', 'أول مرة') };
  }, [sessions, plans, appts, modalityById, pid, caseId]);
}

const Act = ({ on, off, why, children, onClick }) => (
  <button type="button" aria-pressed={on} disabled={off} title={why} onClick={onClick}
    className={`min-h-11 px-4 rounded-full border text-label ${on ? 'bg-brand-600 border-brand-600 text-white' : off ? 'border-ink-200 text-ink-500 line-through opacity-70' : 'border-ink-300'}`}>{children}</button>);

/** نوت الجلسة السريعة: ألم، عملت إيه، ملاحظة لو فيه، وتوقيع. */
export function SessionSheet({ a, onClose }) {
  const { me, clinic } = useApp(); const { patientById, modalities } = useLookups(); const toast = useToast(); const nav = useNavigate(); const p = patientById[a.patient_id]; const { items, flags } = useSafety(a.patient_id); const brief = usePatientBrief(a.patient_id, a.case_id);
  const key = `${me?.id}:session:${a.patient_id}:${a.id}`; const planned = (brief.plan?.exercises || []).filter((x) => x.name || x.k); const lastDid = brief.last?.modality_ids || [];
  const [f, setF] = useState(() => readAutosave(key) || { note_format: 'free', note_type: 'daily', free_text: '', pain_before: null, pain_after: null, subjective: '', objective: '', assessment: '', plan: '', exercises: (brief.last?.exercises?.length ? brief.last.exercises : planned).slice(0, 12), appointment_id: a.id, session_date: localDateOf(a.starts_at),
    modality_ids: lastDid.filter((id) => { const m = modalities.find((x) => x.id === id); return m?.active !== false && !(m && blockedBy(m, flags)); }) });
  const [error, setError] = useState(''); useAutosave(key, f, true);
  const list = modalities.filter((m) => m.active !== false).sort((x, y) => (f.modality_ids || []).includes(y.id) - (f.modality_ids || []).includes(x.id) || lastDid.includes(y.id) - lastDid.includes(x.id)); const [all, setAll] = useState(false); const show = all ? list : list.slice(0, Math.max(8, lastDid.length));
  const moves = [...new Map([...(brief.last?.exercises || []), ...planned].map((x) => [x.k || x.name, x])).values()].slice(0, 14); const has = (x) => (f.exercises || []).some((y) => (y.k || y.name) === (x.k || x.name));
  const asks = !!me?.needs_cosign && !!clinic?.cosign_enabled; const Back = getLang() === 'ar' ? ArrowRight : ArrowLeft;
  const sign = () => {
    if (f.pain_before == null) return setError(T('Pick the pain first, even if it is zero.', 'اختار الألم الأول، حتى لو صفر.'));
    if (!firstClick('sheet', 2500)) return undefined;
    const did = [...(f.modality_ids || []).map((id) => L(modalities.find((m) => m.id === id))), ...(f.exercises || []).map(exerciseName)].filter(Boolean);
    const auto = [T(`Pain ${f.pain_before}/10${brief.pain != null ? ` (was ${brief.pain})` : ''}.`, `الألم ${f.pain_before} من 10${brief.pain != null ? ` (كان ${brief.pain})` : ''}.`), did.length && `${T('Done', 'اتعمل')}: ${did.join('، ')}.`].filter(Boolean).join(' ');
    sync.insert('treatment_sessions', { patient_id: a.patient_id, appointment_id: a.id, session_date: localDateOf(a.starts_at), note_format: 'free', note_type: 'daily', free_text: f.free_text?.trim() || auto, pain_before: f.pain_before, pain_after: null,
      modality_ids: f.modality_ids || [], exercises: (f.exercises || []).filter((x) => x.name || x.k), status: 'signed', author_id: me?.id, ...(a.case_id ? { case_id: a.case_id } : {}) });
    clearAutosave(key); showVisitDone(a); toast(asks ? T('Sent for approval. Reception will do the bill.', 'اتبعتت للاعتماد، والريسبشن هيحاسب المريض') : T('Signed. Reception will do the bill.', 'اتوقّعت، والريسبشن هيحاسب المريض')); onClose(true); return undefined;
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={T('Session', 'الجلسة')} className="fixed inset-0 z-50 bg-surface flex flex-col sm:bg-black/40 sm:items-center sm:justify-center sm:p-4">
      <div className="flex-1 sm:flex-none min-h-0 w-full sm:max-w-xl sm:max-h-[92vh] bg-surface sm:rounded-panel sm:shadow-lifted flex flex-col">
        <div className="flex items-center gap-1 ps-2 pe-4 py-3 border-b line"><button type="button" className="btn-ghost btn-icon" aria-label={t('back')} onClick={() => onClose(false)}><Back size={20} /></button><div className="min-w-0"><h2 className="text-title-3 title truncate">{patientName(p)}</h2><p className="text-caption muted">{[p?.date_of_birth && t('age_years', { n: age(p.date_of_birth) }), brief.nth].filter(Boolean).join('، ')}</p></div></div>
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-6">
          {items.length > 0 && <div role="note" className="rounded-field bg-bad-50 text-bad-700 dark:bg-[#3a1620] dark:text-bad-100 px-3.5 py-2.5 text-body-s">{items.join('، ')}</div>}
          <div><h3 className="text-title-3 title mb-2">{T('Pain today', 'الألم النهارده')} {brief.pain != null && <span className="text-body-s muted font-normal">{T(`was ${brief.pain}`, `كان ${brief.pain}`)}</span>}</h3>
            <div role="group" aria-label={T('Pain from zero to ten', 'الألم من صفر لعشرة')} className="grid grid-cols-6 sm:grid-cols-11 gap-2">{Array.from({ length: 11 }, (_, n) => <button key={n} type="button" aria-pressed={f.pain_before === n} className={`h-11 rounded-field border text-label tabular ${f.pain_before === n ? 'bg-brand-600 border-brand-600 text-white' : 'border-ink-300'}`} onClick={() => { setF({ ...f, pain_before: n }); setError(''); }}>{n}</button>)}</div>
            {error && <p className="error-text mt-2" role="alert">{error}</p>}</div>
          <div><h3 className="text-title-3 title mb-2">{T('What did you do?', 'عملت إيه؟')} {lastDid.length > 0 && <span className="text-body-s muted font-normal">{T('ticked like last time', 'متعلّم زي المرة اللي فاتت')}</span>}</h3>
            <div className="flex flex-wrap gap-2">{show.map((m) => { const why = blockedBy(m, flags); const on = (f.modality_ids || []).includes(m.id); return <Act key={m.id} on={on} off={!!why} why={why ? t(`prec_${why}`) : undefined} onClick={() => setF({ ...f, modality_ids: on ? f.modality_ids.filter((x) => x !== m.id) : [...(f.modality_ids || []), m.id] })}>{L(m)}</Act>; })}{!all && list.length > show.length && <button type="button" className="btn-ghost btn-md" onClick={() => setAll(true)}>{T('More', 'الباقي')}</button>}</div></div>
          {moves.length > 0 && <div><h3 className="text-title-3 title mb-2">{t('exercises')}</h3><div className="flex flex-wrap gap-2">{moves.map((x) => <Act key={x.k || x.name} on={has(x)} onClick={() => setF({ ...f, exercises: has(x) ? f.exercises.filter((y) => (y.k || y.name) !== (x.k || x.name)) : [...(f.exercises || []), x] })}>{exerciseName(x)}</Act>)}</div></div>}
          <TextArea label={T('A note, if there is one', 'ملاحظة، لو فيه')} rows={2} value={f.free_text} onChange={(e) => setF({ ...f, free_text: e.target.value })} />
          <button type="button" className="btn-ghost btn-sm" onClick={() => { onClose(false); nav(`/patients/${a.patient_id}/session/new?appt=${a.id}`); }}>{T('Open the full note', 'افتح النوت الكاملة')}</button>
        </div>
        <div className="p-4 border-t line"><button type="button" className="btn-primary btn-lg w-full" onClick={sign}>{asks ? T('Send for approval and finish', 'ابعتها للاعتماد وخلّص الجلسة') : T('Sign and finish the session', 'وقّع وخلّص الجلسة')}</button></div>
      </div>
    </div>, document.body);
}

/** «ابدأ»: الزيارة بتبدأ، والشيت الصح بيفتح على طول (جلسة أو تقييم). */
function useStart(a, onSheet) {
  const sheets = useSheet(); const nav = useNavigate(); const step = useFlowSteps(a); const { main } = sheets(a); const fresh = main.to.includes('/new');
  return { main, fresh, go: () => { if (!a.started_at) step.start(); if (main.kind === 'session' && fresh) onSheet(a); else nav(main.to); } };
}
function RestRow({ s, onSheet }) {
  const { patientById, serviceById } = useLookups(); const { a } = s; const { main, fresh, go } = useStart(a, onSheet); const nav = useNavigate(); const missing = a.status === 'completed' && fresh;
  return (
    <li className="flex items-center gap-3 min-h-14 py-2 border-t line first:border-t-0"><span className="w-16 muted tabular time text-body-s">{fmtTime(a.starts_at)}</span><div className="flex-1 min-w-0"><Link to={`/patients/${a.patient_id}`} className="block text-label title truncate hover:underline">{patientName(patientById[a.patient_id])}</Link><span className="block text-caption muted truncate">{s.key === 'waiting' ? s.text : L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}</span></div>
      {missing ? <button type="button" className="btn-secondary btn-sm !h-10" onClick={() => (main.kind === 'session' ? onSheet(a) : nav(main.to))}>{main.kind === 'session' ? T('Write the note', 'اكتب النوت') : main.label}</button>
        : ['waiting', 'in'].includes(s.key) ? <button type="button" className="btn-secondary btn-sm !h-10" onClick={go}>{s.key === 'in' ? T('Continue', 'كمّل') : T('Start', 'ابدأ')}</button>
          : <StatusChip tone={s.tone}>{['package', 'bill', 'paid', 'due', 'done'].includes(s.key) ? T('Finished', 'خلصت') : s.text}</StatusChip>}</li>
  );
}
function NowCard({ st, onSheet }) {
  const { patientById, serviceById } = useLookups(); const { a } = st; const p = patientById[a.patient_id]; const { items } = useSafety(a.patient_id); const brief = usePatientBrief(a.patient_id, a.case_id); const { main, fresh, go } = useStart(a, onSheet);
  return (
    <Card>
      <div className="flex items-center gap-2 mb-2"><StatusChip tone={st.key === 'in' ? 'ok' : st.tone}>{st.key === 'in' ? T(`With you ${since(a.started_at)}`, `معاك ${since(a.started_at)}`) : st.key === 'waiting' ? T(`Arrived ${since(a.arrived_at || a.starts_at)}`, `حضر ${since(a.arrived_at || a.starts_at)}`) : st.late ? st.text : T('Next', 'اللي جاي')}</StatusChip><span className="ms-auto muted time tabular">{fmtTime(a.starts_at)}</span></div>
      <Link to={`/patients/${a.patient_id}`} className="block text-title-2 title hover:underline">{patientName(p)}</Link>
      <p className="text-body-s muted">{[p?.date_of_birth && t('age_years', { n: age(p.date_of_birth) }), brief.nth, L(serviceById[a.service_id])].filter(Boolean).join('، ')}</p>
      {p?.status === 'on_hold' && <p className="chip chip-bad mt-3 whitespace-normal">{t('clinical_hold_note')}</p>}
      {items.length > 0 && <p role="note" className="rounded-field bg-bad-50 text-bad-700 dark:bg-[#3a1620] dark:text-bad-100 px-3 py-2 mt-3 text-body-s">{items.join('، ')}</p>}
      {brief.last && <p className="text-body mt-3"><span className="muted">{T('Last time:', 'المرة اللي فاتت:')}</span> {[brief.pain != null && T(`pain ${brief.pain}/10`, `ألم ${brief.pain} من 10`), brief.did.slice(0, 4).join('، ')].filter(Boolean).join('، ') || fmtDate(brief.last.session_date)}</p>}
      <button type="button" className="btn-primary btn-lg w-full mt-4" onClick={go}>{main.kind === 'session' ? (fresh ? (a.started_at ? T('Continue the session', 'كمّل الجلسة') : T('Start the session', 'ابدأ الجلسة')) : main.label) : main.label}</button>
    </Card>
  );
}

export default function Therapist() {
  const { me, can, clinic } = useApp(); const { patientById, staffById } = useLookups(); const visits = useVisits(); const sheets = useSheet(); const now = useNow(); const [sheet, setSheet] = useState(null);
  const sessions = useTable('treatment_sessions'); const assessments = useTable('assessments'); const discharges = useTable('discharges'); const staffRows = useTable('appointment_staff'); const plans = useTable('treatment_plans');
  const co = useMemo(() => new Set(staffRows.filter((r) => !r.deleted_at && r.membership_id === me?.id).map((r) => r.appointment_id)), [staffRows, me]);
  const states = visits.on(today()).filter((a) => (a.therapist_id === me?.id || co.has(a.id)) && !['cancelled', 'requested'].includes(a.status)).map(visits.stateOf);
  // اللي معايا، وبعده اللي مستني، وبعده أقرب ميعاد لسه ما فاتش بزيادة
  const cur = states.find((s) => s.key === 'in') || states.find((s) => s.key === 'waiting') || states.find((s) => s.key === 'booked' && new Date(s.a.ends_at) > new Date(now) - 1800000);
  const rest = states.filter((s) => s !== cur); const mine = (r) => r.author_id === me?.id; const noted = new Set(sessions.map((s) => s.appointment_id).filter(Boolean));
  const back = [...sessions.filter((s) => mine(s) && s.status === 'draft' && s.review_comment).map((s) => ({ id: s.id, r: s, to: `/sessions/${s.id}`, what: T('a note', 'نوت') })), ...assessments.filter((s) => mine(s) && s.status === 'draft' && s.review_comment).map((s) => ({ id: s.id, r: s, to: `/assessments/${s.id}`, what: T('an assessment', 'تقييم') })), ...discharges.filter((d) => mine(d) && d.status === 'returned').map((d) => ({ id: d.id, r: d, to: `/patients/${d.patient_id}/discharge`, what: T('an end of treatment', 'إنهاء علاج') }))];
  const drafts = [...sessions.filter((s) => mine(s) && s.status === 'draft' && !s.review_comment).map((s) => [s, `/sessions/${s.id}`]), ...assessments.filter((s) => mine(s) && s.status === 'draft' && !s.review_comment).map((s) => [s, `/assessments/${s.id}`])];
  const missing = visits.all.filter((a) => a.therapist_id === me?.id && ['checked_in', 'completed'].includes(a.status) && !noted.has(a.id) && localDateOf(a.starts_at) < today() && localDateOf(a.starts_at) >= addDays(today(), -14)).filter((a) => sheets(a).main.to.includes('/new')).sort((x, y) => y.starts_at.localeCompare(x.starts_at));
  const hand = plans.filter((x) => x.therapist_id === me?.id && !x.acknowledged_at && !x.deleted_at && x.status === 'active' && x.author_id !== me?.id);
  const waiting = me?.needs_cosign && clinic?.cosign_enabled ? sessions.filter((s) => mine(s) && s.status === 'awaiting_cosign').length : 0;
  return (
    <div className="max-w-2xl mx-auto lg:mx-0 lg:max-w-5xl">
      <HomeHead title={T('My day', 'يومي')} subtitle={`${personName(me)}، ${dayTitle(today())}`} side={<Clock />} />
      <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-5 items-start">
        <div className="space-y-4">
          <MyAdvancesNotice />
          {back.map((x) => <section key={x.id} className="panel p-4 !bg-warn-50 dark:!bg-[#3a2e12] flex items-center gap-3"><div className="flex-1 min-w-0"><div className="text-label title">{T(`${patientName(patientById[x.r.patient_id])}: ${x.what} came back`, `رجعتلك ${x.what} ${patientName(patientById[x.r.patient_id])}`)}</div><p className="text-body-s text-warn-700 dark:text-warn-400" dir="auto">{x.r.review_comment}</p></div><Link className="btn-secondary btn-md" to={x.to}>{T('Finish it', 'كمّلها')}</Link></section>)}
          {cur ? <NowCard key={cur.a.id} st={cur} onSheet={setSheet} /> : <Card className="text-center"><h2 className="text-title-3 title">{states.length ? T('Your day is done', 'يومك خلص') : T('No visits today', 'مفيش مواعيد النهارده')}</h2><p className="muted mt-1">{drafts.length + missing.length ? T('A few notes are still missing.', 'فاضل كام نوت بس.') : T('Nothing is missing.', 'مفيش حاجة ناقصة.')}</p></Card>}
        </div>
        <div className="space-y-4">
          {rest.length > 0 && <Card title={T('The rest of your day', 'باقي يومك')} tight><ul>{rest.map((s) => <RestRow key={s.a.id} s={s} onSheet={setSheet} />)}</ul></Card>}
          {drafts.length + missing.length > 0 && <Card title={T('Notes to finish', 'نوتات ناقصة')} tight><ul>{drafts.slice(0, 6).map(([s, to]) => <Task key={s.id} title={patientName(patientById[s.patient_id])} detail={T('Not signed yet', 'لسه ما اتوقّعتش')} button={T('Finish it', 'كمّلها')} to={to} />)}{missing.slice(0, 6).map((a) => <Task key={a.id} title={patientName(patientById[a.patient_id])} detail={fmtDate(a.starts_at, 'short')} button={sheets(a).main.kind === 'session' ? T('Write it', 'اكتبها') : sheets(a).main.label} {...(sheets(a).main.kind === 'session' ? { onClick: () => setSheet(a) } : { to: sheets(a).main.to })} />)}</ul></Card>}
          {waiting > 0 && <p className="chip chip-warn">{T(`${waiting} of your notes wait for approval`, `${arCount(waiting, 'نوت', 'نوتتين', 'نوتات', 'نوت')} مستنية الاعتماد`)}</p>}
          {can('clinical.edit') && hand.length > 0 && <Card title={t('handoff_waiting')} tight><ul>{hand.map((h) => <Task key={h.id} title={patientName(patientById[h.patient_id])} detail={personName(staffById[h.author_id])} button={t('open')} to={`/patients/${h.patient_id}?tab=plan`} />)}</ul></Card>}
        </div>
      </div>
      {sheet && <SessionSheet a={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
