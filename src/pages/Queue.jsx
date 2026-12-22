import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CalendarPlus, Check, LogIn, Play, Undo2, UserX } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fmtTime, patientName, personName, relDay, today } from '../lib/format.js';
import { buildQueue } from '../lib/queue.js';
import { isBilled } from '../lib/billing.js';
import { queueOn } from '../lib/flags.js';
import { PageHead, Panel, StatusChip, ConfirmButton, useToast, firstClick } from '../components/ui.jsx';
import { finishVisit } from './Billing.jsx';

/** الوقت الحالي، بيتحدّث كل نص دقيقة عشان عدّاد الانتظار. */
function useNow() {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const tick = () => setNow(new Date().toISOString());
    const id = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return now;
}

function Row({ row, showTherapist }) {
  const { can } = useApp();
  const { patientById, staffById, serviceById } = useLookups();
  const invoices = useTable('invoices');
  const usages = useTable('package_usages');
  const pkgs = useTable('patient_packages');
  const toast = useToast();
  const { a, stage } = row;
  const p = patientById[a.patient_id];
  const edit = can('schedule.edit');
  const billed = isBilled(a.id, invoices, usages);

  const set = (patch, text) => {
    if (!firstClick(`queue-${a.id}`)) return;
    sync.update('appointments', a.id, patch);
    if (text) toast(text);
  };
  const finish = () => {
    if (!firstClick(`queue-${a.id}`)) return;
    const left = finishVisit(a, { pkgs, billed, canBill: can('billing.edit'), at: new Date().toISOString() });
    toast(left == null ? t('appt_completed') : t('done_package_used', { n: left }));
  };

  let timing = null;
  if (stage === 'expected' && row.delay > 0) timing = t('queue_late', { n: row.delay });
  if (stage === 'waiting') timing = row.wait == null ? null : t('queue_waiting_for', { n: row.wait });
  if (stage === 'treating') timing = t('queue_treating_for', { n: row.spent });
  if (stage === 'done' && row.spent != null) timing = t('minutes', { n: row.spent });

  return (
    <li className="px-4 py-3 border-t line first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/patients/${a.patient_id}`} className="text-label title hover:underline break-words">{patientName(p)}</Link>
          <p className="text-caption muted">
            <span className="ltr">{fmtTime(a.starts_at)}</span> · {L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}
            {showTherapist && a.therapist_id && ` · ${personName(staffById[a.therapist_id])}`}
          </p>
        </div>
        {timing && <span className="shrink-0"><StatusChip tone={row.tone}>{timing}</StatusChip></span>}
      </div>
      {stage !== 'done' && p?.status === 'on_hold' && <p role="note" className="chip chip-bad mt-2 whitespace-normal">{t('clinical_hold_note')}</p>}
      {edit && stage !== 'done' && (
        <div className="flex flex-wrap gap-2 mt-2">
          {stage === 'expected' && <>
            <button type="button" className="btn-primary btn-sm" onClick={() => set({ status: 'checked_in', arrived_at: new Date().toISOString() }, t('appt_checked_in'))}><LogIn size={15} />{t('queue_arrived')}</button>
            {row.delay > 0 && <ConfirmButton className="btn-ghost btn-sm" message={t('queue_no_show_confirm', { name: patientName(p) })} onConfirm={() => set({ status: 'no_show' }, t('appt_no_show'))}><UserX size={15} />{t('mark_no_show')}</ConfirmButton>}
          </>}
          {stage === 'waiting' && <>
            <button type="button" className="btn-primary btn-sm" onClick={() => set({ started_at: new Date().toISOString() })}><Play size={15} />{t('queue_start')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => set({ status: 'scheduled' })}><Undo2 size={15} />{t('queue_undo')}</button>
          </>}
          {stage === 'treating' && <>
            <button type="button" className="btn-primary btn-sm" onClick={finish}><Check size={15} />{t('queue_finish')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => set({ started_at: null })}><Undo2 size={15} />{t('queue_undo')}</button>
          </>}
        </div>
      )}
      {stage === 'done' && can('billing.edit') && !billed && (
        <Link className="btn-secondary btn-sm mt-2" to={`/billing/invoice/new?patient=${a.patient_id}&appointment=${a.id}${a.service_id ? `&service=${a.service_id}` : ''}`}>{t('new_invoice')}</Link>
      )}
    </li>
  );
}

export default function Queue() {
  const { can } = useApp();
  const appointments = useTable('appointments');
  const { therapists } = useLookups();
  const [therapist, setTherapist] = useState('');
  const now = useNow();
  const day = today();
  const q = useMemo(() => buildQueue({ appointments, day, now, therapist }), [appointments, day, now, therapist]);

  if (!queueOn()) return <Navigate to="/schedule" replace />;

  const column = (stage) => (
    <Panel key={stage} pad={false} title={<>{t(`queue_${stage}`)} <span className="subtle tabular">{q[stage].length}</span></>}>
      {q[stage].length
        ? <ul className="pt-2">{q[stage].map((r) => <Row key={r.a.id} row={r} showTherapist={!therapist} />)}</ul>
        : <p className="px-4 sm:px-5 py-4 text-body-s muted">{t(`queue_${stage}_empty`)}</p>}
    </Panel>
  );

  return (
    <div className="rise">
      <PageHead title={t('nav_queue')} subtitle={`${relDay(day)}${q.avgWait == null ? '' : ` · ${t('queue_avg_wait', { n: q.avgWait })}`}`}
        actions={<>
          <select className="field w-auto" value={therapist} onChange={(e) => setTherapist(e.target.value)} aria-label={t('therapist')}>
            <option value="">{t('every_therapist')}</option>
            {therapists.map((s) => <option key={s.id} value={s.id}>{personName(s)}</option>)}
          </select>
          {can('schedule.edit') && <Link to="/schedule/new" className="btn-primary btn-md"><CalendarPlus size={18} />{t('book_visit')}</Link>}
        </>} />
      {/* المنتظرين الأول على الموبايل، لأنهم اللي محتاجين حد يتحرك */}
      <div className="grid gap-4 lg:grid-cols-3 items-start">{['waiting', 'treating', 'expected'].map(column)}</div>
      <div className="mt-4">{column('done')}</div>
    </div>
  );
}
