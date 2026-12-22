// الخطة: عدد الجلسات وميعاد إعادة التقييم، تمارين بصور، بروتوكولات المركز، وبرنامج البيت.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Printer, MessageCircle, FolderOpen, Save } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { personName, fmtDate, today, addDays, waLink, fullName } from '../lib/format.js';
import { Panel, Empty, Select, TextArea, Input, Modal, StatusChip, useToast } from '../components/ui.jsx';
import { activePlan, visitCount, planReview, reviewText } from './parts.jsx';
import { ExerciseEditor } from './exercises.jsx';
import { ExerciseFigure } from './figures.jsx';
import { Flowsheet } from './Session.jsx';
import { NameDialog, latestAssessment } from './Assessment.jsx';
import { PROFILES, exerciseRow, exerciseName, dose, regionName, T } from './catalog.js';
import { REMEASURE_EVERY } from './Progress.jsx';

export const homeText = (patient, rows, clinic) => [
  T(`Home exercises for ${fullName(patient)}`, `تمارين البيت لـ ${fullName(patient)}`), '',
  ...rows.map((r, i) => `${i + 1}. ${exerciseName(r)}${dose(r) ? ` — ${dose(r)}` : ''}`), '',
  T('Stop and call us if the pain gets clearly worse.', 'لو الألم زاد بشكل واضح، وقّف التمرين وكلّمنا.'), L(clinic),
].join('\n');

export default function PlanNext({ patient, canEdit, caseId }) {
  const { me, clinic, can } = useApp();
  const staff = useTable('memberships'); const plans = useTable('treatment_plans'); const appts = useTable('appointments');
  const sessions = useTable('treatment_sessions'); const care = useTable('care_templates'); const assessments = useTable('assessments');
  const toast = useToast();
  const plan = activePlan(plans, patient.id, caseId);
  const lastA = latestAssessment(caseId === undefined ? assessments : assessments.filter((a) => (a.case_id || '') === caseId), patient.id);
  const region = lastA?.answers?.x_region || null;
  const [draft, setDraft] = useState(null); const [dialog, setDialog] = useState(null); const [errors, setErrors] = useState({});
  const f = draft || plan;
  const past = useMemo(() => sessions.filter((s) => s.patient_id === patient.id && s.status !== 'draft').sort((a, b) => b.session_date.localeCompare(a.session_date)), [sessions, patient.id]);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const start = () => { const prof = PROFILES.find((p) => p.key === lastA?.answers?.x_profile);
    setDraft({ therapist_id: patient.primary_therapist_id || me?.id || null, exercises: (prof?.x || []).map(exerciseRow), goals: lastA?.goals || '', precautions: '', visits_per_week: 3, weeks: 4, review_on: addDays(today(), 28), remeasure_every: REMEASURE_EVERY }); };
  const save = () => {
    const er = {}; const int = (k, lo, hi) => { const v = draft[k]; if (v == null || v === '') return null; if (!Number.isInteger(v) || v < lo || v > hi) er[k] = t('between', { min: lo, max: hi }); return v; };
    const clean = { therapist_id: draft.therapist_id || null, exercises: (draft.exercises || []).filter((e) => e.name), goals: draft.goals?.trim() || null, precautions: draft.precautions?.trim() || null,
      visits_per_week: int('visits_per_week', 1, 14), weeks: int('weeks', 1, 104), remeasure_every: int('remeasure_every', 1, 60), review_on: draft.review_on || null };
    setErrors(er);
    if (Object.keys(er).length) return;
    if (plan && draft.id === plan.id) sync.update('treatment_plans', plan.id, clean); else sync.insert('treatment_plans', { patient_id: patient.id, assessment_id: lastA?.id || null, author_id: me?.id || null, status: 'active', ...(caseId ? { case_id: caseId } : {}), ...(clean.therapist_id === me?.id ? { acknowledged_at: new Date().toISOString(), acknowledged_by: me.id } : {}), ...clean });
    setDraft(null); toast(t('plan_saved'));
  };
  if (!f) return <div className="space-y-4"><Empty art="plan" title={t('no_plan')} />{canEdit && <button type="button" className="btn-primary btn-md" onClick={start}>{t('new_plan')}</button>}</div>;
  const editing = !!draft; const n = visitCount(plan, appts, patient.id); const review = planReview(plan);
  const home = (plan?.exercises || []).filter((x) => x.home);
  const protocols = care.filter((c) => c.kind === 'protocol');
  const addRows = (rows) => { const have = new Set((draft.exercises || []).map((x) => x.k || x.name)); set({ exercises: [...(draft.exercises || []), ...rows.filter((x) => !have.has(x.k || x.name))] }); };
  const who = (id) => personName(staff.find((m) => m.id === id));
  return (
    <div className="space-y-4">
      {plan && plan.therapist_id === me?.id && !plan.acknowledged_at && (
        <div className="panel panel-pad flex flex-wrap items-center gap-3 border-s-4 border-accent-600"><ClipboardCheck size={18} className="text-accent-600 shrink-0" />
          <div className="flex-1 min-w-[12rem]"><p className="text-label title">{t('handoff_waiting')}</p><p className="text-body-s muted">{t('handoff_waiting_note')}</p></div>
          <button type="button" className="btn-primary btn-sm" onClick={() => sync.update('treatment_plans', plan.id, { acknowledged_at: new Date().toISOString(), acknowledged_by: me?.id || null })}>{t('mark_read')}</button></div>
      )}
      <Panel title={t('treatment_plan')} actions={<><Link className="btn-ghost btn-sm" to={`/print/handoff/${patient.id}`}><Printer size={15} />{t('print_handoff')}</Link>{canEdit && !editing && <button type="button" className="btn-secondary btn-sm" onClick={() => setDraft({ ...plan })}>{t('edit')}</button>}</>}>
        {editing ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Select className="sm:col-span-2 lg:col-span-4" label={t('treating_therapist')} value={f.therapist_id || ''} placeholder="—" onChange={(e) => set({ therapist_id: e.target.value || null })} options={staff.filter((m) => m.active).map((m) => ({ value: m.id, label: personName(m) }))} />
            <Input label={T('Sessions a week', 'جلسات في الأسبوع')} type="number" value={f.visits_per_week ?? ''} error={errors.visits_per_week} onChange={(e) => set({ visits_per_week: e.target.value === '' ? null : Number(e.target.value) })} />
            <Input label={T('Number of weeks', 'عدد الأسابيع')} type="number" value={f.weeks ?? ''} error={errors.weeks} onChange={(e) => set({ weeks: e.target.value === '' ? null : Number(e.target.value) })} hint={f.visits_per_week && f.weeks ? T(`${f.visits_per_week * f.weeks} sessions in total`, `الإجمالي ${f.visits_per_week * f.weeks} جلسة`) : ''} />
            <Input label={T('Re-assess on', 'ميعاد إعادة التقييم')} type="date" value={f.review_on || ''} onChange={(e) => set({ review_on: e.target.value || null })} />
            <Input label={T('Measure again every (sessions)', 'قياس جديد كل (جلسة)')} type="number" value={f.remeasure_every ?? ''} error={errors.remeasure_every} onChange={(e) => set({ remeasure_every: e.target.value === '' ? null : Number(e.target.value) })} />
            <TextArea className="sm:col-span-2" label={t('goals')} rows={4} value={f.goals || ''} onChange={(e) => set({ goals: e.target.value })} />
            <TextArea className="sm:col-span-2" label={t('precautions_plan')} rows={4} value={f.precautions || ''} onChange={(e) => set({ precautions: e.target.value })} />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 items-center"><StatusChip tone="ok">{t('plan_active')}</StatusChip><span className="text-body-s">{who(plan.therapist_id)}</span>
              {plan.acknowledged_at && <span className="text-caption muted">{t('acknowledged_by_at', { name: who(plan.acknowledged_by), date: fmtDate(plan.acknowledged_at) })}</span>}
              {review && <span className={`chip ${review.due ? 'chip-bad' : review.soon ? 'chip-warn' : 'chip-grey'}`}>{reviewText(review)}</span>}
              {review?.soon && can('clinical.edit') && <Link className="btn-secondary btn-sm" to={`/patients/${patient.id}/assessment/new`}>{T('Re-assess now', 'اعمل إعادة تقييم')}</Link>}</div>
            {n.total && <div><div className="flex justify-between text-body-s mb-1"><span>{T(`${n.done} of ${n.total} sessions`, `${n.done} من ${n.total} جلسة`)}</span><span className="muted">{T(`${plan.visits_per_week} a week for ${plan.weeks} weeks`, `${plan.visits_per_week} في الأسبوع لمدة ${plan.weeks} أسابيع`)}</span></div>
              <div className="h-2 rounded-full bg-ink-100 dark:bg-night-elevated overflow-hidden"><div className="h-full bg-brand-600 rounded-full" style={{ width: `${Math.min(100, (n.done / n.total) * 100)}%` }} /></div></div>}
            {plan.goals && <div><h3 className="text-caption muted">{t('goals')}</h3><p className="text-body whitespace-pre-line" dir="auto">{plan.goals}</p></div>}
            {plan.precautions && <div><h3 className="text-caption muted">{t('precautions_plan')}</h3><p className="text-body whitespace-pre-line" dir="auto">{plan.precautions}</p></div>}
          </div>
        )}
      </Panel>
      <Panel title={t('exercises')} actions={editing ? <><button type="button" className="btn-ghost btn-sm" onClick={() => setDialog('load')}><FolderOpen size={15} />{T('Load a protocol', 'هات بروتوكول')}</button>{(draft.exercises || []).length > 0 && <button type="button" className="btn-ghost btn-sm" onClick={() => setDialog('saveP')}><Save size={15} />{T('Save as protocol', 'احفظه بروتوكول')}</button>}</> : null}>
        {editing ? <ExerciseEditor plan rows={draft.exercises || []} setRows={(r) => set({ exercises: r })} region={region} /> : (plan.exercises || []).length ? (
          <ul className="grid sm:grid-cols-2 gap-3">{plan.exercises.map((x, i) => <li key={i} className="rounded-field border line p-3 flex items-center gap-3"><ExerciseFigure k={x.k} size={52} /><div className="min-w-0"><div className="text-label title">{exerciseName(x)}</div><div className="text-body-s muted">{dose(x)}</div>{x.home && <span className="chip chip-brand mt-1">{T('At home', 'في البيت')}</span>}</div></li>)}</ul>
        ) : <p className="muted text-body-s">{T('No exercises yet.', 'لسه مفيش تمارين.')}</p>}
        {!editing && <Flowsheet notes={past} title={T('What was done in the last sessions', 'اللي اتعمل في آخر الجلسات')} />}
      </Panel>
      {!editing && home.length > 0 && (
        <Panel title={T('Home program', 'برنامج البيت')}>
          <p className="text-body-s muted mb-3">{home.map((x) => exerciseName(x)).join('، ')}</p>
          <div className="flex flex-wrap gap-2">{patient.phone && <a className="btn-primary btn-md" href={waLink(patient.phone, homeText(patient, home, clinic))} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} />{T('Send on WhatsApp', 'ابعته واتساب')}</a>}
            <a className="btn-secondary btn-md" href={`${import.meta.env.BASE_URL}print/home/${patient.id}`} target="_blank" rel="noopener noreferrer"><Printer size={16} />{T('Print with pictures', 'اطبعه بالصور')}</a></div>
        </Panel>
      )}
      {editing && <div className="flex gap-2"><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button><button type="button" className="btn-secondary btn-md" onClick={() => { setDraft(null); setErrors({}); }}>{t('cancel')}</button></div>}
      {dialog === 'load' && (
        <Modal title={T('Protocols', 'البروتوكولات')} wide onClose={() => setDialog(null)}><ul className="divide-y line">
          {[...protocols.map((p) => ({ id: p.id, name: p.name, region: p.region, rows: p.data?.exercises || [], own: p })), ...PROFILES.map((p) => ({ id: p.key, name: T(p.en, p.ar), region: p.region, rows: p.x.map(exerciseRow) }))].map((p) => (
            <li key={p.id} className="flex items-center gap-2"><button type="button" className="flex-1 text-start py-3 px-2 rounded-field hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => { addRows(p.rows); if (p.own?.data?.visits_per_week) set({ visits_per_week: p.own.data.visits_per_week, weeks: p.own.data.weeks }); setDialog(null); }}>
              <span className="text-label title">{p.name}</span>{p.own && <span className="chip chip-brand ms-2">{T('Yours', 'بتاع المركز')}</span>}<span className="block text-caption muted">{[regionName(p.region), p.rows.map(exerciseName).join('، ')].filter(Boolean).join(' · ')}</span></button>
              {p.own && (p.own.author_id === me?.id || can('settings.manage')) && <button type="button" className="btn-ghost btn-sm" onClick={() => sync.softDelete('care_templates', p.own.id)}>{t('remove')}</button>}</li>))}
        </ul></Modal>
      )}
      {dialog === 'saveP' && <NameDialog title={T('Save as protocol', 'احفظه بروتوكول')} initial={lastA?.answers?.x_treating_dx} onClose={() => setDialog(null)} onSave={(name) => { sync.insert('care_templates', { kind: 'protocol', name, region, author_id: me.id, data: { exercises: draft.exercises.filter((x) => x.name), visits_per_week: draft.visits_per_week || null, weeks: draft.weeks || null } }); toast(t('saved')); setDialog(null); }} />}
    </div>
  );
}
