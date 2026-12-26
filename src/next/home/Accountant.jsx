// شاشة المحاسب: المطلوب منه النهارده فوق، وقفلات الدرج، واللي اتحصّل، والمرتبات بمراجعة.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { L, t } from '../../lib/i18n.js';
import { addDays, addMonths, arCount, fmtDate, localDateOf, money, monthStart, patientName, personName, relDay, today } from '../../lib/format.js';
import { round2 } from '../../lib/ledger.js';
import { ReviewClosing, directError } from '../../components/Closing.jsx';
import { monthName } from '../../components/DateField.jsx';
import { useToast } from '../../components/ui.jsx';
import { ExpenseModal } from '../../pages/Expenses.jsx';
import { PayDialog, usePayroll } from '../../pages/Staff.jsx';
import { T } from '../catalog.js';
import { UnbilledDialog, unbilledText } from './Unbilled.jsx';
import { useMoney } from './money.js';
import { Card, Clock, HomeHead, Task } from './parts.jsx';

const lateDay = (d) => (d >= addDays(today(), -1) ? relDay(d) : fmtDate(d, 'short'));
export const shortageText = (c, cur) => { const n = Math.abs(Number(c.difference)); const less = Number(c.difference) < 0; return T(`Drawer on ${lateDay(c.closed_on)}: ${money(n, cur)} ${less ? 'short' : 'over'}`, `درج ${lateDay(c.closed_on)} ${less ? 'ناقص' : 'زيادة'} ${money(n, cur)}`); };
export const shortageNote = (c, staffById) => `${personName(staffById[c.closed_by])} ${T('wrote:', 'كتب:')} ${c.note || T('nothing', 'مفيش سبب')}`;

/** الشهر اللي عليه الدور في الصرف: اللي فات لو لسه، وإلا الشهر الحالي. */
export function usePayDue() {
  const prev = addMonths(monthStart(), -1); const [month, setMonth] = useState(prev); const pay = usePayroll(month); const { rows, report } = pay;
  const allPaid = !!report && rows.some((x) => x.paid) && rows.every((x) => x.paid || x.net <= 0);
  useEffect(() => { if (month === prev && report && (allPaid || !rows.length)) setMonth(monthStart()); }, [month, prev, report, allPaid, rows.length]);
  const open = rows.filter((x) => !x.paid && x.net > 0);
  return { ...pay, month, open, total: round2(open.reduce((s, x) => s + x.net, 0)), allPaid, early: month === monthStart() };
}

export function PayCard({ className = '' }) {
  const { clinic } = useApp(); const cur = clinic?.currency; const { rows, report, error, entries, canPay, saveAll, month, open, total, allPaid, early, locked } = usePayDue(); const [review, setReview] = useState(false); const name = monthName(Number(month.slice(5, 7)) - 1);
  if (error || (report && !rows.length)) return null;
  return (
    <Card className={className} title={T(`${name} salaries`, `مرتبات ${name}`)}>
      {!report ? <p className="muted">{t('loading')}</p> : allPaid ? <p className="muted">{T('All paid.', 'اتصرفت كلها.')}</p> : <>
        <p className="text-title-1 title tabular leading-tight">{money(total, cur)}</p>
        <p className="text-body-s muted mt-1">{early ? T(`for ${open.length} people so far. Due ${fmtDate(addDays(addMonths(month, 1), -1), 'short')}.`, `لـ ${arCount(open.length, 'موظف', 'موظفين', 'موظفين', 'موظف')} لحد دلوقتي. ميعادها ${fmtDate(addDays(addMonths(month, 1), -1), 'short')}.`) : T(`for ${open.length} people, not paid yet`, `لـ ${arCount(open.length, 'موظف', 'موظفين', 'موظفين', 'موظف')}، لسه ما اتصرفتش`)}</p>
        {canPay && !locked && <button type="button" className={`${early ? 'btn-secondary' : 'btn-primary'} btn-md mt-4`} onClick={() => setReview(true)}>{T('Review and pay', 'راجع واصرف')}</button>}</>}
      {review && <PayDialog rows={rows.filter((x) => !x.paid)} month={month} cur={cur} entries={entries} onClose={() => setReview(false)} onPay={(only, from) => { saveAll(only, from); setReview(false); }} />}
    </Card>
  );
}

const DiffChip = ({ c, cur }) => { const n = Number(c.difference); return <span className={`chip ${n ? 'chip-bad' : 'chip-ok'}`}>{n ? `${n < 0 ? T('short', 'ناقص') : T('over', 'زيادة')} ${money(Math.abs(n), cur)}` : T('exact', 'مظبوط')}</span>; };
export function DrawerCounts({ short }) {
  const { clinic } = useApp(); const { staffById } = useLookups(); const closings = useTable('cash_closings'); const cur = clinic?.currency; const last = useMemo(() => closings.filter((c) => !c.deleted_at).sort((a, b) => b.closed_on.localeCompare(a.closed_on)).slice(0, 7), [closings]);
  return (
    <Card title={T('Drawer counts', 'قفلات الدرج')} action={<Link className="btn-ghost btn-sm" to="/billing?tab=close">{T('All', 'الكل')}</Link>}>
      {!last.length ? <p className="muted py-3">{T('Nobody has closed the drawer yet.', 'محدش قفل الدرج لسه.')}</p> : <>
        {!short && <table className="hidden sm:table w-full text-body-s [&_th]:text-start [&_th]:font-normal [&_th]:pb-2 [&_td]:py-3 [&_td]:border-t [&_td]:border-[color:var(--line)]"><thead className="muted"><tr><th>{T('Day', 'اليوم')}</th><th>{T('Closed by', 'قفله')}</th><th>{T('Should be', 'المفروض')}</th><th>{T('Found', 'الموجود')}</th><th>{T('Difference', 'الفرق')}</th></tr></thead>
          <tbody>{last.map((c) => <tr key={c.id}><td>{fmtDate(c.closed_on, 'short')}</td><td>{personName(staffById[c.closed_by])}</td><td className="tabular">{money(round2(Number(c.counted_cash) - Number(c.difference)), cur)}</td><td className="tabular">{money(c.counted_cash, cur)}</td><td><DiffChip c={c} cur={cur} /></td></tr>)}</tbody></table>}
        <ul className={short ? '' : 'sm:hidden'}>{last.slice(0, short ? 5 : 7).map((c) => <li key={c.id} className="flex items-center gap-3 py-2.5 border-t line first:border-t-0"><div className="flex-1"><div className="text-label title">{fmtDate(c.closed_on, 'short')}</div><div className="text-caption muted">{personName(staffById[c.closed_by])}، {money(c.counted_cash, cur)}</div></div><DiffChip c={c} cur={cur} /></li>)}</ul></>}
    </Card>
  );
}

export default function Accountant() {
  const { can, clinic, me } = useApp(); const { staffById, patientById, insurerById } = useLookups(); const cats = useTable('expense_categories'); const m = useMoney(); const cur = clinic?.currency; const toast = useToast();
  const [expense, setExpense] = useState(null); const [bills, setBills] = useState(false); const seesAll = can('reports.financial') || can('staff.manage');
  const claims = [...m.ready.map((c) => ({ insurer: c.insurer_id, amount: Number(c.amount) })), ...m.missing.map((i) => ({ insurer: i.insurer_id, amount: Number(i.insurer_share) }))]; const insurers = [...new Set(claims.map((c) => c.insurer))]; const sum = (list, f) => round2(list.reduce((s, x) => s + f(x), 0));
  const asExpense = (c) => setExpense({ closing: c, preset: { amount: Math.abs(Number(c.difference)), method: 'cash_outside', description: c.note || '', category_id: cats.find((x) => /misc|other|نثري|أخرى|تاني/i.test(`${x.name_en} ${x.name_ar}`))?.id || cats[0]?.id || '' } });
  const settled = async () => { if (!expense?.closing) return; try { await sync.direct('review_closing', { p_id: expense.closing.id, p_note: T('Written as an expense', 'اتسجّلت مصروف') }); } catch (e) { toast(directError(e), 'bad'); } };
  const tasks = [
    ...m.shortages.slice(0, 4).map((c) => <Task key={c.id} title={shortageText(c, cur)} detail={shortageNote(c, staffById)}>{Number(c.difference) < 0 && can('expenses.edit') && <button type="button" className="btn-secondary btn-md" onClick={() => asExpense(c)}>{T('Write it as an expense', 'سجّلها مصروف')}</button>}<ReviewClosing c={c} className="btn-ghost btn-md" /></Task>),
    m.unbilled.length > 0 && <Task key="u" title={T(`${m.unbilled.length} visits finished and never billed`, unbilledText(m.unbilled.length))} detail={money(m.worth(m.unbilled), cur)} button={T('Make the invoices', 'اعمل الفواتير')} onClick={() => setBills(true)} />,
    claims.length > 0 && can('insurance.manage') && <Task key="c" title={T(`${claims.length} insurance claims to send`, `${arCount(claims.length, 'مطالبة تأمين', 'مطالبتين تأمين', 'مطالبات تأمين', 'مطالبة تأمين')} جاهزة`)} detail={[insurers.slice(0, 2).map((id) => L(insurerById[id])).join('، '), money(sum(claims, (c) => c.amount), cur)].join('، ')} button={T('Prepare them', 'جهّزهم')} to="/insurance" />,
    m.old.length > 0 && <Task key="d" title={T(`${m.old.length} patients owe for over a month`, m.old.length === 1 ? 'مريض عليه فلوس من أكتر من شهر' : `${arCount(m.old.length, '', 'مريضين', 'مرضى', 'مريض')} عليهم فلوس من أكتر من شهر`)} detail={`${money(sum(m.old, (x) => x.due), cur)}${m.old.length < 4 ? `، ${m.old.map((x) => patientName(patientById[x.id])).join('، ')}` : ''}`} button={T('Remind them', 'ابعت تذكير')} to="/billing?tab=overdue" />,
  ].filter(Boolean);
  const drawer = m.closedToday ? Number(m.closedToday.difference) === 0 ? T('The drawer is closed and exact.', 'الدرج اتقفل مظبوط.') : shortageText(m.closedToday, cur) : T('The drawer is still open.', 'الدرج لسه مفتوح.');
  return (
    <div>
      <HomeHead wide title={T("Today's money", 'فلوس النهارده')} side={<><Clock nudge />{can('expenses.edit') && <button type="button" className="btn-secondary btn-md" onClick={() => setExpense({})}>{T('Add an expense', 'سجّل مصروف')}</button>}</>} />
      <div className="grid xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <Card title={T('Needs you', 'محتاج منك')}>{tasks.length ? <ul>{tasks}</ul> : <p className="muted py-3">{T('Nothing is waiting.', 'مفيش حاجة مستنياك.')}</p>}</Card>
          {seesAll && <DrawerCounts />}
        </div>
        <div className="space-y-5">
          <Card title={T('Collected today', 'اتحصّل النهارده')}><p className="text-title-1 title tabular leading-tight">{money(m.income, cur)}</p>
            {Object.keys(m.byMethod).length > 0 && <p className="text-body-s muted mt-1">{Object.entries(m.byMethod).map(([k, v]) => `${t(`pm_${k}`)} ${money(v, cur)}`).join('، ')}</p>}<p className="text-body-s mt-2">{drawer}</p></Card>
          {can('payroll.view') && <PayCard key={me?.id} />}
        </div>
      </div>
      {expense && <ExpenseModal preset={expense.preset} onClose={() => setExpense(null)} onSaved={settled} />}
      {bills && <UnbilledDialog list={[...m.unbilled].sort((a, b) => localDateOf(a.starts_at).localeCompare(localDateOf(b.starts_at)))} onClose={() => setBills(false)} />}
    </div>
  );
}
