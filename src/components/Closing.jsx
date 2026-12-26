import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Unlock } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { supabase } from '../lib/supabase.js';
import { t, serverMessage } from '../lib/i18n.js';
import { fmtDate, money, today, personName, toLatinDigits } from '../lib/format.js';
import { incomeRows } from '../lib/income.js';
import { round2, drawerExpected, lastLeft } from '../lib/ledger.js';
import { Input, Select, TextArea, Modal, Empty, ConfirmButton, useToast, firstClick } from './ui.jsx';

const num = (v) => Number(toLatinDigits(String(v ?? '')) || 0);

/** السيرفر هيرفض أي حاجة على يوم أو شهر مقفول، فبنقولها قبل الحفظ. */
export function useClosed() {
  const days = useTable('cash_closings');
  const months = useTable('month_closings');
  return useMemo(() => {
    const d = new Set(days.filter((c) => !c.deleted_at).map((c) => c.closed_on));
    const m = new Set(months.filter((c) => !c.deleted_at).map((c) => c.month.slice(0, 7)));
    return { day: (x) => d.has(x), month: (x) => m.has(String(x).slice(0, 7)) };
  }, [days, months]);
}

/** رسالة sync.direct: من غير نت، أو لسه فيه تغييرات على الجهاز، أو رفض السيرفر. */
export const directError = (e) => (['online_only', 'changes_waiting'].includes(e.message) ? t(e.message) : navigator.onLine ? serverMessage(e.message) : t('online_only'));

/** أي فتح بعد إقفال لازم له سبب، والسبب بيفضل في السجل. */
export function ReopenButton({ title, fn, args, className = 'btn-ghost btn-sm', children }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async () => {
    if (!reason.trim()) return setError(t('required'));
    setBusy(true);
    try {
      await sync.direct(fn, { ...args, p_reason: reason.trim() });
    } catch (e) {
      setBusy(false);
      return setError(directError(e));
    }
    setBusy(false);
    toast(t('saved'));
    setOpen(false); setReason('');
  };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children || <><Unlock size={16} />{title}</>}</button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}
          footer={<><button type="button" className="btn-secondary btn-md" onClick={() => setOpen(false)}>{t('cancel')}</button>
            <button type="button" className="btn-primary btn-md" disabled={busy} onClick={save}>{t('save')}</button></>}>
          <TextArea label={t('reopen_reason')} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} error={error} hint={t('reopen_reason_hint')} />
        </Modal>
      )}
    </>
  );
}

const OUT = ['owner', 'bank', 'salary', 'advance', 'change', 'other'];
const IN = ['change', 'owner', 'bank', 'other'];

function MoveModal({ day, onClose }) {
  const toast = useToast();
  const [f, setF] = useState({ direction: 'out', reason: 'owner', amount: '', note: '' });
  const [error, setError] = useState('');
  const save = () => {
    const amount = round2(num(f.amount));
    if (!(amount > 0)) return setError(t('required'));
    if (!firstClick('move')) return;
    sync.insert('drawer_moves', { moved_on: day, direction: f.direction, reason: f.reason, amount, note: f.note.trim() || null });
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={t('drawer_move_new')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-3">
        <p className="text-caption muted">{t('drawer_move_help')}</p>
        <div className="grid grid-cols-2 gap-3">
          <Select label={t('drawer_direction')} value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value, reason: e.target.value === 'out' ? 'owner' : 'change' })}
            options={[{ value: 'out', label: t('drawer_out') }, { value: 'in', label: t('drawer_in') }]} />
          <Input label={t('amount')} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} error={error} />
        </div>
        <Select label={t('drawer_reason')} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}
          options={(f.direction === 'out' ? OUT : IN).map((r) => ({ value: r, label: t(`drawer_r_${r}`) }))} />
        <Input label={t('notes')} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </div>
    </Modal>
  );
}

/** فرق الدرج: المحاسب أو المدير بيراجعه بكلمة، وصاحب المركز بيقول إنه شافه. */
export function ReviewClosing({ c, className = 'btn-secondary btn-sm mt-1' }) {
  const { me, can } = useApp();
  const { staffById } = useLookups();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = me?.is_owner || can('staff.manage') || can('reports.financial');
  const done = me?.is_owner ? c.owner_seen_at : c.reviewed_at;
  const send = async () => {
    setBusy(true);
    try { await sync.direct('review_closing', { p_id: c.id, p_note: note.trim() || null }); toast(t('saved')); setOpen(false); } catch (e) { toast(directError(e), 'bad'); }
    setBusy(false);
  };
  return (
    <span className="block" onClick={(e) => e.stopPropagation()}>
      {c.reviewed_by && <span className="block text-caption muted">{t('drawer_reviewed', { name: personName(staffById[c.reviewed_by]) })}{c.review_note && `: ${c.review_note}`}</span>}
      {allowed && !done && c.reviewed_at !== undefined && <button type="button" className={className} disabled={busy} onClick={me?.is_owner ? send : () => setOpen(true)}>{t(me?.is_owner ? 'drawer_seen' : 'drawer_review')}</button>}
      {open && <Modal title={t('drawer_review')} onClose={() => setOpen(false)} footer={<><button type="button" className="btn-secondary btn-md" onClick={() => setOpen(false)}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" disabled={busy} onClick={send}>{t('save')}</button></>}>
        <TextArea label={t('drawer_review_note')} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Modal>}
    </span>
  );
}

// End-of-day drawer count: what should be in it, line by line, against what was counted.
export function CloseForm({ cur, day, onDay }) {
  const { can, clinicId } = useApp();
  const payments = useTable('payments');
  const revenue = useTable('revenue_entries');
  const expenses = useTable('expenses');
  const moves = useTable('drawer_moves');
  const closings = useTable('cash_closings');
  const { staffById } = useLookups();
  const closedIn = useClosed();
  const toast = useToast();
  const [openingEdit, setOpening] = useState(null);
  const [counted, setCounted] = useState('');
  const [left, setLeft] = useState('');
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [remote, setRemote] = useState(null);
  const closed = closings.find((c) => c.closed_on === day && !c.deleted_at);
  // مرتبات اتصرفت كاش ما بتبانش لمن مش بيشوف المرتبات، فإجمالي المصروف بييجي من السيرفر
  const seesExpenses = can('expenses.view') && can('payroll.view');
  const [asked, setAsked] = useState(null); // أول عدّ اتكتب قبل ما المتوقع يظهر
  const [noteError, setNoteError] = useState('');

  // الاستقبال مش شايف المصروفات، فإجمالي الكاش اللي اتصرف بييجي من السيرفر.
  useEffect(() => {
    if (seesExpenses) return undefined;
    let live = true;
    setRemote(null);
    supabase.rpc('drawer_day', { p_clinic: clinicId, p_day: day }).then(({ data }) => { if (live) setRemote(data?.[0] || null); });
    return () => { live = false; };
  }, [seesExpenses, clinicId, day, moves, expenses]);

  // الإيراد اليدوي الكاش بيدخل الدرج زي أي دفعة، فلازم يبان في المتوقّع.
  const byMethod = useMemo(() => {
    const m = {};
    for (const r of incomeRows(payments, revenue)) if (r.day === day && r.method !== 'insurance') m[r.method] = round2((m[r.method] || 0) + r.amount);
    return m;
  }, [payments, revenue, day]);
  const mine = moves.filter((x) => x.moved_on === day && !x.deleted_at);
  const total = (dir) => round2(mine.filter((x) => x.direction === dir).reduce((s, x) => s + Number(x.amount), 0));
  const spent = seesExpenses
    ? round2(expenses.filter((e) => e.spent_on === day && e.method === 'cash' && !e.deleted_at).reduce((s, e) => s + Number(e.amount), 0))
    : Number(remote?.spent || 0);
  const opening = openingEdit ?? lastLeft(closings, day);
  const parts = { opening: num(opening), income: byMethod.cash || 0, spent, movedIn: total('in'), movedOut: total('out') };
  const expected = drawerExpected(parts);
  const diff = round2(num(counted) - expected);
  const leftBad = left !== '' && num(left) > num(counted);
  const open = !closed && can('billing.edit');
  const counting = open && asked === null; // العد الأول، وبعده المتوقع
  const save = () => {
    if (diff !== 0 && !note.trim()) { setNoteError(t('drawer_why')); return; }
    if (!firstClick('close')) return;
    sync.insert('cash_closings', { closed_on: day, expected: asked !== null && num(asked) !== num(counted) ? { ...byMethod, first_count: num(asked) } : byMethod, opening_cash: num(opening), counted_cash: num(counted), difference: diff,
      left_in_drawer: left === '' ? null : num(left), note: note.trim() || null });
    toast(diff !== 0 ? t('drawer_sent') : t('day_closed'));
  };
  const Line = ({ label, value, strong }) => (
    <tr className={strong ? 'text-label title' : ''}><td>{label}</td><td className="tabular">{money(value, cur)}</td></tr>
  );
  const others = Object.entries(byMethod).filter(([k]) => k !== 'cash');
  return (
    <div className="space-y-4">
      {onDay && <Input label={t('date')} type="date" required value={day} max={today()} onChange={(e) => e.target.value && onDay(e.target.value)} />}
        {!closed && can('billing.edit') && (
          <Input label={t('drawer_opening')} type="number" min="0" step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} hint={t('drawer_opening_hint')} />
        )}
        {!counting && <table className="table">
          <tbody>
            <Line label={t('drawer_opening')} value={closed ? Number(closed.opening_cash || 0) : parts.opening} />
            <Line label={t('drawer_income')} value={parts.income} />
            {parts.movedIn > 0 && <Line label={t('drawer_in')} value={parts.movedIn} />}
            <Line label={t('drawer_spent')} value={-parts.spent} />
            <Line label={t('drawer_out')} value={-parts.movedOut} />
            {!closed && <Line strong label={t('drawer_expected')} value={expected} />}
          </tbody>
        </table>}
        {!counting && !seesExpenses && !remote && <p className="chip chip-warn whitespace-normal">{t('drawer_spent_unknown')}</p>}
        {!counting && others.length > 0 && (
          <p className="text-body-s muted">{t('drawer_not_cash')}: {others.map(([k, v]) => `${t(`pm_${k}`)} ${money(v, cur)}`).join(' · ')}</p>
        )}
        {mine.length > 0 && (
          <ul className="divide-y line text-body-s">{mine.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 truncate">{t(x.direction === 'in' ? 'drawer_in' : 'drawer_out')} · {t(`drawer_r_${x.reason}`)}{x.note && ` · ${x.note}`}</span>
              <span className="flex items-center gap-1 tabular">{money(x.amount, cur)}
                {!closed && can('billing.edit') && !closedIn.month(day) && (
                  <ConfirmButton className="btn-ghost btn-sm" message={t('drawer_move_remove')} onConfirm={() => sync.softDelete('drawer_moves', x.id)}><Trash2 size={16} aria-hidden="true" /><span className="sr-only">{t('remove')}</span></ConfirmButton>
                )}</span>
            </li>))}
          </ul>
        )}
        {closed ? (
          <div className="space-y-2">
            <div className={`chip ${Number(closed.difference) ? 'chip-bad' : 'chip-ok'} whitespace-normal`}>{t('day_closed_by', { name: personName(staffById[closed.closed_by]) })} · {t('counted_cash')}: {money(closed.counted_cash, cur)} · {t('difference')}: {money(closed.difference, cur)}</div>
            {can('staff.manage') && !closedIn.month(day) && <ReopenButton title={t('reopen_day')} fn="reopen_day" args={{ p_clinic: clinicId, p_day: day }} />}
          </div>
        ) : counting ? (
          <>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAdding(true)}><Plus size={16} />{t('drawer_move_new')}</button>
            <Input label={t('drawer_count_first')} type="number" min="0" step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} hint={t('drawer_count_hint')} />
            {counted !== '' && !seesExpenses && !remote && <p className="chip chip-warn whitespace-normal">{t('drawer_spent_unknown')}</p>}
            <button type="button" className="btn-primary btn-md" disabled={counted === '' || (!seesExpenses && !remote)} onClick={() => setAsked(counted)}>{t('drawer_count_done')}</button>
          </>
        ) : open && (
          <>
            <div className="grid sm:grid-cols-2 gap-3">
              <Input label={t('counted_cash')} type="number" min="0" step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} hint={num(asked) !== num(counted) ? `${t('drawer_first_count')}: ${money(num(asked), cur)}` : undefined} />
              <Input label={t('drawer_left')} type="number" min="0" step="0.01" value={left} onChange={(e) => setLeft(e.target.value)} hint={t('drawer_left_hint')} error={leftBad ? t('drawer_left_high') : undefined} />
            </div>
            {counted !== '' && <p role="status" className={`chip whitespace-normal ${diff === 0 ? 'chip-ok' : 'chip-bad'}`}>{diff === 0 ? t('drawer_exact') : t(diff < 0 ? 'drawer_short' : 'drawer_over', { n: money(Math.abs(diff), cur) })}</p>}
            <TextArea label={diff !== 0 ? `${t('drawer_why_label')} *` : t('notes')} rows={2} value={note} error={noteError} onChange={(e) => { setNote(e.target.value); setNoteError(''); }} hint={diff !== 0 ? t('drawer_why_hint') : undefined} />
            {diff !== 0 && !note.trim() ? <button type="button" className="btn-primary btn-md" disabled={counted === '' || leftBad} onClick={save}>{t('close_day')}</button>
              : <ConfirmButton className="btn-primary btn-md" message={t('close_day_confirm')} onConfirm={save} disabled={counted === '' || leftBad}>{t('close_day')}</ConfirmButton>}
          </>
        )}
      {adding && <MoveModal day={day} onClose={() => setAdding(false)} />}
    </div>
  );
}

// شاشة قفل اليوم: القفل نفسه، وجنبه الأيام اللي فاتت
export function DailyClose({ cur }) {
  const closings = useTable('cash_closings');
  const { staffById } = useLookups();
  const [day, setDay] = useState(today());
  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      <section className="panel panel-pad"><CloseForm key={day} cur={cur} day={day} onDay={setDay} /></section>
      <section className="panel overflow-x-auto">
        {closings.length ? (
          <table className="table">
            <thead><tr><th>{t('date')}</th><th>{t('counted_cash')}</th><th>{t('difference')}</th><th>{t('by', { name: '' }).trim()}</th></tr></thead>
            <tbody>{[...closings].sort((a, b) => b.closed_on.localeCompare(a.closed_on)).slice(0, 60).map((c) => (
              <tr key={c.id} className="row-link" onClick={() => setDay(c.closed_on)}>
                <td className="tabular">{fmtDate(c.closed_on)}</td>
                <td className="tabular">{money(c.counted_cash, cur)}</td>
                <td className={`tabular ${Number(c.difference) ? 'text-bad-600' : ''}`}>{money(c.difference, cur)}{c.note && <div className="text-caption muted whitespace-normal" dir="auto">{c.note}</div>}{c.expected?.first_count != null && <div className="text-caption muted">{t('drawer_first_count')}: {money(c.expected.first_count, cur)}</div>}</td>
                <td>{personName(staffById[c.closed_by])}{Number(c.difference) !== 0 && <ReviewClosing c={c} />}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <Empty art="billing" title={t('no_closings')} />}
      </section>
    </div>
  );
}
