// شاشة الريسبشن: اليوم كله قدامه، وكل زيارة عليها الزرار الجاي بس.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { L, t } from '../../lib/i18n.js';
import { addDays, arCount, fmtTime, hhmmOf, localDateOf, money, patientName, personName, today } from '../../lib/format.js';
import { CloseForm } from '../../components/Closing.jsx';
import { useFastSync, useRequests } from '../../components/Approvals.jsx';
import { useFlowSteps, useNow } from '../../components/VisitFlow.jsx';
import { Avatar, BackIcon, DateField, ForwardIcon, Modal, StatusChip } from '../../components/ui.jsx';
import { ApptActions, RemindersModal } from '../../pages/Schedule.jsx';
import { BookingRequests } from '../frontdesk.jsx';
import { useUnbilled, useUnderbooked } from '../under.js';
import { T } from '../catalog.js';
import { Collect, NextDialog } from './Collect.jsx';
import WalkIn from './WalkIn.jsx';
import { UnbilledDialog, unbilledText } from './Unbilled.jsx';
import { Card, Clock, HomeHead, QuickSearch } from './parts.jsx';
import { dayTitle, useSlots, useVisits } from './day.jsx';

function VisitCard({ st, who, onOpen, onCollect, onNext }) {
  const { can, clinic } = useApp(); const { patientById, serviceById } = useLookups(); const { a } = st; const step = useFlowSteps(a); const p = patientById[a.patient_id]; const cur = clinic?.currency; const live = localDateOf(a.starts_at) === today();
  const hot = ['bill', 'due'].includes(st.key) && can('billing.edit'); const quiet = ['paid', 'package', 'done'].includes(st.key) && st.next;
  return (
    <article data-visit={a.id} className={`panel p-3.5 ${hot ? 'ring-2 ring-brand-600' : ''} ${quiet ? '!shadow-none border line opacity-90' : ''}`}>
      <div className="flex items-start gap-2">
        <span className="text-body-s muted tabular time pt-0.5">{fmtTime(a.starts_at)}</span>
        <button type="button" className="flex-1 min-w-0 text-start text-label title hover:underline break-words" onClick={() => onOpen(a)}>{patientName(p)}</button>
        <button type="button" className="btn-ghost btn-icon !h-7 !w-7 -mt-0.5" aria-label={T(`More for ${patientName(p)}`, `باقي الاختيارات لـ ${patientName(p)}`)} onClick={() => onOpen(a)}><MoreHorizontal size={16} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5"><StatusChip tone={st.tone}>{st.text}</StatusChip><span className="text-caption muted truncate">{L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}{who && ` · ${who}`}</span></div>
      {p?.status === 'on_hold' && <p className="chip chip-bad mt-2 whitespace-normal">{t('clinical_hold_note')}</p>}
      {st.act === 'arrive' && live && can('schedule.edit') && <button type="button" className="btn-secondary btn-md w-full mt-3" onClick={step.arrive}>{T('Arrived', 'حضر')}</button>}
      {st.act === 'collect' && can('billing.edit') && <button type="button" className="btn-primary btn-md w-full mt-3" onClick={() => onCollect(a)}>{T(`Collect ${money(st.due, cur)}`, st.key === 'due' ? `حصّل ${money(st.due, cur)}` : `حاسب ${money(st.due, cur)}`)}</button>}
      {st.act === 'next' && can('schedule.edit') && (st.next ? <p className="text-body-s muted mt-2">{T('Next', 'الجاية')}: {dayTitle(localDateOf(st.next.starts_at))} <span className="time">{fmtTime(st.next.starts_at)}</span></p>
        : p?.status !== 'discharged' && st.left !== 0 && <button type="button" className="btn-secondary btn-md w-full mt-3" onClick={() => onNext(a)}>{T('Book the next one', 'احجز الجاية')}</button>)}
    </article>
  );
}

export default function Reception() {
  const { can, clinic, me } = useApp(); const { therapists, staffById, patientById } = useLookups(); const nav = useNavigate(); const visits = useVisits(); const slots = useSlots(); useNow();
  const closings = useTable('cash_closings'); const under = useUnderbooked(); const { pending, done } = useRequests();
  const [day, setDay] = useState(today()); const [open, setOpen] = useState(null); const [collect, setCollect] = useState(null); const [next, setNext] = useState(null); const [walk, setWalk] = useState(false); const [remind, setRemind] = useState(false); const [drawer, setDrawer] = useState(false); const [bills, setBills] = useState(false); const [only, setOnly] = useState(''); const [focus, setFocus] = useState('');
  const isToday = day === today(); const cur = clinic?.currency; const list = useMemo(() => visits.on(day), [visits, day]); const shown = list.filter((a) => a.status !== 'cancelled'); const states = shown.map((a) => visits.stateOf(a));
  const mine = pending.filter((r) => r.requested_by === me?.id); useFastSync(mine.length > 0);
  const groups = { bill: states.filter((s) => ['bill', 'due'].includes(s.key)), waiting: states.filter((s) => s.key === 'waiting'), late: states.filter((s) => s.late) };
  useEffect(() => { if (focus && !groups[focus]?.length) setFocus(''); }, [focus, groups[focus]?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => { const ids = new Set(shown.map((a) => a.therapist_id).filter(Boolean)); const base = therapists.filter((m) => ids.has(m.id) || slots.works(m.id, day)); return [...base, ...[...ids].filter((id) => !base.some((m) => m.id === id)).map((id) => staffById[id]).filter(Boolean)]; }, [shown, therapists, slots, day, staffById]);
  const loose = states.filter((s) => !s.a.therapist_id); const tomorrow = visits.on(addDays(today(), 1)).filter((a) => a.status === 'scheduled'); const silent = tomorrow.filter((a) => !a.reminder_sent_at && !a.confirm_sent_at);
  const old = useUnbilled();
  const closed = closings.find((c) => c.closed_on === today() && !c.deleted_at); const answered = done.filter((r) => r.requested_by === me?.id && r.kind === 'discount' && r.status === 'approved');
  const pass = (s) => !focus || groups[focus].includes(s);
  const card = (s, who) => <VisitCard key={s.a.id} st={s} who={who} onOpen={setOpen} onCollect={setCollect} onNext={setNext} />;
  const book = (m, from) => nav(`/schedule/new?date=${day}&time=${hhmmOf(from.toISOString())}&therapist=${m.id}`);
  const column = (m) => {
    const mineStates = states.filter((s) => s.a.therapist_id === m.id); const gaps = can('schedule.edit') && !focus ? slots.gaps(m.id, day) : [];
    return [...mineStates.filter(pass).map((s) => ({ at: new Date(s.a.starts_at), el: card(s) })), ...gaps.map((g) => ({ at: g.from, el: (
      <button key={`g${m.id}${g.from.getTime()}`} type="button" className="w-full rounded-panel border border-dashed border-ink-300 px-3 py-4 text-label text-brand-600 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => book(m, g.from)}>
        <span className="time tabular muted">{fmtTime(g.from)}</span> {g.to - g.from >= 5400000 ? <>{T('to', 'لـ')} <span className="time tabular muted">{fmtTime(g.to)}</span></> : ''} {T('free, book here', 'فاضي، احجز هنا')}</button>) }))].sort((x, y) => x.at - y.at).map((x) => x.el);
  };
  const CHIPS = [['bill', T('To collect', 'محتاجين حساب')], ['waiting', T('Waiting', 'مستنيين')], ['late', T('Late', 'متأخرين')]].filter(([k]) => groups[k].length);
  const side = (
    <aside className="space-y-4">
      <BookingRequests />
      {(mine.length > 0 || answered.length > 0) && <Card title={T('Your requests', 'طلباتك للمدير')} tight><ul>{[...answered, ...mine].slice(0, 5).map((r) => <li key={r.id} className="py-2 border-t line first:border-t-0 text-body-s"><span className="title">{r.kind === 'void' ? T('Cancel an invoice', 'إلغاء فاتورة') : `${T('Discount', 'خصم')} ${money(r.amount, cur)}`} · {patientName(patientById[r.patient_id])}</span><span className={`block ${r.status === 'approved' ? 'text-ok-700' : 'muted'}`}>{r.status === 'approved' ? T('Approved, open the bill', 'اتوافق عليه، افتح الحساب') : T('Waiting for an answer', 'مستني الرد')}</span></li>)}</ul></Card>}
      {old.length > 0 && <Card tight title={T(`${old.length} visits never billed`, unbilledText(old.length))}><button type="button" className="btn-secondary btn-md w-full" onClick={() => setBills(true)}>{T('Open them', 'شوفهم')}</button></Card>}
      {under.length > 0 && can('schedule.edit') && <Card tight title={T('Need the rest booked', 'محتاجين حجز باقي جلساتهم')}><ul className="space-y-2.5">{under.slice(0, 4).map((x) => <li key={x.patient.id} className="flex items-center gap-2"><div className="flex-1 min-w-0"><Link className="block text-label title truncate hover:underline" to={`/patients/${x.patient.id}`}>{patientName(x.patient)}</Link><span className="text-caption muted">{T(`${x.missing} of ${x.total} left`, `باقي ${x.missing} من ${x.total}`)}</span></div><Link className="btn-secondary btn-sm !h-10" to={`/schedule/new?patient=${x.patient.id}`}>{T('Book', 'احجز')}</Link></li>)}</ul>{under.length > 4 && <Link className="btn-ghost btn-sm mt-2" to="/follow-up?tab=plan">{T(`All ${under.length}`, `الكل (${under.length})`)}</Link>}</Card>}
      {tomorrow.length > 0 && <Card tight title={T('Tomorrow', 'مواعيد بكرة')}><p className="text-body-s muted mb-3">{silent.length ? T(`${silent.length} of ${tomorrow.length} have no message yet.`, `${silent.length} من ${tomorrow.length} لسه ما اتبعتلهمش تأكيد.`) : T('Everyone has a message.', 'كلهم اتبعتلهم تأكيد.')}</p><button type="button" className="btn-secondary btn-md w-full" onClick={() => setRemind(true)}>{T('Send on WhatsApp', 'ابعت تأكيد واتساب')}</button></Card>}
      {can('billing.edit') && <Card tight><div className="flex items-center gap-2"><div className="flex-1"><h2 className="text-title-3 title">{T('Cash drawer', 'درج الكاش')}</h2><p className="text-caption muted">{closed ? T(`Closed by ${personName(staffById[closed.closed_by])}`, `اتقفل، قفله ${personName(staffById[closed.closed_by])}`) : T('Open', 'مفتوح')}</p></div><button type="button" className="btn-secondary btn-md" onClick={() => setDrawer(true)}>{closed ? t('open') : T('Close it', 'اقفل الدرج')}</button></div></Card>}
    </aside>);
  return (
    <div>
      <HomeHead wide title={isToday ? T('Today', 'اليوم') : dayTitle(day).split(/[،,]/)[0]} subtitle={dayTitle(day)}
        side={<><Clock nudge />{can('patients.edit') && can('schedule.edit') && isToday && <button type="button" className="btn-secondary btn-md" onClick={() => setWalk(true)}>{T('Walk-in', 'دخل من غير ميعاد')}</button>}{can('schedule.edit') && <Link className="btn-primary btn-md" to={`/schedule/new?date=${day}`}>{T('Book a visit', 'حجز ميعاد')}</Link>}</>}>
        <QuickSearch className="order-last sm:order-none w-full sm:w-auto sm:flex-1 sm:min-w-[220px]" />
      </HomeHead>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex items-center gap-1"><button type="button" className="btn-ghost btn-icon" aria-label={T('Day before', 'اليوم اللي قبله')} onClick={() => setDay(addDays(day, -1))}><BackIcon size={18} /></button>
          <DateField required className="field w-auto min-h-9 h-9" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label={t('date')} />
          <button type="button" className="btn-ghost btn-icon" aria-label={T('Day after', 'اليوم اللي بعده')} onClick={() => setDay(addDays(day, 1))}><ForwardIcon size={18} /></button>{!isToday && <button type="button" className="btn-ghost btn-sm" onClick={() => setDay(today())}>{t('today')}</button>}</div>
        {CHIPS.map(([k, label]) => <button key={k} type="button" aria-pressed={focus === k} className={`chip !h-9 !px-3 cursor-pointer ${focus === k ? 'bg-brand-600 text-white' : k === 'bill' ? 'chip-brand' : 'chip-warn'}`} onClick={() => setFocus(focus === k ? '' : k)}>{label} <b className="tabular ms-1">{groups[k].length}</b></button>)}
        <Link className="btn-ghost btn-sm ms-auto" to={`/schedule?date=${day}`}>{T('Full schedule', 'الجدول كله')}</Link>
      </div>
      <div className="grid xl:grid-cols-[minmax(0,1fr)_270px] gap-5 items-start">
        <div className="min-w-0">
          {/* الموبايل: قايمة واحدة بالوقت، ومن فوق اختار الأخصائي */}
          <div className="md:hidden">
            {people.length > 1 && <div className="flex gap-2 overflow-x-auto pb-3 -mx-4 px-4">{[{ id: '' }, ...people].map((m) => <button key={m.id} type="button" aria-pressed={only === m.id} className={`chip !h-10 !px-4 shrink-0 cursor-pointer ${only === m.id ? 'bg-brand-600 text-white' : 'chip-grey'}`} onClick={() => setOnly(m.id)}>{m.id ? personName(m) : t('all')}</button>)}</div>}
            <div className="space-y-3">{only ? column(people.find((m) => m.id === only) || people[0]) : states.filter(pass).map((s) => card(s, personName(staffById[s.a.therapist_id])))}</div>
          </div>
          <div className="hidden md:flex gap-4 overflow-x-auto pb-4 -mx-1 px-1">
            {people.map((m) => { const mineStates = states.filter((s) => s.a.therapist_id === m.id); const over = mineStates.filter((s) => s.a.status === 'completed').length; return (
              <section key={m.id} className="flex-1 min-w-[212px] max-w-[420px]" aria-label={personName(m)}>
                <div className="flex items-center gap-2 mb-3"><Avatar name={personName(m)} size={34} /><h2 className="text-label title truncate flex-1">{personName(m)}</h2><span className="text-caption muted whitespace-nowrap">{mineStates.length ? T(`${over} of ${mineStates.length} done`, `خلص ${over} من ${mineStates.length}`) : T('No visits', 'مفيش مواعيد')}</span></div>
                <div className="space-y-3">{column(m)}</div>
              </section>); })}
            {loose.length > 0 && <section className="flex-1 min-w-[212px] max-w-[420px]"><h2 className="text-label title mb-3 h-[34px] flex items-center">{t('unassigned')}</h2><div className="space-y-3">{loose.filter(pass).map((s) => card(s))}</div></section>}
          </div>
          {!states.length && !people.length && <div className="panel panel-pad text-center muted">{T('The centre is closed on this day.', 'المركز إجازة في اليوم ده.')}</div>}
          {list.length > shown.length && <p className="text-caption muted mt-2">{T(`${list.length - shown.length} cancelled`, `${arCount(list.length - shown.length, 'ميعاد', 'ميعادين', 'مواعيد', 'ميعاد')} اتلغوا`)}</p>}
        </div>
        {side}
      </div>
      {open && <ApptActions a={open} onClose={() => setOpen(null)} />}
      {collect && <Collect a={collect} onClose={() => setCollect(null)} />}
      {next && <NextDialog a={next} onClose={() => setNext(null)} />}
      {walk && <WalkIn onClose={() => setWalk(false)} onCollect={setCollect} />}
      {remind && <RemindersModal list={tomorrow} onClose={() => setRemind(false)} />}
      {bills && <UnbilledDialog list={old} onClose={() => setBills(false)} />}
      {drawer && <Modal title={T('Close the drawer', 'قفل درج الكاش')} onClose={() => setDrawer(false)}><div className="pb-3"><CloseForm cur={cur} day={today()} /></div></Modal>}
    </div>
  );
}
