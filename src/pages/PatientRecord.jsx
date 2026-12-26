import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Phone, MessageCircle, Pencil, CalendarPlus, PenLine, ClipboardList, Receipt, LogOut, Printer, Upload, FileText, Image as ImageIcon, RotateCcw, Download } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { patientDueOn, invoiceStatus } from '../lib/ledger.js';
import { supabase } from '../lib/supabase.js';
import { t, L } from '../lib/i18n.js';
import { SafetyBanner } from './Clinical.jsx';
import { patientName, patientOtherName, personName, age, fmtDate, fmtDateTime, fmtTime, money, waLink } from '../lib/format.js';
import { PATIENT_STATUS, APPT_STATUS, NOTE_STATUS, FILE_KINDS, label, tone, conditionGroupLabel, conditionTypeLabel } from '../lib/labels.js';
import { PageHead, Panel, Empty, StatusChip, Avatar, Tabs, LineChart, Modal, MoreMenu, Select, Input, useToast, NotAllowed } from '../components/ui.jsx';
import { PackageScheduleButton } from '../components/PackageSchedule.jsx';
import Progress from '../components/Progress.jsx';
import Plan from '../components/Plan.jsx';
import { nextOn } from '../lib/flags.js';
import { T } from '../next/catalog.js';

const NextTop = lazy(() => import('../next/patient.jsx').then((m) => ({ default: m.PatientTop })));
const NextMenu = lazy(() => import('../next/patient.jsx').then((m) => ({ default: m.PatientMenu })));
const NextDialog = lazy(() => import('../next/patient.jsx').then((m) => ({ default: m.PatientDialog })));
const NextMoney = lazy(() => import('../next/money.jsx').then((m) => ({ default: m.PatientMoney })));
const NextPackage = lazy(() => import('../next/money.jsx').then((m) => ({ default: m.PackageActions })));
const NextPlan = lazy(() => import('../next/Plan.jsx'));
const NextProgress = lazy(() => import('../next/Progress.jsx'));

function Row({ k, v, ltr }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b line last:border-0">
      <dt className="text-body-s muted">{k}</dt>
      <dd className={`text-body-s title text-end ${ltr ? 'ltr' : ''}`}>{v || '—'}</dd>
    </div>
  );
}

function FileUpload({ patient, onClose }) {
  const { clinicId } = useApp();
  const toast = useToast();
  const [kind, setKind] = useState('xray');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async () => {
    if (!file) return setError(t('required'));
    if (file.size > 20 * 1024 * 1024) return setError(t('file_too_big'));
    if (!navigator.onLine) return setError(t('online_only'));
    setBusy(true);
    const id = crypto.randomUUID();
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${clinicId}/${patient.id}/${id}.${ext}`;
    const { error: e1 } = await supabase.storage.from('patient-files').upload(path, file, { contentType: file.type, upsert: false });
    if (e1) { setBusy(false); return setError(e1.message); }
    sync.insert('patient_files', { id, patient_id: patient.id, kind, title: title.trim() || file.name, storage_path: path, mime_type: file.type, size_bytes: file.size });
    setBusy(false);
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={t('upload_file')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" disabled={busy} onClick={upload}>{busy ? t('uploading') : t('upload_file')}</button></>}>
      <div className="space-y-4">
        <Select label={t('file_kind')} value={kind} onChange={(e) => setKind(e.target.value)} options={FILE_KINDS.map((k) => ({ value: k, label: t(`kind_${k}`) }))} />
        <Input label={t('file_title')} value={title} onChange={(e) => setTitle(e.target.value)} />
        <div>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-body-s" aria-label={t('upload_file')} />
          <div className="hint">PDF, JPG, PNG · 20 MB</div>
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

async function openFile(path) {
  const { data, error } = await supabase.storage.from('patient-files').createSignedUrl(path, 120);
  if (!error) window.open(data.signedUrl, '_blank', 'noopener');
}

export default function PatientRecord() {
  const { id } = useParams();
  const p = useRow('patients', id);
  const history = useRow('medical_history', id);
  const { can, clinic } = useApp();
  const { staffById, insurerById, serviceById, modalityById } = useLookups();
  const appts = useTable('appointments');
  const assessments = useTable('assessments');
  const sessions = useTable('treatment_sessions');
  const files = useTable('patient_files');
  const invoices = useTable('invoices');
  const payments = useTable('payments');
  const pkgs = useTable('patient_packages');
  const discharges = useTable('discharges');
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [upload, setUpload] = useState(false);
  const cur = clinic?.currency || 'EGP';
  const [nextDialog, setNextDialog] = useState(null);
  const seesDx = !nextOn() || can('clinical.view'); // التشخيص للي بيعالج، مش للاستقبال
  // حالة واحدة من حالات المريض، أو كلها
  const caseId = nextOn() ? params.get('case') ?? 'all' : 'all';
  const setCase = (v) => { const n = new URLSearchParams(params); if (v === 'all') n.delete('case'); else n.set('case', v); setParams(n, { replace: true }); };
  const caseQ = caseId !== 'all' && caseId ? `case=${caseId}` : '';

  const mine = useMemo(() => {
    const by = (rows, key = 'patient_id') => rows.filter((r) => r[key] === id);
    const inCase = (rows) => (caseId === 'all' ? rows : rows.filter((r) => (r.case_id || '') === caseId));
    return {
      appts: inCase(by(appts)).sort((a, b) => b.starts_at.localeCompare(a.starts_at)),
      assessments: inCase(by(assessments)).sort((a, b) => b.assessed_on.localeCompare(a.assessed_on)),
      sessions: inCase(by(sessions)).sort((a, b) => b.session_date.localeCompare(a.session_date)),
      files: by(files).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')),
      invoices: by(invoices).sort((a, b) => b.issued_on.localeCompare(a.issued_on)),
      payments: by(payments),
      pkgs: by(pkgs),
      discharge: by(discharges).sort((a, b) => b.discharged_on.localeCompare(a.discharged_on))[0],
    };
  }, [appts, assessments, sessions, files, invoices, payments, pkgs, discharges, id, caseId]);

  const pain = useMemo(() => [...mine.sessions].reverse().filter((s) => s.pain_before != null)
    .map((s) => ({ label: fmtDate(s.session_date, 'short'), value: s.pain_before })), [mine.sessions]);

  if (!p) return <Empty title={t('not_found')} />;
  const balance = mine.invoices.filter((i) => i.status !== 'void').reduce((s, i) => s + patientDueOn(i, mine.payments), 0);
  const next = mine.appts.filter((a) => ['scheduled', 'requested'].includes(a.status) && new Date(a.starts_at) >= new Date()).pop();
  const setTab = (v) => setParams({ tab: v, ...(caseId !== 'all' ? { case: caseId } : {}) }, { replace: true });

  const tabs = [
    { value: 'overview', label: t('tab_overview') },
    can('schedule.view') && { value: 'visits', label: t('tab_visits'), count: mine.appts.length },
    can('clinical.view') && { value: 'assessments', label: t('tab_assessments'), count: mine.assessments.length },
    can('clinical.view') && { value: 'progress', label: t('tab_progress') },
    can('clinical.view') && { value: 'plan', label: t('tab_plan') },
    can('clinical.view') && { value: 'sessions', label: t('tab_sessions'), count: mine.sessions.length },
    can('clinical.view') && { value: 'files', label: t('tab_files'), count: mine.files.length },
    can('billing.view') && { value: 'billing', label: t('tab_billing'), count: mine.invoices.length },
  ].filter(Boolean);
  // لينك قديم أو تاب مش من حق الموظف: الملخص بدل صفحة فاضية
  const tab = tabs.some((x) => x.value === params.get('tab')) ? params.get('tab') : 'overview';

  return (
    <div className="rise">
      <PageHead back="/patients" title={
        <span className="flex items-center gap-3"><Avatar name={patientName(p)} size={44} /><span>{patientName(p)}</span></span>}
        subtitle={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="ltr">{p.file_number || t('pending_number')}</span>
          {patientOtherName(p) && <span>{patientOtherName(p)}</span>}
          {p.date_of_birth && <span>{t('age_years', { n: age(p.date_of_birth) })}</span>}
          <StatusChip tone={tone(PATIENT_STATUS, p.status)}>{label(PATIENT_STATUS, p.status)}</StatusChip>
        </span>}
        actions={<>
          {p.phone && <a href={`tel:${p.phone}`} className="btn-secondary btn-md"><Phone size={16} />{t('call')}</a>}
          {p.phone && <a href={waLink(p.phone, '')} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-md"><MessageCircle size={16} />{t('whatsapp')}</a>}
          <MoreMenu label={t('more')}>
            {!nextOn() && can('clinical.edit') && p.status !== 'discharged' && <Link to={`/patients/${id}/assessment/new${caseQ && `?${caseQ}`}`} className="menu-item"><ClipboardList size={17} />{t('new_assessment')}</Link>}
            {can('billing.edit') && <Link to={`/billing/invoice/new?patient=${id}`} className="menu-item"><Receipt size={17} />{t('new_invoice')}</Link>}
            {can('clinical.view') && <a href={`${import.meta.env.BASE_URL}print/case/${id}`} target="_blank" rel="noopener noreferrer" className="menu-item"><Printer size={17} />{t('case_report')}</a>}
            {can('clinical.view') && <a href={`${import.meta.env.BASE_URL}print/handoff/${id}`} target="_blank" rel="noopener noreferrer" className="menu-item"><FileText size={17} />{t('print_handoff')}</a>}
            {nextOn() && <Suspense fallback={null}><NextMenu onPick={setNextDialog} /></Suspense>}
            {can('patients.edit') && <Link to={`/patients/${id}/edit`} className="menu-item"><Pencil size={17} />{t('edit')}</Link>}
            {can('clinical.edit') && p.status !== 'discharged' && <Link to={`/patients/${id}/discharge`} className="menu-item"><LogOut size={17} />{t('discharge')}</Link>}
            {can('patients.edit') && p.status === 'discharged' && (
              <button type="button" className="menu-item" onClick={() => sync.update('patients', id, { status: 'active' })}><RotateCcw size={17} />{t('reopen_case')}</button>
            )}
          </MoreMenu>
        </>} />

      {/* The two things a therapist opens this page to do stay in the open; the rest
          sit behind one button, so the page starts with the record and not with a wall
          of equally loud choices. */}
      <div className="flex flex-wrap gap-2 mb-5 no-print">
        {can('schedule.edit') && p.status !== 'discharged' && <Link to={`/schedule/new?patient=${id}`} className="btn-primary btn-md"><CalendarPlus size={18} />{t('book_visit')}</Link>}
        {nextOn() && can('clinical.edit') && p.status !== 'discharged' && <Link to={`/patients/${id}/assessment/new${caseQ && `?${caseQ}`}`} className="btn-primary btn-md"><ClipboardList size={18} />{t('new_assessment')}</Link>}
        {can('clinical.edit') && p.status !== 'discharged' && <Link to={`/patients/${id}/session/new${caseQ && `?${caseQ}`}`} className="btn-primary btn-md"><PenLine size={18} />{t('new_session')}</Link>}
      </div>

      <PatientAlerts p={p} />
      {nextDialog && <Suspense fallback={null}><NextDialog which={nextDialog} p={p} onClose={() => setNextDialog(null)} /></Suspense>}
      {nextOn() && <Suspense fallback={null}><NextTop p={p} onTab={setTab} caseId={caseId} setCase={setCase} /></Suspense>}
      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'overview' && (
        <div className="grid lg:grid-cols-3 gap-4">
          <Panel title={t('personal_details')}>
            <dl>
              <Row k={t('gender')} v={p.gender ? t(p.gender) : ''} />
              <Row k={t('date_of_birth')} v={fmtDate(p.date_of_birth)} />
              <Row k={t('national_id')} v={p.national_id} ltr />
              <Row k={t('occupation')} v={p.occupation} />
              <Row k={t('phone')} v={p.phone} ltr />
              <Row k={t('email')} v={p.email} ltr />
              <Row k={t('address')} v={[p.address, p.city].filter(Boolean).join(', ')} />
              <Row k={t('emergency_contact')} v={[p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join(' · ')} />
            </dl>
          </Panel>
          <Panel title={seesDx ? t('diagnosis') : T('Follow-up and insurance', 'المتابعة والتأمين')}>
            <dl>
              {seesDx && <Row k={t('diagnosis')} v={p.diagnosis} />}
              {seesDx && <Row k={t('condition_group')} v={conditionGroupLabel(p.condition_group)} />}
              <Row k={t('primary_therapist')} v={personName(staffById[p.primary_therapist_id])} />
              <Row k={t('referring_doctor')} v={p.referring_doctor} />
              <Row k={t('insurer')} v={p.insurer_id ? L(insurerById[p.insurer_id]) : t('self_pay')} />
              <Row k={t('insurance_number')} v={p.insurance_number} ltr />
              <Row k={t('next_visit')} v={next ? fmtDateTime(next.starts_at) : ''} />
              {can('billing.view') && <Row k={t('balance_due')} v={money(Math.max(0, balance), cur)} />}
              <Row k={t('consent')} v={p.consent_given_at ? fmtDate(p.consent_given_at) : ''} />
            </dl>
          </Panel>
          {can('clinical.view') ? (
            <div className="space-y-4">
              <Panel title={t('pain_over_time')}>
                {pain.length >= 2 ? <LineChart points={pain} /> : <Empty title="—" />}
              </Panel>
              <Panel title={t('medical_history')}>
                <dl>
                  <Row k={t('chronic_conditions')} v={history?.chronic_conditions} />
                  <Row k={t('past_surgeries')} v={history?.past_surgeries} />
                  <Row k={t('medications')} v={history?.medications} />
                  <Row k={t('allergies')} v={history?.allergies} />
                </dl>
              </Panel>
              {mine.pkgs.length > 0 && (
                <Panel title={t('patient_packages')}>
                  {mine.pkgs.map((k) => (
                    <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 text-body-s py-1">
                      <span>{fmtDate(k.starts_on)} → {fmtDate(k.expires_on)}</span>
                      <span className="flex items-center gap-2">
                        <span className="chip chip-brand">{t('sessions_left', { n: k.sessions_total - k.sessions_used })}</span>
                        <PackageScheduleButton pkg={k} />{nextOn() && <Suspense fallback={null}><NextPackage k={k} /></Suspense>}
                      </span>
                    </div>
                  ))}
                </Panel>
              )}
            </div>
          ) : null}
          {mine.discharge && !['awaiting_cosign', 'returned'].includes(mine.discharge.status) && (
            <Panel title={t('discharge')} className="lg:col-span-3"
              actions={<a href={`${import.meta.env.BASE_URL}print/discharge/${mine.discharge.id}`} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm"><Printer size={16} />{t('discharge_letter')}</a>}>
              <p className="text-body-s muted">{fmtDate(mine.discharge.discharged_on)} · {mine.discharge.reason}</p>
              <p className="text-body mt-2 whitespace-pre-line">{mine.discharge.outcome_summary}</p>
            </Panel>
          )}
        </div>
      )}

      {tab === 'visits' && (
        <div className="panel overflow-x-auto">
          {mine.appts.length ? (
            <table className="table">
              <thead><tr><th>{t('date')}</th><th>{t('service')}</th><th>{t('therapist')}</th><th>{t('status')}</th></tr></thead>
              <tbody>{mine.appts.map((a) => (
                <tr key={a.id} className={can('schedule.edit') ? 'row-link' : ''} onClick={() => can('schedule.edit') && nav(`/schedule/${a.id}`)}>
                  <td className="tabular">{fmtDate(a.starts_at)} · <span className="time">{fmtTime(a.starts_at)}</span></td>
                  <td>{L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}</td>
                  <td>{personName(staffById[a.therapist_id])}</td>
                  <td><StatusChip tone={tone(APPT_STATUS, a.status)}>{label(APPT_STATUS, a.status)}</StatusChip></td>
                </tr>))}
              </tbody>
            </table>
          ) : <Empty />}
        </div>
      )}

      {tab === 'assessments' && (can('clinical.view') ? (
        <div className="space-y-3">
          {mine.assessments.length ? mine.assessments.map((a) => (
            <Link key={a.id} to={`/assessments/${a.id}`} className="panel panel-pad block hover:border-brand-400">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="text-label title">{conditionTypeLabel(a.condition_type)} · {fmtDate(a.assessed_on)}</div>
                <StatusChip tone={tone(NOTE_STATUS, a.status)}>{label(NOTE_STATUS, a.status)}</StatusChip>
              </div>
              <div className="text-body-s muted mt-1">{personName(staffById[a.author_id])}{a.pain_score != null ? ` · ${t('pain_score')}: ${a.pain_score}` : ''}</div>
              {a.goals && <p className="text-body-s mt-2 line-clamp-2">{a.goals}</p>}
            </Link>
          )) : <Empty />}
        </div>
      ) : <NotAllowed />)}

      {tab === 'progress' && (can('clinical.view')
        ? (nextOn() ? <Suspense fallback={null}><NextProgress patient={p} canEdit={can('clinical.edit')} /></Suspense> : <Progress patient={p} canEdit={can('clinical.edit')} />)
        : <NotAllowed />)}

      {tab === 'plan' && (can('clinical.view')
        ? (nextOn() ? <Suspense fallback={null}><NextPlan key={caseId} caseId={caseId === 'all' ? undefined : caseId} patient={p} canEdit={can('clinical.edit')} /></Suspense> : <Plan patient={p} canEdit={can('clinical.edit')} />)
        : <NotAllowed />)}

      {tab === 'sessions' && (can('clinical.view') ? (
        <div className="space-y-3">
          {mine.sessions.length ? mine.sessions.map((s) => (
            <Link key={s.id} to={`/sessions/${s.id}`} className="panel panel-pad block hover:border-brand-400">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="text-label title">{fmtDate(s.session_date)} · {personName(staffById[s.author_id])}</div>
                <StatusChip tone={tone(NOTE_STATUS, s.status)}>{label(NOTE_STATUS, s.status)}</StatusChip>
              </div>
              <p className="text-body-s mt-1.5 line-clamp-2">{s.note_format === 'free' ? s.free_text : s.subjective}</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {s.pain_before != null && <span className="chip chip-grey">{t('pain_before')} {s.pain_before} · {t('pain_after')} {s.pain_after ?? '–'}</span>}
                {(s.modality_ids || []).map((m) => modalityById[m] && <span key={m} className="chip chip-brand">{L(modalityById[m])}</span>)}
              </div>
            </Link>
          )) : <Empty />}
        </div>
      ) : <NotAllowed />)}

      {tab === 'files' && (can('clinical.view') ? (
        <div>
          {can('clinical.edit') && <button type="button" className="btn-primary btn-md mb-3" onClick={() => setUpload(true)}><Upload size={16} />{t('upload_file')}</button>}
          {mine.files.length ? (
            <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {mine.files.map((f) => (
                <li key={f.id} className="panel p-3 flex items-center gap-3">
                  {(f.mime_type || '').startsWith('image/') ? <ImageIcon className="text-teal-strong flex-shrink-0" /> : <FileText className="text-teal-strong flex-shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-label-s title truncate">{f.title}</div>
                    <div className="text-caption muted">{t(`kind_${f.kind}`)} · {fmtDate(f.created_at)}</div>
                  </div>
                  <button type="button" className="btn-ghost btn-icon" onClick={() => openFile(f.storage_path)} aria-label={t('open')} disabled={f._pending}><Download size={16} /></button>
                </li>
              ))}
            </ul>
          ) : <Empty />}
          {upload && <FileUpload patient={p} onClose={() => setUpload(false)} />}
        </div>
      ) : <NotAllowed />)}

      {tab === 'billing' && nextOn() && can('billing.view') && <Suspense fallback={null}><NextMoney p={p} /></Suspense>}
      {tab === 'billing' && (can('billing.view') ? (
        <div className="panel overflow-x-auto">
          {mine.invoices.length ? (
            <table className="table">
              <thead><tr><th>{t('invoice_no')}</th><th>{t('date')}</th><th>{t('total')}</th><th>{t('patient_share')}</th><th>{t('status')}</th></tr></thead>
              <tbody>{mine.invoices.map((i) => (
                <tr key={i.id} className="row-link" onClick={() => nav(`/invoices/${i.id}`)}>
                  <td className="ltr text-start">{i.number || t('pending_number')}</td>
                  <td className="tabular">{fmtDate(i.issued_on)}</td>
                  <td className="tabular">{money(i.total, i.currency)}</td>
                  <td className="tabular">{money(i.patient_share, i.currency)}</td>
                  <td><StatusChip tone={invoiceStatus(i, mine.payments).tone}>{invoiceStatus(i, mine.payments).label}</StatusChip></td>
                </tr>))}
              </tbody>
            </table>
          ) : <Empty />}
        </div>
      ) : <NotAllowed />)}
    </div>
  );
}

// What everyone opening this record must notice first: discharge, a clinical hold, and the safety notes.
function PatientAlerts({ p }) {
  const { can } = useApp();
  return (
    <>
      {p.status === 'discharged' && <p className="chip chip-grey mb-4 whitespace-normal">{t('patient_discharged_note')}</p>}
      {p.status === 'on_hold' && <p role="note" className="chip chip-bad mb-4 whitespace-normal">{t('clinical_hold_note')}</p>}
      {can('clinical.view') && <SafetyBanner patientId={p.id} />}
    </>
  );
}
