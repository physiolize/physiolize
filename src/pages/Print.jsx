import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { paidOn, creditOn, dueOn } from '../lib/ledger.js';
import { Navigate, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useApp, useTable, useLookups, useRow, useSyncState } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { t, tp, L } from '../lib/i18n.js';
import { patientName, patientOtherName, personName, fmtDate, money, age, today } from '../lib/format.js';
import { conditionTypeLabel } from '../lib/labels.js';
import { asset, clinicLogoUrl } from '../components/ui.jsx';
import { nextOn } from '../lib/flags.js';

const Statement = lazy(() => import('../next/Prints.jsx').then((m) => ({ default: m.Statement })));
const DaySheet = lazy(() => import('../next/Prints.jsx').then((m) => ({ default: m.DaySheet })));
const ClaimSheet = lazy(() => import('../next/Prints.jsx').then((m) => ({ default: m.ClaimSheet })));
const HomeSheet = lazy(() => import('../next/HomeSheet.jsx'));
const ReportSheet = lazy(() => import('../next/fin/Paper.jsx').then((m) => ({ default: m.ReportSheet })));

function Sheet({ title, children, wide, tight }) {
  const { clinic } = useApp();
  // The sheet a patient takes home carries the clinic's name and mark, not ours. Ours is a small
  // mark in the footer, the way a printer's imprint sits at the foot of a page.
  const logo = clinicLogoUrl(clinic?.logo_path);
  return (
    <div className="min-h-screen bg-ink-100 dark:bg-night-bg py-6 print:py-0 print:bg-white">
      <div className={`${wide ? 'max-w-6xl' : 'max-w-3xl'} mx-auto flex justify-end gap-2 mb-3 px-4 no-print`}>
        <button type="button" className="btn-primary btn-md" onClick={() => window.print()}><Printer size={16} />{tp('print')}</button>
      </div>
      <article className={`print-sheet ${wide ? 'max-w-6xl' : 'max-w-3xl'} mx-auto bg-white text-ink-900 rounded-panel shadow-card p-8 sm:p-12`}>
        <header className="flex items-start justify-between gap-6 border-b-2 border-brand-600 pb-4 mb-6">
          <div className="flex items-center gap-4">
            {logo && <img src={logo} alt="" className="object-contain" style={{ maxHeight: 56, maxWidth: 190 }} />}
            <div className={logo ? 'border-s border-ink-200 ps-4' : ''}>
              <div className="text-title-2">{L(clinic)}</div>
              <div className="text-body-s text-ink-600">{clinic?.address}</div>
            </div>
          </div>
          <div className="text-end text-body-s text-ink-600">
            <div className="ltr">{clinic?.phone}</div><div className="ltr">{clinic?.email}</div>
            {clinic?.tax_registration_number && <div>{tp('tax_registration')}: <span className="ltr">{clinic.tax_registration_number}</span></div>}
          </div>
        </header>
        <h1 className="text-title-2 mb-5">{title}</h1>
        {children}
        <footer className={`${tight ? 'mt-5 pt-3' : 'mt-10 pt-4'} border-t border-ink-200 text-caption text-ink-500 flex items-center justify-between gap-4`}>
          <span>{tp('printed_on', { date: fmtDate(today()) })}</span>
          <span className="flex items-center gap-1.5">
            <img src={asset('brand/physiolize-icon-crimson.svg')} alt="" style={{ height: 13 }} />
            Physiolize
          </span>
        </footer>
      </article>
    </div>
  );
}

const KV = ({ k, v }) => <div className="flex justify-between gap-3 py-1 border-b border-ink-100"><span className="text-ink-600">{k}</span><span className="text-end">{v || '—'}</span></div>;

// bill = فاتورة: اللي مش من حق اللي بيطبع يشوفه ما بيطلعش خالص، بدل شرطة فاضية
function PatientBlock({ p, dx = p.diagnosis, bill = false }) {
  const { insurerById } = useLookups();
  return (
    <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-6">
      <KV k={tp('patient')} v={[patientName(p), patientOtherName(p)].filter(Boolean).join(' · ')} />
      <KV k={tp('file_number')} v={<span className="ltr">{p.file_number}</span>} />
      <KV k={tp('date_of_birth')} v={p.date_of_birth ? `${fmtDate(p.date_of_birth)} (${tp('age_years', { n: age(p.date_of_birth) })})` : ''} />
      {(!bill || p.national_id) && <KV k={tp('national_id')} v={<span className="ltr">{p.national_id}</span>} />}
      {(!bill || dx) && <KV k={tp('diagnosis')} v={dx} />}
      <KV k={tp('insurer')} v={p.insurer_id ? `${L(insurerById[p.insurer_id])} · ${p.insurance_number || ''}` : tp('self_pay')} />
    </div>
  );
}

function Signatures({ name }) {
  return (
    <div className="grid grid-cols-2 gap-10 mt-12 text-body-s">
      <div><div className="border-t border-ink-400 pt-1">{tp('signature')}{name ? ` · ${name}` : ''}</div></div>
      <div><div className="border-t border-ink-400 pt-1">{tp('stamp')}</div></div>
    </div>
  );
}

function useCase(patientId) {
  const sessions = useTable('treatment_sessions');
  const assessments = useTable('assessments');
  const appts = useTable('appointments');
  return useMemo(() => {
    const S = sessions.filter((s) => s.patient_id === patientId && s.status !== 'draft').sort((a, b) => a.session_date.localeCompare(b.session_date));
    const A = assessments.filter((s) => s.patient_id === patientId && s.status !== 'draft').sort((a, b) => a.assessed_on.localeCompare(b.assessed_on));
    const attended = appts.filter((a) => a.patient_id === patientId && a.status === 'completed').length;
    const painStart = A[0]?.pain_score ?? S.find((s) => s.pain_before != null)?.pain_before;
    const last = [...S].reverse().find((s) => s.pain_after != null || s.pain_before != null);
    return { S, A, attended, painStart, painEnd: last ? last.pain_after ?? last.pain_before : null,
      first: S[0]?.session_date || A[0]?.assessed_on, lastDate: S[S.length - 1]?.session_date };
  }, [sessions, assessments, appts, patientId]);
}

function CaseReport({ id }) {
  const p = useRow('patients', id);
  const { staffById, modalityById } = useLookups();
  const c = useCase(id);
  if (!p) return null;
  const mods = [...new Set(c.S.flatMap((s) => s.modality_ids || []))].map((m) => L(modalityById[m])).filter(Boolean);
  const a0 = c.A[0];
  return (
    <Sheet title={tp('case_report')}>
      <PatientBlock p={p} />
      <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-6">
        <KV k={tp('treatment_period')} v={`${fmtDate(c.first)} → ${fmtDate(c.lastDate)}`} />
        <KV k={tp('sessions_attended')} v={c.attended} />
        <KV k={tp('initial_pain')} v={c.painStart != null ? `${c.painStart}/10` : ''} />
        <KV k={tp('final_pain')} v={c.painEnd != null ? `${c.painEnd}/10` : ''} />
        <KV k={tp('primary_therapist')} v={personName(staffById[p.primary_therapist_id])} />
      </div>
      {a0 && (
        <section className="mb-6">
          <h2 className="text-title-3 mb-2">{tp('assessment')} · {conditionTypeLabel(a0.condition_type)} · {fmtDate(a0.assessed_on)}</h2>
          {(a0.rom || []).length > 0 && <p className="text-body-s"><b>{tp('rom')}:</b> {(a0.rom || []).map((r) => `${r.joint || ''} ${r.movement || ''} ${r.active ?? ''}°/${r.normal ?? ''}°`).join(' · ')}</p>}
          {(a0.functional_scores || []).length > 0 && <p className="text-body-s"><b>{tp('functional_scores')}:</b> {a0.functional_scores.map((r) => `${r.scale} ${r.score}/${r.max || ''}`).join(' · ')}</p>}
          {a0.goals && <p className="text-body-s mt-1"><b>{tp('goals')}:</b> {a0.goals}</p>}
          {a0.plan && <p className="text-body-s mt-1"><b>{tp('plan')}:</b> {a0.plan}</p>}
        </section>
      )}
      {mods.length > 0 && <p className="text-body-s mb-6"><b>{tp('treatments_used')}:</b> {mods.join('، ')}</p>}
      <section>
        <h2 className="text-title-3 mb-2">{tp('tab_sessions')}</h2>
        <table className="w-full text-body-s border-collapse">
          <thead><tr className="text-start border-b border-ink-300"><th className="text-start py-1">{tp('date')}</th><th className="text-start">{tp('pain_before')}</th><th className="text-start">{tp('pain_after')}</th><th className="text-start">{tp('details')}</th></tr></thead>
          <tbody>{c.S.slice(-20).map((s) => (
            <tr key={s.id} className="border-b border-ink-100 align-top"><td className="py-1 pe-2 whitespace-nowrap">{fmtDate(s.session_date)}</td><td>{s.pain_before ?? '—'}</td><td>{s.pain_after ?? '—'}</td>
              <td className="py-1">{s.note_format === 'free' ? s.free_text : [s.subjective, s.assessment].filter(Boolean).join(' · ')}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <Signatures name={personName(staffById[p.primary_therapist_id])} />
    </Sheet>
  );
}

function DischargeLetter({ id }) {
  const d = useRow('discharges', id);
  const p = useRow('patients', d?.patient_id);
  const { staffById } = useLookups();
  const c = useCase(d?.patient_id);
  if (!d || !p) return null;
  return (
    <Sheet title={tp('discharge_letter')}>
      <p className="mb-4">{tp('to_whom')}</p>
      <PatientBlock p={p} />
      <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-6">
        <KV k={tp('treatment_period')} v={`${fmtDate(c.first)} → ${fmtDate(d.discharged_on)}`} />
        <KV k={tp('sessions_attended')} v={c.attended} />
        <KV k={tp('initial_pain')} v={c.painStart != null ? `${c.painStart}/10` : ''} />
        <KV k={tp('final_pain')} v={c.painEnd != null ? `${c.painEnd}/10` : ''} />
        <KV k={tp('discharge_reason')} v={d.reason} />
      </div>
      <h2 className="text-title-3 mb-1">{tp('outcome_summary')}</h2>
      <p className="whitespace-pre-line mb-4">{d.outcome_summary || '—'}</p>
      <h2 className="text-title-3 mb-1">{tp('recommendations')}</h2>
      <p className="whitespace-pre-line">{d.recommendations || '—'}</p>
      <Signatures name={personName(staffById[d.author_id])} />
    </Sheet>
  );
}

function InvoiceDoc({ id, insurance }) {
  const inv = useRow('invoices', id);
  const payments = useTable('payments');
  const p = useRow('patients', inv?.patient_id);
  const { insurerById, staffById } = useLookups();
  const mine = useCase(inv?.patient_id);
  // اللي بيجهّز المطالبات ومش بيقرا الملف الطبي: السيرفر بيديله التشخيص وفترة العلاج للورقة دي بس
  const { can } = useApp(); const [paper, setPaper] = useState(null); const ask = !!insurance && !!inv?.insurer_id && !can('clinical.view');
  useEffect(() => { if (ask) supabase.rpc('claim_paper', { p_invoice: id }).then(({ data, error }) => setPaper(error ? { error } : data?.[0] || {})); }, [ask, id]);
  if (!inv || !p || (ask && !paper)) return null;
  if (paper?.error) return <Sheet title={tp('insurance_report')}><p className="text-body">{navigator.onLine ? t('not_allowed') : t('online_only')}</p></Sheet>;
  const c = ask ? { first: paper.first_on, lastDate: paper.last_on, attended: paper.attended, painStart: paper.pain_start, painEnd: paper.pain_end } : mine;
  const paid = paidOn(inv.id, payments);
  const credit = creditOn(inv, payments);
  return (
    <Sheet title={insurance ? tp('insurance_report') : `${tp('invoice')} ${inv.number || ''}`}>
      <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-4">
        <KV k={tp('invoice_no')} v={<span className="ltr">{inv.number}</span>} />
        <KV k={tp('date')} v={fmtDate(inv.issued_on)} />
      </div>
      <PatientBlock p={p} dx={ask ? paper.diagnosis : p.diagnosis} bill={!insurance} />
      <table className="w-full text-body-s border-collapse mb-4">
        <thead><tr className="border-b border-ink-300"><th className="text-start py-1">{tp('item')}</th><th className="text-start">{tp('qty')}</th><th className="text-start">{tp('price')}</th><th className="text-end">{tp('total')}</th></tr></thead>
        <tbody>{(inv.items || []).map((it, i) => (
          <tr key={i} className="border-b border-ink-100"><td className="py-1">{L(it)}</td><td>{it.qty}</td><td>{money(it.price, inv.currency)}</td><td className="text-end">{money(it.qty * it.price, inv.currency)}</td></tr>
        ))}</tbody>
      </table>
      <div className="max-w-xs ms-auto text-body-s">
        <KV k={tp('subtotal')} v={money(inv.subtotal, inv.currency)} />
        {Number(inv.discount_amount) > 0 && <KV k={tp('discount')} v={`− ${money(inv.discount_amount, inv.currency)}`} />}
        {Number(inv.vat_amount) > 0 && <KV k={tp('vat', { rate: Number(inv.vat_rate) })} v={money(inv.vat_amount, inv.currency)} />}
        <KV k={<b>{tp('total')}</b>} v={<b>{money(inv.total, inv.currency)}</b>} />
        {Number(inv.insurer_share) > 0 && <KV k={`${tp('insurer_share')} · ${L(insurerById[inv.insurer_id])}`} v={money(inv.insurer_share, inv.currency)} />}
        {Number(inv.insurer_share) > 0 && <KV k={tp('patient_share')} v={money(inv.patient_share, inv.currency)} />}
        {!insurance && <KV k={tp('paid_so_far')} v={money(paid, inv.currency)} />}
        {!insurance && credit > 0 && <KV k={tp('refund_credit')} v={`− ${money(credit, inv.currency)}`} />}
        {!insurance && <KV k={tp('balance_due')} v={money(Math.max(0, dueOn(inv, payments)), inv.currency)} />}
      </div>
      {insurance && (
        <section className="mt-6 text-body-s">
          <KV k={tp('treatment_period')} v={`${fmtDate(c.first)} → ${fmtDate(c.lastDate)}`} />
          <KV k={tp('sessions_attended')} v={c.attended} />
          <KV k={tp('initial_pain')} v={c.painStart != null ? `${c.painStart}/10` : ''} />
          <KV k={tp('final_pain')} v={c.painEnd != null ? `${c.painEnd}/10` : ''} />
        </section>
      )}
      <Signatures name={insurance ? personName(staffById[p.primary_therapist_id]) : ''} />
    </Sheet>
  );
}

function Receipt({ id }) {
  const pay = useRow('payments', id);
  const inv = useRow('invoices', pay?.invoice_id);
  const p = useRow('patients', pay?.patient_id);
  const { staffById } = useLookups();
  if (!pay || !p) return null;
  const refund = pay.kind === 'refund';
  return (
    <Sheet title={refund ? tp('refund_receipt') : tp('receipt')}>
      <div className="text-body max-w-md space-y-1">
        <KV k={tp('receipt_no')} v={<span className="ltr">{pay.receipt_number}</span>} />
        <KV k={tp('date')} v={fmtDate(pay.paid_at)} />
        <KV k={tp('patient')} v={`${patientName(p)} · ${p.file_number}`} />
        <KV k={tp('invoice_no')} v={<span className="ltr">{inv?.number}</span>} />
        <KV k={tp('method')} v={tp(`pm_${pay.method}`)} />
        {pay.reference && <KV k={tp('reference')} v={<span className="ltr">{pay.reference}</span>} />}
        {refund && pay.reason && <KV k={tp('reason')} v={pay.reason} />}
        <KV k={<b>{refund ? tp('refunded_amount') : tp('amount')}</b>} v={<b className="tabular">{refund ? '−' : ''}{money(pay.amount, inv?.currency)}</b>} />
        <KV k={tp('by', { name: '' }).trim() || '—'} v={personName(staffById[pay.received_by])} />
      </div>
      <Signatures />
    </Sheet>
  );
}

/**
 * The handoff: what the therapist taking this patient needs before the first
 * session, on one page. Everything here is already in the record; the sheet's
 * only job is that nobody has to go looking for it.
 */
function HandoffSheet({ id }) {
  const patient = useRow('patients', id);
  const history = useRow('medical_history', id);
  const plans = useTable('treatment_plans');
  const staff = useTable('memberships');
  const { A } = useCase(id);
  const assessment = A[A.length - 1];
  const plan = plans
    .filter((x) => x.patient_id === id && !x.deleted_at && x.status === 'active')
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  if (!patient) return <Navigate to="/" replace />;
  const therapist = staff.find((m) => m.id === (plan?.therapist_id ?? patient.primary_therapist_id));
  const author = staff.find((m) => m.id === (plan?.author_id ?? assessment?.author_id));

  const Block = ({ label, children }) => (children ? (
    <div className="mb-3 break-inside-avoid">
      <div className="text-caption title uppercase tracking-wide text-ink-500">{label}</div>
      <div className="text-body-s whitespace-pre-wrap">{children}</div>
    </div>
  ) : null);

  return (
    <Sheet title={tp('handoff')}>
      <section className="grid grid-cols-2 gap-x-8 gap-y-1 text-body-s mb-5 pb-4 border-b border-ink-200">
        <div><b>{tp('patient')}:</b> {patientName(patient)}</div>
        <div><b>{tp('age')}:</b> {age(patient.date_of_birth) ?? '—'}</div>
        <div><b>{tp('phone')}:</b> <span className="ltr">{patient.phone || '—'}</span></div>
        <div><b>{tp('diagnosis')}:</b> {patient.diagnosis || conditionTypeLabel(patient.condition_type) || '—'}</div>
        <div><b>{tp('treating_therapist')}:</b> {therapist ? personName(therapist) : '—'}</div>
        <div><b>{tp('assessed_on')}:</b> {assessment ? fmtDate(assessment.assessed_on) : '—'}</div>
      </section>

      {/* red flags first: the one thing that must not be read last */}
      {(history?.special_history || history?.precautions || plan?.precautions) && (
        <section className="mb-5 p-3 border-s-4 border-brand-600 bg-ink-50 break-inside-avoid">
          <Block label={tp('special_history')}>{history?.special_history}</Block>
          <Block label={tp('precautions')}>{history?.precautions}</Block>
          <Block label={tp('precautions_plan')}>{plan?.precautions}</Block>
        </section>
      )}

      <section className="grid grid-cols-2 gap-x-8 mb-5">
        <Block label={tp('present_history')}>{history?.present_history}</Block>
        <Block label={tp('personal_history')}>{history?.personal_history}</Block>
        <Block label={tp('past_history')}>
          {[history?.chronic_conditions, history?.past_surgeries].filter(Boolean).join(' · ') || null}
        </Block>
        <Block label={tp('medications')}>{history?.medications}</Block>
        <Block label={tp('allergies')}>{history?.allergies}</Block>
      </section>

      <Block label={tp('goals')}>{plan?.goals || assessment?.goals}</Block>

      {(plan?.exercises || []).length > 0 && (
        <section className="mt-4 break-inside-avoid">
          <div className="text-caption title uppercase tracking-wide text-ink-500 mb-1">{tp('exercises')}</div>
          <table className="w-full text-body-s">
            <thead>
              <tr className="border-b border-ink-300 text-start">
                <th className="text-start py-1">{tp('exercise_name')}</th>
                <th className="text-start py-1 w-16">{tp('sets')}</th>
                <th className="text-start py-1 w-16">{tp('reps')}</th>
                <th className="text-start py-1 w-20">{tp('hold_s')}</th>
                <th className="text-start py-1 w-28">{tp('frequency')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.exercises.map((e, i) => (
                <tr key={i} className="border-b border-ink-100">
                  <td className="py-1">{e.name}</td>
                  <td className="py-1">{e.sets ?? '—'}</td>
                  <td className="py-1">{e.reps ?? '—'}</td>
                  <td className="py-1">{e.hold_s ?? '—'}</td>
                  <td className="py-1">{e.frequency || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <Signatures name={author ? personName(author) : ''} />
    </Sheet>
  );
}

export default function Print() {
  const { kind, id } = useParams();
  const { session, me } = useApp();
  const s = useSyncState();
  if (session === null) return <Navigate to="/login" replace />;
  if (!s.ready || !me) return <div className="p-10 text-center muted">{tp('loading')}</div>;
  if (kind === 'case') return <CaseReport id={id} />;
  if (kind === 'discharge') return <DischargeLetter id={id} />;
  if (kind === 'invoice') return <InvoiceDoc id={id} />;
  if (kind === 'insurance') return <InvoiceDoc id={id} insurance />;
  if (kind === 'receipt') return <Receipt id={id} />;
  if (kind === 'handoff') return <HandoffSheet id={id} />;
  if (kind === 'home' && nextOn()) return <Suspense fallback={null}><HomeSheet id={id} Sheet={Sheet} /></Suspense>;
  const Next = nextOn() && { statement: Statement, day: DaySheet, claims: ClaimSheet, report: ReportSheet }[kind];
  if (Next) return <Suspense fallback={null}><Next id={id} Sheet={Sheet} /></Suspense>;
  return <Navigate to="/" replace />;
}
