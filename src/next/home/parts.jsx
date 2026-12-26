// أجزاء مشتركة بين شاشات الأدوار: العنوان، البحث، الحضور، وسطر المهمة
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { t } from '../../lib/i18n.js';
import { addDays, fmtTime, localDateOf, patientName, searchKey, today } from '../../lib/format.js';
import { directError } from '../../components/Closing.jsx';
import { useToast } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { dayTitle } from './day.jsx';

/** wide: الزراير تاخد عرض الموبايل كله تحت العنوان. */
export function HomeHead({ title, subtitle, children, side, wide }) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-5">
      <div className="min-w-0 flex-1 sm:flex-none"><h1 className="text-title-1 title leading-tight">{title}</h1><p className="text-body-s muted">{subtitle ?? dayTitle(today())}</p></div>
      {children}
      {side && <div className={`flex flex-wrap items-center gap-2 ms-auto empty:hidden ${wide ? 'w-full sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none' : ''}`}>{side}</div>}
    </header>
  );
}

/** بحث بالاسم أو الموبايل من غير ما نسيب الشاشة. */
export function QuickSearch({ className = '' }) {
  const { patients } = useLookups(); const nav = useNavigate(); const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const box = useRef(null);
  const hits = useMemo(() => { const s = searchKey(q).trim(); const d = q.replace(/\D/g, ''); return s.length < 2 && d.length < 3 ? [] : patients.filter((p) => searchKey(`${p.first_name_ar || ''} ${p.last_name_ar || ''} ${p.first_name_en || ''} ${p.last_name_en || ''} ${p.file_number || ''}`).includes(s) || (d.length >= 3 && (p.phone || '').replace(/\D/g, '').includes(d))).slice(0, 7); }, [q, patients]);
  const go = (p) => { setQ(''); setOpen(false); nav(`/patients/${p.id}`); };
  return (
    <div ref={box} className={`relative ${className}`} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <Search size={17} className="absolute top-1/2 -translate-y-1/2 start-3.5 subtle pointer-events-none" aria-hidden="true" />
      <input className="field ps-10" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0]); if (e.key === 'Escape') setOpen(false); }} placeholder={T('Search by name or mobile', 'ابحث باسم المريض أو موبايله')} aria-label={T('Search for a patient', 'ابحث عن مريض')} />
      {open && (q.trim().length > 1) && <ul className="absolute z-40 inset-x-0 mt-1.5 panel shadow-lifted p-1.5 max-h-80 overflow-y-auto">{hits.length ? hits.map((p) => <li key={p.id}><button type="button" className="w-full text-start px-3 py-2 rounded-field hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => go(p)}><span className="block text-label title truncate">{patientName(p)}</span><span className="block text-caption muted"><span className="ltr">{p.phone || p.file_number}</span></span></button></li>) : <li className="px-3 py-3 text-body-s muted">{T('No patient with this name or number.', 'مفيش مريض بالاسم أو الرقم ده.')}</li>}</ul>}
    </div>
  );
}

export function useClock() {
  const { me, clinicId } = useApp(); const rows = useTable('staff_attendance'); const toast = useToast(); const [busy, setBusy] = useState(false); const open = rows.find((r) => r.membership_id === me?.id && !r.out_at);
  const used = rows.some((r) => localDateOf(r.in_at) >= addDays(today(), -14)); const went = rows.some((r) => r.membership_id === me?.id && localDateOf(r.in_at) === today());
  const go = async () => { setBusy(true); try { await sync.direct('clock', { p_clinic: clinicId, p_kind: open ? 'out' : 'in' }); toast(open ? T('Clocked out', 'انصرافك اتسجّل') : T('Clocked in', 'حضورك اتسجّل')); } catch (e) { toast(directError(e), 'bad'); } setBusy(false); };
  return { me, open, busy, go, used, went };
}
/** «سجّل حضورك» بالكلام، وبعدها «حاضر من 9:55». الانصراف من نفس المكان. nudge: يظهر بس لو المركز بيستخدمه وأنا لسه ما سجّلتش. */
export function Clock({ className = '', nudge }) {
  const { me, open, busy, go: send, used, went } = useClock(); const [ask, setAsk] = useState(false); const go = async () => { await send(); setAsk(false); };
  if (!me || (nudge && (!used || open || went))) return null;
  if (!open) return <button type="button" className={`btn-secondary btn-md ${className}`} disabled={busy} onClick={go}>{T('Clock in', 'سجّل حضورك')}</button>;
  return ask ? <span className="inline-flex gap-1.5"><button type="button" className="btn-secondary btn-md" disabled={busy} onClick={go}>{T('Leaving now', 'أنا ماشي')}</button><button type="button" className="btn-ghost btn-md" onClick={() => setAsk(false)}>{t('back')}</button></span>
    : <button type="button" className={`chip chip-ok !h-9 !px-3 cursor-pointer ${className}`} onClick={() => setAsk(true)}>{T('In since', 'حاضر من')} <span className="time">{fmtTime(open.in_at)}</span></button>;
}

export const Card = ({ title, action, children, className = '', tight }) => (
  <section className={`panel ${tight ? 'p-4' : 'p-5'} ${className}`}>{title && <div className="flex items-center justify-between gap-2 mb-2"><h2 className="text-title-3 title">{title}</h2>{action}</div>}{children}</section>
);

/** سطر مهمة: إيه، وتفصيلته، وزرار واحد. */
export function Task({ title, detail, tone, button, to, onClick, children }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 border-t line first:border-t-0">
      <div className="flex-1 min-w-[180px]"><div className={`text-label title ${tone === 'bad' ? 'text-bad-700 dark:text-bad-100' : ''}`}>{title}</div>{detail && <div className="text-body-s muted" dir="auto">{detail}</div>}</div>
      {children}
      {button && (to ? <Link className="btn-secondary btn-md" to={to}>{button}</Link> : <button type="button" className="btn-secondary btn-md" onClick={onClick}>{button}</button>)}
    </li>
  );
}
