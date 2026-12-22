import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CalendarPlus, MessageCircle } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { t, L, getLang } from '../lib/i18n.js';
import { fmtDate, patientName, personName, today, waLink } from '../lib/format.js';
import { buildFollowUps, REASONS } from '../lib/followup.js';
import { followUpOn } from '../lib/flags.js';
import { PageHead, Tabs, Empty, StatusChip } from '../components/ui.jsx';

const TONE = { expiring: 'bad', missed: 'warn', unused: 'brand', quiet: 'grey' };

// الرسالة عامة عن قصد: ممكن حد غير المريض يشوف الموبايل، فمفيش تشخيص ولا فلوس.
const message = (p, clinic) => t('followup_message', {
  name: (getLang() === 'ar' ? p.first_name_ar : p.first_name_en) || p.first_name_en || '', clinic: L(clinic),
});

export default function FollowUp() {
  const { can, me, clinic } = useApp();
  const patients = useTable('patients');
  const appointments = useTable('appointments');
  const packages = useTable('patient_packages');
  const { staffById } = useLookups();
  const [tab, setTab] = useState('all');
  const [mine, setMine] = useState(false);
  const day = today();
  // الباقات بتوصل بس للي عنده صلاحية الفواتير؛ غير كده التابين هيبانوا صفر غلط.
  const seesPackages = can('billing.view');

  const all = useMemo(() => buildFollowUps({ patients, appointments, packages, day })
    .filter((r) => !mine || r.patient.primary_therapist_id === me?.id),
  [patients, appointments, packages, day, mine, me?.id]);
  const rows = tab === 'all' ? all : all.filter((r) => r.reasons.includes(tab));

  if (!followUpOn()) return <Navigate to="/patients" replace />;

  return (
    <div className="rise">
      <PageHead title={t('nav_followup')} subtitle={t('followup_subtitle')}
        actions={can('clinical.edit') && (
          <select className="field w-auto" value={mine ? 'mine' : 'all'} onChange={(e) => setMine(e.target.value === 'mine')} aria-label={t('filter')}>
            <option value="all">{t('everyone')}</option><option value="mine">{t('my_patients')}</option>
          </select>)} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'all', label: t('all'), count: all.length },
        ...REASONS.filter((r) => seesPackages || !['expiring', 'unused'].includes(r)).map((r) => ({ value: r, label: t(`followup_${r}`), count: all.filter((x) => x.reasons.includes(r)).length })),
      ]} />
      <div className="panel">
        {rows.length ? (
          <ul>
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 border-b line last:border-b-0">
                <div className="flex-1 min-w-[14rem]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/patients/${r.id}`} className="text-label title hover:underline">{patientName(r.patient)}</Link>
                    {r.reasons.map((x) => <StatusChip key={x} tone={TONE[x]}>{t(`followup_${x}`)}</StatusChip>)}
                  </div>
                  <p className="text-caption muted mt-1">
                    {[
                      r.lastSeen ? `${t('last_visit')}: ${fmtDate(r.lastSeen)}` : t('followup_never_seen'),
                      r.left > 0 && t('sessions_left', { n: r.left }),
                      r.expires && t('followup_expires', { date: fmtDate(r.expires) }),
                      r.patient.primary_therapist_id && personName(staffById[r.patient.primary_therapist_id]),
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {r.patient.phone && (
                    <a className="btn-secondary btn-sm" href={waLink(r.patient.phone, message(r.patient, clinic))} target="_blank" rel="noopener noreferrer">
                      <MessageCircle size={15} />{t('whatsapp')}
                    </a>
                  )}
                  {can('schedule.edit') && (
                    <Link className="btn-primary btn-sm" to={`/schedule/new?patient=${r.id}`}><CalendarPlus size={15} />{t('book_visit')}</Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty art="patients" title={t('followup_none')} />}
      </div>
    </div>
  );
}
