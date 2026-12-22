import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, PenLine, ListChecks, Users, ClipboardCheck } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { nextOn } from '../lib/flags.js';
import { useSheet } from '../next/visit.jsx';
import { t } from '../lib/i18n.js';
import { today, relDay, localDateOf, patientName, fmtDate } from '../lib/format.js';
import { PageHead, Panel, Stat, Empty } from '../components/ui.jsx';
import { MyAdvancesNotice } from '../components/Advance.jsx';
import { VisitRow } from './Dashboard.jsx';

export default function Today() {
  const { me, can } = useApp();
  const appts = useTable('appointments');
  const sessions = useTable('treatment_sessions');
  const patients = useTable('patients');
  const plans = useTable('treatment_plans');
  const staffRows = useTable('appointment_staff');
  const { patientById } = useLookups();
  const d = today();
  const sheets = useSheet();

  const data = useMemo(() => {
    const mine = appts.filter((a) => a.therapist_id === me?.id);
    // الجلسات اللي أنا فيها دكتور زيادة بتظهر في يومي كمان. النوت بيكتبها
    // الدكتور الأساسي، فمش بتتحسب في «نوتس محتاجة تتكتب».
    const coIds = new Set(staffRows.filter((r) => !r.deleted_at && r.membership_id === me?.id).map((r) => r.appointment_id));
    const todays = appts.filter((a) => (a.therapist_id === me?.id || coIds.has(a.id)) && localDateOf(a.starts_at) === d && a.status !== 'cancelled')
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const noted = new Set(sessions.map((s) => s.appointment_id).filter(Boolean));
    const toWrite = mine.filter((a) => ['checked_in', 'completed'].includes(a.status) && !noted.has(a.id) && localDateOf(a.starts_at) >= fmtIso(-14))
      .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
    const drafts = sessions.filter((s) => s.author_id === me?.id && s.status === 'draft');
    const toCosign = can('sessions.cosign') ? sessions.filter((s) => s.status === 'awaiting_cosign' && s.author_id !== me?.id) : [];
    const myPatients = patients.filter((p) => p.primary_therapist_id === me?.id && p.status === 'active');
    const handoffs = plans.filter((x) => x.therapist_id === me?.id && !x.acknowledged_at && !x.deleted_at && x.status === 'active');
    return { todays, toWrite, drafts, toCosign, myPatients, handoffs };
  }, [appts, sessions, patients, plans, staffRows, me, d, can]);

  // زيارة اتعمل لها تقييم مش ناقصها نوت
  const toWrite = nextOn() ? data.toWrite.filter((a) => sheets(a).main.to.includes('/new')) : data.toWrite;

  return (
    <div className="rise">
      <PageHead title={t('nav_today')} subtitle={relDay(d)} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4 mb-4">
        <Stat icon={CalendarDays} label={t('visits_today')} value={data.todays.length} />
        <Stat icon={PenLine} label={t('notes_to_write')} value={toWrite.length + data.drafts.length} tone={toWrite.length ? 'text-warn-600' : ''} />
        {can('sessions.cosign') && <Stat icon={ListChecks} label={t('notes_to_cosign')} value={data.toCosign.length} to="/cosign" />}
        <Stat icon={Users} label={t('my_patients')} value={data.myPatients.length} to="/patients?mine=1" />
      </div>
      <MyAdvancesNotice />

      {data.handoffs.length > 0 && (
        <section className="panel panel-pad mb-4 border-s-4 border-accent-600">
          <div className="flex items-center gap-2 mb-2">
            <ClipboardCheck size={17} className="text-accent-600" />
            <h2 className="text-title-3 title">{t('handoff_waiting')}</h2>
          </div>
          <p className="text-body-s muted mb-3">{t('handoff_waiting_note')}</p>
          <ul className="flex flex-wrap gap-2">
            {data.handoffs.map((h) => (
              <li key={h.id}>
                <Link className="btn-secondary btn-sm" to={`/patients/${h.patient_id}?tab=plan`}>
                  {patientName(patientById[h.patient_id])}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <Panel title={t('todays_visits')} className="lg:col-span-2" pad={false}>
          {data.todays.length ? <ul className="pt-2">{data.todays.map((a) => <VisitRow key={a.id} a={a} showTherapist={false} />)}</ul>
            : <Empty art="welcome" icon={CalendarDays} title={t('no_visits_today')} />}
        </Panel>
        <Panel title={t('notes_to_write')}>
          {toWrite.length + data.drafts.length === 0 ? <Empty title={t('all_clear')} /> : (
            <ul className="space-y-2">
              {data.drafts.map((s) => (
                <li key={s.id}><Link to={`/sessions/${s.id}`} className="flex justify-between gap-2 hover:underline">
                  <span className="truncate">{patientName(patientById[s.patient_id])}</span><span className="chip chip-grey">{t('draft')}</span>
                </Link></li>
              ))}
              {toWrite.map((a) => (
                <li key={a.id}><Link to={nextOn() ? sheets(a).main.to : `/patients/${a.patient_id}/session/new?appt=${a.id}`} className="flex justify-between gap-2 hover:underline">
                  <span className="truncate">{patientName(patientById[a.patient_id])}</span><span className="text-caption muted">{fmtDate(a.starts_at, 'short')}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function fmtIso(n) {
  const x = new Date();
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
