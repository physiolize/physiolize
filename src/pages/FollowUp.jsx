import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, MessageCircle, PhoneCall } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L, getLang } from '../lib/i18n.js';
import { addDays, fmtDate, patientName, personName, today, waLink } from '../lib/format.js';
import { buildFollowUps, REASONS, OUTCOMES, DECLINE_REASONS } from '../lib/followup.js';
import { PageHead, Tabs, Empty, StatusChip, Modal, Select, Input, useToast, firstClick } from '../components/ui.jsx';

const TONE = { expiring: 'bad', missed: 'warn', unused: 'brand', quiet: 'grey' };

// الرسالة عامة عن قصد: ممكن حد غير المريض يشوف الموبايل، فمفيش تشخيص ولا فلوس.
const message = (p, clinic) => t('followup_message', {
  name: (getLang() === 'ar' ? p.first_name_ar : p.first_name_en) || p.first_name_en || '', clinic: L(clinic),
});

/** تسجيل نتيجة تواصل واحد، وتحته اللي اتسجّل قبل كده للمريض ده. */
function ContactModal({ row, channel, contacts, onClose }) {
  const { me } = useApp();
  const { staffById } = useLookups();
  const toast = useToast();
  const [f, setF] = useState({ channel, outcome: channel === 'whatsapp' ? 'sent' : 'no_answer', call_back_on: addDays(today(), 7), reason: '', note: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const earlier = contacts.filter((c) => c.patient_id === row.id && !c.deleted_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);

  const save = () => {
    if (f.outcome === 'call_back' && !(f.call_back_on > today())) return setError(t('contact_day_future'));
    if (f.outcome === 'declined' && !f.reason) return setError(t('required'));
    if (!firstClick('contact')) return;
    sync.insert('patient_contacts', {
      patient_id: row.id, author_id: me.id, channel: f.channel, outcome: f.outcome,
      call_back_on: f.outcome === 'call_back' ? f.call_back_on : null,
      reason: f.outcome === 'declined' ? f.reason : null, note: f.note.trim() || null,
    });
    toast(t('contact_saved'));
    onClose();
  };

  return (
    <Modal title={t('contact_title', { name: patientName(row.patient) })} onClose={onClose}
      footer={<>
        <button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button>
      </>}>
      <div className="space-y-3">
        <Select label={t('contact_outcome')} value={f.outcome} onChange={set('outcome')}
          options={OUTCOMES.map((o) => ({ value: o, label: t(`contact_${o}`) }))} />
        {f.outcome === 'call_back' && <Input type="date" label={t('contact_day')} value={f.call_back_on} min={addDays(today(), 1)} onChange={set('call_back_on')} error={error} />}
        {f.outcome === 'declined' && <Select label={t('contact_reason')} value={f.reason} onChange={set('reason')} placeholder="—" error={error}
          options={DECLINE_REASONS.map((r) => ({ value: r, label: t(`contact_reason_${r}`) }))} />}
        <Select label={t('contact_channel')} value={f.channel} onChange={set('channel')}
          options={['whatsapp', 'call'].map((c) => ({ value: c, label: t(`contact_channel_${c}`) }))} />
        <Input label={t('notes')} value={f.note} maxLength={500} onChange={set('note')} />
        <p className="text-caption muted">{t('contact_hint')}</p>
        {earlier.length > 0 && (
          <div className="pt-3 border-t line">
            <h3 className="text-label title mb-2">{t('contact_history')}</h3>
            <ul className="space-y-2">
              {earlier.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-2 text-body-s">
                  <span>
                    {fmtDate(c.created_at)} · {t(`contact_${c.outcome}`)}{c.reason && ` (${t(`contact_reason_${c.reason}`)})`} · {personName(staffById[c.author_id])}
                    {c.note && <span className="block text-caption muted">{c.note}</span>}
                  </span>
                  {c.author_id === me?.id && (
                    <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => sync.softDelete('patient_contacts', c.id)}>{t('contact_take_back')}</button>)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** head: عنوان الصفحة في النسخة القديمة. في الجديدة القايمة جزء من صفحة المتابعة. */
export function FollowUpList({ head = false }) {
  const { can, me, clinic } = useApp();
  const patients = useTable('patients');
  const appointments = useTable('appointments');
  const packages = useTable('patient_packages');
  const contacts = useTable('patient_contacts');
  const { staffById } = useLookups();
  const [recording, setRecording] = useState(null); // { row, channel }
  const [tab, setTab] = useState('all');
  const [mine, setMine] = useState(false);
  const day = today();
  // الباقات بتوصل بس للي عنده صلاحية الفواتير؛ غير كده التابين هيبانوا صفر غلط.
  const seesPackages = can('billing.view');

  const all = useMemo(() => buildFollowUps({ patients, appointments, packages, contacts, day })
    .filter((r) => !mine || r.patient.primary_therapist_id === me?.id),
  [patients, appointments, packages, contacts, day, mine, me?.id]);
  const due = all.filter((r) => !r.waiting);
  const waiting = all.filter((r) => r.waiting);
  const rows = tab === 'all' ? due : tab === 'contacted' ? waiting : due.filter((r) => r.reasons.includes(tab));


  const pick = can('clinical.edit') && (
    <select className="field w-auto" value={mine ? 'mine' : 'all'} onChange={(e) => setMine(e.target.value === 'mine')} aria-label={t('filter')}>
      <option value="all">{t('everyone')}</option><option value="mine">{t('my_patients')}</option>
    </select>);
  return (
    <div className="rise">
      {head ? <PageHead title={t('nav_followup')} subtitle={t('followup_subtitle')} actions={pick} /> : pick && <div className="mb-3">{pick}</div>}
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'all', label: t('all'), count: due.length },
        ...REASONS.filter((r) => seesPackages || !['expiring', 'unused'].includes(r)).map((r) => ({ value: r, label: t(`followup_${r}`), count: due.filter((x) => x.reasons.includes(r)).length })),
        { value: 'contacted', label: t('followup_contacted'), count: waiting.length },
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
                  {r.contact && (
                    <p className="text-caption mt-1">
                      {[
                        t('contact_last', { date: fmtDate(r.contact.created_at, 'short'), outcome: t(`contact_${r.contact.outcome}`) }),
                        r.contact.reason && t(`contact_reason_${r.contact.reason}`),
                        personName(staffById[r.contact.author_id]),
                        r.waiting && r.waitUntil && t('contact_again', { date: fmtDate(r.waitUntil, 'short') }),
                      ].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {r.patient.phone && (
                    <a className="btn-secondary btn-sm" href={waLink(r.patient.phone, message(r.patient, clinic))} target="_blank" rel="noopener noreferrer"
                      onClick={() => can('schedule.edit') && setRecording({ row: r, channel: 'whatsapp' })}>
                      <MessageCircle size={15} />{t('whatsapp')}
                    </a>
                  )}
                  {can('schedule.edit') && (
                    <button type="button" className="btn-secondary btn-sm" onClick={() => setRecording({ row: r, channel: 'call' })}>
                      <PhoneCall size={15} />{t('contact_record')}
                    </button>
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
      {recording && <ContactModal row={recording.row} channel={recording.channel} contacts={contacts} onClose={() => setRecording(null)} />}
    </div>
  );
}

export default function FollowUp() { return <FollowUpList head />; }
