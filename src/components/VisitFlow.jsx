import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ClipboardList, LogIn, Play, Undo2 } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { nextOn } from '../lib/flags.js';
import { useSheet } from '../next/visit.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { fmtTime, patientName, personName } from '../lib/format.js';
import { isBilled } from '../lib/billing.js';
import { StatusChip, useToast, firstClick } from './ui.jsx';
import { finishVisit } from '../pages/Billing.jsx';

/** الوقت الحالي، بيتحدّث كل نص دقيقة عشان عدّاد الانتظار. */
export function useNow() {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const tick = () => setNow(new Date().toISOString());
    const id = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return now;
}

/** «ينتظر منذ 12 دقيقة»، أو null لو مفيش حاجة تتقال. */
export function timingOf(row) {
  if (row?.stage === 'expected' && row.delay > 0) return t('flow_late_by', { n: row.delay });
  if (row?.stage === 'waiting' && row.wait != null) return t('flow_waiting_for', { n: row.wait });
  if (row?.stage === 'treating') return t('flow_treating_for', { n: row.spent });
  return null;
}

/** الخطوة الجاية والرجوع خطوة. نفس الزراير في الشريط وفي نافذة الموعد. */
export function useFlowSteps(a, { onFinished } = {}) {
  const { can, me } = useApp();
  const invoices = useTable('invoices');
  const usages = useTable('package_usages');
  const pkgs = useTable('patient_packages');
  const toast = useToast();
  const set = (patch) => { if (firstClick(`flow-${a.id}`)) sync.update('appointments', a.id, patch); };
  const now = () => new Date().toISOString();
  // الأخصائي بيبدأ ويخلّص زيارته هو من غير صلاحية الحجز
  const own = !can('schedule.edit') && a.therapist_id === me?.id;
  const mine = (step, local) => { if (firstClick(`flow-${a.id}`)) sync.rpc('my_visit', { p_id: a.id, p_step: step }, { table: 'appointments', id: a.id, local }); };
  return {
    arrive: () => { set({ status: 'checked_in', arrived_at: now() }); toast(t('appt_checked_in')); },
    start: () => (own ? mine('start', { status: 'checked_in', arrived_at: a.arrived_at || now(), started_at: now() }) : set({ ...(a.status === 'scheduled' ? { status: 'checked_in', arrived_at: now() } : {}), started_at: now() })),
    finish: () => {
      if (own) { mine('finish', { status: 'completed', finished_at: now() }); toast(t('appt_completed')); return; }
      if (!firstClick(`flow-${a.id}`)) return;
      const left = finishVisit(a, { pkgs, billed: isBilled(a.id, invoices, usages), canBill: can('billing.edit'), at: now() });
      toast(left == null ? t('appt_completed') : t('done_package_used', { n: left }));
      onFinished?.(left);
    },
    undoArrive: () => set({ status: 'scheduled' }),
    undoStart: () => set({ started_at: null }),
  };
}

function Row({ row, onOpen }) {
  const { can } = useApp();
  const { patientById, staffById } = useLookups();
  const { a, stage } = row;
  const p = patientById[a.patient_id];
  // من غير باقة: نافذة الموعد بتتفتح على الفاتورة، عشان الزيارة ما تتنسيش من غير حساب
  const sheets = useSheet();
  const sheet = nextOn() && can('clinical.edit') && ['waiting', 'treating'].includes(stage) ? sheets(a).main : null;
  const step = useFlowSteps(a, { onFinished: (left) => { if (left == null && can('billing.edit')) onOpen(a); } });
  return (
    <li className="py-2.5 border-t line first:border-t-0">
      <button type="button" className="w-full text-start" onClick={() => onOpen(a)}>
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-label title break-words min-w-0">{patientName(p)}</span>
          {timingOf(row) && <StatusChip tone={row.tone}>{timingOf(row)}</StatusChip>}
        </span>
        <span className="block text-caption muted"><span className="time">{fmtTime(a.starts_at)}</span>{a.therapist_id && ` · ${personName(staffById[a.therapist_id])}`}</span>
      </button>
      {p?.status === 'on_hold' && <p role="note" className="chip chip-bad mt-2 whitespace-normal">{t('clinical_hold_note')}</p>}
      {sheet && <Link className="btn-primary btn-sm mt-2" to={sheet.to} onClick={() => stage === 'waiting' && can('schedule.edit') && step.start()}><ClipboardList size={15} />{sheet.label}</Link>}
      {can('schedule.edit') && (
        <div className="flex flex-wrap gap-2 mt-2">
          {stage === 'expected' && <button type="button" className="btn-secondary btn-sm" onClick={step.arrive}><LogIn size={15} />{t('flow_arrived')}</button>}
          {stage === 'waiting' && <>
            {!sheet && <button type="button" className="btn-primary btn-sm" onClick={step.start}><Play size={15} />{t('flow_start')}</button>}
            <button type="button" className="btn-ghost btn-sm" onClick={step.undoArrive}><Undo2 size={15} />{t('flow_undo')}</button></>}
          {stage === 'treating' && <>
            <button type="button" className="btn-primary btn-sm" onClick={step.finish}><Check size={15} />{t('flow_finish')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={step.undoStart}><Undo2 size={15} />{t('flow_undo')}</button></>}
        </div>
      )}
    </li>
  );
}

/** فوق جدول النهارده: الأعداد، واللي محتاج حد يتحرك له دلوقتي بس. باقي المواعيد في الجدول تحته. */
export function VisitFlow({ flow, onOpen }) {
  const groups = ['waiting', 'treating', 'late'].filter((k) => flow[k].length);
  return (
    <section className="panel panel-pad mb-4" aria-label={t('flow_title')}>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <h2 className="text-title-3 title">{t('flow_title')}</h2>
        {['expected', 'waiting', 'treating', 'done'].map((k) => (
          <span key={k} className="text-body-s muted">{t(`flow_${k}`)} <b className="title tabular">{flow[k].length}</b></span>
        ))}
        {flow.avgWait != null && <span className="text-body-s muted">{t('flow_avg_wait', { n: flow.avgWait })}</span>}
      </div>
      {groups.length > 0 && (
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-3 mt-3 pt-3 border-t line items-start">
          {groups.map((k) => (
            <div key={k}>
              <h3 className="text-label title">{t(`flow_${k}`)}</h3>
              <ul className="max-h-80 overflow-y-auto pe-1">{flow[k].map((r) => <Row key={r.a.id} row={r} onOpen={onOpen} />)}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
