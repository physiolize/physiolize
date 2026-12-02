import { useMemo } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useApp, useTable, useLookups, useRow, useSyncState } from '../lib/app.jsx';
import { t, L } from '../lib/i18n.js';
import { patientName, patientOtherName, personName, fmtDate, money, age, today } from '../lib/format.js';
import { conditionTypeLabel } from '../lib/labels.js';
import { asset } from '../components/ui.jsx';

function Sheet({ title, children }) {
  const { clinic } = useApp();
  return (
    <div className="min-h-screen bg-ink-100 dark:bg-night-bg py-6 print:py-0 print:bg-white">
      <div className="max-w-3xl mx-auto flex justify-end gap-2 mb-3 px-4 no-print">
        <button type="button" className="btn-primary btn-md" onClick={() => window.print()}><Printer size={16} />{t('print')}</button>
      </div>
      <article className="print-sheet max-w-3xl mx-auto bg-white text-ink-900 rounded-panel shadow-card p-8 sm:p-12">
        <header className="flex items-start justify-between gap-6 border-b-2 border-brand-600 pb-4 mb-6">
          <div className="flex items-center gap-4">
            <img src={asset('brand/physiolize-horizontal-crimson-navy.svg')} alt="Physiolize" style={{ height: 34 }} />
            <div className="border-s border-ink-200 ps-4">
              <div className="text-title-3">{L(clinic)}</div>
              <div className="text-body-s text-ink-600">{clinic?.address}</div>
            </div>
          </div>
          <div className="text-end text-body-s text-ink-600">
            <div className="ltr">{clinic?.phone}</div><div className="ltr">{clinic?.email}</div>
            {clinic?.tax_registration_number && <div>{t('tax_registration')}: <span className="ltr">{clinic.tax_registration_number}</span></div>}
          </div>
        </header>
        <h1 className="text-title-2 mb-5">{title}</h1>
        {children}
        <footer className="mt-10 pt-4 border-t border-ink-200 text-caption text-ink-500 flex justify-between">
          <span>{t('printed_on', { date: fmtDate(today()) })}</span><span>Physiolize</span>
        </footer>
      </article>
    </div>
  );
}

const KV = ({ k, v }) => <div className="flex justify-between gap-3 py-1 border-b border-ink-100"><span className="text-ink-600">{k}</span><span className="text-end">{v || '—'}</span></div>;

function PatientBlock({ p }) {
  const { insurerById } = useLookups();
  return (
    <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-6">
      <KV k={t('patient')} v={`${patientName(p)} · ${patientOtherName(p)}`} />
      <KV k={t('file_number')} v={<span className="ltr">{p.file_number}</span>} />
      <KV k={t('date_of_birth')} v={p.date_of_birth ? `${fmtDate(p.date_of_birth)} (${t('age_years', { n: age(p.date_of_birth) })})` : ''} />
      <KV k={t('national_id')} v={<span className="ltr">{p.national_id}</span>} />
      <KV k={t('diagnosis')} v={p.diagnosis} />
      <KV k={t('insurer')} v={p.insurer_id ? `${L(insurerById[p.insurer_id])} · ${p.insurance_number || ''}` : t('self_pay')} />
    </div>
  );
}

function Signatures({ name }) {
  return (
    <div className="grid grid-cols-2 gap-10 mt-12 text-body-s">
      <div><div className="border-t border-ink-400 pt-1">{t('signature')}{name ? ` · ${name}` : ''}</div></div>
      <div><div className="border-t border-ink-400 pt-1">{t('stamp')}</div></div>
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
    <Sheet title={t('case_report')}>
      <PatientBlock p={p} />
      <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-6">
        <KV k={t('treatment_period')} v={`${fmtDate(c.first)} → ${fmtDate(c.lastDate)}`} />
        <KV k={t('sessions_attended')} v={c.attended} />
        <KV k={t('initial_pain')} v={c.painStart != null ? `${c.painStart}/10` : ''} />
        <KV k={t('final_pain')} v={c.painEnd != null ? `${c.painEnd}/10` : ''} />
        <KV k={t('primary_therapist')} v={personName(staffById[p.primary_therapist_id])} />
      </div>
      {a0 && (
        <section className="mb-6">
          <h2 className="text-title-3 mb-2">{t('assessment')} · {conditionTypeLabel(a0.condition_type)} · {fmtDate(a0.assessed_on)}</h2>
          {(a0.rom || []).length > 0 && <p className="text-body-s"><b>{t('rom')}:</b> {(a0.rom || []).map((r) => `${r.joint || ''} ${r.movement || ''} ${r.active ?? ''}°/${r.normal ?? ''}°`).join(' · ')}</p>}
          {(a0.functional_scores || []).length > 0 && <p className="text-body-s"><b>{t('functional_scores')}:</b> {a0.functional_scores.map((r) => `${r.scale} ${r.score}/${r.max || ''}`).join(' · ')}</p>}
          {a0.goals && <p className="text-body-s mt-1"><b>{t('goals')}:</b> {a0.goals}</p>}
          {a0.plan && <p className="text-body-s mt-1"><b>{t('plan')}:</b> {a0.plan}</p>}
        </section>
      )}
      {mods.length > 0 && <p className="text-body-s mb-6"><b>{t('treatments_used')}:</b> {mods.join('، ')}</p>}
      <section>
        <h2 className="text-title-3 mb-2">{t('tab_sessions')}</h2>
        <table className="w-full text-body-s border-collapse">
          <thead><tr className="text-start border-b border-ink-300"><th className="text-start py-1">{t('date')}</th><th className="text-start">{t('pain_before')}</th><th className="text-start">{t('pain_after')}</th><th className="text-start">{t('details')}</th></tr></thead>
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
    <Sheet title={t('discharge_letter')}>
      <p className="mb-4">{t('to_whom')}</p>
      <PatientBlock p={p} />
      <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-6">
        <KV k={t('treatment_period')} v={`${fmtDate(c.first)} → ${fmtDate(d.discharged_on)}`} />
        <KV k={t('sessions_attended')} v={c.attended} />
        <KV k={t('initial_pain')} v={c.painStart != null ? `${c.painStart}/10` : ''} />
        <KV k={t('final_pain')} v={c.painEnd != null ? `${c.painEnd}/10` : ''} />
        <KV k={t('discharge_reason')} v={d.reason} />
      </div>
      <h2 className="text-title-3 mb-1">{t('outcome_summary')}</h2>
      <p className="whitespace-pre-line mb-4">{d.outcome_summary || '—'}</p>
      <h2 className="text-title-3 mb-1">{t('recommendations')}</h2>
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
  const c = useCase(inv?.patient_id);
  if (!inv || !p) return null;
  const paid = payments.filter((x) => x.invoice_id === inv.id).reduce((s, x) => s + (x.kind === 'refund' ? -1 : 1) * Number(x.amount), 0);
  return (
    <Sheet title={insurance ? t('insurance_report') : `${t('invoice')} ${inv.number || ''}`}>
      <div className="grid sm:grid-cols-2 gap-x-8 text-body-s mb-4">
        <KV k={t('invoice_no')} v={<span className="ltr">{inv.number}</span>} />
        <KV k={t('date')} v={fmtDate(inv.issued_on)} />
      </div>
      <PatientBlock p={p} />
      <table className="w-full text-body-s border-collapse mb-4">
        <thead><tr className="border-b border-ink-300"><th className="text-start py-1">{t('item')}</th><th className="text-start">{t('qty')}</th><th className="text-start">{t('price')}</th><th className="text-end">{t('total')}</th></tr></thead>
        <tbody>{(inv.items || []).map((it, i) => (
          <tr key={i} className="border-b border-ink-100"><td className="py-1">{L(it)}</td><td>{it.qty}</td><td>{money(it.price, inv.currency)}</td><td className="text-end">{money(it.qty * it.price, inv.currency)}</td></tr>
        ))}</tbody>
      </table>
      <div className="max-w-xs ms-auto text-body-s">
        <KV k={t('subtotal')} v={money(inv.subtotal, inv.currency)} />
        {Number(inv.discount_amount) > 0 && <KV k={t('discount')} v={`− ${money(inv.discount_amount, inv.currency)}`} />}
        {Number(inv.vat_amount) > 0 && <KV k={t('vat', { rate: Number(inv.vat_rate) })} v={money(inv.vat_amount, inv.currency)} />}
        <KV k={<b>{t('total')}</b>} v={<b>{money(inv.total, inv.currency)}</b>} />
        {Number(inv.insurer_share) > 0 && <KV k={`${t('insurer_share')} · ${L(insurerById[inv.insurer_id])}`} v={money(inv.insurer_share, inv.currency)} />}
        {Number(inv.insurer_share) > 0 && <KV k={t('patient_share')} v={money(inv.patient_share, inv.currency)} />}
        {!insurance && <KV k={t('paid_so_far')} v={money(paid, inv.currency)} />}
        {!insurance && <KV k={t('balance_due')} v={money(Math.max(0, inv.total - paid), inv.currency)} />}
      </div>
      {insurance && (
        <section className="mt-6 text-body-s">
          <KV k={t('treatment_period')} v={`${fmtDate(c.first)} → ${fmtDate(c.lastDate)}`} />
          <KV k={t('sessions_attended')} v={c.attended} />
          <KV k={t('initial_pain')} v={c.painStart != null ? `${c.painStart}/10` : ''} />
          <KV k={t('final_pain')} v={c.painEnd != null ? `${c.painEnd}/10` : ''} />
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
    <Sheet title={refund ? t('refund_receipt') : t('receipt')}>
      <div className="text-body max-w-md space-y-1">
        <KV k={t('receipt_no')} v={<span className="ltr">{pay.receipt_number}</span>} />
        <KV k={t('date')} v={fmtDate(pay.paid_at)} />
        <KV k={t('patient')} v={`${patientName(p)} · ${p.file_number}`} />
        <KV k={t('invoice_no')} v={<span className="ltr">{inv?.number}</span>} />
        <KV k={t('method')} v={t(`pm_${pay.method}`)} />
        {pay.reference && <KV k={t('reference')} v={<span className="ltr">{pay.reference}</span>} />}
        {refund && pay.reason && <KV k={t('reason')} v={pay.reason} />}
        <KV k={<b>{refund ? t('refunded_amount') : t('amount')}</b>} v={<b className="tabular">{refund ? '−' : ''}{money(pay.amount, inv?.currency)}</b>} />
        <KV k={t('by', { name: '' }).trim() || '—'} v={personName(staffById[pay.received_by])} />
      </div>
      <Signatures />
    </Sheet>
  );
}

export default function Print() {
  const { kind, id } = useParams();
  const { session, me } = useApp();
  const s = useSyncState();
  if (session === null) return <Navigate to="/login" replace />;
  if (!s.ready || !me) return <div className="p-10 text-center muted">{t('loading')}</div>;
  if (kind === 'case') return <CaseReport id={id} />;
  if (kind === 'discharge') return <DischargeLetter id={id} />;
  if (kind === 'invoice') return <InvoiceDoc id={id} />;
  if (kind === 'insurance') return <InvoiceDoc id={id} insurance />;
  if (kind === 'receipt') return <Receipt id={id} />;
  return <Navigate to="/" replace />;
}
