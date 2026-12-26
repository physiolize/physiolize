// الريسبشن بيطلب الخصم أو إلغاء الفاتورة، والمدير أو صاحب المركز بيوافق من موبايله.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Check, Clock, X } from 'lucide-react';
import { useApp, useLookups, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { arCount, fmtDate, fmtTime, localDateOf, money, patientName, personName, relDay, toLatinDigits, today } from '../lib/format.js';
import { directError } from './Closing.jsx';
import { Empty, Input, PageHead, TextArea, firstClick, useToast } from './ui.jsx';
import { Dialog } from '../next/shared.jsx';
import { T } from '../next/catalog.js';

const WEEK = 7 * 86400000;
export const useCanApprove = () => { const { me, can } = useApp(); return !!me?.is_owner || can('staff.manage'); };
export const agoText = (at) => { const m = Math.max(0, Math.round((Date.now() - new Date(at)) / 60000)); return m < 1 ? T('now', 'دلوقتي') : m < 60 ? T(`${m} min ago`, `من ${arCount(m, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')}`) : localDateOf(at) === today() ? fmtTime(at) : `${relDay(localDateOf(at))} ${fmtTime(at)}`; };

export function useRequests() {
  const rows = useTable('approval_requests');
  return useMemo(() => {
    const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return {
      pending: sorted.filter((r) => r.status === 'pending').reverse(), done: sorted.filter((r) => ['approved', 'refused', 'used'].includes(r.status)),
      ofInvoice: (id) => sorted.find((r) => r.kind === 'void' && r.invoice_id === id),
      ofVisit: (patientId, apptId) => sorted.find((r) => r.kind === 'discount' && r.patient_id === patientId && (!r.appointment_id || r.appointment_id === (apptId || r.appointment_id))
        && ['pending', 'approved', 'refused'].includes(r.status) && Date.now() - new Date(r.created_at) < WEEK),
    };
  }, [rows]);
}

/** وإحنا مستنيين الرد بنسأل السيرفر كل كام ثانية بدل نص دقيقة. */
export function useFastSync(on) {
  useEffect(() => { if (!on) return undefined; const id = setInterval(() => sync.syncNow({ light: true }), 5000); return () => clearInterval(id); }, [on]);
}

export function Reasons({ list, value, onChange, label, error }) {
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-2">{list.map((r) => <button key={r} type="button" aria-pressed={value === r} className={`chip ${value === r ? 'chip-brand' : 'chip-grey'} !py-1.5 !px-3 cursor-pointer`} onClick={() => onChange(r)}>{r}</button>)}</div>
      <TextArea label={label || T('Why?', 'السبب')} rows={2} value={value} onChange={(e) => onChange(e.target.value)} error={error} />
    </div>
  );
}
const VOID_WHY = () => [T('Written twice', 'اتكتبت مرتين'), T('Wrong service or price', 'غلط في الخدمة أو السعر'), T('The patient will not continue', 'المريض مش هيكمّل')];
const LESS_WHY = () => [T('Two from one family', 'اتنين من عيلة واحدة'), T('Hardship', 'ظروفه صعبة'), T('Regular patient', 'مريض قديم معانا'), T('An apology', 'ترضية')];

/** إلغاء فاتورة: المدير بيلغي بسبب، وغيره بيطلب. */
export function VoidInvoice({ inv, patientId, className = 'btn-danger btn-md' }) {
  const { can } = useApp(); const boss = useCanApprove(); const toast = useToast(); const { ofInvoice } = useRequests(); const asked = ofInvoice(inv.id);
  const [open, setOpen] = useState(false); const [why, setWhy] = useState(''); const [error, setError] = useState('');
  const waiting = asked?.status === 'pending'; useFastSync(waiting && !boss);
  if (inv.status === 'void' || !can('billing.edit')) return null;
  const save = () => {
    if (!why.trim()) return setError(t('required'));
    if (!firstClick('void')) return undefined;
    if (boss) sync.update('invoices', inv.id, { status: 'void', void_reason: why.trim() });
    else sync.insert('approval_requests', { kind: 'void', patient_id: patientId || inv.patient_id, appointment_id: inv.appointment_id || null, invoice_id: inv.id, base_amount: Number(inv.total), reason: why.trim(), status: 'pending' });
    toast(boss ? T('Invoice cancelled', 'الفاتورة اتلغت') : T('Sent to the manager', 'اتبعت للمدير')); setOpen(false); return undefined;
  };
  if (waiting && !boss) return <span className="chip chip-warn whitespace-normal"><Clock size={14} />{T('Waiting for the manager to approve cancelling it', 'مستني موافقة المدير على الإلغاء')}</span>;
  return (
    <>
      {asked?.status === 'refused' && !boss && <span className="chip chip-grey whitespace-normal">{T('The manager refused to cancel it', 'المدير رفض الإلغاء')}{asked.decision_note && `: ${asked.decision_note}`}</span>}
      <button type="button" className={className} onClick={() => { setWhy(asked?.status === 'pending' ? asked.reason : ''); setError(''); setOpen(true); }}><Ban size={16} />{boss ? t('void_invoice') : T('Ask to cancel the invoice', 'اطلب إلغاء الفاتورة')}</button>
      {open && <Dialog title={boss ? t('void_invoice') : T('Ask to cancel the invoice', 'طلب إلغاء فاتورة')} danger={boss} onClose={() => setOpen(false)} onSave={save} saveLabel={boss ? t('void_invoice') : T('Send', 'ابعت الطلب')}>
        <Reasons list={VOID_WHY()} value={why} onChange={(v) => { setWhy(v); setError(''); }} error={error} />
        <p className="hint mt-2">{boss ? T('It stays in the list as cancelled, with your name and the reason.', 'بتفضل في الفواتير مكتوب عليها «ملغية» باسمك والسبب.') : T('The invoice is cancelled as soon as the manager approves.', 'أول ما المدير يوافق الفاتورة بتتلغي لوحدها.')}</p>
      </Dialog>}
    </>
  );
}

/** طلب خصم. بيرجّع الخصم اللي اتوافق عليه من خلال onApproved(request) عشان الفاتورة تتحسب بيه. */
export function AskDiscount({ patientId, apptId, base, currency, onApproved, className = 'btn-secondary btn-md' }) {
  const { can } = useApp(); const { ofVisit } = useRequests(); const r = patientId ? ofVisit(patientId, apptId) : null; const toast = useToast();
  const [open, setOpen] = useState(false); const [f, setF] = useState({ amount: '', why: '' }); const [error, setError] = useState({}); const [hide, setHide] = useState(null);
  const waiting = r?.status === 'pending'; useFastSync(waiting);
  const ok = r?.status === 'approved' && r.id !== hide ? r : null;
  useEffect(() => { onApproved?.(ok); }, [ok?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (can('billing.discount') || !can('billing.edit') || !patientId) return null;
  const save = () => {
    const amount = Math.round(Number(toLatinDigits(String(f.amount)) || 0) * 100) / 100; const er = {};
    if (!(amount > 0)) er.amount = t('required'); else if (base && amount > base) er.amount = t('amount_too_high');
    if (!f.why.trim()) er.why = t('required');
    setError(er); if (Object.keys(er).length || !firstClick('ask')) return;
    sync.insert('approval_requests', { kind: 'discount', patient_id: patientId, appointment_id: apptId || null, base_amount: base || null, amount, reason: f.why.trim(), status: 'pending' });
    toast(T('Sent to the manager', 'اتبعت للمدير')); setOpen(false);
  };
  const drop = async () => { try { await sync.direct('withdraw_request', { p_id: r.id }); } catch (e) { toast(directError(e), 'bad'); } };
  return (
    <div className="space-y-2">
      {waiting && <p className="chip chip-warn whitespace-normal"><Clock size={14} />{T(`Waiting for the manager: ${money(r.amount, currency)} off`, `مستني موافقة المدير على خصم ${money(r.amount, currency)}`)}<button type="button" className="underline ms-2" onClick={drop}>{T('Withdraw', 'اسحب الطلب')}</button></p>}
      {ok && <p className="chip chip-ok whitespace-normal"><Check size={14} />{T(`${money(ok.amount, currency)} off, approved`, `المدير وافق على خصم ${money(ok.amount, currency)}`)}{ok.decision_note && ` · ${ok.decision_note}`}</p>}
      {r?.status === 'refused' && r.id !== hide && <p className="chip chip-grey whitespace-normal"><X size={14} />{T('The manager said no', 'المدير رفض الخصم')}{r.decision_note && `: ${r.decision_note}`}<button type="button" className="underline ms-2" onClick={() => setHide(r.id)}>{t('close')}</button></p>}
      {!waiting && !ok && <button type="button" className={className} onClick={() => { setF({ amount: '', why: '' }); setError({}); setOpen(true); }}>{T('Ask for a discount', 'اطلب خصم')}</button>}
      {open && <Dialog title={T('Ask for a discount', 'طلب خصم')} onClose={() => setOpen(false)} onSave={save} saveLabel={T('Send', 'ابعت الطلب')}>
        <div className="space-y-3">
          <Input label={T('How much off?', 'خصم كام؟')} type="number" inputMode="decimal" value={f.amount} onChange={(e) => { setF({ ...f, amount: e.target.value }); setError({}); }} error={error.amount} hint={base ? `${T('Out of', 'من')} ${money(base, currency)}` : undefined} />
          <Reasons list={LESS_WHY()} value={f.why} onChange={(v) => { setF({ ...f, why: v }); setError({}); }} error={error.why} />
        </div></Dialog>}
    </div>
  );
}

/** طلب واحد قدام المدير: وافق أو ارفض. */
export function RequestCard({ r, compact }) {
  const { clinic } = useApp(); const { patientById, staffById } = useLookups(); const inv = useTable('invoices').find((i) => i.id === r.invoice_id); const toast = useToast();
  const [busy, setBusy] = useState(false); const [no, setNo] = useState(false); const [note, setNote] = useState(''); const cur = clinic?.currency; const name = patientName(patientById[r.patient_id]);
  const answer = async (ok) => {
    setBusy(true);
    try {
      await sync.rpc('decide_request', { p_id: r.id, p_ok: ok, p_note: note.trim() || null });
      sync.maps.approval_requests[r.id] = { ...r, status: ok ? 'approved' : 'refused', decision_note: note.trim() || null }; sync.emit(['approval_requests']);
      toast(ok ? T('Approved', 'اتوافق عليه') : T('Refused', 'اترفض')); sync.syncNow();
    } catch (e) { toast(directError(e), 'bad'); setBusy(false); sync.syncNow(); }
  };
  return (
    <li className={compact ? 'py-3.5 border-t line first:border-t-0 sm:flex sm:items-center sm:gap-4' : 'panel panel-pad'}>
      <div className="flex-1 min-w-0">
        <div className="min-w-0">
          <div className="text-label title">{r.kind === 'discount' ? T(`${money(r.amount, cur)} off for ${name}`, `خصم ${money(r.amount, cur)} لـ ${name}`)
            : T(`Cancel an invoice: ${name}`, `إلغاء فاتورة ${name}`)}</div>
          <div className="text-body-s muted">{r.kind === 'discount' ? r.base_amount && <>{T('Bill', 'الحساب')} {money(r.base_amount, cur)} ← {money(Number(r.base_amount) - Number(r.amount), cur)}</>
            : <><Link className="hover:underline ltr" to={`/invoices/${r.invoice_id}`}>{inv?.number}</Link> · {money(r.base_amount ?? inv?.total, cur)}</>}</div>
          <p className="text-body-s mt-1" dir="auto">«{r.reason}»</p>
          <div className="text-caption muted mt-1">{personName(staffById[r.requested_by])} · {agoText(r.created_at)}</div>
        </div>
      </div>
      {no ? (
        <div className={`mt-3 space-y-2 ${compact ? 'sm:mt-0 sm:w-72' : ''}`}><TextArea label={T('A word for reception (optional)', 'كلمة للريسبشن (اختياري)')} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2"><button type="button" className="btn-secondary btn-md" onClick={() => setNo(false)}>{t('back')}</button><button type="button" className="btn-danger btn-md" disabled={busy} onClick={() => answer(false)}>{T('Refuse', 'ارفض')}</button></div></div>
      ) : (
        <div className={`flex gap-2 mt-3 ${compact ? 'sm:mt-0' : ''}`}><button type="button" className="btn-primary btn-md flex-1 sm:flex-none" disabled={busy} onClick={() => answer(true)}><Check size={16} />{T('Approve', 'وافق')}</button>
          <button type="button" className="btn-secondary btn-md flex-1 sm:flex-none" disabled={busy} onClick={() => setNo(true)}>{T('Refuse', 'ارفض')}</button></div>
      )}
    </li>
  );
}

export function ApprovalsPage() {
  const { pending, done } = useRequests(); const { patientById, staffById } = useLookups(); const { clinic } = useApp(); const cur = clinic?.currency;
  const STATUS = { approved: ['chip-ok', T('Approved', 'اتوافق عليه')], used: ['chip-ok', T('Approved and used', 'اتوافق واتعمل')], refused: ['chip-grey', T('Refused', 'اترفض')] };
  return (
    <div className="rise max-w-3xl">
      <PageHead title={T('Requests', 'طلبات الموافقة')} subtitle={T('Discounts and cancelled invoices that reception asked for', 'خصومات وفواتير الريسبشن طلب يلغيها')} />
      {pending.length ? <ul className="space-y-3">{pending.map((r) => <RequestCard key={r.id} r={r} />)}</ul> : <div className="panel"><Empty title={T('Nothing is waiting for you', 'مفيش طلبات مستنياك')} /></div>}
      {done.length > 0 && <section className="panel mt-6"><h2 className="text-title-3 title px-5 pt-4 pb-2">{T('Answered', 'اترد عليها')}</h2><ul className="divide-y line">{done.slice(0, 40).map((r) => (
        <li key={r.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2"><span className="min-w-0"><span className="text-label title">{r.kind === 'discount' ? `${T('Discount', 'خصم')} ${money(r.amount, cur)}` : T('Cancel an invoice', 'إلغاء فاتورة')} · {patientName(patientById[r.patient_id])}</span>
          <span className="block text-caption muted">«{r.reason}» · {personName(staffById[r.requested_by])} · {fmtDate(r.created_at, 'short')}</span></span>
          <span className="text-end"><span className={`chip ${STATUS[r.status][0]}`}>{STATUS[r.status][1]}</span><span className="block text-caption muted mt-1">{personName(staffById[r.decided_by])}{r.decision_note && ` · ${r.decision_note}`}</span></span></li>))}</ul></section>}
    </div>
  );
}
