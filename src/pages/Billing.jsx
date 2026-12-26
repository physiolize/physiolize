import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Printer, Wallet, Download, FileCheck2 } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fullName, patientName, fmtDate, money, today, addMonths, monthStart, localDateOf, personName, searchKey } from '../lib/format.js';
import { AskDiscount, VoidInvoice } from '../components/Approvals.jsx';
import { useExport } from '../lib/exporting.js';
import { CLAIM_STATUS, PAYMENT_METHODS, label, tone } from '../lib/labels.js';
import { PageHead, Panel, Empty, StatusChip, Input, Select, TextArea, Modal, Tabs, Stat, useToast, ConfirmButton, firstClick } from '../components/ui.jsx';
import { GiveAdvanceButton, AdvancesList, canGiveAdvance } from '../components/Advance.jsx';
import { PackageScheduleButton } from '../components/PackageSchedule.jsx';
import { ManualRevenueList } from '../components/ManualRevenue.jsx';
import { DailyClose, useClosed, directError } from '../components/Closing.jsx';
import { incomeRows, sumBetween } from '../lib/income.js';
import { nextOn } from '../lib/flags.js';
import { inBranch } from '../lib/branch.js';
import { T } from '../next/catalog.js';

const part = (name) => lazy(() => import('../next/money.jsx').then((m) => ({ default: m[name] })));
const OverdueTab = part('OverdueTab'); const BatchClaims = part('BatchClaims'); const PackageActions = part('PackageActions'); const InvoiceExtras = part('InvoiceExtras'); const ProductPicker = part('ProductPicker');
import { round2, paidOn, creditOn, dueOn, patientDueOn, invoiceStatus } from '../lib/ledger.js';

// Same formula as the server (app.guard_invoice): VAT only on taxable lines, after their share of the discount.
export function invoiceTotals({ items, discountKind, discountValue, vatEnabled, vatRate, coverage }) {
  const line = (i) => round2(Number(i.qty || 0) * Number(i.price || 0));
  const subtotal = round2(items.reduce((s, i) => s + line(i), 0));
  const taxableSub = round2(items.filter((i) => i.taxable).reduce((s, i) => s + line(i), 0));
  let discount = discountKind === 'percent' ? subtotal * Math.min(100, Number(discountValue || 0)) / 100 : discountKind === 'amount' ? Number(discountValue || 0) : 0;
  discount = round2(Math.min(subtotal, Math.max(0, discount)));
  const base = subtotal > 0 ? taxableSub - round2(discount * taxableSub / subtotal) : 0;
  const vat = vatEnabled ? round2(base * Number(vatRate || 0) / 100) : 0;
  const total = round2(subtotal - discount + vat);
  const insurer = coverage ? round2(total * coverage / 100) : 0;
  return { subtotal, discount, vat, total, insurer, patient: round2(total - insurer) };
}

export function InvoiceChip({ invoice, payments }) {
  const s = invoiceStatus(invoice, payments);
  return <StatusChip tone={s.tone}>{s.label}</StatusChip>;
}

function PaymentModal({ invoice, onClose, installment }) {
  const closedIn = useClosed();
  const closed = closedIn.day(today()) || closedIn.month(today());
  const payments = useTable('payments');
  const installments = useTable('installments');
  const toast = useToast();
  const due = dueOn(invoice, payments);
  const patientDue = patientDueOn(invoice, payments);
  const [f, setF] = useState({ amount: installment ? Number(installment.amount) : Math.max(0, patientDue > 0 ? patientDue : due), method: 'cash', reference: '', count: 3, first_due: today() });
  const methods = PAYMENT_METHODS.filter((m) => m !== 'insurance' && (!installment || m !== 'installment'));
  const [error, setError] = useState('');
  const save = () => {
    const amount = round2(f.amount);
    if (f.method === 'installment') {
      if (f.count < 2 || f.count > 24) return setError(t('required'));
      if (!firstClick('payment')) return;
      const each = round2(amount / f.count);
      for (let i = 0; i < f.count; i++) {
        const day = String(Math.min(28, Number(f.first_due.slice(8)))).padStart(2, '0');
        sync.insert('installments', { invoice_id: invoice.id, due_on: i === 0 ? f.first_due : addMonths(f.first_due, i).slice(0, 8) + day, amount: i === f.count - 1 ? round2(amount - each * (f.count - 1)) : each });
      }
      toast(t('saved'));
      return onClose();
    }
    if (!amount || amount <= 0) return setError(t('required'));
    if (amount > due + 0.001) return setError(t('amount_too_high'));
    if (closed) return setError(t('day_closed_pay'));
    if (!firstClick('payment')) return;
    const pay = sync.insert('payments', { invoice_id: invoice.id, patient_id: invoice.patient_id, amount, method: f.method, reference: f.reference.trim() || null, paid_at: new Date().toISOString() });
    if (installment) sync.update('installments', installment.id, { payment_id: pay.id });
    toast(t('saved'));
    onClose();
  };
  const open = installments.filter((i) => i.invoice_id === invoice.id && !i.payment_id);
  return (
    <Modal title={t('take_payment')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-4">
        <div className="flex justify-between text-body-s"><span className="muted">{t('balance_due')}</span><span className="title tabular">{money(due, invoice.currency)}</span></div>
        <Select label={t('method')} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={methods.map((m) => ({ value: m, label: t(`pm_${m}`) }))} />
        <Input label={t('amount')} type="number" min="0" step="0.01" value={f.amount} disabled={!!installment} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} error={error} />
        {f.method === 'installment' ? (
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('installments_count')} type="number" min="2" max="24" value={f.count} onChange={(e) => setF({ ...f, count: Number(e.target.value) })} />
            <Input label={t('first_due')} type="date" value={f.first_due} onChange={(e) => setF({ ...f, first_due: e.target.value })} />
          </div>
        ) : (
          <Input label={t('reference')} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} dir="ltr" hint={f.method === 'instapay' || f.method === 'vodafone_cash' ? t('transaction_id') : undefined} />
        )}
        {open.length > 0 && f.method !== 'installment' && <p className="hint">{t('installment_plan')}: {open.length}</p>}
      </div>
    </Modal>
  );
}

function RefundModal({ invoice, onClose }) {
  const closedIn = useClosed();
  const closed = closedIn.day(today()) || closedIn.month(today());
  const payments = useTable('payments');
  const toast = useToast();
  const paid = paidOn(invoice.id, payments);
  const [f, setF] = useState({ amount: paid, method: 'cash', refund_kind: 'credit', reason: '' });
  const [error, setError] = useState('');
  const save = () => {
    const amount = round2(f.amount);
    if (!amount || amount <= 0 || amount > paid + 0.001) return setError(t('amount_too_high'));
    if (!f.reason.trim()) return setError(t('refund_reason_required'));
    if (closed) return setError(t('day_closed_pay'));
    if (!firstClick('refund')) return;
    sync.insert('payments', { invoice_id: invoice.id, patient_id: invoice.patient_id, amount, method: f.method, kind: 'refund', refund_kind: f.refund_kind, reason: f.reason.trim(), paid_at: new Date().toISOString() });
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={t('refund')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-danger btn-md" onClick={save}>{t('refund')}</button></>}>
      <div className="space-y-4">
        <div className="flex justify-between text-body-s"><span className="muted">{t('paid_so_far')}</span><span className="title tabular">{money(paid, invoice.currency)}</span></div>
        <Input label={t('amount')} type="number" min="0" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} />
        <Select label={t('method')} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={PAYMENT_METHODS.filter((m) => !['insurance', 'installment'].includes(m)).map((m) => ({ value: m, label: t(`pm_${m}`) }))} />
        <Select label={t('refund_kind')} value={f.refund_kind} onChange={(e) => setF({ ...f, refund_kind: e.target.value })} hint={t(`refund_${f.refund_kind}_hint`)}
          options={['credit', 'redo'].map((k) => ({ value: k, label: t(`refund_${k}`) }))} />
        <TextArea label={t('refund_reason')} rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} error={error} />
      </div>
    </Modal>
  );
}

/** only='insurance': نفس الصفحة بس بتاعة التأمين، للمحاسب. */
export function Billing({ only }) {
  const saveFile = useExport();
  const { can, clinic, prefs } = useApp();
  const everyInvoice = useTable('invoices');
  const invoices = useMemo(() => (nextOn() ? everyInvoice.filter(inBranch) : everyInvoice), [everyInvoice, prefs.branch]); // eslint-disable-line react-hooks/exhaustive-deps
  const payments = useTable('payments');
  const revenue = useTable('revenue_entries');
  const claims = useTable('insurance_claims');
  const advances = useTable('staff_advances');
  const pkgs = useTable('patient_packages');
  const installments = useTable('installments');
  const { patientById, insurerById, packageById, staffById } = useLookups();
  const [payInst, setPayInst] = useState(null);
  const [params, setParams] = useSearchParams();
  const next = nextOn();
  const tab = params.get('tab') || (only ? 'batch' : 'invoices');
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const toast = useToast();
  const cur = clinic?.currency || 'EGP';

  const filtered = useMemo(() => {
    const s = searchKey(q).trim();
    return invoices
      .filter((i) => status === 'all' || (status === 'open' ? ['issued', 'partially_paid'].includes(i.status) : i.status === status))
      .filter((i) => !s || searchKey(i.number).includes(s) || searchKey(fullName(patientById[i.patient_id] || {})).includes(s))
      .sort((a, b) => (b.issued_on + b.number).localeCompare(a.issued_on + a.number));
  }, [invoices, status, q, patientById]);

  const ms = monthStart();
  const stats = useMemo(() => ({
    collectedMonth: sumBetween(incomeRows(payments, revenue), ms, today()),
    outstanding: invoices.filter((i) => ['issued', 'partially_paid'].includes(i.status)).reduce((s, i) => s + Math.max(0, dueOn(i, payments)), 0),
    insurers: claims.filter((c) => !['paid', 'rejected'].includes(c.status)).reduce((s, c) => s + Number(c.amount), 0),
    overdue: installments.filter((i) => !i.payment_id && i.due_on < today()).length,
  }), [payments, revenue, invoices, claims, installments, ms]);

  const invoicesWithoutClaim = useMemo(() => {
    const have = new Set(claims.map((c) => c.invoice_id));
    return invoices.filter((i) => i.insurer_id && Number(i.insurer_share) > 0 && i.status !== 'void' && !have.has(i.id));
  }, [invoices, claims]);

  const createClaims = () => {
    for (const i of invoicesWithoutClaim) sync.insert('insurance_claims', { insurer_id: i.insurer_id, invoice_id: i.id, patient_id: i.patient_id, amount: i.insurer_share, status: 'pending' });
    toast(t('saved'));
  };

  const exportCsv = () => saveFile('invoices', 'invoices.csv', [
    ['Number', 'Date', 'Patient', 'Total', 'Insurance', 'Patient share', 'Paid', 'Status', 'Currency'],
    ...filtered.map((i) => [i.number, i.issued_on, fullName(patientById[i.patient_id] || {}, 'en'), i.total, i.insurer_share, i.patient_share, paidOn(i.id, payments), i.status, i.currency]),
  ]);

  return (
    <div className="rise">
      <PageHead title={only ? T('Insurance', 'التأمين') : next ? T('Invoices', 'الفواتير') : t('billing')}
        actions={!only && <>
          <button type="button" className="btn-secondary btn-md" onClick={exportCsv}><Download size={16} />{t('export_csv')}</button>
          {can('billing.edit') && <Link to="/billing/invoice/new" className="btn-primary btn-md"><Plus size={18} />{t('new_invoice')}</Link>}
        </>} />
      {!next && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat label={t('collected_month')} value={money(stats.collectedMonth, cur)} />
        <Stat label={t('outstanding')} value={money(stats.outstanding, cur)} tone={stats.outstanding ? 'text-warn-600' : ''} />
        <Stat label={t('waiting_insurers')} value={money(stats.insurers, cur)} />
        <Stat label={t('overdue')} value={stats.overdue} tone={stats.overdue ? 'text-bad-600' : ''} hint={t('installment_plan')} />
      </div>}
      <Tabs value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} tabs={only ? [
        { value: 'batch', label: T('Monthly claim', 'مطالبة الشهر') },
        { value: 'claims', label: T('Every claim', 'كل المطالبات'), count: claims.filter((c) => !['paid', 'rejected'].includes(c.status)).length },
      ] : next ? [
        { value: 'invoices', label: t('invoices') }, { value: 'overdue', label: T('Who owes', 'مين عليه فلوس') }, { value: 'payments', label: t('payments') },
        { value: 'packages', label: t('patient_packages'), count: pkgs.length }, { value: 'close', label: T('Cash drawer', 'درج الكاش') },
        { value: 'installments', label: t('installment_plan'), count: installments.filter((i) => !i.payment_id).length }, { value: 'income', label: t('manual_revenue') },
        ...(can('insurance.manage') ? [] : [{ value: 'claims', label: t('claims'), count: claims.filter((c) => !['paid', 'rejected'].includes(c.status)).length }]),
        ...(canGiveAdvance(can) ? [{ value: 'advances', label: t('staff_advances'), count: advances.filter((a) => !a.deleted_at && !a.acknowledged_at).length }] : []),
      ] : [
        { value: 'invoices', label: t('invoices') }, { value: 'payments', label: t('payments') },
        { value: 'income', label: t('manual_revenue') },
        { value: 'claims', label: t('claims'), count: claims.filter((c) => !['paid', 'rejected'].includes(c.status)).length },
        { value: 'installments', label: t('installment_plan'), count: installments.filter((i) => !i.payment_id).length },
        { value: 'packages', label: t('patient_packages'), count: pkgs.length },
        { value: 'close', label: t('daily_close') },
        ...(canGiveAdvance(can) ? [{ value: 'advances', label: t('staff_advances'), count: advances.filter((a) => !a.deleted_at && !a.acknowledged_at).length }] : []),
      ]} />
      {tab === 'advances' && (
        <div className="space-y-3">
          <GiveAdvanceButton />
          <AdvancesList cur={cur} />
        </div>
      )}
      {tab === 'close' && <DailyClose cur={cur} />}
      {nextOn() && tab === 'overdue' && <Suspense fallback={null}><OverdueTab cur={cur} /></Suspense>}
      {nextOn() && tab === 'batch' && <Suspense fallback={null}><BatchClaims cur={cur} /></Suspense>}
      {tab === 'income' && <ManualRevenueList cur={cur} />}

      {tab === 'invoices' && (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            <input className="field max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
            <select className="field w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('status')}>
              <option value="open">{t('inv_issued')} / {t('inv_partially_paid')}</option>
              <option value="paid">{t('inv_paid')}</option><option value="void">{t('inv_void')}</option><option value="all">{t('all')}</option>
            </select>
          </div>
          <div className="panel overflow-x-auto">
            {filtered.length ? (
              <table className="table">
                <thead><tr><th>{t('invoice_no')}</th><th>{t('date')}</th><th>{t('patient')}</th><th>{t('total')}</th><th className="hidden md:table-cell">{t('insurer_share')}</th><th>{t('balance_due')}</th><th>{t('status')}</th></tr></thead>
                <tbody>{filtered.slice(0, 300).map((i) => (
                  <tr key={i.id} className="row-link" onClick={() => nav(`/invoices/${i.id}`)}>
                    <td className="ltr text-start">{i.number || t('pending_number')}</td>
                    <td className="tabular">{fmtDate(i.issued_on)}</td>
                    <td className="truncate max-w-[200px]">{patientName(patientById[i.patient_id])}</td>
                    <td className="tabular">{money(i.total, i.currency)}</td>
                    <td className="tabular hidden md:table-cell">{Number(i.insurer_share) ? money(i.insurer_share, i.currency) : '—'}</td>
                    <td className="tabular">{money(i.status === 'void' ? 0 : Math.max(0, dueOn(i, payments)), i.currency)}</td>
                    <td><InvoiceChip invoice={i} payments={payments} /></td>
                  </tr>))}
                </tbody>
              </table>
            ) : <Empty />}
          </div>
        </>
      )}

      {tab === 'payments' && (
        <div className="panel overflow-x-auto">
          {payments.length ? (
            <table className="table">
              <thead><tr><th>{t('receipt_no')}</th><th>{t('date')}</th><th>{t('patient')}</th><th>{t('amount')}</th><th>{t('method')}</th><th className="hidden md:table-cell">{t('by', { name: '' }).trim()}</th><th /></tr></thead>
              <tbody>{[...payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at)).slice(0, 300).map((p) => (
                <tr key={p.id}>
                  <td className="ltr text-start">{p.receipt_number || t('pending_number')}</td>
                  <td className="tabular">{fmtDate(p.paid_at)}</td>
                  <td>{patientName(patientById[p.patient_id])}</td>
                  <td className={`tabular ${p.kind === 'refund' ? 'text-bad-600' : ''}`}>{p.kind === 'refund' ? `− ${money(p.amount, cur)}` : money(p.amount, cur)}</td>
                  <td>{t(`pm_${p.method}`)}{p.kind === 'refund' && <span className="chip chip-bad ms-1.5">{t('refund')}</span>}</td>
                  <td className="hidden md:table-cell">{personName(staffById[p.received_by])}</td>
                  <td><a className="btn-ghost btn-sm" href={`${import.meta.env.BASE_URL}print/receipt/${p.id}`} target="_blank" rel="noopener noreferrer"><Printer size={16} /></a></td>
                </tr>))}
              </tbody>
            </table>
          ) : <Empty />}
        </div>
      )}

      {tab === 'claims' && (
        <>
          {can('insurance.manage') && invoicesWithoutClaim.length > 0 && (
            <button type="button" className="btn-secondary btn-md mb-3" onClick={createClaims}><FileCheck2 size={16} />{t('claims')} +{invoicesWithoutClaim.length}</button>
          )}
          <div className="panel overflow-x-auto">
            {claims.length ? (
              <table className="table">
                <thead><tr><th>{t('insurer')}</th><th>{t('patient')}</th><th>{t('amount')}</th><th>{t('claim_number')}</th><th>{t('settled_amount')}</th><th>{t('claim_status')}</th></tr></thead>
                <tbody>{[...claims].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 300).map((c) => (
                  <tr key={c.id}>
                    <td>{L(insurerById[c.insurer_id])}</td>
                    <td>{patientName(patientById[c.patient_id])}</td>
                    <td className="tabular">{money(c.amount, cur)}</td>
                    <td>{can('insurance.manage') ? <input className="field min-h-9 h-9 w-32" defaultValue={c.claim_number || ''} dir="ltr" aria-label={t('claim_number')}
                      onBlur={(e) => e.target.value !== (c.claim_number || '') && sync.update('insurance_claims', c.id, { claim_number: e.target.value || null })} /> : c.claim_number || '—'}</td>
                    <td>{can('insurance.manage') ? <input className="field min-h-9 h-9 w-28" type="number" defaultValue={c.settled_amount ?? ''} aria-label={t('settled_amount')}
                      onBlur={(e) => String(c.settled_amount ?? '') !== e.target.value && sync.update('insurance_claims', c.id, { settled_amount: e.target.value === '' ? null : Number(e.target.value) })} /> : money(c.settled_amount, cur)}</td>
                    <td>{can('insurance.manage') ? (
                      <select className="field min-h-9 h-9 w-auto" value={c.status} aria-label={t('claim_status')} onChange={(e) => {
                        const st = e.target.value;
                        sync.update('insurance_claims', c.id, { status: st, submitted_on: st === 'submitted' && !c.submitted_on ? today() : c.submitted_on });
                        // One payment per claim, however many times the status is changed.
                        if (st === 'paid' && c.invoice_id && can('billing.edit') && !payments.some((x) => x.claim_id === c.id)) {
                          const amount = Number(c.settled_amount ?? c.amount);
                          if (amount > 0) sync.insert('payments', { invoice_id: c.invoice_id, patient_id: c.patient_id, amount, method: 'insurance', claim_id: c.id, reference: c.claim_number || null, paid_at: new Date().toISOString() });
                        }
                      }}>
                        {Object.keys(CLAIM_STATUS).map((s) => <option key={s} value={s}>{label(CLAIM_STATUS, s)}</option>)}
                      </select>
                    ) : <StatusChip tone={tone(CLAIM_STATUS, c.status)}>{label(CLAIM_STATUS, c.status)}</StatusChip>}</td>
                  </tr>))}
                </tbody>
              </table>
            ) : <Empty />}
          </div>
        </>
      )}

      {tab === 'installments' && (
        <div className="panel overflow-x-auto">
          {installments.length ? (
            <table className="table">
              <thead><tr><th>{t('due_on')}</th><th>{t('patient')}</th><th>{t('invoice_no')}</th><th>{t('amount')}</th><th>{t('status')}</th><th /></tr></thead>
              <tbody>{[...installments].sort((a, b) => a.due_on.localeCompare(b.due_on)).map((i) => {
                const inv = invoices.find((x) => x.id === i.invoice_id);
                const late = !i.payment_id && i.due_on < today();
                return (
                  <tr key={i.id}>
                    <td className="tabular">{fmtDate(i.due_on)}</td>
                    <td>{patientName(patientById[inv?.patient_id])}</td>
                    <td className="ltr text-start"><Link className="hover:underline" to={`/invoices/${i.invoice_id}`}>{inv?.number}</Link></td>
                    <td className="tabular">{money(i.amount, cur)}</td>
                    <td>{i.payment_id ? <span className="chip chip-ok">{t('inv_paid')}</span> : late ? <span className="chip chip-bad">{t('overdue')}</span> : <span className="chip chip-grey">{t('inv_issued')}</span>}</td>
                    <td>{!i.payment_id && inv && can('billing.edit') && (
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setPayInst({ inst: i, inv })}>{t('mark_paid')}</button>)}</td>
                  </tr>);
              })}
              </tbody>
            </table>
          ) : <Empty />}
        </div>
      )}

      {tab === 'packages' && (
        <div className="panel overflow-x-auto">
          {pkgs.length ? (
            <table className="table">
              <thead><tr><th>{t('patient')}</th><th>{t('packages')}</th><th>{t('sessions')}</th><th>{t('valid_to')}</th><th /></tr></thead>
              <tbody>{pkgs.map((k) => {
                const left = k.sessions_total - k.sessions_used;
                const expired = k.expires_on && k.expires_on < today();
                return (
                  <tr key={k.id}>
                    <td>{patientName(patientById[k.patient_id])}</td>
                    <td>{L(packageById[k.package_id]) || '—'}</td>
                    <td className="tabular">{k.sessions_used} / {k.sessions_total}</td>
                    <td className="tabular">{fmtDate(k.expires_on)} {expired && <span className="chip chip-bad">{t('overdue')}</span>}</td>
                    <td><div className="flex items-center gap-2 whitespace-nowrap">{can('billing.edit') && left > 0 && !expired && !k.frozen_on && (
                      <button type="button" className="btn-secondary btn-sm" onClick={() => {
                        recordPackageSession(k);
                        toast(t('sessions_left', { n: left - 1 }));
                      }}>{t('package_session')}</button>)}
                      <PackageScheduleButton pkg={k} />{nextOn() && <Suspense fallback={null}><PackageActions k={k} /></Suspense>}</div></td>
                  </tr>);
              })}
              </tbody>
            </table>
          ) : <Empty />}
        </div>
      )}
      {payInst && <PaymentModal invoice={payInst.inv} installment={payInst.inst} onClose={() => setPayInst(null)} />}
    </div>
  );
}

// Records one session of a package (optionally against a visit) and mirrors the count on this device.
export function recordPackageSession(pkg, appointmentId = null) {
  sync.insert('package_usages', { patient_package_id: pkg.id, appointment_id: appointmentId, used_on: today() });
  const k = sync.row('patient_packages', pkg.id);
  if (k) { sync.maps.patient_packages[pkg.id] = { ...k, sessions_used: Number(k.sessions_used) + 1 }; sync.emit(['patient_packages']); }
}

/** The package a finished visit draws from: the patient's open one with sessions left. */
export const openPackage = (pkgs, patientId) => pkgs.find((k) => k.patient_id === patientId && k.sessions_used < k.sessions_total && (!k.expires_on || k.expires_on >= today()) && !k.frozen_on);

/**
 * Finishes a visit. A finished visit of a patient with a prepaid package uses one of its sessions
 * straight away, so package balances never drift from the visits actually given.
 * Returns the sessions left when one was used, otherwise null.
 */
export function finishVisit(a, { pkgs, billed, canBill, at }) {
  sync.update('appointments', a.id, { status: 'completed', ...(at ? { finished_at: at } : {}) });
  const pkg = openPackage(pkgs, a.patient_id);
  if (!pkg || billed || !canBill) return null;
  recordPackageSession(pkg, a.id);
  return pkg.sessions_total - pkg.sessions_used - 1;
}

export const DISCOUNT_REASONS = ['family', 'hardship', 'loyal', 'campaign', 'referral', 'complaint', 'other'];

export function InvoiceForm() {
  const [params] = useSearchParams();
  const { clinic, can } = useApp();
  const { patients, services, packages, insurerById } = useLookups();
  const coupons = useTable('coupons');
  const nav = useNavigate();
  const toast = useToast();
  const [patientId, setPatientId] = useState(params.get('patient') || '');
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [discKind, setDiscKind] = useState('percent');
  const [discValue, setDiscValue] = useState(0);
  const [discReason, setDiscReason] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [useInsurance, setUseInsurance] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const patient = patients.find((p) => p.id === patientId);
  const insurer = patient?.insurer_id ? insurerById[patient.insurer_id] : null;
  const cur = clinic?.currency || 'EGP';

  // خصم وافق عليه المدير بيتحسب لوحده، والكوبون له الأولوية
  const [approval, setApproval] = useState(null);
  const kind = coupon ? coupon.kind : approval ? 'amount' : discKind;
  const value = coupon ? coupon.value : approval ? Number(approval.amount) : discValue;
  const totals = invoiceTotals({
    items, discountKind: kind, discountValue: value,
    vatEnabled: clinic?.vat_enabled, vatRate: clinic?.vat_rate, coverage: useInsurance && insurer ? Number(insurer.coverage_percent) : 0,
  });

  const matches = useMemo(() => {
    const s = searchKey(q).trim();
    if (!s) return [];
    return patients.filter((p) => [p.first_name_en, p.last_name_en, p.first_name_ar, p.last_name_ar, `${p.first_name_en || ''} ${p.last_name_en || ''}`, `${p.first_name_ar || ''} ${p.last_name_ar || ''}`, p.file_number, p.phone].some((v) => v && searchKey(v).includes(s))).slice(0, 8);
  }, [q, patients]);

  const addService = (sid) => {
    const s = services.find((x) => x.id === sid);
    if (s) setItems((cur) => [...cur, { type: 'service', service_id: s.id, name_en: s.name_en, name_ar: s.name_ar, qty: 1, price: Number(s.price), taxable: !!s.taxable }]);
  };
  const addPackage = (pid) => {
    const k = packages.find((x) => x.id === pid);
    if (k) setItems((cur) => [...cur, { type: 'package', package_id: k.id, name_en: k.name_en, name_ar: k.name_ar, qty: 1, price: Number(k.price), sessions: k.sessions_count, valid_days: k.valid_days, taxable: !!k.taxable }]);
  };
  const appointmentId = params.get('appointment') || null;
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || !params.get('service') || !services.length) return;
    prefilled.current = true;
    addService(params.get('service'));
  }, [services]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyCoupon = () => {
    const c = coupons.find((x) => x.code.toLowerCase() === couponCode.trim().toLowerCase() && x.active);
    const used = c ? Number(c.used_count || 0) : 0;
    if (!c || (c.valid_from && c.valid_from > today()) || (c.valid_to && c.valid_to < today()) || (c.max_uses && used >= c.max_uses)) { setCoupon(null); return setError(t('coupon_invalid')); }
    setError(''); setCoupon(c);
  };

  const save = () => {
    if (!patient) return setError(t('required'));
    if (!items.length || totals.subtotal <= 0) return setError(t('items'));
    const short = items.find((i) => i.type === 'product' && Number(i.qty) > i.max);
    if (short) return setError(T(`Only ${short.max} of ${L(short)} in stock`, `موجود ${short.max} بس من ${L(short)}`));
    if (totals.discount > 0 && !coupon && !approval && !discReason) return setError(t('discount_reason_required'));
    if (!firstClick('invoice')) return;
    const inv = sync.insert('invoices', {
      patient_id: patient.id, issued_on: today(), currency: cur,
      items: items.map(({ max: _max, ...i }) => ({ ...i, qty: Number(i.qty), price: Number(i.price) })),
      subtotal: totals.subtotal, discount_kind: Number(value) ? kind : null,
      discount_value: Number(value || 0), coupon_id: coupon?.id || null, discount_amount: totals.discount, discount_reason: totals.discount > 0 && !coupon ? discReason || 'other' : null,
      vat_rate: clinic?.vat_enabled ? Number(clinic.vat_rate) : 0, vat_amount: totals.vat, total: totals.total,
      insurer_id: useInsurance && insurer ? insurer.id : null, insurer_share: totals.insurer, patient_share: totals.patient,
      status: 'issued', notes: notes.trim() || null, appointment_id: appointmentId,
    });
    for (const it of items.filter((i) => i.type === 'package')) {
      for (let n = 0; n < Number(it.qty); n++) {
        sync.insert('patient_packages', { patient_id: patient.id, package_id: it.package_id, invoice_id: inv.id, sessions_total: it.sessions, sessions_used: 0, starts_on: today(),
          expires_on: it.valid_days ? new Date(Date.now() + it.valid_days * 86400000).toISOString().slice(0, 10) : null });
      }
    }
    if (totals.insurer > 0 && can('insurance.manage')) {
      sync.insert('insurance_claims', { insurer_id: insurer.id, invoice_id: inv.id, patient_id: patient.id, amount: totals.insurer, status: 'pending' });
    }
    toast(t('saved'));
    nav(`/invoices/${inv.id}`);
  };

  return (
    <div className="rise max-w-3xl">
      <PageHead title={t('new_invoice')} back="/billing" />
      <div className="space-y-4">
        <section className="panel panel-pad">
          <span className="label">{t('patient')} *</span>
          {patient ? (
            <div className="flex items-center justify-between field min-h-11 py-2">
              <span>{patientName(patient)} <span className="muted ltr">{patient.file_number}</span></span>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setPatientId('')}>{t('edit')}</button>
            </div>
          ) : (
            <>
              <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('find_patient')} />
              {matches.length > 0 && <ul className="panel mt-1 divide-y line">{matches.map((p) => (
                <li key={p.id}><button type="button" className="w-full text-start px-3 py-2 hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => { setPatientId(p.id); setQ(''); }}>
                  {patientName(p)} <span className="muted ltr text-caption">{p.file_number}</span></button></li>))}</ul>}
            </>
          )}
          {insurer && (
            <label className="flex items-center gap-2 mt-3 text-body-s">
              <input type="checkbox" checked={useInsurance} onChange={(e) => setUseInsurance(e.target.checked)} className="h-4 w-4" />
              {L(insurer)} · {t('coverage_percent')} {Number(insurer.coverage_percent)}%
            </label>
          )}
        </section>

        <section className="panel panel-pad">
          <h2 className="text-title-3 title mb-3">{t('items')}</h2>
          <div className="grid sm:grid-cols-2 gap-3 mb-3">
            <select className="field" value="" onChange={(e) => addService(e.target.value)} aria-label={t('service')}>
              <option value="">+ {t('service')}</option>
              {services.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{L(s)} · {money(s.price, cur)}</option>)}
            </select>
            <select className="field" value="" onChange={(e) => addPackage(e.target.value)} aria-label={t('packages')}>
              <option value="">+ {t('sell_package')}</option>
              {packages.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{L(s)} · {money(s.price, cur)}</option>)}
            </select>
            {nextOn() && <Suspense fallback={null}><ProductPicker items={items} setItems={setItems} cur={cur} /></Suspense>}
          </div>
          {items.length === 0 ? <p className="muted text-body-s">—</p> : (
            <div className="space-y-2">
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-[1fr_70px_110px_auto] gap-2 items-center">
                  <div className="truncate text-body">{L(it)}{it.type === 'package' && <span className="chip chip-brand ms-2">{it.sessions}</span>}</div>
                  <input className="field" type="number" min="1" value={it.qty} aria-label={t('qty')} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
                  <input className="field" type="number" min="0" step="0.01" value={it.price} aria-label={t('price')} disabled={!can('billing.discount')}
                    onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)))} />
                  <button type="button" className="btn-ghost btn-icon" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={t('remove')}><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          )}
        </section>

        {can('billing.edit') && (
          <section className="panel panel-pad grid sm:grid-cols-3 gap-3 items-end">
            {can('billing.discount') && <>
            <Select label={t('discount')} value={discKind} disabled={!!coupon} onChange={(e) => setDiscKind(e.target.value)}
              options={[{ value: 'percent', label: t('discount_percent') }, { value: 'amount', label: t('discount_amount') }]} />
            <Input label={discKind === 'percent' ? '%' : cur} type="number" min="0" value={discValue} disabled={!!coupon} onChange={(e) => setDiscValue(Number(e.target.value))} />
            </>}
            {can('billing.discount') && totals.discount > 0 && !coupon && (
              <Select label={t('discount_reason')} value={discReason} placeholder={t('choose')} onChange={(e) => setDiscReason(e.target.value)} required
                options={DISCOUNT_REASONS.map((r) => ({ value: r, label: t(`disc_${r}`) }))} />)}
            <div className="flex gap-2 items-end">
              <Input label={t('coupon')} value={couponCode} onChange={(e) => setCouponCode(e.target.value)} dir="ltr" className="flex-1" />
              <button type="button" className="btn-secondary btn-md" onClick={coupon ? () => { setCoupon(null); setCouponCode(''); } : applyCoupon}>{coupon ? t('remove') : t('add')}</button>
            </div>
            <AskDiscount patientId={patientId} apptId={appointmentId} base={totals.subtotal} currency={cur} onApproved={setApproval} />
          </section>
        )}

        <section className="panel panel-pad">
          <TextArea label={t('notes')} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          <dl className="mt-4 space-y-1.5 text-body">
            <div className="flex justify-between"><dt className="muted">{t('subtotal')}</dt><dd className="tabular">{money(totals.subtotal, cur)}</dd></div>
            {totals.discount > 0 && <div className="flex justify-between"><dt className="muted">{t('discount')}{coupon ? ` (${coupon.code})` : ''}</dt><dd className="tabular">− {money(totals.discount, cur)}</dd></div>}
            {clinic?.vat_enabled && <div className="flex justify-between"><dt className="muted">{t('vat', { rate: Number(clinic.vat_rate) })}</dt><dd className="tabular">{money(totals.vat, cur)}</dd></div>}
            <div className="flex justify-between text-title-3 title border-t line pt-2"><dt>{t('total')}</dt><dd className="tabular">{money(totals.total, cur)}</dd></div>
            {totals.insurer > 0 && <>
              <div className="flex justify-between"><dt className="muted">{t('insurer_share')}</dt><dd className="tabular">{money(totals.insurer, cur)}</dd></div>
              <div className="flex justify-between"><dt className="muted">{t('patient_share')}</dt><dd className="tabular">{money(totals.patient, cur)}</dd></div>
            </>}
          </dl>
          {error && <div className="error-text mt-2" role="alert">{error}</div>}
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" className="btn-secondary btn-md" onClick={() => nav(-1)}>{t('cancel')}</button>
            <button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button>
          </div>
        </section>
      </div>
    </div>
  );
}

// A refund either comes off the invoice or is to be paid again. A wrong choice is put right here;
// the amount and the day never change.
function RefundKind({ payment }) {
  const { can } = useApp();
  const closedIn = useClosed();
  const toast = useToast();
  const kind = payment.refund_kind === 'redo' ? 'redo' : 'credit';
  const other = kind === 'redo' ? 'credit' : 'redo';
  const change = async () => {
    try {
      await sync.direct('set_refund_kind', { p_payment: payment.id, p_kind: other });
      toast(t('saved'));
    } catch (e) { toast(directError(e), 'bad'); }
  };
  return (
    <span className="text-caption muted">{t(`refund_${kind}`)}
      {(can('billing.discount') || can('staff.manage')) && !closedIn.month(localDateOf(payment.paid_at)) && (
        <ConfirmButton className="btn-ghost btn-sm" message={t('refund_change', { kind: t(`refund_${other}`) })} onConfirm={change}>{t('edit')}</ConfirmButton>)}
    </span>
  );
}

export function InvoiceView() {
  const { invId } = useParams();
  const inv = useRow('invoices', invId);
  const payments = useTable('payments');
  const installments = useTable('installments');
  const invoicePkgs = useTable('patient_packages').filter((k) => k.invoice_id === invId && !k.deleted_at);
  const { can } = useApp();
  const { patientById, insurerById, packageById, staffById } = useLookups();
  const [pay, setPay] = useState(false);
  const [refund, setRefund] = useState(false);
  if (!inv) return <Empty title={t('not_found')} />;
  const p = patientById[inv.patient_id];
  const mine = payments.filter((x) => x.invoice_id === inv.id).sort((a, b) => a.paid_at.localeCompare(b.paid_at));
  const paid = paidOn(inv.id, mine);
  const credit = creditOn(inv, mine);
  const due = dueOn(inv, mine);
  const plan = installments.filter((i) => i.invoice_id === inv.id).sort((a, b) => a.due_on.localeCompare(b.due_on));
  return (
    <div className="rise max-w-3xl">
      <PageHead back="/billing" title={<span className="ltr">{inv.number || t('pending_number')}</span>}
        subtitle={<span className="flex flex-wrap gap-2 items-center"><Link to={`/patients/${inv.patient_id}?tab=billing`} className="hover:underline">{patientName(p)}</Link>· {fmtDate(inv.issued_on)}
          <InvoiceChip invoice={inv} payments={mine} /></span>}
        actions={<>
          <a className="btn-secondary btn-md" href={`${import.meta.env.BASE_URL}print/invoice/${inv.id}`} target="_blank" rel="noopener noreferrer"><Printer size={16} />{t('print')}</a>
          {inv.insurer_id && (can('clinical.view') || can('insurance.manage')) && <a className="btn-secondary btn-md" href={`${import.meta.env.BASE_URL}print/insurance/${inv.id}`} target="_blank" rel="noopener noreferrer"><Printer size={16} />{t('insurance_report')}</a>}
          {can('billing.edit') && due > 0 && inv.status !== 'void' && <button type="button" className="btn-primary btn-md" onClick={() => setPay(true)}><Wallet size={16} />{t('take_payment')}</button>}
        </>} />
      <Panel title={t('items')}>
        <table className="table">
          <thead><tr><th>{t('item')}</th><th>{t('qty')}</th><th>{t('price')}</th><th>{t('total')}</th></tr></thead>
          <tbody>{(inv.items || []).map((it, i) => (
            <tr key={i}><td>{L(it)}</td><td className="tabular">{it.qty}</td><td className="tabular">{money(it.price, inv.currency)}</td><td className="tabular">{money(it.qty * it.price, inv.currency)}</td></tr>
          ))}</tbody>
        </table>
        <dl className="mt-4 space-y-1.5 text-body max-w-sm ms-auto">
          <div className="flex justify-between"><dt className="muted">{t('subtotal')}</dt><dd className="tabular">{money(inv.subtotal, inv.currency)}</dd></div>
          {Number(inv.discount_amount) > 0 && <div className="flex justify-between"><dt className="muted">{t('discount')}</dt><dd className="tabular">− {money(inv.discount_amount, inv.currency)}</dd></div>}
          {Number(inv.vat_amount) > 0 && <div className="flex justify-between"><dt className="muted">{t('vat', { rate: Number(inv.vat_rate) })}</dt><dd className="tabular">{money(inv.vat_amount, inv.currency)}</dd></div>}
          <div className="flex justify-between text-title-3 title border-t line pt-2"><dt>{t('total')}</dt><dd className="tabular">{money(inv.total, inv.currency)}</dd></div>
          {Number(inv.insurer_share) > 0 && <div className="flex justify-between"><dt className="muted">{t('insurer_share')} · {L(insurerById[inv.insurer_id])}</dt><dd className="tabular">{money(inv.insurer_share, inv.currency)}</dd></div>}
          <div className="flex justify-between"><dt className="muted">{t('paid_so_far')}</dt><dd className="tabular">{money(paid, inv.currency)}</dd></div>
          {credit > 0 && <div className="flex justify-between"><dt className="muted">{t(Number(inv.written_off) > 0 && credit <= Number(inv.written_off) ? 'inv_written_off' : 'refund_credit')}</dt><dd className="tabular">− {money(credit, inv.currency)}</dd></div>}
          <div className="flex justify-between text-label"><dt>{t('balance_due')}</dt><dd className="tabular">{money(Math.max(0, due), inv.currency)}</dd></div>
        </dl>
        {inv.notes && <p className="text-body-s muted mt-3 whitespace-pre-line">{inv.notes}</p>}
      </Panel>
      {invoicePkgs.length > 0 && (
        <Panel title={t('patient_packages')} className="mt-4">
          {invoicePkgs.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="text-body-s">{L(packageById[k.package_id]) || t('packages')} · {t('sessions_left', { n: k.sessions_total - k.sessions_used })}</span>
              <PackageScheduleButton pkg={k} />
            </div>
          ))}
        </Panel>
      )}
      <Panel title={t('payments')} className="mt-4">
        {mine.length ? (
          <ul className="divide-y line">{mine.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span><span className="ltr">{x.receipt_number || t('pending_number')}</span> · {fmtDate(x.paid_at)} · {t(`pm_${x.method}`)} · {personName(staffById[x.received_by])}{x.kind === 'refund' && <> · <span className="chip chip-bad">{t('refund')}</span> <RefundKind payment={x} /> <span dir="auto">{x.reason}</span></>}</span>
              <span className="flex items-center gap-2"><span className={`tabular title ${x.kind === 'refund' ? 'text-bad-600' : ''}`}>{x.kind === 'refund' ? `− ${money(x.amount, inv.currency)}` : money(x.amount, inv.currency)}</span>
                <a className="btn-ghost btn-sm" href={`${import.meta.env.BASE_URL}print/receipt/${x.id}`} target="_blank" rel="noopener noreferrer" aria-label={t('receipt')}><Printer size={16} /></a></span>
            </li>))}
          </ul>
        ) : <Empty />}
        {plan.length > 0 && (
          <>
            <h3 className="text-label title mt-4 mb-2">{t('installment_plan')}</h3>
            <ul className="space-y-1 text-body-s">{plan.map((i) => (
              <li key={i.id} className="flex justify-between"><span>{fmtDate(i.due_on)}</span><span className="tabular">{money(i.amount, inv.currency)} {i.payment_id ? <span className="chip chip-ok">{t('inv_paid')}</span> : i.due_on < today() ? <span className="chip chip-bad">{t('overdue')}</span> : null}</span></li>
            ))}</ul>
          </>
        )}
      </Panel>
      {inv.status === 'void' && (inv.void_reason || inv.voided_by) && <p className="chip chip-grey mt-4 whitespace-normal">{t('void_by', { name: personName(staffById[inv.voided_by]) })}{inv.void_reason && `: ${inv.void_reason}`}{inv.voided_at && ` · ${fmtDate(inv.voided_at)}`}</p>}
      {inv.status !== 'void' && (
        <div className="mt-4 flex flex-wrap justify-end gap-2 items-center">
          {paid > 0 && (can('billing.discount') || can('staff.manage')) && <button type="button" className="btn-secondary btn-md" onClick={() => setRefund(true)}>{t('refund')}</button>}
          {paid <= 0 && <VoidInvoice inv={inv} />}
        </div>
      )}
      {nextOn() && <Suspense fallback={null}><InvoiceExtras inv={inv} p={p} payments={mine} due={due} /></Suspense>}
      {pay && <PaymentModal invoice={inv} onClose={() => setPay(false)} />}
      {refund && <RefundModal invoice={inv} onClose={() => setRefund(false)} />}
    </div>
  );
}
