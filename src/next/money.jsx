// الحسابات الجديدة: رصيد المريض، دفعة على كذا فاتورة، كشف حساب، متأخرات، إعدام دين، باقات، ومطالبات مجمعة
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText, HandCoins, Printer, Snowflake, Wallet } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync, newId } from '../lib/sync.js';
import { t, tp, L } from '../lib/i18n.js';
import { addMonths, fmtDate, fmtDateTime, localDateOf, money, monthStart, patientName, today } from '../lib/format.js';
import { useExport } from '../lib/exporting.js';
import { creditOn, paidOn, patientDueOn, round2 } from '../lib/ledger.js';
import { inBranch } from '../lib/branch.js';
import { isBilled } from '../lib/billing.js';
import { directError, useClosed } from '../components/Closing.jsx';
import { Checkbox, ConfirmButton, Empty, Input, Select, TextArea, useToast, firstClick } from '../components/ui.jsx';
import { creditBalance, familyOf, openInvoices, spread } from './front.js';
import { Dialog, WaButton, firstName } from './shared.jsx';
import { T } from './catalog.js';

const ago = (d) => Math.round((new Date(`${today()}T12:00:00`) - new Date(`${d}T12:00:00`)) / 86400000);
const METHODS = ['cash', 'card', 'instapay', 'vodafone_cash', 'bank_transfer'];
const methodOpts = () => METHODS.map((m) => ({ value: m, label: t(`pm_${m}`) }));
const useRun = (done) => { const toast = useToast(); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const run = async (fn, args, after) => { setBusy(true); setError(''); try { await sync.direct(fn, args); toast(t('saved')); await after?.(); done?.(); } catch (e) { setError(directError(e)); } setBusy(false); }; return { busy, error, setError, run }; };

export const invoiceText = (i, p, clinic, payments) => { const due = Math.max(0, patientDueOn(i, payments)); const lines = (i.items || []).map((x) => `• ${L(x)}${x.qty > 1 ? ` × ${x.qty}` : ''}: ${money(x.qty * x.price, i.currency)}`);
  return [T(`${L(clinic)} — invoice ${i.number || ''}`, `${L(clinic)} — فاتورة ${i.number || ''}`), fmtDate(i.issued_on), '', ...lines, Number(i.discount_amount) > 0 && `${t('discount')}: − ${money(i.discount_amount, i.currency)}`, `${t('total')}: ${money(i.total, i.currency)}`, Number(i.insurer_share) > 0 && `${t('insurer_share')}: ${money(i.insurer_share, i.currency)}`, `${t('paid_so_far')}: ${money(paidOn(i.id, payments), i.currency)}`, `${t('balance_due')}: ${money(due, i.currency)}`].filter((x) => x !== false).join('\n'); };

/** حركة حساب المريض بالترتيب: فواتير، دفعات، ورصيد مقدم. دفعة «من الرصيد» اتدفعت قبل كده، فما بتتعدّش مرتين. */
/** سطور كشف الحساب. paper: للورق المطبوع، فالكلام فصيح. من غيرها لرسالة الواتساب. */
export function statementRows({ pid, invoices, payments, credits, from, to, paper }) {
  const rows = []; const say = (en, ar, formal) => T(en, paper ? formal : ar); const pm = (m) => (paper ? tp : t)(`pm_${m}`);
  for (const i of invoices) if (i.patient_id === pid && !['void', 'draft'].includes(i.status)) { rows.push({ day: i.issued_on, at: `${i.issued_on}T00:00`, text: `${T('Invoice', 'فاتورة')} ${i.number || ''}`, plus: Number(i.patient_share), minus: 0 });
    // مرتجع «اتشال من الفاتورة»: الفلوس رجعت والدين نفسه اتلغى. نفس رقم الفاتورة بالظبط، حتى لو المريض دفع تاني بعد المرتجع
    const off = round2(creditOn(i, payments) - Number(i.written_off || 0)); const at = payments.filter((x) => x.invoice_id === i.id && x.kind === 'refund').map((x) => x.paid_at).sort().at(-1);
    if (off > 0) rows.push({ day: localDateOf(at), at: `${at}~`, text: `${say('Taken off invoice', 'اتشال من فاتورة', 'تخفيض على فاتورة')} ${i.number || ''}`, plus: 0, minus: off });
    if (Number(i.written_off) > 0) rows.push({ day: localDateOf(i.written_off_at), at: i.written_off_at, text: `${paper ? T('Written off, invoice', 'دين معدوم، فاتورة') : t('inv_written_off')} ${i.number || ''}`, plus: 0, minus: Number(i.written_off) }); }
  const live = new Set(invoices.filter((i) => i.patient_id === pid && !['void', 'draft'].includes(i.status)).map((i) => i.id));
  for (const x of payments) if (x.patient_id === pid && live.has(x.invoice_id) && x.method !== 'insurance' && !x.claim_id && !(x.method === 'credit' && x.kind !== 'refund')) { const back = x.kind === 'refund';
    rows.push({ day: localDateOf(x.paid_at), at: x.paid_at, text: `${back ? (paper ? T('Refund, receipt', 'مبلغ مردود بإيصال') : t('refund')) : t('receipt')} ${x.receipt_number || ''} · ${pm(x.method)}`, plus: back ? Number(x.amount) : 0, minus: back ? 0 : Number(x.amount) }); }
  for (const c of credits) if (c.patient_id === pid && !c.deleted_at && c.kind !== 'use') rows.push({ day: localDateOf(c.moved_at), at: c.moved_at, text: `${c.kind === 'deposit' ? say('Paid in advance', 'دفع تحت الحساب', 'دفعة مقدمة') : say('Credit returned', 'رد من الرصيد', 'رد دفعة مقدمة')} · ${pm(c.method)}`, plus: c.kind === 'refund' ? Number(c.amount) : 0, minus: c.kind === 'deposit' ? Number(c.amount) : 0 });
  rows.sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at)); let bal = 0; for (const r of rows) { bal = round2(bal + r.plus - r.minus); r.balance = bal; }
  const before = rows.filter((r) => r.day < from).at(-1)?.balance || 0; return { opening: before, rows: rows.filter((r) => r.day >= from && r.day <= to), closing: rows.filter((r) => r.day <= to).at(-1)?.balance || 0 };
}

// ---------------------------------------------------------------- الرصيد ودفعة العيلة
export function CreditDialog({ p, kind, onClose }) {
  const { clinic } = useApp(); const credits = useTable('patient_credits'); const have = creditBalance(credits, p.id); const back = kind === 'refund'; const [id] = useState(newId); const { busy, error, setError, run } = useRun(onClose); const [f, setF] = useState({ amount: back ? have : '', method: 'cash', reference: '', note: '' }); const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const save = () => { const amount = round2(f.amount); if (!(amount > 0)) return setError(t('required')); if (back && amount > have) return setError(t('amount_too_high')); if (back && !f.note.trim()) return setError(t('refund_reason_required')); run('move_patient_credit', { p_id: id, p_patient: p.id, p_kind: kind, p_amount: amount, p_method: f.method, p_reference: f.reference, p_note: f.note }); };
  return (
    <Dialog title={back ? T('Return credit to the patient', 'رد من رصيد المريض') : T('Payment in advance', 'دفع تحت الحساب')} onClose={onClose} onSave={save} busy={busy}>
      <div className="space-y-3"><p className="text-body-s muted">{T('Credit now', 'الرصيد دلوقتي')}: <b className="title tabular">{money(have, clinic?.currency)}</b></p><Input label={t('amount')} type="number" min="0" step="0.01" value={f.amount} onChange={set('amount')} /><Select label={t('method')} value={f.method} onChange={set('method')} options={methodOpts()} />
        {f.method !== 'cash' && <Input label={t('reference')} value={f.reference} dir="ltr" onChange={set('reference')} />}<Input label={back ? t('refund_reason') : t('notes')} value={f.note} maxLength={300} onChange={set('note')} />
        <p className="hint">{back ? T('Cash leaves the drawer today.', 'الكاش بيخرج من الدرج النهارده.') : T('It counts as income only when it pays an invoice. Cash goes into today\'s drawer.', 'بيتحسب إيراد لما يتخصم على فاتورة بس. والكاش بينزل في درج النهارده.')}</p>{error && <p className="error-text" role="alert">{error}</p>}</div>
    </Dialog>
  );
}
export function PayManyDialog({ p, onClose }) {
  const { clinic } = useApp(); const invoices = useTable('invoices'); const payments = useTable('payments'); const links = useTable('patient_links'); const { patientById } = useLookups(); const closed = useClosed(); const cur = clinic?.currency; const family = familyOf(links, p.id).map((x) => x.id).filter((id) => patientById[id]);
  const [all, setAll] = useState(family.length > 0 && !openInvoices(invoices, payments, p.id).length); const [id] = useState(newId); const open = useMemo(() => [p.id, ...(all ? family : [])].flatMap((x) => openInvoices(invoices, payments, x)), [all, invoices, payments, p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = round2(open.reduce((s, i) => s + patientDueOn(i, payments), 0)); const [f, setF] = useState({ amount: '', method: 'cash', reference: '' }); const amount = f.amount === '' ? total : round2(f.amount); const plan = spread(amount, open, payments); const { busy, error, setError, run } = useRun(onClose); const toast = useToast();
  const save = async () => {
    if (!(amount > 0)) return setError(t('required')); if (closed.day(today()) || closed.month(today())) return setError(t('day_closed_pay')); if (!firstClick('paymany', 4000)) return;
    const now = new Date().toISOString(); for (const r of plan.rows.filter((x) => x.pay > 0)) sync.insert('payments', { invoice_id: r.invoice.id, patient_id: r.invoice.patient_id, amount: r.pay, method: f.method, reference: f.reference.trim() || null, paid_at: now, ...(r.invoice.patient_id !== p.id ? { payer_name: patientName(p) } : {}) });
    if (plan.left > 0) await run('move_patient_credit', { p_id: id, p_patient: p.id, p_kind: 'deposit', p_amount: plan.left, p_method: f.method, p_reference: f.reference, p_note: '' }); else { toast(t('saved')); onClose(); }
  };
  return (
    <Dialog title={T('One payment, several invoices', 'دفعة على كذا فاتورة')} onClose={onClose} onSave={save} busy={busy} wide>
      <div className="space-y-4">{family.length > 0 && <Checkbox label={T(`Also pay for the family (${family.map((x) => patientName(patientById[x])).join(', ')})`, `ادفع للعيلة كمان (${family.map((x) => patientName(patientById[x])).join('، ')})`)} checked={all} onChange={setAll} />}
        <div className="grid sm:grid-cols-3 gap-3"><Input label={t('amount')} type="number" min="0" step="0.01" value={f.amount === '' ? total : f.amount} onChange={(e) => { setF({ ...f, amount: e.target.value }); setError(''); }} hint={`${t('balance_due')}: ${money(total, cur)}`} /><Select label={t('method')} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={methodOpts()} />{f.method !== 'cash' && <Input label={t('reference')} dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />}</div>
        {plan.rows.length ? <table className="table"><thead><tr><th>{t('invoice_no')}</th><th>{t('patient')}</th><th>{t('balance_due')}</th><th>{T('Pays now', 'يتدفع دلوقتي')}</th></tr></thead><tbody>{plan.rows.map((r) => <tr key={r.invoice.id}><td className="ltr text-start">{r.invoice.number}</td><td>{patientName(patientById[r.invoice.patient_id])}</td><td className="tabular">{money(r.due, cur)}</td><td className="tabular title">{money(r.pay, cur)}</td></tr>)}</tbody></table> : <Empty title={T('Nothing is due', 'مفيش مستحقات')} />}
        {plan.left > 0 && <p className="chip chip-brand whitespace-normal">{T(`${money(plan.left, cur)} is left over and becomes credit for ${patientName(p)}.`, `باقي ${money(plan.left, cur)} هيتحط رصيد لـ ${patientName(p)}.`)}</p>}{error && <p className="error-text" role="alert">{error}</p>}</div>
    </Dialog>
  );
}
export function PatientMoney({ p }) {
  const { can, clinic } = useApp(); const credits = useTable('patient_credits'); const invoices = useTable('invoices'); const payments = useTable('payments'); const [d, setD] = useState(null); const have = creditBalance(credits, p.id); const mine = credits.filter((c) => c.patient_id === p.id).sort((a, b) => b.moved_at.localeCompare(a.moved_at)); const cur = clinic?.currency;
  const st = statementRows({ pid: p.id, invoices, payments, credits, from: '0000', to: '9999' }); const refund = can('billing.discount') || can('staff.manage');
  const text = [T(`${L(clinic)} — statement for ${patientName(p)}`, `${L(clinic)} — كشف حساب ${patientName(p)}`), '', ...st.rows.slice(-12).map((r) => `${fmtDate(r.day, 'short')} · ${r.text}: ${r.plus ? money(r.plus, cur) : `− ${money(r.minus, cur)}`}`), '', st.closing >= 0 ? `${t('balance_due')}: ${money(st.closing, cur)}` : `${T('Credit', 'رصيد ليك')}: ${money(-st.closing, cur)}`].join('\n');
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap gap-2">{can('billing.edit') && <><button type="button" className="btn-primary btn-md" onClick={() => setD('many')}><Wallet size={16} />{T('Pay several invoices', 'ادفع أكتر من فاتورة')}</button><button type="button" className="btn-secondary btn-md" onClick={() => setD('deposit')}><HandCoins size={16} />{T('Pay in advance', 'دفع تحت الحساب')}</button></>}
        <a className="btn-secondary btn-md" href={`${import.meta.env.BASE_URL}print/statement/${p.id}`} target="_blank" rel="noopener noreferrer"><FileText size={16} />{T('Statement', 'كشف حساب')}</a><WaButton patient={p} kind="statement" text={text}>{T('Send the statement', 'ابعت الكشف')}</WaButton></div>
      {(have > 0 || mine.length > 0) && <div className="panel panel-pad"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-label title">{T('Credit', 'رصيد المريض')}: <span className="tabular text-ok-600">{money(have, cur)}</span></span>{have > 0 && can('billing.edit') && refund && <button type="button" className="btn-ghost btn-sm" onClick={() => setD('refund')}>{T('Return it', 'رد فلوس')}</button>}</div>
        <ul className="text-body-s mt-2 divide-y line">{mine.slice(0, 8).map((c) => <li key={c.id} className="flex justify-between gap-2 py-1.5"><span>{fmtDate(c.moved_at)} · {c.kind === 'deposit' ? T('Paid in advance', 'دفع تحت الحساب') : c.kind === 'use' ? T('Used on an invoice', 'اتخصم على فاتورة') : T('Returned', 'اترد')}{c.method && ` · ${t(`pm_${c.method}`)}`}{c.note && ` · ${c.note}`}</span><span className="tabular">{c.kind === 'deposit' ? '' : '− '}{money(c.amount, cur)}</span></li>)}</ul></div>}
      {d === 'many' && <PayManyDialog p={p} onClose={() => setD(null)} />}{['deposit', 'refund'].includes(d) && <CreditDialog p={p} kind={d} onClose={() => setD(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- زيادات صفحة الفاتورة
export function InvoiceExtras({ inv, p, payments, due }) {
  const { can, clinic } = useApp(); const credits = useTable('patient_credits'); const have = creditBalance(credits, inv.patient_id); const [d, setD] = useState(null); const [id] = useState(newId); const [reason, setReason] = useState(''); const { busy, error, setError, run } = useRun(() => setD(null)); const patientDue = Math.min(due, patientDueOn(inv, payments)); const use = round2(Math.min(have, patientDue)); const gone = Number(inv.written_off || 0);
  if (inv.status === 'void') return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 no-print">
      <WaButton patient={p} kind="invoice" text={invoiceText(inv, p, clinic, payments)}>{T('Send the invoice', 'ابعت الفاتورة')}</WaButton>
      {use > 0 && can('billing.edit') && <ConfirmButton className="btn-primary btn-md" disabled={busy} message={T(`Pay ${money(use, inv.currency)} from the patient's credit?`, `ندفع ${money(use, inv.currency)} من رصيد المريض؟`)} onConfirm={() => run('pay_from_credit', { p_id: id, p_invoice: inv.id, p_amount: use })}>{T(`Pay from credit (${money(have, inv.currency)})`, `ادفع من الرصيد (${money(have, inv.currency)})`)}</ConfirmButton>}
      {patientDue > 0 && !gone && can('staff.manage') && <button type="button" className="btn-ghost btn-md" onClick={() => setD('off')}>{T('Write off the debt', 'إعدام الدين')}</button>}
      {gone > 0 && <span className="chip chip-grey whitespace-normal">{T(`${money(gone, inv.currency)} written off ${fmtDate(inv.written_off_at)}: ${inv.write_off_reason}`, `اتعدم ${money(gone, inv.currency)} يوم ${fmtDate(inv.written_off_at)}: ${inv.write_off_reason}`)}</span>}
      {gone > 0 && can('staff.manage') && <ConfirmButton className="btn-ghost btn-sm" disabled={busy} message={T('Bring this debt back?', 'نرجّع الدين ده تاني؟')} onConfirm={() => run('undo_write_off', { p_invoice: inv.id })}>{T('Undo', 'رجّعه')}</ConfirmButton>}
      {error && !d && <p className="error-text w-full" role="alert">{error}</p>}
      {d && <Dialog title={T('Write off the debt', 'إعدام الدين')} onClose={() => setD(null)} busy={busy} danger saveLabel={T('Write off', 'اعدمه')} onSave={() => (reason.trim() ? run('write_off_invoice', { p_invoice: inv.id, p_reason: reason.trim() }) : setError(t('required')))}>
        <p className="text-body mb-3">{T(`${money(patientDue, inv.currency)} will no longer be owed. This month's profit goes down by the same amount.`, `${money(patientDue, inv.currency)} مش هيبقوا مستحقين، وربح الشهر ده هينقص بنفس المبلغ.`)}</p><TextArea label={T('Why?', 'السبب')} rows={2} value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} error={error} /></Dialog>}
    </div>
  );
}
export function ProductPicker({ items, setItems, cur }) {
  const stock = useTable('inventory_items').filter((i) => i.sale_price != null && Number(i.quantity) > 0); if (!stock.length) return null;
  const add = (id) => { const s = stock.find((x) => x.id === id); if (s && !items.some((x) => x.item_id === id)) setItems([...items, { type: 'product', item_id: s.id, name_en: s.name_en, name_ar: s.name_ar, qty: 1, price: Number(s.sale_price), taxable: false, max: Number(s.quantity) }]); };
  return <select className="field" value="" onChange={(e) => add(e.target.value)} aria-label={T('Product', 'منتج')}><option value="">+ {T('Product from stock', 'منتج من المخزن')}</option>{stock.map((s) => <option key={s.id} value={s.id}>{L(s)} · {money(s.sale_price, cur)} ({Number(s.quantity)})</option>)}</select>;
}

// ---------------------------------------------------------------- الباقات
export function PackageActions({ k }) {
  const { can } = useApp(); const appts = useTable('appointments'); const invoices = useTable('invoices'); const usages = useTable('package_usages'); const log = useTable('package_changes').filter((c) => c.patient_package_id === k.id); const closed = useClosed(); const toast = useToast();
  const [d, setD] = useState(null); const [f, setF] = useState({ reason: '', days: 14, appt: '' }); const { busy, error, setError, run } = useRun(() => setD(null)); if (!can('billing.edit')) return null;
  const left = k.sessions_total - k.sessions_used; const live = left > 0 && (!k.expires_on || k.expires_on >= today()); const old = appts.filter((a) => a.patient_id === k.patient_id && a.status === 'completed' && !isBilled(a.id, invoices, usages)).sort((a, b) => b.starts_at.localeCompare(a.starts_at)).slice(0, 20);
  const go = (kind) => { setF({ reason: '', days: 14, appt: '' }); setError(''); setD(kind); };
  const save = () => { if (d === 'old') { const a = old.find((x) => x.id === f.appt); if (!a) return setError(t('required')); if (!firstClick('oldpkg')) return; const day = localDateOf(a.starts_at); sync.insert('package_usages', { patient_package_id: k.id, appointment_id: a.id, used_on: closed.month(day) ? today() : day }); const row = sync.row('patient_packages', k.id); sync.maps.patient_packages[k.id] = { ...row, sessions_used: Number(row.sessions_used) + 1 }; sync.emit(['patient_packages']); toast(t('saved')); setD(null); return undefined; }
    if (!f.reason.trim()) return setError(t('required')); return run('change_package', { p_package: k.id, p_kind: d, p_days: d === 'extend' ? Number(f.days) : null, p_reason: f.reason.trim() }); };
  const title = { freeze: T('Freeze the package', 'تجميد الباقة'), unfreeze: T('Unfreeze', 'فك التجميد'), extend: T('Extend the package', 'تمديد الباقة'), old: T('Use it for an earlier visit', 'اخصم جلسة قديمة') };
  return (
    <>
      {k.frozen_on ? <button type="button" className="btn-secondary btn-sm" onClick={() => go('unfreeze')}><Snowflake size={14} />{T(`Frozen since ${fmtDate(k.frozen_on, 'short')}. Unfreeze`, `متجمدة من ${fmtDate(k.frozen_on, 'short')}. فك`)}</button>
        : <>{live && <button type="button" className="btn-ghost btn-sm" onClick={() => go('freeze')}><Snowflake size={14} />{T('Freeze', 'جمّد')}</button>}{k.expires_on && left > 0 && <button type="button" className="btn-ghost btn-sm" onClick={() => go('extend')}>{T('Extend', 'مدّد')}</button>}{live && old.length > 0 && <button type="button" className="btn-ghost btn-sm" onClick={() => go('old')}>{T('Earlier visit', 'جلسة قديمة')}</button>}</>}
      {d && <Dialog title={title[d]} onClose={() => setD(null)} onSave={save} busy={busy}><div className="space-y-3">
        {d === 'old' && <Select label={T('Which visit', 'أنهي جلسة')} value={f.appt} placeholder={t('choose')} onChange={(e) => { setF({ ...f, appt: e.target.value }); setError(''); }} options={old.map((a) => ({ value: a.id, label: fmtDateTime(a.starts_at) }))} hint={T('Finished visits that were never billed.', 'جلسات تمت ولسه ما اتحاسبش عليها.')} />}
        {d === 'freeze' && <p className="text-body">{T('No session can be used while it is frozen, and its days wait for it.', 'مش هينفع تتخصم منها جلسة وهي متجمدة، وأيامها بتستنى لحد ما تتفك.')}</p>}{d === 'extend' && <Input label={T('Days to add', 'نزوّد كام يوم')} type="number" min="1" max="365" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} />}
        {d !== 'old' && <TextArea label={T('Why?', 'السبب')} rows={2} value={f.reason} onChange={(e) => { setF({ ...f, reason: e.target.value }); setError(''); }} />}{error && <p className="error-text" role="alert">{error}</p>}
        {log.length > 0 && <ul className="text-caption muted">{log.map((c) => <li key={c.id}>{fmtDate(c.created_at)} · {title[c.kind]}{c.days ? ` · ${c.days}` : ''} · {c.reason}</li>)}</ul>}</div></Dialog>}
    </>
  );
}

// ---------------------------------------------------------------- المتأخرات والمطالبة المجمعة
export function OverdueTab({ cur }) {
  const { clinic } = useApp(); const invoices = useTable('invoices'); const payments = useTable('payments'); const log = useTable('message_log'); const { patientById } = useLookups();
  const rows = useMemo(() => { const by = {}; for (const i of invoices.filter(inBranch)) if (!['void', 'draft'].includes(i.status)) { const due = patientDueOn(i, payments); if (due > 0.004) { const r = (by[i.patient_id] ||= { id: i.patient_id, due: 0, n: 0, since: i.issued_on }); r.due = round2(r.due + due); r.n++; if (i.issued_on < r.since) r.since = i.issued_on; } }
    return Object.values(by).sort((a, b) => a.since.localeCompare(b.since)); }, [invoices, payments]);
  const asked = (id) => log.filter((m) => m.patient_id === id && m.kind === 'overdue').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!rows.length) return <Empty title={T('Nobody owes anything', 'مفيش حد عليه فلوس')} />;
  return (
    <div className="panel overflow-x-auto"><table className="table"><thead><tr><th>{t('patient')}</th><th>{t('balance_due')}</th><th>{T('Since', 'من يوم')}</th><th>{T('Last reminder', 'آخر تذكير')}</th><th /></tr></thead><tbody>{rows.map((r) => { const p = patientById[r.id]; const m = asked(r.id); return (
      <tr key={r.id}><td><Link className="hover:underline" to={`/patients/${r.id}?tab=billing`}>{patientName(p)}</Link><div className="text-caption muted">{T(`${r.n} invoices`, `${r.n} فاتورة`)}</div></td><td className="tabular title">{money(r.due, cur)}</td><td>{fmtDate(r.since)} <span className={`chip ${ago(r.since) > 30 ? 'chip-bad' : 'chip-grey'}`}>{T(`${ago(r.since)} days`, `${ago(r.since)} يوم`)}</span></td><td>{m ? fmtDate(m.created_at) : '—'}</td>
        <td><WaButton patient={p} kind="overdue" className="btn-secondary btn-sm" text={T(`Hello ${firstName(p)}, this is a friendly reminder from ${L(clinic)}: ${money(r.due, cur)} is due on your account. Thank you.`, `أهلًا ${firstName(p)}، حبينا نفكرك من ${L(clinic)} إن في حسابك مبلغ مستحق ${money(r.due, cur)}. شكرًا ليك.`)}>{T('Remind', 'فكّره')}</WaButton></td></tr>); })}</tbody></table></div>
  );
}
// الريسبشن بيعمل الفاتورة ومش بيعمل مطالبة: نصيب الشركة اللي لسه من غير مطالبة بيتحسب مع اللي لسه ما اتبعتش (id = null)
const unclaimed = (claims, invoices) => { const have = new Set(claims.filter((c) => !c.deleted_at).map((c) => c.invoice_id)); return invoices.filter((i) => i.insurer_id && Number(i.insurer_share) > 0 && !['void', 'draft'].includes(i.status) && !have.has(i.id)).map((i) => ({ id: null, insurer_id: i.insurer_id, invoice_id: i.id, patient_id: i.patient_id, amount: Number(i.insurer_share), status: 'pending' })); };
export const claimsOf = (claims, invoices, insurer, month) => [...claims, ...unclaimed(claims, invoices)].filter((c) => c.insurer_id === insurer && !c.deleted_at && c.status !== 'rejected').map((c) => ({ c, i: invoices.find((x) => x.id === c.invoice_id) })).filter((x) => x.i && x.i.issued_on >= month && x.i.issued_on < addMonths(month, 1)).sort((a, b) => a.i.issued_on.localeCompare(b.i.issued_on));
export function BatchClaims({ cur }) {
  const saveFile = useExport();
  const claims = useTable('insurance_claims'); const invoices = useTable('invoices'); const { insurers, patientById } = useLookups(); const { can } = useApp(); const toast = useToast(); const [pick, setF] = useState(null);
  // بيفتح على أقدم شهر فيه مطالبات لسه ما اتبعتتش، وعلى الشركة اللي عندها أكتر
  const first = useMemo(() => {
    const day = Object.fromEntries(invoices.map((i) => [i.id, i.issued_on])); const by = {};
    for (const c of [...claims, ...unclaimed(claims, invoices)]) if (c.status === 'pending' && !c.deleted_at && day[c.invoice_id]) { const k = `${day[c.invoice_id].slice(0, 7)}|${c.insurer_id}`; by[k] = (by[k] || 0) + 1; }
    const [m, id] = (Object.keys(by).sort((a, b) => a.slice(0, 7).localeCompare(b.slice(0, 7)) || by[b] - by[a])[0] || '|').split('|');
    return { insurer: id || (insurers.length === 1 ? insurers[0].id : ''), month: m || addMonths(monthStart(), -1).slice(0, 7) };
  }, [claims, invoices, insurers]);
  const f = pick || first; const month = `${f.month}-01`; const rows = f.insurer ? claimsOf(claims, invoices, f.insurer, month) : []; const total = round2(rows.reduce((s, x) => s + Number(x.c.amount), 0)); const wait = rows.filter((x) => x.c.status === 'pending'); const ins = insurers.find((i) => i.id === f.insurer);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3"><Select label={t('insurer')} value={f.insurer} placeholder={t('choose')} onChange={(e) => setF({ ...f, insurer: e.target.value })} options={insurers.map((i) => ({ value: i.id, label: L(i) }))} /><Input label={T('Month', 'الشهر')} type="month" value={f.month} onChange={(e) => e.target.value && setF({ ...f, month: e.target.value })} />
        {rows.length > 0 && <><a className="btn-secondary btn-md" href={`${import.meta.env.BASE_URL}print/claims/${f.insurer}?month=${f.month}`} target="_blank" rel="noopener noreferrer"><Printer size={16} />{t('print')}</a>
          <button type="button" className="btn-secondary btn-md" onClick={() => saveFile('insurance claims', `claims-${f.month}.csv`, [['Invoice', 'Date', 'Patient', 'Insurance no.', 'Total', 'Claim', 'Status', 'Batch'], ...rows.map(({ c, i }) => [i.number, i.issued_on, patientName(patientById[c.patient_id]), patientById[c.patient_id]?.insurance_number || '', i.total, c.amount, c.status, c.batch_no || ''])])}><Download size={16} />{t('export_csv')}</button>
          {wait.length > 0 && can('insurance.manage') && <ConfirmButton className="btn-primary btn-md" message={T(`Mark ${wait.length} claims as sent?`, `نعلّم إن ${wait.length} مطالبة اتبعتت؟`)} onConfirm={() => { setF(f); const no = `${f.month}-${(ins?.name_en || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'B'}`; for (const { c } of wait) { const sent = { status: 'submitted', submitted_on: today(), batch_no: no }; if (c.id) sync.update('insurance_claims', c.id, sent); else sync.insert('insurance_claims', { insurer_id: c.insurer_id, invoice_id: c.invoice_id, patient_id: c.patient_id, amount: c.amount, ...sent }); } toast(t('saved')); }}>{T('Mark all as sent', 'علّم إنها اتبعتت')}</ConfirmButton>}</>}</div>
      {wait.length > 0 && <p className="text-body title">{T(`${wait.length} not sent yet`, `${wait.length} لسه ما اتبعتوش`)} <span className="muted tabular">· {money(round2(wait.reduce((s, x) => s + Number(x.c.amount), 0)), cur)}</span></p>}
      {rows.length ? <div className="panel overflow-x-auto"><table className="table"><thead><tr><th>{t('invoice_no')}</th><th>{t('date')}</th><th>{t('patient')}</th><th>{t('amount')}</th><th>{t('claim_status')}</th></tr></thead><tbody>{[...wait, ...rows.filter((x) => x.c.status !== 'pending')].map(({ c, i }) => <tr key={c.id || i.id}><td className="ltr text-start"><Link className="hover:underline" to={`/invoices/${i.id}`}>{i.number}</Link></td><td>{fmtDate(i.issued_on)}</td><td>{patientName(patientById[c.patient_id])}</td><td className="tabular">{money(c.amount, cur)}</td><td>{t(`claim_${c.status}`)}</td></tr>)}<tr><td colSpan={3} className="title">{t('total')}</td><td className="tabular title">{money(total, cur)}</td><td /></tr></tbody></table></div>
        : <Empty title={f.insurer ? T('No claims in this month', 'مفيش مطالبات في الشهر ده') : T('Choose the insurer and the month', 'اختار الشركة والشهر')} />}
    </div>
  );
}
