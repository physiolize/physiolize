// الحساب والجلسة الجاية في نافذة واحدة: حصّل، وبعدها على طول اختار ميعاد من 3.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Check, Printer } from 'lucide-react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync, newId } from '../../lib/sync.js';
import { L, t } from '../../lib/i18n.js';
import { fmtClock, fmtTime, localDateOf, money, patientName, personName, today, toLatinDigits } from '../../lib/format.js';
import { patientDueOn, round2 } from '../../lib/ledger.js';
import { directError, useClosed } from '../../components/Closing.jsx';
import { AskDiscount } from '../../components/Approvals.jsx';
import { Input, Modal, Select, firstClick } from '../../components/ui.jsx';
import { invoiceTotals, recordPackageSession } from '../../pages/Billing.jsx';
import { creditBalance, kindOf } from '../front.js';
import { WaButton, confirmText } from '../shared.jsx';
import { T } from '../catalog.js';
import { dayTitle, slotStart, useNextTimes, useVisits } from './day.jsx';

const METHODS = [['cash', 'Cash', 'كاش'], ['card', 'Card', 'فيزا'], ['instapay', 'InstaPay', 'إنستاباي'], ['vodafone_cash', 'Wallet', 'محفظة']];
export const Pick = ({ on, children, ...rest }) => <button type="button" aria-pressed={on} className={`h-11 px-4 rounded-field border text-label ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-ink-300 bg-surface hover:border-brand-600'}`} {...rest}>{children}</button>;

/** ميعاد جاي لنفس المريض بدوسة: نفس الأخصائي ونفس المدة. */
export function bookNext(a, slot, { services, packages }) {
  const minutes = Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 60000); const s = slotStart(slot); const was = services.find((x) => x.id === a.service_id);
  const sv = was && kindOf(was) !== 'assessment' ? was : services.find((x) => x.active && kindOf(x) === 'treatment') || was;
  return sync.insert('appointments', { patient_id: a.patient_id, therapist_id: slot.member || a.therapist_id, service_id: sv?.id || null, kind: sv ? kindOf(sv) : 'treatment', starts_at: s, ends_at: new Date(new Date(s).getTime() + (minutes || 45) * 60000).toISOString(),
    status: 'scheduled', case_id: a.case_id || null, allow_overlap: false, patient_package_id: packages?.id || null });
}

/** 3 مواعيد مقترحة، وبعد الاختيار رسالة الواتساب جاهزة. */
export function NextTimes({ a, onDone }) {
  const look = useLookups(); const { clinic } = useApp(); const { packageOf, next } = useVisits(); const suggest = useNextTimes(); const [made, setMade] = useState(null); const p = look.patientById[a.patient_id];
  const list = useMemo(() => suggest(a), [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const has = made || next[a.patient_id];
  if (has) return (
    <div className="space-y-3"><p className="chip chip-ok whitespace-normal"><Check size={14} />{T('Next visit', 'الجلسة الجاية')}: {dayTitle(localDateOf(has.starts_at))} <span className="time">{fmtTime(has.starts_at)}</span></p>
      <div className="flex flex-wrap gap-2"><WaButton patient={p} kind="confirm" text={confirmText(has, p, clinic)} onSent={() => sync.update('appointments', has.id, { confirm_sent_at: new Date().toISOString() })}>{T('Send it on WhatsApp', 'ابعتهوله واتساب')}</WaButton><button type="button" className="btn-primary btn-md" onClick={onDone}>{T('Done', 'تمام')}</button></div></div>);
  return (
    <div className="space-y-2">
      <h3 className="text-title-3 title">{T('Next visit', 'الجلسة الجاية')} <span className="text-body-s muted font-normal">{personName(look.staffById[a.therapist_id])}</span></h3>
      {list.map((s) => <button key={s.day + s.time} type="button" className="btn-secondary btn-lg w-full !justify-between" onClick={() => { if (!firstClick('next')) return; const row = bookNext(a, s, { services: look.services, packages: packageOf(a.patient_id) }); setMade(row); }}><span>{dayTitle(s.day)}</span><span className="time tabular">{fmtClock(s.time)}</span></button>)}
      {!list.length && <p className="text-body-s muted">{T('No free time found in the next two weeks.', 'مفيش وقت فاضي في الأسبوعين الجايين.')}</p>}
      <div className="flex flex-wrap gap-2 pt-1"><Link className="btn-ghost btn-md" to={`/schedule/new?patient=${a.patient_id}${a.therapist_id ? `&therapist=${a.therapist_id}` : ''}`}><CalendarPlus size={16} />{T('Another time', 'ميعاد تاني')}</Link><button type="button" className="btn-ghost btn-md" onClick={onDone}>{T('Not now', 'مش دلوقتي')}</button></div>
    </div>
  );
}
export function NextDialog({ a, onClose }) {
  const { patientById } = useLookups();
  return <Modal title={patientName(patientById[a.patient_id])} onClose={onClose}><div className="pb-2"><NextTimes a={a} onDone={onClose} /></div></Modal>;
}

export const serviceLine = (s) => s && { type: 'service', service_id: s.id, name_en: s.name_en, name_ar: s.name_ar, qty: 1, price: Number(s.price), taxable: !!s.taxable };
export const billTotals = ({ line, approval, clinic, ins }) => invoiceTotals({ items: line ? [line] : [], discountKind: approval ? 'amount' : null, discountValue: approval ? Number(approval.amount) : 0, vatEnabled: clinic?.vat_enabled, vatRate: clinic?.vat_rate, coverage: ins ? Number(ins.coverage_percent) : 0 });
/** فاتورة زيارة، ومطالبة التأمين معاها. نفس الحسبة للريسبشن وللمحاسب. */
export function makeBill({ a, line, approval, clinic, ins, can }) {
  const totals = billTotals({ line, approval, clinic, ins });
  const inv = sync.insert('invoices', { patient_id: a.patient_id, appointment_id: a.id, issued_on: today(), currency: clinic?.currency, items: [line], subtotal: totals.subtotal, discount_kind: approval ? 'amount' : null, discount_value: approval ? Number(approval.amount) : 0,
    discount_amount: totals.discount, discount_reason: approval ? 'other' : null, vat_rate: clinic?.vat_enabled ? Number(clinic.vat_rate) : 0, vat_amount: totals.vat, total: totals.total, insurer_id: ins?.id || null, insurer_share: totals.insurer, patient_share: totals.patient, status: 'issued' });
  if (totals.insurer > 0 && can('insurance.manage')) sync.insert('insurance_claims', { insurer_id: ins.id, invoice_id: inv.id, patient_id: a.patient_id, amount: totals.insurer, status: 'pending' });
  return inv;
}

export function Collect({ a, onClose }) {
  const { clinic, can } = useApp(); const look = useLookups(); const { stateOf } = useVisits(); const payments = useTable('payments'); const credits = useTable('patient_credits'); const closed = useClosed();
  const st = stateOf(a); const cur = clinic?.currency; const p = look.patientById[a.patient_id]; const open = st.invoice && patientDueOn(st.invoice, payments) > 0.004 ? st.invoice : null;
  const [paid, setPaid] = useState(null); const [item, setItem] = useState(() => (a.service_id ? `s:${a.service_id}` : '')); const [method, setMethod] = useState('cash'); const [ref, setRef] = useState(''); const [amount, setAmount] = useState(null);
  const [approval, setApproval] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const line = useMemo(() => {
    const [k, id] = item.split(':');
    if (k === 's') return serviceLine(look.serviceById[id]);
    const b = look.packageById[id]; return b && { type: 'package', package_id: b.id, name_en: b.name_en, name_ar: b.name_ar, qty: 1, price: Number(b.price), sessions: b.sessions_count, valid_days: b.valid_days, taxable: !!b.taxable };
  }, [item, look]);
  const ins = p?.insurer_id ? look.insurerById[p.insurer_id] : null;
  const totals = billTotals({ line, approval, clinic, ins });
  const due = open ? Math.max(0, patientDueOn(open, payments)) : totals.patient; const value = amount === null ? due : round2(Number(toLatinDigits(String(amount))) || 0); const have = creditBalance(credits, a.patient_id);
  const save = async () => {
    setError('');
    if (!open && !line) return setError(T('Choose what is being paid for', 'اختار بيدفع حساب إيه'));
    if (value < 0 || value > due + 0.001) return setError(t('amount_too_high'));
    if (closed.day(today()) || closed.month(today())) return setError(t('day_closed_pay'));
    if (!firstClick('collect', 2500)) return undefined;
    let inv = open;
    if (!inv) {
      inv = makeBill({ a, line, approval, clinic, ins, can });
      if (line.type === 'package') {
        const k = sync.insert('patient_packages', { patient_id: a.patient_id, package_id: line.package_id, invoice_id: inv.id, sessions_total: line.sessions, sessions_used: 0, starts_on: today(), expires_on: line.valid_days ? new Date(Date.now() + line.valid_days * 86400000).toISOString().slice(0, 10) : null });
        if (a.status === 'completed') recordPackageSession(k, a.id);
      }
    }
    if (method === 'credit') {
      setBusy(true);
      try { await sync.direct('pay_from_credit', { p_id: newId(), p_invoice: inv.id, p_amount: value }); setPaid({ amount: value, method }); } catch (e) { setError(directError(e)); }
      return setBusy(false);
    }
    const row = value > 0 ? sync.insert('payments', { invoice_id: inv.id, patient_id: a.patient_id, amount: value, method, reference: ref.trim() || null, paid_at: new Date().toISOString() }) : null;
    setPaid({ amount: value, method, id: row?.id, left: round2(due - value) }); return undefined;
  };
  const again = ['completed', 'checked_in'].includes(a.status) && can('schedule.edit');
  if (paid) return (
    <Modal title={patientName(p)} onClose={onClose}><div className="space-y-4 pb-2">
      <div className="flex flex-wrap items-center gap-2"><span className="chip chip-ok"><Check size={14} />{T(`${money(paid.amount, cur)} received`, `اتحصّل ${money(paid.amount, cur)}`)} · {t(`pm_${paid.method}`)}</span>{paid.left > 0.004 && <span className="chip chip-warn">{T(`${money(paid.left, cur)} left`, `باقي عليه ${money(paid.left, cur)}`)}</span>}
        {paid.id && <a className="btn-ghost btn-sm" href={`${import.meta.env.BASE_URL}print/receipt/${paid.id}`} target="_blank" rel="noopener noreferrer"><Printer size={15} />{t('receipt')}</a>}</div>
      {again ? <NextTimes a={a} onDone={onClose} /> : <button type="button" className="btn-primary btn-md" onClick={onClose}>{T('Done', 'تمام')}</button>}
    </div></Modal>);
  return (
    <Modal title={T(`Bill for ${patientName(p)}`, `حساب ${patientName(p)}`)} onClose={onClose}
      footer={<button type="button" className="btn-primary btn-lg w-full" disabled={busy || (!open && !line)} onClick={save}>{value > 0 ? T(`Collect ${money(value, cur)}`, `حصّل ${money(value, cur)}`) : T('Save without payment', 'سجّل من غير تحصيل')}</button>}>
      <div className="space-y-4">
        {open ? <div className="flex justify-between text-body"><span className="muted">{(open.items || []).map((i) => L(i)).join('، ')} <span className="ltr text-caption">{open.number}</span></span><b className="tabular">{money(due, cur)}</b></div>
          : <Select label={T('Paying for', 'بيدفع حساب')} value={item} onChange={(e) => { setItem(e.target.value); setAmount(null); setError(''); }} placeholder={t('choose')}
            options={[...look.services.filter((s) => s.active || s.id === a.service_id).map((s) => ({ value: `s:${s.id}`, label: `${L(s)} · ${money(s.price, cur)}` })), ...look.packages.filter((k) => k.active).map((k) => ({ value: `k:${k.id}`, label: `${L(k)} · ${money(k.price, cur)}` }))]} />}
        {!open && (totals.discount > 0 || totals.insurer > 0) && <dl className="text-body-s space-y-1">{totals.discount > 0 && <div className="flex justify-between"><dt className="muted">{t('discount')}</dt><dd className="tabular">− {money(totals.discount, cur)}</dd></div>}{totals.insurer > 0 && <div className="flex justify-between"><dt className="muted">{L(ins)} ({Number(ins.coverage_percent)}%)</dt><dd className="tabular">− {money(totals.insurer, cur)}</dd></div>}</dl>}
        <Input label={T('Amount', 'المبلغ')} type="number" inputMode="decimal" min="0" value={amount === null ? due : amount} onChange={(e) => { setAmount(e.target.value); setError(''); }} hint={value < due && value >= 0 ? T(`${money(round2(due - value), cur)} stays on the patient`, `${money(round2(due - value), cur)} هيفضل عليه`) : undefined} />
        <div><span className="label">{T('How?', 'الدفع')}</span><div className="flex flex-wrap gap-2">{METHODS.map((m) => <Pick key={m[0]} on={method === m[0]} onClick={() => setMethod(m[0])}>{T(m[1], m[2])}</Pick>)}{have > 0 && <Pick on={method === 'credit'} onClick={() => { setMethod('credit'); setAmount(Math.min(have, due)); }}>{T(`Credit (${money(have, cur)})`, `من رصيده (${money(have, cur)})`)}</Pick>}</div></div>
        {!['cash', 'credit'].includes(method) && <Input label={T('Transfer number (optional)', 'رقم العملية (اختياري)')} dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} />}
        {!open && <AskDiscount patientId={a.patient_id} apptId={a.id} base={totals.subtotal} currency={cur} className="btn-ghost btn-md" onApproved={(r) => { setApproval(r); setAmount(null); }} />}
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
