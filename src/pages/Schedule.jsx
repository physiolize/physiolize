import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarPlus, MessageCircle, Check, LogIn, UserX, X, PenLine, ClipboardList, Send, Play, Undo2 } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L, getLang } from '../lib/i18n.js';
import { patientName, personName, fmtDate, fmtTime, today, addDays, localDateOf, toTimestamp, hhmmOf, waLink, relDay, searchKey } from '../lib/format.js';
import { APPT_STATUS, VISIT_KINDS, label, tone } from '../lib/labels.js';
import { PageHead, Empty, StatusChip, Input, DateField, Select, TextArea, Modal, ConfirmButton, useToast, BackIcon, ForwardIcon, showFirstError, firstClick } from '../components/ui.jsx';
import { useSlotWarnings, SlotWarnings } from '../components/Hours.jsx';
import { isBilled } from '../lib/billing.js';
import { nextOn } from '../lib/flags.js';
import { useSheet } from '../next/visit.jsx';
import { T } from '../next/catalog.js';
import { NewPatientFields, QuickStep, addPatient, newPatient, newPatientErrors } from '../next/quick.jsx';
import { chipBtn } from '../next/parts.jsx';
import { inBranch } from '../lib/branch.js';
import { useScheduleView, ViewButton, ApptIcons } from '../next/schedule.jsx';
import { ApptExtras, BookingRequests, EndVisit, ScheduleTools, Waitlist } from '../next/frontdesk.jsx';
import { BookedDialog, BookingExtras, laterDates, startExtras } from '../next/booking.jsx';
import { clashOf, kindOf } from '../next/front.js';
import { buildFlow, stageOf } from '../lib/visitFlow.js';
import { VisitFlow, useNow, useFlowSteps, timingOf } from '../components/VisitFlow.jsx';
import { recordPackageSession, openPackage, finishVisit } from './Billing.jsx';

const NextGrid = lazy(() => import('../next/Grid.jsx'));

// The day the grid covers and its scale; with ?next=on each person sets their own.
const GRID = { from: 8, to: 22, px: 1.6 }; // a 30-minute visit is tall enough for its two lines

// Visits that overlap in one column sit side by side instead of on top of each other.
function lanes(list) {
  const sorted = [...list].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const out = {};
  let group = []; let groupEnd = '';
  const flush = () => {
    const ends = [];
    for (const a of group) {
      let i = ends.findIndex((e) => e <= a.starts_at);
      if (i < 0) { i = ends.length; ends.push(''); }
      ends[i] = a.ends_at;
      out[a.id] = { lane: i };
    }
    for (const a of group) out[a.id].of = ends.length;
    group = [];
  };
  for (const a of sorted) {
    if (group.length && a.starts_at >= groupEnd) { flush(); groupEnd = ''; }
    group.push(a);
    if (a.ends_at > groupEnd) groupEnd = a.ends_at;
  }
  if (group.length) flush();
  return out;
}

export function reminderText(a, patient, clinic) {
  return t('reminder_message', {
    name: (getLang() === 'ar' ? patient?.first_name_ar : patient?.first_name_en) || patient?.first_name_en || '',
    clinic: L(clinic), date: fmtDate(a.starts_at, 'long'), time: fmtTime(a.starts_at),
  });
}

export function ApptActions({ a, onClose, onFreed }) {
  const [end, setEnd] = useState(null);
  const { can, clinic } = useApp();
  const { patientById, staffById, serviceById } = useLookups();
  const nav = useNavigate();
  const toast = useToast();
  const p = patientById[a.patient_id];
  const invoices = useTable('invoices');
  const usages = useTable('package_usages');
  const pkgs = useTable('patient_packages');
  const setStatus = (status, keepOpen) => { sync.update('appointments', a.id, { status }); toast(label(APPT_STATUS, status)); if (!keepOpen) onClose(); };
  // «بدء العلاج» وعدّاد الانتظار ليوم النهارده بس
  const isToday = localDateOf(a.starts_at) === today();
  const stage = isToday && can('schedule.edit') ? stageOf(a) : null;
  const step = useFlowSteps(a);
  const billed = isBilled(a.id, invoices, usages);
  const sheets = useSheet();
  // الشيت الصح للزيارة: تقييم أو نوت جلسة
  const sheet = nextOn() && can('clinical.edit') && (['checked_in', 'completed'].includes(a.status) || (isToday && a.status === 'scheduled')) ? sheets(a) : null;
  const openSheet = (to) => { if (stage === 'waiting') step.start(); nav(to); };
  const activePkg = openPackage(pkgs, a.patient_id);
  const canBill = can('billing.edit') && a.status === 'completed' && !billed;
  const markDone = () => {
    const left = finishVisit(a, { pkgs, billed, canBill: can('billing.edit') });
    if (left != null) {
      toast(t('done_package_used', { n: left }));
      return onClose();
    }
    toast(label(APPT_STATUS, 'completed'));
    if (!can('billing.edit')) onClose();
  };
  if (end) return <EndVisit a={a} kind={end} onClose={() => setEnd(null)} onDone={(x, kind) => { onClose(); if (kind === 'cancelled') onFreed?.(x); }} />;
  return (
    <Modal title={patientName(p)} onClose={onClose}>
      <div className="text-body-s muted mb-3">
        {relDay(localDateOf(a.starts_at))} · <span className="time">{fmtTime(a.starts_at)}–{fmtTime(a.ends_at)}</span><br />
        {L(serviceById[a.service_id]) || t(`kind_${a.kind}`)} · {personName(staffById[a.therapist_id])}
      </div>
      <StatusChip tone={tone(APPT_STATUS, a.status)}>{label(APPT_STATUS, a.status)}</StatusChip>
      {p?.status === 'on_hold' && <p role="note" className="chip chip-bad mt-3 whitespace-normal">{t('clinical_hold_note')}</p>}
      {a.notes && <p className="text-body-s mt-3 whitespace-pre-line">{a.notes}</p>}
      {sheet && a.status !== 'scheduled' && (
        <div className="mt-4">
          <button type="button" className="btn-primary btn-lg w-full justify-center" onClick={() => openSheet(sheet.main.to)}><ClipboardList size={18} />{sheet.main.label}</button>
          <button type="button" className="btn-ghost btn-sm w-full justify-center mt-1" onClick={() => openSheet(sheet.other.to)}>{T('or: ', 'أو: ')}{sheet.other.label}</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 mt-4">
        {can('schedule.edit') && a.status === 'requested' && <button type="button" className="btn-primary btn-md col-span-2" onClick={() => setStatus('scheduled')}><Check size={16} />{t('confirm_request')}</button>}
        {can('schedule.edit') && a.status === 'scheduled' && <button type="button" className="btn-primary btn-md" onClick={() => { if (!isToday) return setStatus('checked_in'); step.arrive(); if (!sheet) onClose(); }}><LogIn size={16} />{t('check_in')}</button>}
        {stage === 'waiting' && !sheet && <button type="button" className="btn-primary btn-md" onClick={() => { step.start(); onClose(); }}><Play size={16} />{t('flow_start')}</button>}
        {can('schedule.edit') && ['scheduled', 'checked_in'].includes(a.status) && <button type="button" className="btn-secondary btn-md" onClick={markDone}><Check size={16} />{t('mark_done')}</button>}
        {!nextOn() && can('schedule.edit') && a.status === 'scheduled' && <button type="button" className="btn-secondary btn-md" onClick={() => setStatus('no_show')}><UserX size={16} />{t('mark_no_show')}</button>}
        {!sheet && can('clinical.edit') && ['checked_in', 'completed'].includes(a.status) && <button type="button" className="btn-primary btn-md" onClick={() => nav(`/patients/${a.patient_id}/session/new?appt=${a.id}`)}><PenLine size={16} />{t('write_note')}</button>}
        {p?.phone && ['scheduled', 'requested'].includes(a.status) && (
          <a className="btn-secondary btn-md" href={waLink(p.phone, reminderText(a, p, clinic))} target="_blank" rel="noopener noreferrer"
            onClick={() => can('schedule.edit') && sync.update('appointments', a.id, { reminder_sent_at: new Date().toISOString() })}>
            <MessageCircle size={16} />{a.reminder_sent_at ? t('reminder_sent') : t('send_reminder')}
          </a>
        )}
        {(stage === 'waiting' || stage === 'treating') && <button type="button" className="btn-ghost btn-md" onClick={stage === 'waiting' ? step.undoArrive : step.undoStart}><Undo2 size={16} />{t(stage === 'waiting' ? 'flow_undo_arrive' : 'flow_undo_start')}</button>}
        {can('schedule.edit') && <Link className="btn-ghost btn-md" to={`/schedule/${a.id}`}>{t('edit')}</Link>}
        {!nextOn() && can('schedule.edit') && ['scheduled', 'requested'].includes(a.status) && <ConfirmButton className="btn-danger btn-md" message={t('cancel_visit_confirm')} onConfirm={() => setStatus('cancelled')}><X size={16} />{t('cancel_visit')}</ConfirmButton>}
      </div>
      {nextOn() && <ApptExtras a={a} onClose={onClose} onEnd={setEnd} />}
      {a.status === 'completed' && can('billing.view') && (
        <div className="mt-4 pt-4 border-t line">
          <div className="text-label title mb-2">{t('checkout')}</div>
          {billed ? <span className="chip chip-ok">{t('visit_billed')}</span> : canBill ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activePkg && <button type="button" className="btn-primary btn-md" onClick={() => { recordPackageSession(activePkg, a.id); toast(t('sessions_left', { n: activePkg.sessions_total - activePkg.sessions_used - 1 })); onClose(); }}>
                {t('use_package_session', { n: activePkg.sessions_total - activePkg.sessions_used })}</button>}
              <button type="button" className={activePkg ? 'btn-secondary btn-md' : 'btn-primary btn-md'} onClick={() => nav(`/billing/invoice/new?patient=${a.patient_id}&appointment=${a.id}${a.service_id ? `&service=${a.service_id}` : ''}`)}>{t('new_invoice')}</button>
            </div>
          ) : <span className="chip chip-warn">{t('visit_not_billed')}</span>}
        </div>
      )}
    </Modal>
  );
}

export function RemindersModal({ list, onClose }) {
  const { clinic, can } = useApp();
  const { patientById } = useLookups();
  return (
    <Modal title={t('reminders_tomorrow')} onClose={onClose} wide>
      {list.length ? (
        <ul className="divide-y line">
          {list.map((a) => {
            const p = patientById[a.patient_id];
            return (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0"><span className="block text-label title truncate">{patientName(p)}</span>
                  <span className="text-caption muted time">{fmtTime(a.starts_at)} · {p?.phone}</span></span>
                {p?.phone ? (
                  <a className={a.reminder_sent_at ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'} href={waLink(p.phone, reminderText(a, p, clinic))} target="_blank" rel="noopener noreferrer"
                    onClick={() => can('schedule.edit') && sync.update('appointments', a.id, { reminder_sent_at: new Date().toISOString() })}>
                    <MessageCircle size={16} />{a.reminder_sent_at ? t('reminder_sent') : t('whatsapp')}
                  </a>
                ) : <span className="text-caption muted">—</span>}
              </li>
            );
          })}
        </ul>
      ) : <Empty art="schedule" />}
    </Modal>
  );
}

export function Schedule() {
  const { can, prefs, me } = useApp();
  const everyAppt = useTable('appointments');
  const branch = prefs.branch; // تغيير الفرع بيعيد الحساب
  const appts = useMemo(() => (nextOn() ? everyAppt.filter(inBranch) : everyAppt), [everyAppt, branch]); // eslint-disable-line react-hooks/exhaustive-deps
  const { staffById, therapists, patientById, serviceById } = useLookups();
  const [params, setParams] = useSearchParams();
  const [freed, setFreed] = useState(null);
  const mode = nextOn() ? params.get('view') || '' : ''; const by = nextOn() ? params.get('by') || '' : '';
  const day = params.get('date') || today();
  // اللي بيعالج ومش مسموحله يشوف كل المرضى: مواعيده هو بس، من غير أعمدة زمايله الفاضية (السيرفر مش بيبعتله غيرها أصلًا)
  const onlyMine = !can('schedule.edit') && !can('patients.view_all') && !!me;
  const therapistFilter = onlyMine ? me.id : params.get('therapist') || '';
  const [open, setOpen] = useState(null);
  const [reminders, setReminders] = useState(false);
  const view = useScheduleView();
  const { from: DAY_START, to: DAY_END, px: PX_PER_MIN } = nextOn() ? view.grid(appts, day) : GRID;
  const setParam = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };

  // الدكاترة الزيادة في كل معاد: المعاد بيظهر في عمود كل واحد فيهم كمان.
  const staffRows = useTable('appointment_staff');
  const coBy = useMemo(() => {
    const m = {};
    for (const r of staffRows) if (!r.deleted_at) (m[r.appointment_id] ||= []).push(r.membership_id);
    return m;
  }, [staffRows]);
  const hasStaff = (a, id) => a.therapist_id === id || (coBy[a.id] || []).includes(id);
  const dayAppts = useMemo(() => appts.filter((a) => localDateOf(a.starts_at) === day && (!therapistFilter || hasStaff(a, therapistFilter)) && (!view.hideCancelled || a.status !== 'cancelled'))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at)), [appts, day, therapistFilter, coBy, view.hideCancelled]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useNow();
  const flow = useMemo(() => (day === today() ? buildFlow(dayAppts, now) : null), [day, dayAppts, now]);
  const columns = useMemo(() => {
    const ids = new Set(dayAppts.map((a) => a.therapist_id || 'none'));
    const list = onlyMine ? [therapistFilter] : (therapistFilter ? therapists.filter((s) => s.id === therapistFilter) : therapists.filter((s) => s.active)).map((s) => s.id);
    if (onlyMine) return list;
    for (const id of ids) if (!list.includes(id)) list.push(id);
    return view.onlyBusy && !therapistFilter ? list.filter((id) => dayAppts.some((a) => (a.therapist_id || 'none') === id || (coBy[a.id] || []).includes(id))) : list;
  }, [dayAppts, therapists, therapistFilter, coBy, view.onlyBusy, onlyMine]);
  const week = useMemo(() => {
    const d0 = new Date(`${day}T12:00:00`);
    const start = addDays(day, -((d0.getDay() + 1) % 7)); // weeks start on Saturday
    return Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d === day || !view.hiddenDays.includes(new Date(`${d}T12:00:00`).getDay()));
  }, [day, view.hiddenDays]);
  const weekAppts = useMemo(() => (mode === 'week' ? appts.filter((a) => week.includes(localDateOf(a.starts_at)) && (!therapistFilter || hasStaff(a, therapistFilter)) && (!view.hideCancelled || a.status !== 'cancelled')) : []), [mode, appts, week, therapistFilter, coBy, view.hideCancelled]); // eslint-disable-line react-hooks/exhaustive-deps
  const weekGrid = useMemo(() => { const g = week.map((d) => view.grid(weekAppts, d)); return { from: Math.min(...g.map((x) => x.from)), to: Math.max(...g.map((x) => x.to)), px: g[0]?.px || 1.6 }; }, [week, weekAppts, view]);
  const counts = useMemo(() => {
    const c = {};
    for (const a of appts) if (a.status !== 'cancelled') { const d = localDateOf(a.starts_at); c[d] = (c[d] || 0) + 1; }
    return c;
  }, [appts]);
  const requests = useMemo(() => appts.filter((a) => a.status === 'requested'), [appts]);
  const tomorrowList = useMemo(() => appts.filter((a) => localDateOf(a.starts_at) === addDays(today(), 1) && a.status === 'scheduled')
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at)), [appts]);

  const height = (DAY_END - DAY_START) * 60 * PX_PER_MIN;
  const top = (ts) => {
    const d = new Date(ts);
    return Math.max(0, ((d.getHours() - DAY_START) * 60 + d.getMinutes()) * PX_PER_MIN);
  };

  return (
    <div className="rise">
      <PageHead title={t('schedule')} subtitle={relDay(day)}
        actions={<>
          <button type="button" className="btn-secondary btn-md" onClick={() => setReminders(true)}><Send size={16} />{t('reminders_tomorrow')} <span className="tabular">({tomorrowList.length})</span></button>
          {can('schedule.edit') && <Link to={`/schedule/new?date=${day}`} className="btn-primary btn-md"><CalendarPlus size={18} />{t('book_visit')}</Link>}
        </>} />

      <div className="panel p-3 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <button type="button" className="btn-ghost btn-icon" onClick={() => setParam('date', addDays(day, -7))} aria-label={t('previous')}><BackIcon size={18} /></button>
          <div className="grid gap-1 flex-1" style={{ gridTemplateColumns: `repeat(${week.length}, minmax(0, 1fr))` }}>
            {week.map((d) => (
              <button key={d} type="button" onClick={() => setParam('date', d)}
                className={`rounded-field py-2 text-center ${d === day ? 'bg-brand-600 text-white' : d === today() ? 'bg-brand-100 dark:bg-night-elevated' : 'hover:bg-ink-100 dark:hover:bg-night-elevated'}`}>
                <div className="text-caption hidden sm:block">{new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'short' }).format(new Date(`${d}T12:00:00`))}</div>
                <div className="text-caption sm:hidden" aria-hidden="true">{new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'narrow' }).format(new Date(`${d}T12:00:00`))}</div>
                <div className="text-label tabular">{Number(d.slice(8))}</div>
                <div className={`text-caption ${d === day ? 'text-white' : 'muted'}`}>{counts[d] || ''}</div>
              </button>
            ))}
          </div>
          <button type="button" className="btn-ghost btn-icon" onClick={() => setParam('date', addDays(day, 7))} aria-label={t('next')}><ForwardIcon size={18} /></button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setParam('date', today())}>{t('today')}</button>
          <DateField required className="field w-auto min-h-9 h-9" value={day} onChange={(e) => setParam('date', e.target.value)} aria-label={t('date')} />
          {!onlyMine && <select className="field w-auto min-h-9 h-9" value={therapistFilter} onChange={(e) => setParam('therapist', e.target.value)} aria-label={t('therapist')}>
            <option value="">{t('every_therapist')}</option>
            {therapists.map((s) => <option key={s.id} value={s.id}>{personName(s)}</option>)}
          </select>}
          {nextOn() && <><ViewButton /><ScheduleTools day={day} mode={mode} by={by} set={setParam} /></>}
        </div>
      </div>

      {nextOn() && <BookingRequests />}
      {requests.length > 0 && can('schedule.edit') && (
        <div className="panel panel-pad mb-4 border-accent-200">
          <h2 className="text-label title mb-2">{t('visit_requests')} ({requests.length})</h2>
          <div className="flex flex-wrap gap-2">
            {requests.map((a) => <button key={a.id} type="button" className="chip chip-accent h-8" onClick={() => setOpen(a)}>{patientName(patientById[a.patient_id])} · {fmtDate(a.starts_at, 'short')}</button>)}
          </div>
        </div>
      )}

      {flow && dayAppts.length > 0 && <VisitFlow flow={flow} onOpen={setOpen} />}

      {nextOn() && <Suspense fallback={null}><NextGrid day={day} week={week} mode={mode} by={by} staffIds={columns} coBy={coBy} lanes={lanes} flow={flow} therapistFilter={therapistFilter} onOpen={setOpen}
        grid={mode === 'week' ? weekGrid : { from: DAY_START, to: DAY_END, px: PX_PER_MIN }}
        appts={mode === 'week' ? weekAppts : dayAppts} /></Suspense>}
      {/* Desktop: therapists side by side */}
      {!nextOn() && <div className="panel overflow-x-auto hidden md:block">
        {dayAppts.length === 0 && <Empty title={t('day_off')} />}
        <div className="flex min-w-full" style={{ minWidth: 80 + columns.length * 200 }}>
          <div className="w-16 flex-shrink-0 border-e line">
            <div className="h-12 border-b line" />
            <div className="relative" style={{ height }}>
              {Array.from({ length: DAY_END - DAY_START }, (_, i) => (
                <div key={i} className="absolute inset-x-0 text-caption muted text-center ltr" style={{ top: i * 60 * PX_PER_MIN - 7 }}>{String(DAY_START + i).padStart(2, '0')}:00</div>
              ))}
            </div>
          </div>
          {columns.map((cid) => {
            const list = dayAppts.filter((a) => (a.therapist_id || 'none') === cid || (coBy[a.id] || []).includes(cid));
            const lane = lanes(list.filter((a) => a.status !== 'cancelled'));
            return (
              <div key={cid} className="flex-1 min-w-[180px] border-e line last:border-e-0">
                <div className="h-12 border-b line px-3 flex items-center text-label title truncate">{cid === 'none' ? t('unassigned') : personName(staffById[cid])}<span className="ms-2 chip chip-grey">{list.length}</span></div>
                <div className="relative" style={{ height }}>
                  {Array.from({ length: DAY_END - DAY_START }, (_, i) => <div key={i} className="absolute inset-x-0 border-t line opacity-60" style={{ top: i * 60 * PX_PER_MIN }} />)}
                  {list.map((a) => {
                    const h = Math.max(30, ((new Date(a.ends_at) - new Date(a.starts_at)) / 60000) * PX_PER_MIN - 2);
                    const ln = lane[a.id] || { lane: 0, of: 1 };
                    const st = a.status;
                    const row = flow?.byId[a.id];
                    const timing = timingOf(row);
                    const cls = st === 'completed' ? 'bg-ok-50 border-ok-600 dark:bg-[#10392d]' : st === 'checked_in' ? 'bg-warn-50 border-warn-600 dark:bg-[#3a2e12]'
                      : st === 'no_show' ? 'bg-bad-50 border-bad-600 dark:bg-[#3d1a1c]' : st === 'cancelled' ? 'bg-ink-100 border-ink-300 opacity-60 line-through dark:bg-night-elevated'
                      : st === 'requested' ? 'bg-accent-50 border-accent-500 dark:bg-[#3b0112]' : 'bg-brand-50 border-brand-600 dark:bg-night-elevated';
                    return (
                      <button key={a.id} type="button" onClick={() => setOpen(a)}
                        className={`absolute rounded-lg border-s-4 px-2 py-1 text-start overflow-hidden hover:shadow-card hover:z-10 ${cls}`}
                        style={{ top: top(a.starts_at) + 1, height: h, insetInlineStart: `calc(${(ln.lane * 100) / ln.of}% + 4px)`, width: `calc(${100 / ln.of}% - 8px)` }}>
                        <div className="text-label-s title truncate">{a.group_session_id && <span className="chip chip-brand me-1 !py-0">{t('group_badge')}</span>}{nextOn() && <ApptIcons a={a} />}{patientName(patientById[a.patient_id])}</div>
                        {h >= 44 && <div className="text-caption muted truncate"><span className="time">{fmtTime(a.starts_at)}</span> · {timing ? <span className={row.tone === 'bad' ? 'text-bad-600' : 'title'}>{timing}</span> : L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}</div>}
                        {h >= 60 && (coBy[a.id] || []).length > 0 && (
                          <div className="text-caption muted truncate">+ {[a.therapist_id, ...coBy[a.id]].filter((x) => x && x !== cid).map((x) => personName(staffById[x])).join('، ')}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>}

      {/* Mobile: one list */}
      <div className="md:hidden panel">
        {dayAppts.length ? (
          <ul>
            {dayAppts.map((a) => (
              <li key={a.id} className="border-t line first:border-t-0">
                <button type="button" className="w-full text-start flex items-center gap-3 px-4 py-3" onClick={() => setOpen(a)}>
                  <span className="min-w-16 shrink-0 whitespace-nowrap text-label tabular time text-start">{fmtTime(a.starts_at)}</span>
                  <span className="flex-1 min-w-0"><span className="block text-label title truncate">{patientName(patientById[a.patient_id])}</span>
                    <span className="block text-caption muted truncate">{[a.therapist_id, ...(coBy[a.id] || [])].filter(Boolean).map((x) => personName(staffById[x])).join(' + ')}{a.group_session_id ? ` · ${t('group_badge')}` : ''}</span></span>
                  {nextOn() && <ApptIcons a={a} />}
                  {timingOf(flow?.byId[a.id]) ? <StatusChip tone={flow.byId[a.id].tone}>{timingOf(flow.byId[a.id])}</StatusChip>
                    : <StatusChip tone={tone(APPT_STATUS, a.status)}>{label(APPT_STATUS, a.status)}</StatusChip>}
                </button>
                {nextOn() && <QuickStep a={a} onOpen={setOpen} wrap="px-4 pb-3 -mt-1" className="!h-10 w-full justify-center" />}
              </li>
            ))}
          </ul>
        ) : <Empty title={t('day_off')} />}
      </div>

      {open && <ApptActions a={appts.find((x) => x.id === open.id) || open} onClose={() => setOpen(null)} onFreed={setFreed} />}
      {nextOn() && freed && new Date(freed.starts_at) > new Date() && <Waitlist slot={freed} onClose={() => setFreed(null)} />}
      {nextOn() && params.get('booked') && <BookedDialog id={params.get('booked')} onClose={() => setParam('booked', '')} />}
      {reminders && <RemindersModal list={tomorrowList} onClose={() => setReminders(false)} />}
    </div>
  );
}

export function BookVisit() {
  const { apptId } = useParams();
  const existing = useRow('appointments', apptId);
  const [params] = useSearchParams();
  // نسخة من ميعاد قديم: نفس المريض والأخصائي والساعة، بعدها بأسبوع
  const copy = useRow('appointments', nextOn() ? params.get('copy') : null);
  const { clinic, me, clinicId, can } = useApp();
  const appts = useTable('appointments');
  const { patients, therapists, services, staffById } = useLookups();
  const nav = useNavigate();
  const toast = useToast();
  const initialPatient = existing?.patient_id || copy?.patient_id || params.get('patient') || '';
  const patientRow = patients.find((p) => p.id === initialPatient);
  const [f, setF] = useState(() => existing ? {
    patient_id: existing.patient_id, therapist_id: existing.therapist_id || '', service_id: existing.service_id || '', kind: existing.kind,
    date: localDateOf(existing.starts_at), time: hhmmOf(existing.starts_at),
    minutes: Math.round((new Date(existing.ends_at) - new Date(existing.starts_at)) / 60000), notes: existing.notes || '', status: existing.status,
  } : copy ? {
    patient_id: copy.patient_id, therapist_id: copy.therapist_id || '', service_id: copy.service_id || '', kind: copy.kind, date: [7, 14, 21, 28].map((n) => addDays(localDateOf(copy.starts_at), n)).find((d) => d > today()) || addDays(today(), 7), time: hhmmOf(copy.starts_at),
    minutes: Math.round((new Date(copy.ends_at) - new Date(copy.starts_at)) / 60000), notes: '', status: 'scheduled',
  } : {
    patient_id: initialPatient, therapist_id: (nextOn() && params.get('therapist')) || patientRow?.primary_therapist_id || (me && therapists.some((s) => s.id === me.id) ? me.id : ''),
    service_id: '', kind: 'treatment', date: params.get('date') || today(), time: (nextOn() && params.get('time')) || '10:00', minutes: clinic?.default_session_minutes || 45, notes: '', status: 'scheduled',
  });
  const [x, setX] = useState(() => startExtras(existing || copy, params.get('room')));
  const holidays = useTable('clinic_holidays');
  const [q, setQ] = useState('');
  const [errors, setErrors] = useState({});
  // دكاترة زيادة في نفس الجلسة (co-treatment)، ومرضى زيادة في نفس المعاد (جلسة جماعية).
  const staffRows = useTable('appointment_staff');
  const savedExtra = useMemo(() => staffRows.filter((r) => r.appointment_id === apptId && !r.deleted_at), [staffRows, apptId]);
  const [extra, setExtra] = useState(null); // null = لسه ما اتلمسش، فبنعرض المتسجّل
  const extraIds = (extra ?? savedExtra.map((r) => r.membership_id)).filter((id) => id !== f.therapist_id);
  const toggleExtra = (id) => setExtra(extraIds.includes(id) ? extraIds.filter((x) => x !== id) : [...extraIds, id]);
  const [groupOthers, setGroupOthers] = useState([]); // مرضى زيادة، للحجز الجديد بس
  const [gq, setGq] = useState('');
  const groupMatches = useMemo(() => {
    const s = searchKey(gq).trim();
    if (!s) return [];
    return patients.filter((p) => p.id !== f.patient_id && !groupOthers.includes(p.id) && p.status !== 'discharged'
      && [p.first_name_en, p.last_name_en, p.first_name_ar, p.last_name_ar, p.file_number, p.phone].some((v) => v && searchKey(v).includes(s))).slice(0, 6);
  }, [gq, patients, f.patient_id, groupOthers]);

  const matches = useMemo(() => {
    const s = searchKey(q).trim();
    if (!s) return [];
    return patients.filter((p) => [p.first_name_en, p.last_name_en, p.first_name_ar, p.last_name_ar, `${p.first_name_en || ''} ${p.last_name_en || ''}`, `${p.first_name_ar || ''} ${p.last_name_ar || ''}`, p.file_number, p.phone]
      .some((v) => v && searchKey(v).includes(s))).slice(0, 8);
  }, [q, patients]);

  const overlap = useMemo(() => {
    if (!f.therapist_id || !f.date || !f.time) return null;
    const s = new Date(toTimestamp(f.date, f.time)); const e = new Date(s.getTime() + f.minutes * 60000);
    return appts.find((a) => a.id !== apptId && a.therapist_id === f.therapist_id && !['cancelled', 'no_show'].includes(a.status)
      && new Date(a.starts_at) < e && new Date(a.ends_at) > s);
  }, [f, appts, apptId]);

  // The same two moments the overlap check uses, as the database wants them.
  const slot = useMemo(() => {
    if (!f.date || !f.time) return { s: null, e: null };
    const start = new Date(toTimestamp(f.date, f.time));
    return { s: start.toISOString(), e: new Date(start.getTime() + f.minutes * 60000).toISOString() };
  }, [f.date, f.time, f.minutes]);
  const slotWarnings = useSlotWarnings(clinicId, slot.s, slot.e, f.therapist_id);
  // الدكاترة الزيادة: نحذّر لو حد منهم مشغول في نفس الوقت (تحذير بس، زي الأساسي).
  const extraBusy = useMemo(() => {
    if (!slot.s || !extraIds.length) return [];
    const s = new Date(slot.s); const e = new Date(slot.e);
    const mine = new Set(staffRows.filter((r) => !r.deleted_at).map((r) => `${r.appointment_id}|${r.membership_id}`));
    return extraIds.filter((id) => appts.some((a) => a.id !== apptId && !a.deleted_at && !['cancelled', 'no_show', 'completed'].includes(a.status)
      && (a.therapist_id === id || mine.has(`${a.id}|${id}`))
      && new Date(a.starts_at) < e && new Date(a.ends_at) > s));
  }, [slot, extraIds, appts, staffRows, apptId]);

  const serviceFields = (id) => { const sv = services.find((s) => s.id === id); return { service_id: id, minutes: sv?.default_minutes || f.minutes, ...(nextOn() && sv ? { kind: kindOf(sv) } : {}) }; };
  const pickService = (id) => setF({ ...f, ...serviceFields(id) });

  // مريض جديد من نفس الشاشة: الملف بيتفتح مع حفظ الحجز
  const canAdd = nextOn() && !existing && can('patients.edit');
  const [np, setNp] = useState(null);
  const [before, setBefore] = useState(null); // الخدمة قبل ما نختار التقييم لوحدنا
  const [more, setMore] = useState(() => !nextOn() || !!params.get('room') || !!(existing || copy)?.resource_ids?.length || !!existing?.case_id);
  const asNew = () => {
    const sv = !f.service_id && services.find((s) => s.active && kindOf(s) === 'assessment');
    setBefore({ auto: sv?.id || '', was: { service_id: f.service_id, kind: f.kind, minutes: f.minutes } }); setErrors({});
    setF({ ...f, patient_id: '', ...(sv ? serviceFields(sv.id) : f.service_id ? {} : { kind: 'assessment' }) }); setNp(newPatient(q)); setGroupOthers([]);
  };
  const asExisting = (p) => {
    setF({ ...f, ...(before && !before.was.service_id && f.service_id === before.auto ? before.was : {}), ...(p ? { patient_id: p.id, therapist_id: f.therapist_id || p.primary_therapist_id || '' } : {}) }); setNp(null); setErrors({}); setQ('');
  };

  const save = (e) => {
    e.preventDefault();
    const er = {};
    if (np) Object.assign(er, newPatientErrors(np)); else if (!f.patient_id) er.patient = t('required');
    if (!existing && patients.find((p) => p.id === f.patient_id)?.status === 'discharged') er.patient = t('patient_discharged_note');
    if (!f.minutes || f.minutes < 5 || f.minutes > 480) er.minutes = t('minutes_range');
    setErrors(er);
    if (Object.keys(er).length) { showFirstError(); return; }
    const starts = toTimestamp(f.date, f.time);
    const ends = new Date(new Date(starts).getTime() + Number(f.minutes) * 60000).toISOString();
    if (!firstClick('book')) return;
    // جلسة جماعية: نفس الدكتور مع كذا مريض في نفس الوقت، فالتداخل مقصود.
    const group = !existing && groupOthers.length > 0;
    const groupId = group ? crypto.randomUUID() : (existing?.group_session_id || null);
    const pid0 = np ? addPatient(np, f.therapist_id || (can('patients.view_all') ? null : me?.id)) : f.patient_id;
    const row = { patient_id: pid0, therapist_id: f.therapist_id || null, service_id: f.service_id || null, kind: f.kind,
      starts_at: starts, ends_at: ends, notes: f.notes.trim() || null, allow_overlap: !!overlap || group || !!groupId };
    if (nextOn()) { row.resource_ids = x.resource_ids; row.case_id = x.case_id || null; }
    const later = nextOn() && !existing ? laterDates(f, x, holidays).dates : [];
    if (later.length) row.series_id = crypto.randomUUID();
    let ids;
    if (existing) {
      const patch = { ...row };
      if (existing.starts_at !== starts) patch.reminder_sent_at = null;
      sync.update('appointments', existing.id, patch);
      ids = [existing.id];
    } else {
      ids = [pid0, ...groupOthers].map((pid) => sync.insert('appointments', {
        ...row, patient_id: pid, status: 'scheduled', group_session_id: groupId,
      }).id);
      for (const d of later) {
        const s = toTimestamp(d, f.time); const e = new Date(new Date(s).getTime() + Number(f.minutes) * 60000);
        const gid = group ? crypto.randomUUID() : null;
        for (const pid of [pid0, ...groupOthers]) ids.push(sync.insert('appointments', { ...row, patient_id: pid, status: 'scheduled', group_session_id: gid, starts_at: s, ends_at: e.toISOString(),
          allow_overlap: group || !!clashOf({ appts, staffRows, member: f.therapist_id, s: new Date(s), e }) }).id);
      }
      if (nextOn() && params.get('wait')) sync.update('waitlist', params.get('wait'), { status: 'booked' });
    }
    // الدكاترة الزيادة على كل معاد في الجلسة
    for (const id of ids) {
      const have = staffRows.filter((r) => r.appointment_id === id && !r.deleted_at);
      for (const r of have) if (!extraIds.includes(r.membership_id)) sync.update('appointment_staff', r.id, { deleted_at: new Date().toISOString() });
      for (const mid of extraIds) if (!have.some((r) => r.membership_id === mid)) sync.insert('appointment_staff', { appointment_id: id, membership_id: mid, role: 'co' });
    }
    toast(group ? t('group_booked', { n: ids.length }) : t('visit_booked'));
    nav(`/schedule?date=${f.date}${nextOn() && !existing && !group ? `&booked=${ids[0]}` : ''}`);
  };

  const selected = patients.find((p) => p.id === f.patient_id);
  return (
    <div className="rise max-w-2xl">
      <PageHead title={existing ? t('edit') : t('book_visit')} back="/schedule" />
      <form onSubmit={save} className="panel panel-pad space-y-4" noValidate>
        <div>
          <span className="label">{t('patient')} <span className="text-bad-600">*</span></span>
          {canAdd && !selected && (
            <div className="flex gap-1.5 mb-2" role="group" aria-label={t('patient')}>
              <button type="button" className={chipBtn(!np)} aria-pressed={!np} onClick={() => np && asExisting()}>{T('Existing patient', 'مريض موجود')}</button>
              <button type="button" className={chipBtn(!!np)} aria-pressed={!!np} onClick={() => !np && asNew()}>{T('New patient', 'مريض جديد')}</button>
            </div>
          )}
          {np && <NewPatientFields np={np} setNp={setNp} errors={errors} onExisting={asExisting} />}
          {selected ? (
            <div className="flex items-center justify-between gap-2 field min-h-11 py-2">
              <span className="truncate">{patientName(selected)} <span className="muted ltr">{selected.file_number}</span></span>
              {!existing && <button type="button" className="btn-ghost btn-sm" onClick={() => setF({ ...f, patient_id: '' })}>{t('edit')}</button>}
            </div>
          ) : null}
          {selected?.status === 'on_hold' && <p role="note" className="chip chip-bad mt-2 whitespace-normal">{t('clinical_hold_note')}</p>}
          {selected?.status === 'discharged' && !existing && <div role="alert" className="error-text mt-1">{t('patient_discharged_note')}</div>}
          {selected || np ? null : (
            <>
              <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('find_patient')} aria-invalid={errors.patient ? 'true' : undefined} />
              {matches.length > 0 && (
                <ul className="panel mt-1 divide-y line max-h-64 overflow-y-auto">
                  {matches.map((p) => (
                    <li key={p.id}><button type="button" className="w-full text-start px-3 py-2 hover:bg-brand-50 dark:hover:bg-night-elevated"
                      onClick={() => { setF({ ...f, patient_id: p.id, therapist_id: f.therapist_id || p.primary_therapist_id || '' }); setQ(''); }}>
                      {patientName(p)} <span className="muted ltr text-caption">{p.file_number} · {p.phone}</span></button></li>
                  ))}
                </ul>
              )}
              {errors.patient && <div className="error-text">{errors.patient}</div>}
              {canAdd ? q.trim() && !matches.length && <button type="button" className="btn-secondary btn-sm mt-2" onClick={asNew}>+ {T('Not on file: new patient', 'مش متسجل: مريض جديد')} «{q.trim()}»</button>
                : <Link to="/patients/new" className="text-label-s text-teal-strong hover:underline mt-1 inline-block">+ {t('new_patient')}</Link>}
            </>
          )}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label={t('therapist')} value={f.therapist_id} onChange={(e) => setF({ ...f, therapist_id: e.target.value })} placeholder={t('unassigned')}
            options={therapists.map((s) => ({ value: s.id, label: personName(s) }))} />
          <Select label={t('service')} value={f.service_id} onChange={(e) => pickService(e.target.value)} placeholder="—"
            options={services.filter((s) => s.active).map((s) => ({ value: s.id, label: L(s) }))} />
          <Input label={t('date')} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          <Input label={t('start_time')} type="time" step="300" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} required />
          <Input label={t('duration_minutes')} type="number" min="5" max="480" step="5" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} error={errors.minutes} />
          {(more || !f.service_id) && <Select label={t('visit_kind')} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={VISIT_KINDS.map((k) => ({ value: k, label: t(`kind_${k}`) }))} />}
        </div>
        {/* أكتر من دكتور في نفس الجلسة: اختياري، لأي نوع عيادة. */}
        {therapists.length > 1 && (more || extraIds.length > 0) && (
          <div>
            <span className="label">{t('extra_therapists')}</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('extra_therapists')}>
              {therapists.filter((s) => s.id !== f.therapist_id).map((s) => (
                <button key={s.id} type="button" aria-pressed={extraIds.includes(s.id)} onClick={() => toggleExtra(s.id)}
                  className={`chip cursor-pointer min-h-9 ${extraIds.includes(s.id) ? 'chip-brand' : 'chip-grey'}`}>{personName(s)}</button>
              ))}
            </div>
            <p className="hint">{t('extra_therapists_hint')}</p>
            {extraBusy.length > 0 && (
              <p className="chip chip-warn whitespace-normal mt-2">{t('extra_busy', { names: extraBusy.map((id) => personName(staffById[id])).join('، ') })}</p>
            )}
          </div>
        )}
        {/* دكتور واحد مع كذا مريض في نفس الوقت: جلسة جماعية، بتتحجز مرة واحدة. */}
        {!existing && f.patient_id && more && (
          <div>
            <span className="label">{t('group_patients')}</span>
            {groupOthers.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {groupOthers.map((pid) => (
                  <span key={pid} className="chip chip-brand">{patientName(patients.find((p) => p.id === pid))}
                    <button type="button" className="ms-1" aria-label={t('remove')} onClick={() => setGroupOthers(groupOthers.filter((x) => x !== pid))}>×</button>
                  </span>
                ))}
              </div>
            )}
            <input className="field" value={gq} onChange={(e) => setGq(e.target.value)} placeholder={t('group_add_patient')} aria-label={t('group_add_patient')} />
            {groupMatches.length > 0 && (
              <ul className="panel mt-1 divide-y line max-h-56 overflow-y-auto">
                {groupMatches.map((p) => (
                  <li key={p.id}><button type="button" className="w-full text-start px-3 py-2 hover:bg-brand-50 dark:hover:bg-night-elevated"
                    onClick={() => { setGroupOthers([...groupOthers, p.id]); setGq(''); }}>
                    {patientName(p)} <span className="muted ltr text-caption">{p.file_number}</span></button></li>
                ))}
              </ul>
            )}
            <p className="hint">{groupOthers.length ? t('group_hint_n', { n: groupOthers.length + 1 }) : t('group_hint')}</p>
          </div>
        )}
        {/* A therapist may genuinely take two patients at once, so this tells the person and
            books anyway. It used to refuse until a box was ticked. */}
        {overlap && (
          <p className="chip chip-warn whitespace-normal">{t('overlap_warning', { name: personName(staffById[f.therapist_id]) })} <span className="time">{fmtTime(overlap.starts_at)}</span></p>
        )}
        {/* The clinic's week and this therapist's shift. Warns, never refuses:
            a patient who can only come after closing is still a patient. */}
        <SlotWarnings warnings={slotWarnings} />
        {nextOn() && <BookingExtras f={f} setF={setF} x={x} setX={setX} existing={existing} extraIds={extraIds} more={more} />}
        <TextArea label={t('notes')} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={2} />
        {!more && <button type="button" className="btn-ghost btn-sm" aria-expanded="false" onClick={() => setMore(true)}>+ {T('More: room, repeat, group, second therapist', 'خيارات زيادة: غرفة، تكرار، جلسة جماعية، أخصائي تاني')}</button>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-md" onClick={() => nav(-1)}>{t('cancel')}</button>
          <button type="submit" className="btn-primary btn-md">{t('save')}</button>
        </div>
      </form>
    </div>
  );
}
