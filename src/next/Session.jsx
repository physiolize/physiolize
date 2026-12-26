// نوت الجلسة الجديدة: الجلسات اللي فاتت قدامك، والتمارين اللي اتعملت، وقياس سريع، ونوت تقدم.
import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Lock, CheckCircle2, ChevronDown, ListChecks, Ruler, TrendingUp } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { showVisitDone, visitOfNote } from '../lib/visits.js';
import { t, L } from '../lib/i18n.js';
import { personName, fmtDate, fmtTime, today, localDateOf } from '../lib/format.js';
import { PageHead, Empty, Input, Select, PainScale, ConfirmButton, useToast, showFirstError, firstClick } from '../components/ui.jsx';
import { SafetyBanner, useAutosave, readAutosave, clearAutosave, ReviewComment, NoteHeader, CosignBar } from '../pages/Clinical.jsx';
import { MEASURES, readChange } from '../lib/measures.js';
import { series } from './series.js';
import { PhraseArea, CasePanel, Addenda, activePlan, useSaveShortcut, chipBtn } from './parts.jsx';
import { ExerciseEditor } from './exercises.jsx';
import { QuickMeasure, remeasureDue } from './Progress.jsx';
import { latestAssessment } from './Assessment.jsx';
import { dose, exerciseName, T, GOAL_STATUS, nm } from './catalog.js';

export const SOAP = [['subjective', 'subjective'], ['objective', 'objective'], ['assessment', 'soap_assessment'], ['plan', 'soap_plan']];

function LastNotes({ notes, staffById, onCopy, disabled }) {
  const [open, setOpen] = useState(() => (window.innerWidth >= 768 ? notes[0]?.id : null));
  if (!notes.length) return null;
  return (
    <section className="panel panel-pad">
      <h2 className="text-title-3 title mb-2">{T('Last sessions', 'الجلسات اللي فاتت')}</h2>
      <ul className="divide-y line">
        {notes.map((n) => (
          <li key={n.id} className="py-2">
            <button type="button" className="w-full flex items-center gap-2 text-start" aria-expanded={open === n.id} onClick={() => setOpen(open === n.id ? null : n.id)}>
              <span className="text-label title flex-1">{fmtDate(n.session_date)} · {personName(staffById[n.author_id])}</span>
              {n.pain_before != null && <span className="chip chip-grey tabular">{t('pain_score')} {n.pain_before}{n.pain_after != null ? T(` → ${n.pain_after}`, ` ← ${n.pain_after}`) : ''}</span>}
              <ChevronDown size={16} className={`muted ${open === n.id ? 'rotate-180' : ''}`} />
            </button>
            {open === n.id && (
              <div className="mt-2 space-y-1.5 text-body-s">
                {n.note_format === 'free' ? <p className="whitespace-pre-line" dir="auto">{n.free_text}</p>
                  : SOAP.filter(([k]) => n[k]).map(([k, lb]) => <p key={k}><b><bdi>{t(lb)}</bdi></b><br /><bdi className="whitespace-pre-line">{n[k]}</bdi></p>)}
                {(n.exercises || []).length > 0 && <p><b>{t('exercises')}:</b> {n.exercises.map((x) => `${exerciseName(x)} (${dose(x)})`).join('، ')}</p>}
                {!disabled && <button type="button" className="btn-secondary btn-sm mt-1" onClick={() => onCopy(n)}>{T('Copy into this note', 'انسخها في النوت دي')}</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** جدول التمارين: صف لكل تمرين، وعمود لكل جلسة من آخر 4، والنهارده. */
export function Flowsheet({ notes, current, title }) {
  const cols = [...notes].filter((n) => (n.exercises || []).length).slice(0, 4).reverse();
  const names = [...new Map([...cols.flatMap((c) => c.exercises), ...(current || [])].map((x) => [x.k || x.name, x])).values()];
  if (!cols.length || !names.length) return null;
  const cell = (list, x) => { const r = (list || []).find((y) => (y.k || y.name) === (x.k || x.name)); return r ? dose(r) || '✓' : '—'; };
  return (
    <div className="mt-4">
      {title && <h3 className="text-label title mb-2">{title}</h3>}
      <div className="overflow-x-auto"><table className="w-full text-body-s border-collapse">
        <thead><tr className="muted text-caption"><th className="text-start py-1.5 pe-3">{t('exercise_name')}</th>{cols.map((c) => <th key={c.id} className="text-start px-2 whitespace-nowrap">{fmtDate(c.session_date, 'short')}</th>)}{current && <th className="text-start px-2">{t('today')}</th>}</tr></thead>
        <tbody>{names.map((x) => <tr key={x.k || x.name} className="border-t line"><td className="py-2 pe-3 title">{exerciseName(x)}</td>{cols.map((c) => <td key={c.id} className="px-2 whitespace-nowrap">{cell(c.exercises, x)}</td>)}{current && <td className="px-2 whitespace-nowrap font-semibold">{cell(current, x)}</td>}</tr>)}</tbody>
      </table></div>
    </div>
  );
}

/** نص نوت التقدم من القياسات والأهداف المسجلة، مش من تخمين. */
export function progressText({ measurements, assessment, sessions, visits }) {
  const groups = new Map();
  for (const m of measurements) { if (!MEASURES[m.measure_code] || m.score == null) continue; const s = series(m); if (!groups.has(s.key)) groups.set(s.key, { label: s.label, code: m.measure_code, rows: [] }); groups.get(s.key).rows.push(m); }
  const word = { better: T('better', 'تحسّن'), worse: T('worse', 'تراجع'), unclear: T('no clear change', 'من غير تغيير واضح') };
  const lines = [...groups.values()].filter((g) => g.rows.length > 1).map((g) => {
    const r = g.rows.sort((a, b) => a.taken_on.localeCompare(b.taken_on)); const x = Number(r[0].score); const y = Number(r[r.length - 1].score);
    return `• ${L(MEASURES[g.code])}${g.label ? ` (${g.label})` : ''}: ${T(`from ${x} to ${y}`, `من ${x} إلى ${y}`)} — ${word[readChange(g.code, x, y)]}`;
  });
  const first = assessment?.pain_score ?? sessions.at(-1)?.pain_before; const last = sessions[0]?.pain_after ?? sessions[0]?.pain_before;
  return {
    objective: [T(`Sessions attended: ${visits}`, `عدد الجلسات: ${visits}`), first != null && last != null && T(`Pain: from ${first}/10 to ${last}/10`, `الألم: من ${first}/10 إلى ${last}/10`), ...lines].filter(Boolean).join('\n'),
    assessment: (assessment?.answers?.x_problems || []).flatMap((p) => (p.goals || []).map((g) => `• ${g.text}: ${nm(GOAL_STATUS.find((s) => s[0] === (g.status || 'open')))}`)).join('\n'),
  };
}

export default function Session() {
  const { id: patientParam, noteId } = useParams();
  const [params] = useSearchParams();
  const existing = useRow('treatment_sessions', noteId);
  const pid = existing?.patient_id || patientParam;
  const patient = useRow('patients', pid);
  const appts = useTable('appointments');
  const all = useTable('treatment_sessions');
  const plans = useTable('treatment_plans');
  const assessments = useTable('assessments');
  const measurements = useTable('measurements');
  const { modalities, staffById, serviceById } = useLookups();
  const { me, can } = useApp();
  const nav = useNavigate();
  const toast = useToast();

  const mine = useMemo(() => appts.filter((a) => a.patient_id === pid && ['checked_in', 'completed', 'scheduled'].includes(a.status)).sort((a, b) => b.starts_at.localeCompare(a.starts_at)).slice(0, 20), [appts, pid]);
  // الحالة: من الرابط، أو من الميعاد اللي النوت بتتكتب عليه
  const apptCase = appts.find((a) => a.id === (existing?.appointment_id || params.get('appt')))?.case_id;
  const caseId = (existing ? existing.case_id : params.get('case') || apptCase) || '';
  const past = useMemo(() => all.filter((s) => s.patient_id === pid && (s.case_id || '') === caseId && s.id !== noteId && s.status !== 'draft' && (!existing || s.session_date <= existing.session_date))
    .sort((a, b) => b.session_date.localeCompare(a.session_date) || String(b.created_at).localeCompare(String(a.created_at))), [all, pid, noteId, existing, caseId]);
  const plan = useMemo(() => activePlan(plans, pid, caseId), [plans, pid, caseId]);
  const lastA = useMemo(() => latestAssessment(assessments.filter((x) => (x.case_id || '') === caseId), pid), [assessments, pid, caseId]);
  const myMeasures = useMemo(() => measurements.filter((m) => m.patient_id === pid), [measurements, pid]);
  const draftKey = `${me?.id}:session:${noteId || `${pid}:${params.get('appt') || ''}`}`;
  const [f, setF] = useState(() => {
    const saved = readAutosave(draftKey, existing?.updated_at);
    if (saved || existing) return { note_type: 'daily', exercises: [], ...(saved || existing) };
    const todays = appts.filter((a) => a.patient_id === pid && localDateOf(a.starts_at) === today() && ['scheduled', 'checked_in', 'completed'].includes(a.status));
    const appt = params.get('appt') || (todays.find((a) => a.therapist_id === me?.id) || todays[0])?.id || '';
    return { appointment_id: appt, session_date: params.get('appt') ? localDateOf(appts.find((a) => a.id === appt)?.starts_at || new Date()) : today(), note_format: 'soap', note_type: params.get('type') === 'progress' ? 'progress' : 'daily',
      subjective: '', objective: '', assessment: '', plan: '', free_text: '', pain_before: null, pain_after: null, modality_ids: [], exercises: [] };
  });
  const editable = !existing || (existing.status === 'draft' && existing.author_id === me?.id);
  const disabled = !editable || !can('clinical.edit');
  const [error, setError] = useState('');
  const [measure, setMeasure] = useState(false);
  useAutosave(draftKey, f, !disabled);
  const set = (patch) => setF((s) => ({ ...s, ...patch }));

  const canSign = () => {
    const ok = f.note_format === 'free' ? f.free_text?.trim() : SOAP.some(([k]) => f[k]?.trim());
    setError(ok ? '' : t('required')); if (!ok) showFirstError(); return !!ok;
  };
  const save = (status) => {
    if (disabled || (status === 'signed' && !canSign()) || !firstClick('session')) return;
    clearAutosave(draftKey);
    const txt = (k) => f[k]?.trim() || null;
    const row = { patient_id: pid, appointment_id: f.appointment_id || null, session_date: f.session_date, note_format: f.note_format, note_type: f.note_type, subjective: txt('subjective'), objective: txt('objective'), assessment: txt('assessment'), plan: txt('plan'),
      free_text: txt('free_text'), pain_before: f.pain_before, pain_after: f.pain_after, modality_ids: f.modality_ids || [], exercises: (f.exercises || []).filter((x) => x.name), status };
    if (existing) sync.update('treatment_sessions', existing.id, row); else sync.insert('treatment_sessions', { ...row, author_id: me?.id, ...(caseId ? { case_id: caseId } : {}) });
    const appt = appts.find((a) => a.id === row.appointment_id);
    if (status === 'signed') showVisitDone(visitOfNote({ appointmentId: appt?.id, patientId: patient?.id, authorId: me?.id, day: f.session_date }));
    toast(t('saved'));
    nav(`/patients/${pid}?tab=sessions`);
  };
  useSaveShortcut(() => !disabled && save('draft'));
  if (!patient) return <Empty title={t('not_found')} />;

  const last = past[0];
  const copyAll = (n) => {
    const empty = (k) => !f[k]?.trim();
    set({ note_format: n.note_format, ...Object.fromEntries([...SOAP.map((x) => x[0]), 'free_text'].filter((k) => empty(k) && n[k]).map((k) => [k, n[k]])), exercises: (f.exercises || []).length ? f.exercises : n.exercises || [], modality_ids: f.modality_ids?.length ? f.modality_ids : n.modality_ids || [] });
    toast(T('Copied into the empty fields. Pain is left for you to ask.', 'اتنسخت في الخانات الفاضية. الألم سايبينه عشان تسأل المريض.'));
  };
  const due = !disabled && remeasureDue({ plan, measurements: myMeasures, sessions: past });
  const fillProgress = () => {
    const x = progressText({ measurements: myMeasures, assessment: lastA, sessions: past, visits: past.length });
    set({ objective: f.objective?.trim() ? f.objective : x.objective, assessment: f.assessment?.trim() ? f.assessment : x.assessment });
  };
  const planToday = (plan?.exercises || []).filter((x) => x.name);
  return (
    <div className="rise">
      <PageHead title={existing ? (f.note_type === 'progress' ? T('Progress note', 'نوت تقدم') : t('session_note')) : t('new_session')} back={`/patients/${pid}?tab=sessions`} />
      <NoteHeader patient={patient} status={existing?.status} author={existing && personName(staffById[existing.author_id])} date={existing?.session_date} />
      <SafetyBanner patientId={pid} />
      {existing && <CosignBar table="treatment_sessions" note={existing} />}
      <ReviewComment note={existing} />
      {!editable && <p className="chip chip-grey mb-4 whitespace-normal"><Lock size={14} />{t('signed_locked_add')}</p>}
      {existing && <Addenda table="treatment_sessions" note={existing} />}
      <div className="flex flex-col xl:flex-row-reverse gap-x-5 items-stretch xl:items-start">
        <CasePanel caseId={caseId} patient={patient} />
        <div className="flex-1 min-w-0 max-w-4xl space-y-4">
          {!disabled && last?.plan && (
            <div role="note" className="panel panel-pad border-s-4 border-brand-600 flex gap-3"><ListChecks size={18} className="text-teal-strong shrink-0 mt-0.5" />
              <div><div className="text-label title">{T(`Planned for today (${fmtDate(last.session_date)})`, `المخطط للنهارده (من جلسة ${fmtDate(last.session_date)})`)}</div><p className="text-body-s mt-1 whitespace-pre-line" dir="auto">{last.plan}</p></div></div>
          )}
          {due && <p className="chip chip-warn whitespace-normal">{T(`${due.since} sessions since the last measurement. Time to measure again.`, `فات ${due.since} جلسات من آخر قياس. وقت قياس جديد.`)}</p>}
          <LastNotes notes={past.slice(0, 3)} staffById={staffById} onCopy={copyAll} disabled={disabled} />
          <section className="panel panel-pad grid sm:grid-cols-2 gap-4">
            <Select label={t('linked_visit')} value={f.appointment_id || ''} disabled={disabled} placeholder={t('no_visit_link')} onChange={(e) => { const a = appts.find((x) => x.id === e.target.value); set({ appointment_id: e.target.value, session_date: a ? localDateOf(a.starts_at) : f.session_date }); }}
              options={mine.map((a) => ({ value: a.id, label: `${fmtDate(a.starts_at)} ${fmtTime(a.starts_at)} · ${L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}` }))} />
            <Input label={t('date')} type="date" value={f.session_date} disabled={disabled} onChange={(e) => set({ session_date: e.target.value })} />
            <div><span className="label">{T('Kind of note', 'نوع النوت')}</span><div className="flex gap-1.5">{[['daily', 'Session', 'جلسة'], ['progress', 'Progress', 'تقدم الحالة']].map((k) => <button key={k[0]} type="button" disabled={disabled} aria-pressed={f.note_type === k[0]} className={chipBtn(f.note_type === k[0])} onClick={() => set({ note_type: k[0], ...(k[0] === 'progress' ? { note_format: 'soap' } : {}) })}>{T(k[1], k[2])}</button>)}</div></div>
            <div><span className="label">{t('note_format')}</span><div className="flex gap-1.5">{['soap', 'free'].map((k) => <button key={k} type="button" disabled={disabled} aria-pressed={f.note_format === k} className={chipBtn(f.note_format === k)} onClick={() => set({ note_format: k })}>{t(`format_${k}`)}</button>)}</div></div>
          </section>
          <section className="panel panel-pad grid gap-5">
            <PainScale label={`${t('pain_before')}${last ? ` — ${T('last time', 'المرة اللي فاتت')} ${last.pain_after ?? last.pain_before ?? '—'}/10` : ''}`} value={f.pain_before} onChange={(v) => !disabled && set({ pain_before: v })} />
            <PainScale label={t('pain_after')} value={f.pain_after} onChange={(v) => !disabled && set({ pain_after: v })} />
          </section>
          <section className="panel panel-pad space-y-4">
            {f.note_type === 'progress' && !disabled && <button type="button" className="btn-secondary btn-sm" onClick={fillProgress}><TrendingUp size={16} />{T('Fill from the measurements and goals', 'املا من القياسات والأهداف')}</button>}
            {f.note_format === 'soap' ? SOAP.map(([k, lb]) => <PhraseArea key={k} label={k === 'plan' ? T('Plan for next session', 'خطة الجلسة الجاية') : t(lb)} value={f[k]} disabled={disabled} previous={last?.[k]} onChange={(v) => set({ [k]: v })} />)
              : <PhraseArea label={t('free_text')} rows={8} value={f.free_text} disabled={disabled} previous={last?.free_text} onChange={(v) => set({ free_text: v })} />}
            {error && <div className="error-text" role="alert">{error}</div>}
          </section>
          <section className="panel panel-pad">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3"><h2 className="text-title-3 title">{T('Exercises done today', 'تمارين النهارده')}</h2>
              {!disabled && <span className="flex flex-wrap gap-2">{!(f.exercises || []).length && planToday.length > 0 && <button type="button" className="btn-primary btn-sm" onClick={() => set({ exercises: planToday.map(({ home: _h, frequency: _q, ...x }) => x) })}>{T('Load the plan', 'هات تمارين الخطة')}</button>}
                {!(f.exercises || []).length && (last?.exercises || []).length > 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => set({ exercises: last.exercises })}>{T('Same as last session', 'زي الجلسة اللي فاتت')}</button>}</span>}</div>
            <ExerciseEditor rows={f.exercises || []} setRows={(v) => set({ exercises: v })} disabled={disabled} region={lastA?.answers?.x_region} />
            <Flowsheet notes={past} current={f.exercises} title={T('Compared with the last sessions', 'مقارنة بالجلسات اللي فاتت')} />
          </section>
          <section className="panel panel-pad">
            <h2 className="text-title-3 title mb-3">{t('modalities')}</h2>
            <div className="flex flex-wrap gap-2">{modalities.filter((m) => m.active || (f.modality_ids || []).includes(m.id)).map((m) => { const on = (f.modality_ids || []).includes(m.id); return <button key={m.id} type="button" disabled={disabled} aria-pressed={on} className={chipBtn(on)} onClick={() => set({ modality_ids: on ? f.modality_ids.filter((x) => x !== m.id) : [...(f.modality_ids || []), m.id] })}>{on && <CheckCircle2 size={14} />}{L(m)}</button>; })}</div>
          </section>
          {!disabled && <button type="button" className="btn-secondary btn-md" onClick={() => setMeasure(true)}><Ruler size={16} />{T('Quick measurement', 'قياس سريع')}</button>}
          {measure && <QuickMeasure patient={patient} region={lastA?.answers?.x_region} onClose={() => setMeasure(false)} />}
          {!disabled && (
            <div className="flex flex-wrap items-center justify-end gap-2 sticky bar-bottom py-3 bg-surface/95 dark:bg-night-bg/95 z-10">
              {me?.needs_cosign && <span className="text-caption muted me-auto">{t('will_need_cosign')}</span>}
              <button type="button" className="btn-secondary btn-md" title="Ctrl+S" onClick={() => save('draft')}>{t('save_draft')}</button>
              <ConfirmButton className="btn-primary btn-md" message={t('sign_confirm')} check={canSign} onConfirm={() => save('signed')}>{t('sign_note')}</ConfirmButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
