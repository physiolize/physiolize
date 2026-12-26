// المتابعة كلها في صفحة واحدة: باقي الجلسات، واللي ما كمّلش، واللي سأل وما حجزش، ومين نطلب منه تقييم
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarPlus, MessageCircle, Plus, UserPlus } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fmtDate, patientName, today, waLink } from '../lib/format.js';
import { Empty, Input, PageHead, Select, StatusChip, Tabs, firstClick } from '../components/ui.jsx';
import { FollowUpList } from '../pages/FollowUp.jsx';
import { LEAD_STATUS, LOST_REASONS, SOURCES, reviewList, samePhone } from './front.js';
import { useUnderbooked } from './under.js';
import { Dialog, WaButton, firstName, opts } from './shared.jsx';
import { T, nm } from './catalog.js';

const TONE = { new: 'accent', contacted: 'warn', booked: 'ok', lost: 'grey' }; const of = (list, k) => nm(list.find((x) => x[0] === k));
function LeadDialog({ lead, onClose }) {
  const [f, setF] = useState(() => ({ name: '', phone: '', source: '', interest: '', status: 'new', lost_reason: '', next_on: '', note: '', ...Object.fromEntries(Object.entries(lead || {}).map(([k, v]) => [k, v ?? ''])) })); const [error, setError] = useState(''); const { patients } = useLookups(); const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const known = f.phone && patients.find((p) => samePhone(p.phone, f.phone));
  const save = () => { if (!f.name.trim()) return setError(t('required')); if (f.status === 'lost' && !f.lost_reason) return setError(T('Choose why', 'اختار السبب')); if (!firstClick('lead')) return;
    const row = { name: f.name.trim(), phone: f.phone.trim() || null, source: f.source || null, interest: f.interest.trim() || null, status: f.status, lost_reason: f.status === 'lost' ? f.lost_reason : null, next_on: f.next_on || null, note: f.note.trim() || null }; if (lead) sync.update('leads', lead.id, row); else sync.insert('leads', row); onClose(); };
  return (
    <Dialog title={lead ? t('edit') : T('Someone asked', 'حد سأل')} onClose={onClose} onSave={save}><div className="grid grid-cols-2 gap-3">
      <Input label={T('Name', 'الاسم')} value={f.name} maxLength={120} onChange={set('name')} /><Input label={t('phone')} type="tel" dir="ltr" value={f.phone} maxLength={30} onChange={set('phone')} />
      <Select label={T('How they heard of us', 'عرفنا منين')} value={f.source} placeholder="—" onChange={set('source')} options={opts(SOURCES)} /><Input label={T('Call back on', 'نكلمه يوم')} type="date" value={f.next_on} onChange={set('next_on')} />
      <Input className="col-span-2" label={T('Asked about', 'سأل عن إيه')} value={f.interest} maxLength={300} onChange={set('interest')} /><Select label={t('status')} value={f.status} onChange={set('status')} options={opts(LEAD_STATUS)} />{f.status === 'lost' && <Select label={T('Why', 'السبب')} value={f.lost_reason} placeholder="—" onChange={set('lost_reason')} options={opts(LOST_REASONS)} />}
      <Input className="col-span-2" label={t('notes')} value={f.note} maxLength={500} onChange={set('note')} />{known && <p className="col-span-2 chip chip-warn whitespace-normal">{T('Already has a file: ', 'ليه ملف بالفعل: ')}<Link className="underline" to={`/patients/${known.id}`}>{patientName(known)}</Link></p>}{error && <p className="error-text col-span-2" role="alert">{error}</p>}</div></Dialog>
  );
}
const Row = ({ to, title, detail, children }) => <li className="p-4 flex flex-wrap items-center gap-2"><div className="flex-1 min-w-[220px]"><Link className="text-label title hover:underline" to={to}>{title}</Link><div className="text-body-s muted">{detail}</div></div>{children}</li>;

function LeadList({ onEdit }) {
  const { can, clinic } = useApp(); const leads = useTable('leads'); const [status, setStatus] = useState('open');
  const list = useMemo(() => leads.filter((l) => (status === 'open' ? ['new', 'contacted'].includes(l.status) : status === 'all' || l.status === status)).sort((a, b) => (a.next_on || '9999').localeCompare(b.next_on || '9999') || b.created_at.localeCompare(a.created_at)), [leads, status]);
  const month = leads.filter((l) => (l.created_at || '').slice(0, 7) === today().slice(0, 7)); const won = month.filter((l) => l.status === 'booked').length;
  return (
    <><div className="flex flex-wrap items-center gap-3 mb-3"><select className="field w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('status')}><option value="open">{T('Still open', 'لسه مفتوحين')}</option>{LEAD_STATUS.map((s) => <option key={s[0]} value={s[0]}>{nm(s)}</option>)}<option value="all">{t('all')}</option></select>
      {month.length > 0 && <span className="text-body-s muted">{T(`${month.length} asked this month, ${won} booked`, `${month.length} سألوا الشهر ده، ${won} حجزوا`)}</span>}</div>
      {list.length ? <ul className="panel divide-y line">{list.map((l) => <li key={l.id} className="p-4 flex flex-wrap items-center gap-2"><button type="button" className="flex-1 min-w-[220px] text-start" onClick={() => onEdit(l)}><span className="text-label title">{l.name}</span> <span className="muted ltr text-caption">{l.phone}</span><span className="block text-body-s muted">{[l.interest, l.source && of(SOURCES, l.source), l.note].filter(Boolean).join(' · ')}</span>
          <span className="block text-caption muted">{fmtDate(l.created_at)}{l.next_on && ` · ${T('call on', 'نكلمه')} ${fmtDate(l.next_on, 'short')}`}{l.lost_reason && ` · ${of(LOST_REASONS, l.lost_reason)}`}</span></button>
        {l.next_on && l.next_on <= today() && ['new', 'contacted'].includes(l.status) && <span className="chip chip-bad">{T('Call today', 'كلّمه النهارده')}</span>}<StatusChip tone={TONE[l.status]}>{of(LEAD_STATUS, l.status)}</StatusChip>
        {l.phone && <a className="btn-secondary btn-sm" href={waLink(l.phone, T(`Hello ${l.name}, this is ${L(clinic)}. You asked about our clinic. Can we help you book a visit?`, `أهلًا ${l.name}، معاك ${L(clinic)}. حضرتك كنت سألت عن المركز، تحب نحجزلك ميعاد؟`))} target="_blank" rel="noopener noreferrer" onClick={() => l.status === 'new' && sync.update('leads', l.id, { status: 'contacted' })}><MessageCircle size={15} />{t('whatsapp')}</a>}
        {l.patient_id ? <Link className="btn-secondary btn-sm" to={`/patients/${l.patient_id}`}>{t('open')}</Link> : can('patients.edit') && l.status !== 'lost' && <Link className="btn-primary btn-sm" to={`/patients/new?lead=${l.id}`}><UserPlus size={15} />{T('Open a file', 'افتح ملف')}</Link>}</li>)}</ul> : <div className="panel"><Empty title={T('Nobody here', 'مفيش حد هنا')} /></div>}</>
  );
}

function PlanList({ rows }) {
  const { can, clinic } = useApp();
  return rows.length ? <ul className="panel divide-y line">{rows.map((x) => (
    <Row key={x.patient.id} to={`/patients/${x.patient.id}`} title={patientName(x.patient)} detail={T(`${x.missing} of ${x.total} left. Came to ${x.done}, ${x.booked} booked`, `باقي ${x.missing} من ${x.total}. حضر ${x.done}، ومحجوز ${x.booked}`)}>
      <WaButton patient={x.patient} className="btn-secondary btn-sm" text={T(`Hello ${firstName(x.patient)}, you still have ${x.missing} sessions in your plan at ${L(clinic)}. Shall we book them?`, `أهلًا ${firstName(x.patient)}، لسه ليك ${x.missing} جلسات في خطتك في ${L(clinic)}. تحب نحجزهم؟`)} />{can('schedule.edit') && <Link className="btn-primary btn-sm" to={`/schedule/new?patient=${x.patient.id}`}><CalendarPlus size={15} />{T('Book', 'احجز')}</Link>}</Row>))}</ul>
    : <div className="panel"><Empty title={T('Everyone has booked their plan', 'كل المرضى حاجزين باقي جلساتهم')} /></div>;
}

function ReviewList({ rows }) {
  const { can, clinic } = useApp();
  if (!clinic?.review_url) return <p className="panel panel-pad text-body">{T('Add your Google review link first.', 'حط رابط تقييم جوجل الأول.')} {can('settings.manage') && <Link className="text-teal-strong underline" to="/settings?tab=front">{T('Settings, Front desk', 'الإعدادات، «الريسبشن»')}</Link>}</p>;
  return rows.length ? <ul className="panel divide-y line">{rows.map((x) => (
    <Row key={x.patient.id} to={`/patients/${x.patient.id}`} title={patientName(x.patient)} detail={<>{T(`Pain down by ${x.drop}`, `الألم نزل ${x.drop} درجات`)}{x.done && ` · ${t('status_discharged')}`}</>}>
      <WaButton patient={x.patient} kind="review" className="btn-primary btn-sm" text={T(`Hello ${firstName(x.patient)}, we are happy with your progress at ${L(clinic)}. If you have a minute, your honest review helps others: ${clinic.review_url}`, `أهلًا ${firstName(x.patient)}، مبسوطين بتقدمك معانا في ${L(clinic)}. لو عندك دقيقة، رأيك بصراحة بيفيد غيرك: ${clinic.review_url}`)}>{T('Ask', 'اطلب')}</WaButton></Row>))}</ul>
    : <div className="panel"><Empty title={T('Nobody to ask now', 'مفيش حد نطلب منه دلوقتي')} /></div>;
}

export default function FollowUps() {
  const { can } = useApp(); const [params, setParams] = useSearchParams(); const leads = useTable('leads'); const sessions = useTable('treatment_sessions'); const log = useTable('message_log'); const { patients } = useLookups(); const [edit, setEdit] = useState(null);
  const under = useUnderbooked(); const clinical = can('clinical.view'); const books = can('schedule.edit'); const reviews = useMemo(() => (clinical ? reviewList({ patients, sessions, log }) : []), [clinical, patients, sessions, log]);
  const tabs = [...(books || clinical ? [{ value: 'plan', label: T('Rest of the plan', 'باقي جلساتهم'), count: under.length }] : []), { value: 'back', label: T('Stopped coming', 'بطّلوا ييجوا') },
    ...(books ? [{ value: 'leads', label: T('Asked, not booked', 'سألوا وما حجزوش'), count: leads.filter((l) => ['new', 'contacted'].includes(l.status)).length }] : []), ...(clinical && books ? [{ value: 'reviews', label: T('Google review', 'تقييم جوجل'), count: reviews.length }] : [])];
  const tab = tabs.some((x) => x.value === params.get('tab')) ? params.get('tab') : tabs[0].value;
  return (
    <div className="rise"><PageHead title={t('nav_followup')} actions={tab === 'leads' && <button type="button" className="btn-primary btn-md" onClick={() => setEdit({})}><Plus size={18} />{T('Someone asked', 'حد سأل')}</button>} />
      <Tabs value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} tabs={tabs} />
      {tab === 'plan' && <PlanList rows={under} />}
      {tab === 'back' && <FollowUpList />}
      {tab === 'leads' && <LeadList onEdit={setEdit} />}
      {tab === 'reviews' && <ReviewList rows={reviews} />}
      {edit && <LeadDialog lead={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </div>
  );
}
