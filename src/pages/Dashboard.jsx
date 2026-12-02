import { unbilledVisits } from '../lib/billing.js';
import { subscriptionState, useSubscription } from '../lib/subscription.js';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Users, CalendarCheck, PenLine, Wallet, UserPlus, CalendarDays, ListChecks, BarChart3, PackageOpen, Receipt } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { t, L } from '../lib/i18n.js';
import { money, fmtTime, today, monthStart, relDay, patientName, personName, localDateOf, fmtDate, addDays } from '../lib/format.js';
import { APPT_STATUS, label, tone } from '../lib/labels.js';
import { PageHead, Panel, Stat, Empty, StatusChip, Avatar } from '../components/ui.jsx';

export function VisitRow({ a, showTherapist = true }) {
  const { can } = useApp();
  const { patientById, staffById, serviceById } = useLookups();
  const nav = useNavigate();
  const p = patientById[a.patient_id];
  const mins = Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 60000);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 px-4 sm:px-5 border-t line first:border-t-0">
      <div className="w-16 flex-shrink-0">
        <div className="text-label title tabular ltr text-start">{fmtTime(a.starts_at)}</div>
        <div className="text-caption muted">{t('minutes', { n: mins })}</div>
      </div>
      <div className="flex-1 min-w-[8rem]">
        <Link to={`/patients/${a.patient_id}`} className="text-label title hover:underline truncate block">{patientName(p)}</Link>
        <div className="text-caption muted truncate">
          {L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}{showTherapist && a.therapist_id ? ` · ${personName(staffById[a.therapist_id])}` : ''}
        </div>
      </div>
      <div className="flex items-center gap-2 ms-auto">
      <StatusChip tone={tone(APPT_STATUS, a.status)}>{label(APPT_STATUS, a.status)}</StatusChip>
      {can('clinical.edit') && ['scheduled', 'checked_in', 'completed'].includes(a.status) && a.starts_at <= new Date(Date.now() + 3600000).toISOString() && (
        <button type="button" className="btn-primary btn-sm" onClick={() => nav(`/patients/${a.patient_id}/session/new?appt=${a.id}`)}>{t('write_note')}</button>
      )}
      </div>
    </li>
  );
}

export default function Dashboard() {
  const { me, clinic, clinicId, can } = useApp();
  const [sub] = useSubscription(clinicId);
  const subOff = can('settings.manage') && !clinic?.is_demo && subscriptionState(sub).kind === 'inactive';
  const patients = useTable('patients');
  const appts = useTable('appointments');
  const sessions = useTable('treatment_sessions');
  const payments = useTable('payments');
  const invoices = useTable('invoices');
  const items = useTable('inventory_items');
  const usages = useTable('package_usages');
  const { patientById } = useLookups();
  const nav = useNavigate();
  const cur = clinic?.currency || 'EGP';
  const d = today();

  const data = useMemo(() => {
    const todays = appts.filter((a) => localDateOf(a.starts_at) === d && a.status !== 'cancelled').sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const collected = payments.filter((p) => localDateOf(p.paid_at) >= monthStart(d)).reduce((s, p) => s + (p.kind === 'refund' ? -Number(p.amount) : Number(p.amount)), 0);
    const unpaid = invoices.filter((i) => i.status === 'issued' || i.status === 'partially_paid');
    return {
      todays,
      active: patients.filter((p) => p.status === 'active').length,
      cosign: sessions.filter((s) => s.status === 'awaiting_cosign').length,
      collected,
      unpaid,
      low: items.filter((i) => Number(i.quantity) <= Number(i.reorder_level)),
      unbilled: unbilledVisits(appts, invoices, usages, addDays(d, -30)),
      newest: [...patients].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 5),
    };
  }, [appts, payments, invoices, patients, sessions, items, usages, d]);

  const hour = new Date().getHours();
  const greet = t(hour < 12 ? 'greeting_morning' : 'greeting_evening', { name: personName(me)?.replace(/^(Dr\.|د\.)\s*/, '').split(' ')[0] });

  return (
    <div className="rise">
      <PageHead title={greet} subtitle={relDay(d)}
        actions={can('schedule.edit') && <button type="button" className="btn-accent btn-md" onClick={() => nav('/schedule/new')}><CalendarCheck size={18} />{t('book_visit')}</button>} />
      {subOff && (
        <div className="panel panel-pad mb-5 flex flex-col sm:flex-row sm:items-center gap-3 border-warn-400 bg-warn-50 dark:bg-night-elevated" role="status">
          <AlertCircle size={20} className="text-warn-700 shrink-0" />
          <div className="flex-1"><div className="text-label title">{t('sub_inactive')}</div><div className="text-body-s muted">{t('sub_inactive_body')}</div></div>
          <Link to="/settings" state={{ tab: 'subscription' }} className="btn-secondary btn-md">{t('sub_open')}</Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        {can('patients.view') && <Stat icon={Users} label={t('patients_in_care')} value={data.active} to="/patients" />}
        {can('schedule.view') && <Stat icon={CalendarDays} label={t('visits_today')} value={data.todays.length} to="/schedule" />}
        {can('clinical.view') && <Stat icon={PenLine} label={t('awaiting_cosign')} value={data.cosign} tone={data.cosign ? 'text-warn-600' : ''} to={can('sessions.cosign') ? '/cosign' : undefined} />}
        {can('reports.financial') && <Stat icon={Wallet} label={t('collected_month')} value={money(data.collected, cur)} to="/reports" />}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {can('schedule.view') && (
          <Panel title={t('todays_visits')} className="lg:col-span-2" pad={false}
            actions={<Link to="/schedule" className="text-label-s text-teal-strong hover:underline">{t('full_schedule')}</Link>}>
            {data.todays.length ? <ul className="pt-2">{data.todays.map((a) => <VisitRow key={a.id} a={a} />)}</ul>
              : <Empty icon={CalendarDays} title={t('no_visits_today')} />}
          </Panel>
        )}
        <div className="space-y-4">
          <Panel title={t('shortcuts')}>
            <div className="grid gap-2">
              {can('patients.edit') && <Link to="/patients/new" className="btn-secondary btn-md justify-start"><UserPlus size={18} />{t('new_patient')}</Link>}
              {can('schedule.view') && <Link to="/schedule" className="btn-secondary btn-md justify-start"><CalendarDays size={18} />{t('nav_schedule')}</Link>}
              {can('billing.edit') && <Link to="/billing/invoice/new" className="btn-secondary btn-md justify-start"><Receipt size={18} />{t('new_invoice')}</Link>}
              {(can('reports.view') || can('reports.financial')) && <Link to="/reports" className="btn-secondary btn-md justify-start"><BarChart3 size={18} />{t('nav_reports')}</Link>}
              {can('sessions.cosign') && <Link to="/cosign" className="btn-secondary btn-md justify-start"><ListChecks size={18} />{t('notes_to_cosign')}</Link>}
            </div>
          </Panel>
          {can('inventory.view') && data.low.length > 0 && (
            <Panel title={t('low_stock')} actions={<Link to="/inventory" className="text-label-s text-teal-strong hover:underline">{t('see_all')}</Link>}>
              <ul className="space-y-2">
                {data.low.slice(0, 5).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 text-body-s">
                    <span className="flex items-center gap-2 min-w-0"><PackageOpen size={16} className="text-warn-600 flex-shrink-0" /><span className="truncate">{L(i)}</span></span>
                    <span className="chip chip-warn tabular">{Number(i.quantity)} {i.unit}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {can('billing.view') && data.unbilled.length > 0 && (
            <Panel title={t('unbilled_visits')} actions={<span className="chip chip-warn tabular">{data.unbilled.length}</span>}>
              <ul className="space-y-2">
                {data.unbilled.slice(0, 6).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 text-body-s">
                    <span className="min-w-0 truncate">{patientName(patientById[a.patient_id])} · <span className="muted">{fmtDate(a.starts_at)}</span></span>
                    {can('billing.edit') && <Link className="btn-secondary btn-sm" to={`/billing/invoice/new?patient=${a.patient_id}&appointment=${a.id}${a.service_id ? `&service=${a.service_id}` : ''}`}>{t('bill')}</Link>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {can('billing.view') && (
            <Panel title={t('unpaid_invoices')} actions={<Link to="/billing" className="text-label-s text-teal-strong hover:underline">{t('see_all')}</Link>}>
              <div className="text-title-2 title tabular">{data.unpaid.length}</div>
              <div className="text-caption muted">{money(data.unpaid.reduce((s, i) => s + Number(i.patient_share), 0), cur)}</div>
            </Panel>
          )}
          {can('patients.view') && (
            <Panel title={t('newest_patients')} actions={<Link to="/patients" className="text-label-s text-teal-strong hover:underline">{t('see_all')}</Link>}>
              <ul className="space-y-2.5">
                {data.newest.map((p) => (
                  <li key={p.id}>
                    <Link to={`/patients/${p.id}`} className="flex items-center gap-2.5 hover:underline">
                      <Avatar name={patientName(p)} size={30} />
                      <span className="min-w-0">
                        <span className="block text-label-s title truncate">{patientName(p)}</span>
                        <span className="block text-caption muted">{fmtDate(p.created_at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
