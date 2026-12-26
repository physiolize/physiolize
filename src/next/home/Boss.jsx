// شاشة المدير وشاشة صاحب المركز: اللي مستني ردهم الأول، وبعده اللي مش ماشي صح
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useLookups, useSyncState, useTable } from '../../lib/app.jsx';
import { useAlertList } from '../../lib/useAlerts.js';
import { getLang, L, t } from '../../lib/i18n.js';
import { addDays, arCount, fmtTime, localDateOf, money, monthStart, patientName, personName, relDay, today, waLink } from '../../lib/format.js';
import { hasRole, isTherapist } from '../../lib/people.js';
import { monthName } from '../../components/DateField.jsx';
import { ReviewClosing } from '../../components/Closing.jsx';
import { RequestCard, useRequests } from '../../components/Approvals.jsx';
import { useNow } from '../../components/VisitFlow.jsx';
import { BookingRequests } from '../frontdesk.jsx';
import { useSheet } from '../visit.jsx';
import { T } from '../catalog.js';
import { shortageNote, shortageText } from './Accountant.jsx';
import { UnbilledDialog, unbilledText } from './Unbilled.jsx';
import { Card, Clock, HomeHead, Task } from './parts.jsx';
import { dayTitle, since, useSlots, useVisits } from './day.jsx';
import { useMoney, useMonthMoney } from './money.js';

const WAIT_LONG = 15 * 60000;
/** عدد الزيارات في كل حالة النهارده. */
function useToday() {
  const visits = useVisits(); useNow(); const states = visits.on(today()).filter((a) => a.status !== 'cancelled').map(visits.stateOf); const n = (...keys) => states.filter((s) => keys.includes(s.key));
  return { visits, states, done: n('package', 'done', 'bill', 'due', 'paid'), inside: n('in'), waiting: n('waiting'), coming: n('booked', 'requested'), owing: n('bill', 'due') };
}

/** الحاجات اللي محدش واخد باله منها: مستني كتير، غاب ومحدش كلمه، نوت ناقصة، صنف هيخلص. */
function useOdd(day) {
  const { can, clinic } = useApp(); const { patientById, staffById } = useLookups(); const sheets = useSheet(); const m = useMoney(); const { list: alerts } = useAlertList(); const cur = clinic?.currency; const { visits } = day;
  const [bills, setBills] = useState(false); const from = addDays(today(), -14); const out = [];
  for (const s of day.waiting.filter((x) => Date.now() - new Date(x.a.arrived_at || x.a.starts_at) > WAIT_LONG)) out.push(<Task key={s.a.id} title={T(`${patientName(patientById[s.a.patient_id])} has been waiting ${since(s.a.arrived_at || s.a.starts_at)}`, `${patientName(patientById[s.a.patient_id])} مستني ${since(s.a.arrived_at || s.a.starts_at)}`)} detail={T(`With ${personName(staffById[s.a.therapist_id])}`, `ميعاده مع ${personName(staffById[s.a.therapist_id])}`)} button={T('Schedule', 'المواعيد')} to="/schedule" />);
  const gone = [...new Set(visits.all.filter((a) => a.status === 'no_show' && localDateOf(a.starts_at) >= from && !visits.next[a.patient_id] && patientById[a.patient_id]?.status === 'active').map((a) => a.patient_id))];
  if (gone.length) out.push(<Task key="gone" title={T(`${gone.length} patients did not come`, gone.length === 1 ? `${patientName(patientById[gone[0]])} ما جاش` : `${arCount(gone.length, '', 'مريضين', 'مرضى', 'مريض')} ما جوش`)} detail={T('and nobody booked them again', 'ومحدش حجزلهم تاني')} button={T('Call them', 'كلّمهم')} to="/follow-up?tab=back" />);
  if (can('clinical.view')) {
    const late = {}; for (const a of visits.all) if (a.therapist_id && a.status === 'completed' && localDateOf(a.starts_at) >= from && localDateOf(a.starts_at) < today() && sheets(a).main.to.includes('/new')) (late[a.therapist_id] ||= []).push(a.starts_at);
    for (const [id, list] of Object.entries(late).sort((a, b) => b[1].length - a[1].length).slice(0, 3)) { const who = staffById[id]; const old = [...list].sort()[0]; const n = list.length; const count = `${arCount(n, 'نوت', 'نوتتين', 'نوتات', 'نوت')} ناقصة`;
      out.push(<Task key={`n${id}`} title={T(`${n} notes missing: ${personName(who)}`, `${count} عند ${personName(who)}`)} detail={T(`Oldest ${relDay(localDateOf(old))}`, `أقدمها ${relDay(localDateOf(old))}`)}>{who?.phone ? <a className="btn-secondary btn-md" target="_blank" rel="noopener noreferrer" href={waLink(who.phone, T(`Hello ${personName(who)}, ${n} of your session notes are still missing. Please finish them today.`, `أهلًا ${personName(who)}، فيه ${count} عندك. ياريت تكملها النهارده.`))}>{T('Remind', 'فكّره')}</a> : <Link className="btn-secondary btn-md" to={`/staff/${id}`}>{T('No mobile, open', 'مفيش موبايل، افتحه')}</Link>}</Task>); }
  }
  if (m.unbilled.length && can('billing.view')) out.push(<Task key="bill" title={T(`${m.unbilled.length} visits were never billed`, unbilledText(m.unbilled.length))} detail={money(m.worth(m.unbilled), cur)} button={T('Open', 'شوفهم')} onClick={() => setBills(true)} />);
  const low = alerts.filter((x) => x.kind === 'low'); for (const x of low.slice(0, 2)) out.push(<Task key={x.key} title={T(`${L(x.stat.item)} is running out`, `${L(x.stat.item)} قرب يخلص`)} detail={T(`${x.stat.quantity} ${x.stat.unit || ''} left`, `باقي ${x.stat.quantity} ${x.stat.unit || ''}`)} button={T('Order', 'اطلب')} to="/inventory" />);
  return { rows: out, money: m, dialog: bills && <UnbilledDialog list={m.unbilled} onClose={() => setBills(false)} /> };
}

const Shortages = ({ list, cur, staffById }) => list.slice(0, 3).map((c) => <Task key={c.id} title={shortageText(c, cur)} detail={shortageNote(c, staffById)}><ReviewClosing c={c} className="btn-secondary btn-md" /></Task>);

/** الفريق النهارده: مين هنا، وخلّص كام، وفاضي إمتى. */
function Team({ day }) {
  const { staff } = useLookups(); const s = useSyncState(); const attendance = useTable('staff_attendance'); const closings = useTable('cash_closings'); const slots = useSlots(); const d = today(); const nowAt = new Date();
  const usesClock = attendance.some((r) => localDateOf(r.in_at) >= addDays(d, -14)); const roles = Object.fromEntries((s.static.role_templates || []).map((r) => [r.key, getLang() === 'ar' ? r.label_ar : r.label_en])); const closed = closings.some((c) => c.closed_on === d && !c.deleted_at);
  const rows = staff.filter((m) => m.active).map((m) => {
    const mine = day.states.filter((x) => x.a.therapist_id === m.id); const at = attendance.filter((r) => r.membership_id === m.id && localDateOf(r.in_at) === d).sort((a, b) => b.in_at.localeCompare(a.in_at))[0]; const treats = isTherapist(m) || mine.length > 0; const gap = treats && slots.works(m.id, d) ? slots.gaps(m.id, d)[0] : null;
    return { m, mine, at, gap, treats, over: mine.filter((x) => day.done.includes(x)).length, show: mine.length > 0 || !!at || (treats && slots.works(m.id, d)) || (hasRole(m, 'reception') && slots.works(m.id, d)) };
  }).filter((x) => x.show).sort((a, b) => b.treats - a.treats || b.mine.length - a.mine.length);
  if (!rows.length) return null;
  return (
    <Card title={T('The team today', 'الفريق النهارده')} action={<Link className="btn-ghost btn-sm" to="/staff">{T('Everyone', 'كل الفريق')}</Link>}>
      <ul>{rows.map(({ m, mine, at, gap, treats, over }) => (
        <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_170px_minmax(0,1.1fr)] items-center gap-x-4 gap-y-2 py-3 border-t line first:border-t-0">
          <div className="min-w-0"><Link to={`/staff/${m.id}`} className="block text-label title truncate hover:underline">{personName(m)}</Link><span className="text-body-s muted">{roles[m.role_key] || m.role_key}</span></div>
          <div>{at ? (at.out_at ? <span className="chip chip-grey">{T('Left at', 'مشي')} <span className="time">{fmtTime(at.out_at)}</span></span> : <span className="chip chip-ok">{T('In since', 'حاضر من')} <span className="time">{fmtTime(at.in_at)}</span></span>) : usesClock && mine.some((x) => new Date(x.a.starts_at) < nowAt) ? <span className="chip chip-warn">{T('Not clocked in', 'ما سجّلش حضور')}</span> : null}</div>
          <div className="col-span-2 sm:col-span-1 text-body-s">{treats ? <><div className="mb-1.5">{mine.length ? T(`${over} of ${mine.length} done`, `خلص ${over} من ${mine.length}`) : T('No visits today', 'مفيش مواعيد النهارده')}{gap && <span className="muted">{T(', free', '، فاضي')} <span className="time">{fmtTime(gap.from)}</span></span>}</div>{mine.length > 0 && <div className="h-1.5 rounded-full bg-ink-200 dark:bg-night-elevated overflow-hidden" aria-hidden="true"><div className="h-full bg-brand-600 rounded-full" style={{ width: `${Math.round((over / mine.length) * 100)}%` }} /></div>}</> : hasRole(m, 'reception', 'operations') ? <span className="muted">{closed ? T('The drawer is closed', 'الدرج اتقفل') : T('The drawer is open', 'الدرج مفتوح')}</span> : null}</div>
        </li>))}</ul>
    </Card>
  );
}

export function Manager() {
  const { can, clinic } = useApp(); const { staffById } = useLookups(); const day = useToday(); const odd = useOdd(day); const { pending } = useRequests(); const cur = clinic?.currency; const total = day.states.length;
  return (
    <div>
      <HomeHead wide title={T('Today', 'اليوم')} subtitle={`${dayTitle(today())}، ${total ? T(`${total} visits, ${day.done.length} done`, `${arCount(total, 'زيارة واحدة', 'زيارتين', 'زيارات', 'زيارة')}، خلص منهم ${day.done.length}`) : T('no visits', 'مفيش مواعيد')}`}
        side={<><Clock nudge />{can('staff.manage') && <Link className="btn-secondary btn-md" to="/staff/new">{T('New employee', 'موظف جديد')}</Link>}{can('schedule.edit') && <Link className="btn-primary btn-md" to="/schedule/new">{T('Book a visit', 'حجز ميعاد')}</Link>}</>} />
      <div className="grid xl:grid-cols-[minmax(0,1.9fr)_minmax(300px,1fr)] xl:grid-rows-[auto_1fr] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <Card title={T('Waiting for your answer', 'مستنيين ردك')}>{pending.length ? <ul>{pending.map((r) => <RequestCard key={r.id} r={r} compact />)}</ul> : <p className="muted py-2">{T('Nobody is waiting for you.', 'مفيش حد مستني ردك.')}</p>}</Card>
          <BookingRequests />
        </div>
        <div className="xl:col-start-1 xl:row-start-2 order-last xl:order-none min-w-0"><Team day={day} /></div>
        <Card className="xl:col-start-2 xl:row-start-1 xl:row-span-2" title={T('Not going well', 'مش ماشي صح')}>{odd.rows.length || odd.money.shortages.length ? <ul><Shortages list={odd.money.shortages} cur={cur} staffById={staffById} />{odd.rows}</ul> : <p className="muted py-2">{T('Everything is in order.', 'كله ماشي تمام.')}</p>}</Card>
      </div>
      {odd.dialog}
    </div>
  );
}

const Num = ({ n, label, to }) => <Link to={to} className="flex-1 text-center py-1 border-s line first:border-s-0"><b className="block text-title-1 title tabular leading-tight">{n}</b><span className="text-body-s muted">{label}</span></Link>;

export function Owner() {
  const { clinic, me } = useApp(); const { staffById, patientById } = useLookups(); const day = useToday(); const odd = useOdd(day); const { pending } = useRequests(); const invoices = useTable('invoices'); const cur = clinic?.currency; const m = odd.money; const month = useMonthMoney(monthStart());
  const gone = useMemo(() => invoices.filter((i) => i.status === 'void' && i.voided_at && localDateOf(i.voided_at) >= addDays(today(), -2) && i.voided_by && i.voided_by !== me?.id), [invoices, me]);
  const owe = day.owing.reduce((s, x) => s + x.due, 0); const names = day.owing.slice(0, 3).map((x) => patientName(patientById[x.a.patient_id])).join('، '); const eyes = pending.length + m.shortages.length + gone.length + odd.rows.length;
  return (
    <div className="max-w-xl mx-auto lg:mx-0 lg:max-w-6xl">
      <HomeHead title={T('My centre today', 'مركزي النهارده')} subtitle={<>{dayTitle(today())}، <span className="time">{fmtTime(new Date())}</span></>} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:grid-rows-[auto_1fr] gap-5 items-start">
        <div className="space-y-5">
          <Card><p className="muted">{T('Collected today', 'دخل النهارده')}</p><p className="text-[40px] font-bold title tabular leading-tight">{money(m.income, cur)}</p>
            <p className="text-body-s muted mt-1">{T('Same day last week, by this hour:', `${new Date().toLocaleDateString('ar-EG', { weekday: 'long' })} اللي فات، نفس الساعة:`)} <span className="tabular">{money(m.lastWeek, cur)}</span></p>
            {owe > 0 && <p className="rounded-field bg-warn-50 text-warn-700 dark:bg-[#3a2e12] dark:text-warn-400 px-3.5 py-2.5 mt-3 text-body-s">{T(`Not collected yet: ${money(owe, cur)}`, `لسه ما اتحصّلش ${money(owe, cur)}`)}: {names}{day.owing.length > 3 && T(` and ${day.owing.length - 3} more`, ` و${day.owing.length - 3} كمان`)}</p>}</Card>
          <div className="flex py-1"><Num to="/schedule" n={day.done.length} label={T('done', 'خلص')} /><Num to="/schedule" n={day.inside.length} label={T('inside', 'جوه')} /><Num to="/schedule" n={day.waiting.length} label={T('waiting', 'مستني')} /><Num to="/schedule" n={day.coming.length} label={T('to come', 'جاي')} /></div>
        </div>
          <Card className="order-last lg:order-none lg:col-start-1 lg:row-start-2" title={T(`${monthName(Number(monthStart().slice(5, 7)) - 1)} so far`, `${monthName(Number(monthStart().slice(5, 7)) - 1)} لحد دلوقتي`)} action={<Link className="btn-ghost btn-sm" to="/money">{T('Details', 'التفاصيل')}</Link>}><MonthLines m={month} cur={cur} /></Card>
        <Card className="lg:col-start-2 lg:row-start-1 lg:row-span-2" title={T('Needs your eye', 'محتاج عينك')}>
          {eyes ? <ul>{pending.map((r) => <RequestCard key={r.id} r={r} compact />)}<Shortages list={m.shortages} cur={cur} staffById={staffById} />
            {gone.map((i) => <Task key={i.id} title={T(`${personName(staffById[i.voided_by])} cancelled an invoice of ${money(i.total, cur)}`, `${personName(staffById[i.voided_by])} لغى فاتورة ${money(i.total, cur)}`)} detail={`${patientName(patientById[i.patient_id])}: ${i.void_reason || T('no reason written', 'من غير سبب')}`} button={t('open')} to={`/invoices/${i.id}`} />)}
            {odd.rows}</ul> : <p className="muted py-2">{T('Nothing needs you.', 'مفيش حاجة محتاجاك.')}</p>}
        </Card>
      </div>
      {odd.dialog}
    </div>
  );
}

export function MonthLines({ m, cur }) {
  return (
    <dl className="text-body">{[[T('Money in', 'داخل'), m.income], m.out !== null && [T('Expenses', 'مصروفات'), m.out], m.rest !== null && [T('Left before salaries', 'الباقي قبل المرتبات'), m.rest, true]].filter(Boolean).map(([k, v, b]) => <div key={k} className={`flex justify-between gap-3 py-2 border-t line first:border-t-0 ${b ? 'title font-semibold' : ''}`}><dt className={b ? '' : 'muted'}>{k}</dt><dd className="tabular">{money(v, cur)}</dd></div>)}</dl>
  );
}
