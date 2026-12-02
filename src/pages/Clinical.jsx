import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Lock, CheckCircle2, Undo2, AlertTriangle, MessageSquare } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L, getLang } from '../lib/i18n.js';
import { patientName, personName, fmtDate, fmtTime, today, localDateOf } from '../lib/format.js';
import { NOTE_STATUS, CONDITION_TYPES, label, tone, conditionTypeLabel } from '../lib/labels.js';
import { PageHead, Empty, StatusChip, Input, Select, TextArea, PainScale, NeutralScale, Checkbox, ConfirmButton, Modal, useToast, showFirstError, firstClick } from '../components/ui.jsx';

const FUNCTIONAL_SCALES = ['Oswestry (ODI)', 'Neck Disability Index', 'DASH', 'QuickDASH', 'LEFS', 'KOOS', 'WOMAC', 'Berg balance', 'Timed Up and Go (s)', 'SPADI', 'VISA-A', 'Other'];

// Keeps an unfinished note on this device every few seconds, so a call or a locked screen loses nothing.
export const DRAFT_PREFIX = 'physiolize:draft:';
function useAutosave(key, value, enabled) {
  const first = useRef(true);
  useEffect(() => {
    if (!enabled || !key) return undefined;
    if (first.current) { first.current = false; return undefined; }
    const id = setTimeout(() => {
      try { localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify({ at: Date.now(), value })); } catch { /* storage full or private mode */ }
    }, 1500);
    return () => clearTimeout(id);
  }, [key, value, enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    const warn = (e) => { if (localStorage.getItem(DRAFT_PREFIX + key)) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [key, enabled]);
}
function readAutosave(key, since) {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_PREFIX + key));
    if (d && (!since || d.at > Date.parse(since))) return d.value;
  } catch { /* ignore */ }
  return null;
}
function clearAutosave(key) { try { localStorage.removeItem(DRAFT_PREFIX + key); } catch { /* ignore */ } }

// Allergies, precautions and red flags, shown wherever treatment is written.
export function SafetyBanner({ patientId }) {
  const history = useRow('medical_history', patientId);
  const assessments = useTable('assessments');
  const latest = useMemo(() => assessments.filter((a) => a.patient_id === patientId && a.status !== 'draft')
    .sort((a, b) => (b.assessed_on || '').localeCompare(a.assessed_on || ''))[0], [assessments, patientId]);
  const flags = (latest?.answers?.red_flags || []).filter((x) => x !== 'none');
  const prec = history?.precaution_flags || [];
  const items = [
    ...prec.map((k) => t(`prec_${k}`)),
    history?.precautions,
    history?.allergies && `${t('allergies')}: ${history.allergies}`,
    flags.length ? `${t('red_flags')}: ${flags.map((k) => t(`rf_${k}`)).join('، ')}` : null,
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <div role="note" className="panel panel-pad mb-4 border-bad-600 bg-bad-50 dark:bg-[#3a1620] flex gap-3">
      <AlertTriangle size={20} className="text-bad-600 shrink-0 mt-0.5" />
      <div>
        <div className="text-label text-bad-700 dark:text-bad-100 mb-1">{t('precautions')}</div>
        <ul className="text-body-s space-y-0.5">{items.map((x, i) => <li key={i} dir="auto">{x}</li>)}</ul>
      </div>
    </div>
  );
}

function ReviewComment({ note }) {
  if (note?.status !== 'draft' || !note.review_comment) return null;
  return (
    <div className="panel panel-pad mb-4 border-warn-400 bg-warn-50 dark:bg-[#3a2e12] flex gap-3">
      <MessageSquare size={18} className="text-warn-700 shrink-0 mt-0.5" />
      <div><div className="text-label text-warn-700 dark:text-warn-400">{t('returned_with_comment')}</div><p className="text-body-s mt-1" dir="auto">{note.review_comment}</p></div>
    </div>
  );
}

function NoteHeader({ patient, status, author, date, onPrint }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-body-s muted mb-4">
      <Link to={`/patients/${patient?.id}`} className="text-label title hover:underline">{patientName(patient)}</Link>
      <span className="ltr">{patient?.file_number}</span>
      {date && <span>· {fmtDate(date)}</span>}
      {author && <span>· {t('by', { name: author })}</span>}
      {status && <StatusChip tone={tone(NOTE_STATUS, status)}>{label(NOTE_STATUS, status)}</StatusChip>}
      {onPrint}
    </div>
  );
}

function CosignBar({ table, note }) {
  const { can, me } = useApp();
  const toast = useToast();
  const [returning, setReturning] = useState(false);
  const [comment, setComment] = useState('');
  if (note.status !== 'awaiting_cosign' || !can('sessions.cosign') || note.author_id === me?.id) return null;
  return (
    <div className="panel panel-pad flex flex-wrap items-center justify-between gap-3 border-warn-400 bg-warn-50 dark:bg-[#3a2e12] mb-4">
      <span className="text-label text-warn-700 dark:text-warn-400">{t('awaiting_cosign')}</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-md" onClick={() => setReturning(true)}><Undo2 size={18} />{t('return_note')}</button>
        <button type="button" className="btn-primary btn-md" onClick={() => {
          sync.rpc('cosign_note', { p_table: table, p_id: note.id }, { table, id: note.id, local: { status: 'cosigned', cosigned_by: me.id, cosigned_at: new Date().toISOString() } });
          toast(t('cosign_done'));
        }}><CheckCircle2 size={18} />{t('cosign')}</button>
      </div>
      {returning && (
        <Modal title={t('return_note')} onClose={() => setReturning(false)}
          footer={<><button type="button" className="btn-secondary btn-md" onClick={() => setReturning(false)}>{t('cancel')}</button>
            <button type="button" className="btn-primary btn-md" disabled={!comment.trim()} onClick={() => {
              sync.rpc('return_note', { p_table: table, p_id: note.id, p_comment: comment.trim() }, { table, id: note.id, local: { status: 'draft', review_comment: comment.trim(), signed_at: null } });
              toast(t('note_returned'));
              setReturning(false);
            }}>{t('send')}</button></>}>
          <TextArea label={t('comment_for_therapist')} rows={4} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Modal>
      )}
    </div>
  );
}

function Rows({ title, rows, setRows, columns, disabled }) {
  return (
    <section className="panel panel-pad">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-title-3 title">{title}</h2>
        {!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => setRows([...rows, {}])}><Plus size={16} />{t('add_row')}</button>}
      </div>
      {rows.length === 0 && <p className="muted text-body-s">—</p>}
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr)) auto` }}>
            {columns.map((c) => (
              <div key={c.key}>
                {i === 0 && <div className="text-caption muted mb-1">{c.label}</div>}
                {c.options ? (
                  <select className="field" value={r[c.key] ?? ''} disabled={disabled} aria-label={c.label}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))}>
                    <option value="">—</option>
                    {c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input className="field" type={c.type || 'text'} value={r[c.key] ?? ''} disabled={disabled} aria-label={c.label}
                    min={c.min} max={c.max} inputMode={c.type === 'number' ? 'decimal' : undefined}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [c.key]: c.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value } : x)))} />
                )}
              </div>
            ))}
            {!disabled && <button type="button" className="btn-ghost btn-icon" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('remove')}><Trash2 size={16} /></button>}
          </div>
        ))}
      </div>
    </section>
  );
}

function TemplateFields({ schema, answers, setAnswers, disabled }) {
  const ar = getLang() === 'ar';
  const set = (k, v) => setAnswers({ ...answers, [k]: v });
  return (schema?.sections || []).map((sec) => (
    <section key={sec.key} className="panel panel-pad">
      <h2 className="text-title-3 title mb-4">{ar ? sec.ar : sec.en}</h2>
      <div className="grid sm:grid-cols-2 gap-4">
        {sec.fields.map((f) => {
          const lb = ar ? f.ar : f.en;
          const v = answers[f.key];
          if (f.type === 'longtext') return <TextArea key={f.key} label={lb} value={v || ''} disabled={disabled} onChange={(e) => set(f.key, e.target.value)} className="sm:col-span-2" rows={2} />;
          if (f.type === 'number') return <Input key={f.key} label={lb} type="number" value={v ?? ''} disabled={disabled} onChange={(e) => set(f.key, e.target.value === '' ? null : Number(e.target.value))} />;
          if (f.type === 'scale10') return <div key={f.key} className="sm:col-span-2"><NeutralScale label={lb} value={v ?? null} onChange={(n) => !disabled && set(f.key, n)} /></div>;
          if (f.type === 'yesno') return <Select key={f.key} label={lb} value={v == null ? '' : v ? 'yes' : 'no'} disabled={disabled} placeholder="—" options={[{ value: 'yes', label: t('yes') }, { value: 'no', label: t('no') }]} onChange={(e) => set(f.key, e.target.value === '' ? null : e.target.value === 'yes')} />;
          if (f.type === 'select') return <Select key={f.key} label={lb} value={v || ''} disabled={disabled} placeholder="—" options={f.options.map((o) => ({ value: o[0], label: ar ? o[2] : o[1] }))} onChange={(e) => set(f.key, e.target.value || null)} />;
          if (f.type === 'multiselect') {
            const vals = Array.isArray(v) ? v : [];
            return (
              <fieldset key={f.key} className="sm:col-span-2">
                <legend className="label">{lb}</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {f.options.map((o) => (
                    <Checkbox key={o[0]} label={ar ? o[2] : o[1]} checked={vals.includes(o[0])} disabled={disabled}
                      onChange={(c) => set(f.key, !c ? vals.filter((x) => x !== o[0])
                        : f.exclusive === o[0] ? [o[0]] : [...vals.filter((x) => x !== f.exclusive), o[0]])} />
                  ))}
                </div>
              </fieldset>
            );
          }
          return <Input key={f.key} label={lb} value={v || ''} disabled={disabled} onChange={(e) => set(f.key, e.target.value)} />;
        })}
      </div>
    </section>
  ));
}

export function AssessmentForm() {
  const { id: patientParam, noteId } = useParams();
  const existing = useRow('assessments', noteId);
  const patientId = existing?.patient_id || patientParam;
  const patient = useRow('patients', patientId);
  const templates = useTable('assessment_templates');
  const { staffById } = useLookups();
  const { me, can } = useApp();
  const nav = useNavigate();
  const toast = useToast();

  const guessType = () => {
    const g = (patient?.condition_group || '').toLowerCase();
    if (g.includes('neuro')) return 'neurological';
    if (g.includes('sport')) return 'sports';
    if (g.includes('paed')) return 'pediatric';
    if (g.includes('women')) return 'womens_health';
    return 'musculoskeletal';
  };
  const draftKey = `${me?.id}:assessment:${noteId || patientId}`;
  const [f, setF] = useState(() => readAutosave(draftKey, existing?.updated_at) || (existing ? { ...existing } : {
    condition_type: guessType(), assessed_on: today(), pain_score: null, answers: {}, rom: [], strength: [], functional_scores: [], goals: '', plan: '',
  }));
  const editable = !existing || (existing.status === 'draft' && existing.author_id === me?.id);
  const disabled = !editable || !can('clinical.edit');
  const [error, setError] = useState('');
  useAutosave(draftKey, f, !disabled);
  const template = useMemo(() => templates.find((x) => x.condition_type === f.condition_type && x.clinic_id) || templates.find((x) => x.condition_type === f.condition_type), [templates, f.condition_type]);

  if (!patient) return <Empty title={t('not_found')} />;

  const problem = () => {
    const flags = (f.answers?.red_flags || []).filter((x) => x !== 'none');
    if (!(f.answers?.red_flags || []).length) return t('screening_required');
    if (flags.length && !f.answers?.red_flag_action?.trim()) return t('red_flag_action_required');
    return '';
  };
  const canSign = () => { const e = problem(); setError(e); if (e) showFirstError(); return !e; };
  const save = (status) => {
    if (status === 'signed' && !canSign()) return;
    if (!firstClick('assessment')) return;
    clearAutosave(draftKey);
    const row = {
      patient_id: patient.id, template_id: template?.id || null, condition_type: f.condition_type, assessed_on: f.assessed_on,
      pain_score: f.pain_score, answers: f.answers, rom: f.rom.filter((r) => r.joint || r.movement),
      strength: f.strength.filter((r) => r.muscle), functional_scores: f.functional_scores.filter((r) => r.scale),
      goals: f.goals?.trim() || null, plan: f.plan?.trim() || null, status,
    };
    if (existing) sync.update('assessments', existing.id, row);
    else sync.insert('assessments', { ...row, author_id: me?.id });
    // Red flags signed: the patient goes on hold, so nobody books routine treatment by mistake.
    const flagged = (f.answers?.red_flags || []).some((x) => x !== 'none');
    if (status === 'signed' && flagged && patient.status === 'active' && can('patients.edit')) {
      sync.update('patients', patient.id, { status: 'on_hold' });
      toast(t('put_on_hold'), 'bad');
    } else toast(t('saved'));
    nav(`/patients/${patient.id}?tab=assessments`);
  };

  return (
    <div className="rise max-w-4xl">
      <PageHead title={existing ? t('assessment') : t('new_assessment')} back={`/patients/${patient.id}?tab=assessments`} />
      <NoteHeader patient={patient} status={existing?.status} author={existing && personName(staffById[existing.author_id])} date={existing?.assessed_on} />
      {existing && <CosignBar table="assessments" note={existing} />}
      <ReviewComment note={existing} />
      {!editable && <p className="chip chip-grey mb-4 whitespace-normal"><Lock size={14} />{t('signed_locked')}</p>}
      <div className="space-y-4">
        <section className="panel panel-pad grid sm:grid-cols-2 gap-4">
          <Select label={t('template')} value={f.condition_type} disabled={disabled} onChange={(e) => {
            if (Object.keys(f.answers || {}).length && !window.confirm(t('template_switch_warning'))) return;
            setF({ ...f, condition_type: e.target.value, answers: {} });
          }}
            options={CONDITION_TYPES.map((c) => ({ value: c[0], label: conditionTypeLabel(c[0]) }))} />
          <Input label={t('date')} type="date" value={f.assessed_on} disabled={disabled} onChange={(e) => setF({ ...f, assessed_on: e.target.value })} />
          <div className="sm:col-span-2"><PainScale label={t('pain_score')} value={f.pain_score} onChange={(n) => !disabled && setF({ ...f, pain_score: n })} /></div>
        </section>
        <TemplateFields schema={template?.schema} answers={f.answers || {}} setAnswers={(a) => setF({ ...f, answers: a })} disabled={disabled} />
        <Rows title={t('rom')} rows={f.rom || []} setRows={(r) => setF({ ...f, rom: r })} disabled={disabled} columns={[
          { key: 'joint', label: t('rom_joint') }, { key: 'movement', label: t('rom_movement') },
          { key: 'active', label: t('rom_active'), type: 'number' }, { key: 'passive', label: t('rom_passive'), type: 'number' }, { key: 'normal', label: t('rom_normal'), type: 'number' },
        ]} />
        <Rows title={t('strength')} rows={f.strength || []} setRows={(r) => setF({ ...f, strength: r })} disabled={disabled} columns={[
          { key: 'muscle', label: t('muscle') }, { key: 'side', label: getLang() === 'ar' ? 'الجانب' : 'Side', options: ['L', 'R', 'L+R'] }, { key: 'grade', label: t('grade'), type: 'number', min: 0, max: 5 },
        ]} />
        <Rows title={t('functional_scores')} rows={f.functional_scores || []} setRows={(r) => setF({ ...f, functional_scores: r })} disabled={disabled} columns={[
          { key: 'scale', label: t('scale'), options: FUNCTIONAL_SCALES }, { key: 'score', label: t('score'), type: 'number' }, { key: 'max', label: t('max_score'), type: 'number' },
        ]} />
        <section className="panel panel-pad grid sm:grid-cols-2 gap-4">
          <TextArea label={t('goals')} value={f.goals || ''} disabled={disabled} onChange={(e) => setF({ ...f, goals: e.target.value })} />
          <TextArea label={t('plan')} value={f.plan || ''} disabled={disabled} onChange={(e) => setF({ ...f, plan: e.target.value })} />
        </section>
        {error && <div className="error-text" role="alert">{error}</div>}
        {!disabled && (
          <div className="flex flex-wrap items-center justify-end gap-2 sticky bottom-0 py-3 bg-surface/95 dark:bg-night-bg/95">
            {me?.needs_cosign && <span className="text-caption muted me-auto">{t('will_need_cosign')}</span>}
            <button type="button" className="btn-secondary btn-md" onClick={() => save('draft')}>{t('save_draft')}</button>
            <ConfirmButton className="btn-primary btn-md" message={t('sign_confirm')} check={canSign} onConfirm={() => save('signed')}>{t('sign_note')}</ConfirmButton>
          </div>
        )}
      </div>
    </div>
  );
}

export function SessionForm() {
  const { id: patientParam, noteId } = useParams();
  const [params] = useSearchParams();
  const existing = useRow('treatment_sessions', noteId);
  const patientId = existing?.patient_id || patientParam;
  const patient = useRow('patients', patientId);
  const appts = useTable('appointments');
  const { modalities, staffById, serviceById } = useLookups();
  const { me, can } = useApp();
  const nav = useNavigate();
  const toast = useToast();

  const myAppts = useMemo(() => appts.filter((a) => a.patient_id === patientId && ['checked_in', 'completed', 'scheduled'].includes(a.status))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at)).slice(0, 20), [appts, patientId]);
  const draftKey = `${me?.id}:session:${noteId || `${patientId}:${params.get('appt') || ''}`}`;
  // A note written from the patient record belongs to today's visit, preferably the one with me.
  const todayAppt = () => {
    const todays = appts.filter((a) => a.patient_id === patientId && localDateOf(a.starts_at) === today() && ['scheduled', 'checked_in', 'completed'].includes(a.status));
    return (todays.find((a) => a.therapist_id === me?.id) || todays[0])?.id || '';
  };
  const [f, setF] = useState(() => readAutosave(draftKey, existing?.updated_at) || (existing ? { ...existing } : {
    appointment_id: params.get('appt') || todayAppt(), session_date: params.get('appt') ? localDateOf(appts.find((a) => a.id === params.get('appt'))?.starts_at || new Date()) : today(),
    note_format: 'soap', subjective: '', objective: '', assessment: '', plan: '', free_text: '', pain_before: null, pain_after: null, modality_ids: [],
  }));
  const editable = !existing || (existing.status === 'draft' && existing.author_id === me?.id);
  const disabled = !editable || !can('clinical.edit');
  const [error, setError] = useState('');
  useAutosave(draftKey, f, !disabled);

  if (!patient) return <Empty title={t('not_found')} />;

  const canSign = () => {
    const filled = f.note_format === 'free' ? f.free_text?.trim() : [f.subjective, f.objective, f.assessment, f.plan].some((x) => x?.trim());
    setError(filled ? '' : t('required'));
    if (!filled) showFirstError();
    return !!filled;
  };
  const save = (status) => {
    if (status === 'signed' && !canSign()) return;
    if (!firstClick('session')) return;
    clearAutosave(draftKey);
    const row = {
      patient_id: patient.id, appointment_id: f.appointment_id || null, session_date: f.session_date, note_format: f.note_format,
      subjective: f.subjective?.trim() || null, objective: f.objective?.trim() || null, assessment: f.assessment?.trim() || null, plan: f.plan?.trim() || null,
      free_text: f.free_text?.trim() || null, pain_before: f.pain_before, pain_after: f.pain_after, modality_ids: f.modality_ids || [], status,
    };
    if (existing) sync.update('treatment_sessions', existing.id, row);
    else sync.insert('treatment_sessions', { ...row, author_id: me?.id });
    // Finishing the note also finishes the visit.
    const appt = appts.find((a) => a.id === row.appointment_id);
    if (status === 'signed' && appt && appt.status !== 'completed' && can('schedule.edit')) sync.update('appointments', appt.id, { status: 'completed' });
    toast(t('saved'));
    nav(`/patients/${patient.id}?tab=sessions`);
  };

  const toggleMod = (mid) => setF({ ...f, modality_ids: f.modality_ids.includes(mid) ? f.modality_ids.filter((x) => x !== mid) : [...f.modality_ids, mid] });

  return (
    <div className="rise max-w-3xl">
      <PageHead title={existing ? t('session_note') : t('new_session')} back={`/patients/${patient.id}?tab=sessions`} />
      <NoteHeader patient={patient} status={existing?.status} author={existing && personName(staffById[existing.author_id])} date={existing?.session_date} />
      <SafetyBanner patientId={patient.id} />
      {existing && <CosignBar table="treatment_sessions" note={existing} />}
      <ReviewComment note={existing} />
      {!editable && <p className="chip chip-grey mb-4 whitespace-normal"><Lock size={14} />{t('signed_locked')}</p>}
      <div className="space-y-4">
        <section className="panel panel-pad grid sm:grid-cols-2 gap-4">
          <Select label={t('linked_visit')} value={f.appointment_id || ''} disabled={disabled} placeholder={t('no_visit_link')}
            onChange={(e) => { const a = appts.find((x) => x.id === e.target.value); setF({ ...f, appointment_id: e.target.value, session_date: a ? localDateOf(a.starts_at) : f.session_date }); }}
            options={myAppts.map((a) => ({ value: a.id, label: `${fmtDate(a.starts_at)} ${fmtTime(a.starts_at)} · ${L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}` }))} />
          <Input label={t('date')} type="date" value={f.session_date} disabled={disabled} onChange={(e) => setF({ ...f, session_date: e.target.value })} />
          <div className="sm:col-span-2">
            <span className="label">{t('note_format')}</span>
            <div className="inline-flex gap-1 p-1 rounded-field bg-ink-100 dark:bg-night-elevated">
              {['soap', 'free'].map((k) => (
                <button key={k} type="button" disabled={disabled} className={`tab ${f.note_format === k ? 'tab-on' : ''}`} onClick={() => setF({ ...f, note_format: k })}>{t(`format_${k}`)}</button>
              ))}
            </div>
          </div>
        </section>
        <section className="panel panel-pad space-y-4">
          {f.note_format === 'soap' ? (
            <>
              <TextArea label={t('subjective')} value={f.subjective || ''} disabled={disabled} onChange={(e) => setF({ ...f, subjective: e.target.value })} />
              <TextArea label={t('objective')} value={f.objective || ''} disabled={disabled} onChange={(e) => setF({ ...f, objective: e.target.value })} />
              <TextArea label={t('soap_assessment')} value={f.assessment || ''} disabled={disabled} onChange={(e) => setF({ ...f, assessment: e.target.value })} />
              <TextArea label={t('soap_plan')} value={f.plan || ''} disabled={disabled} onChange={(e) => setF({ ...f, plan: e.target.value })} />
            </>
          ) : (
            <TextArea label={t('free_text')} rows={8} value={f.free_text || ''} disabled={disabled} onChange={(e) => setF({ ...f, free_text: e.target.value })} />
          )}
          {error && <div className="error-text" role="alert">{error}</div>}
        </section>
        <section className="panel panel-pad grid gap-5">
          <PainScale label={t('pain_before')} value={f.pain_before} onChange={(n) => !disabled && setF({ ...f, pain_before: n })} />
          <PainScale label={t('pain_after')} value={f.pain_after} onChange={(n) => !disabled && setF({ ...f, pain_after: n })} />
        </section>
        <section className="panel panel-pad">
          <h2 className="text-title-3 title mb-3">{t('modalities')}</h2>
          <div className="flex flex-wrap gap-2">
            {modalities.filter((m) => m.active || f.modality_ids.includes(m.id)).map((m) => {
              const on = (f.modality_ids || []).includes(m.id);
              return (
                <button key={m.id} type="button" disabled={disabled} aria-pressed={on} onClick={() => toggleMod(m.id)}
                  className={`chip h-9 px-3.5 border ${on ? 'chip-brand border-brand-600' : 'bg-white dark:bg-night-elevated line title'}`}>
                  {on && <CheckCircle2 size={14} />}{L(m)}
                </button>
              );
            })}
          </div>
        </section>
        {!disabled && (
          <div className="flex flex-wrap items-center justify-end gap-2 sticky bottom-0 py-3 bg-surface/95 dark:bg-night-bg/95">
            {me?.needs_cosign && <span className="text-caption muted me-auto">{t('will_need_cosign')}</span>}
            <button type="button" className="btn-secondary btn-md" onClick={() => save('draft')}>{t('save_draft')}</button>
            <ConfirmButton className="btn-primary btn-md" message={t('sign_confirm')} check={canSign} onConfirm={() => save('signed')}>{t('sign_note')}</ConfirmButton>
          </div>
        )}
      </div>
    </div>
  );
}

export function CosignQueue() {
  const { me } = useApp();
  const sessions = useTable('treatment_sessions');
  const assessments = useTable('assessments');
  const discharges = useTable('discharges');
  const toast = useToast();
  const { patientById, staffById } = useLookups();
  const items = useMemo(() => [
    ...discharges.filter((s) => s.status === 'awaiting_cosign' && s.author_id !== me?.id).map((s) => ({ ...s, _kind: 'discharge', _date: s.discharged_on })),
    ...sessions.filter((s) => s.status === 'awaiting_cosign' && s.author_id !== me?.id).map((s) => ({ ...s, _kind: 'session', _date: s.session_date })),
    ...assessments.filter((s) => s.status === 'awaiting_cosign' && s.author_id !== me?.id).map((s) => ({ ...s, _kind: 'assessment', _date: s.assessed_on })),
  ].sort((a, b) => a._date.localeCompare(b._date)), [sessions, assessments, discharges, me]);
  return (
    <div className="rise">
      <PageHead title={t('notes_to_cosign')} subtitle={`${items.length}`} />
      <div className="panel overflow-x-auto">
        {items.length ? (
          <table className="table">
            <thead><tr><th>{t('date')}</th><th>{t('patient')}</th><th>{t('therapist')}</th><th>{t('details')}</th><th /></tr></thead>
            <tbody>{items.map((s) => (
              <tr key={s.id}>
                <td className="tabular">{fmtDate(s._date)}</td>
                <td>{patientName(patientById[s.patient_id])}</td>
                <td>{personName(staffById[s.author_id])}</td>
                <td className="max-w-[320px] truncate" dir="auto">{s._kind === 'session' ? (s.subjective || s.free_text) : s._kind === 'discharge' ? t('discharge_letter') : t('assessment')}</td>
                <td>{s._kind === 'discharge' ? (
                  <span className="flex gap-2">
                    <a className="btn-secondary btn-sm" href={`${import.meta.env.BASE_URL}print/discharge/${s.id}`} target="_blank" rel="noopener noreferrer">{t('open')}</a>
                    <button type="button" className="btn-primary btn-sm" onClick={() => { sync.rpc('cosign_note', { p_table: 'discharges', p_id: s.id }, { table: 'discharges', id: s.id, local: { status: 'cosigned' } }); toast(t('cosign_done')); }}>{t('cosign')}</button>
                  </span>
                ) : <Link className="btn-secondary btn-sm" to={s._kind === 'session' ? `/sessions/${s.id}` : `/assessments/${s.id}`}>{t('open')}</Link>}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <Empty title={t('all_clear')} />}
      </div>
    </div>
  );
}

export function DischargeForm() {
  const { id } = useParams();
  const patient = useRow('patients', id);
  const { me } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ discharged_on: today(), reason: 'goals_met', outcome_summary: '', recommendations: '' });
  if (!patient) return <Empty title={t('not_found')} />;
  const save = () => {
    const reasonText = t(`reason_${f.reason}`);
    if (!firstClick('discharge')) return;
    sync.insert('discharges', { patient_id: id, discharged_on: f.discharged_on, reason: reasonText, outcome_summary: f.outcome_summary.trim() || null, recommendations: f.recommendations.trim() || null, author_id: me?.id });
    // The server marks the patient discharged; mirror it on this device straight away.
    const p = sync.row('patients', id);
    if (p) { sync.maps.patients[id] = { ...p, status: 'discharged' }; sync.emit(['patients']); }
    toast(t('saved'));
    nav(`/patients/${id}`);
  };
  return (
    <div className="rise max-w-2xl">
      <PageHead title={t('discharge_patient')} back={`/patients/${id}`} />
      <NoteHeader patient={patient} />
      <section className="panel panel-pad space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label={t('date')} type="date" value={f.discharged_on} onChange={(e) => setF({ ...f, discharged_on: e.target.value })} />
          <Select label={t('discharge_reason')} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}
            options={['goals_met', 'self', 'referred', 'other'].map((r) => ({ value: r, label: t(`reason_${r}`) }))} />
        </div>
        <TextArea label={t('outcome_summary')} rows={5} value={f.outcome_summary} onChange={(e) => setF({ ...f, outcome_summary: e.target.value })} />
        <TextArea label={t('recommendations')} rows={4} value={f.recommendations} onChange={(e) => setF({ ...f, recommendations: e.target.value })} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-md" onClick={() => nav(-1)}>{t('cancel')}</button>
          {me?.needs_cosign && <span className="text-caption muted me-auto self-center">{t('will_need_cosign')}</span>}
          <ConfirmButton className="btn-primary btn-md" message={t('discharge_confirm')} onConfirm={save}>{t('discharge')}</ConfirmButton>
        </div>
      </section>
    </div>
  );
}

