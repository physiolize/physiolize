// «دخل من غير ميعاد»: اسم وموبايل، والمريض مستني دور عند أخصائي فاضي.
import { useMemo, useState } from 'react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { L, t } from '../../lib/i18n.js';
import { fmtTime, money, patientName, personName, searchKey, today } from '../../lib/format.js';
import { Checkbox, Input, Modal, Select, firstClick, showFirstError, useToast } from '../../components/ui.jsx';
import { clashOf, kindOf } from '../front.js';
import { addPatient, newPatientErrors } from '../quick.jsx';
import { T } from '../catalog.js';
import { useSlots } from './day.jsx';

const digits = (s) => (s || '').replace(/\D/g, '');
export default function WalkIn({ onClose, onCollect }) {
  const { can, clinic } = useApp(); const { patients, services, serviceById, therapists } = useLookups(); const appts = useTable('appointments'); const staffRows = useTable('appointment_staff'); const blocks = useTable('staff_blocks'); const slots = useSlots(); const toast = useToast();
  const active = services.filter((s) => s.active && !['home_visit', 'video'].includes(kindOf(s))); // هو واقف قدامك في المركز
  const assess = active.find((s) => kindOf(s) === 'assessment'); const treat = active.find((s) => kindOf(s) === 'treatment');
  const [f, setF] = useState({ name: '', phone: '', who: null, service: assess?.id || active[0]?.id || '', therapist: '', consent: false, touched: false }); const [er, setEr] = useState({});
  const minutes = serviceById[f.service]?.default_minutes || 45;
  // الفاضي دلوقتي الأول، وبعده اللي هيفضى أسرع
  const free = useMemo(() => { const s = new Date(); const e = new Date(s.getTime() + minutes * 60000);
    return therapists.filter((m) => slots.works(m.id, today())).map((m) => { const busy = clashOf({ appts, staffRows, blocks, member: m.id, s, e }); const until = appts.filter((a) => a.therapist_id === m.id && ['scheduled', 'checked_in'].includes(a.status) && new Date(a.ends_at) > s && new Date(a.starts_at) < e).sort((x, y) => y.ends_at.localeCompare(x.ends_at))[0]; return { m, busy: !!busy, until: until?.ends_at || '' }; })
      .sort((x, y) => x.busy - y.busy || x.until.localeCompare(y.until)); }, [therapists, appts, staffRows, blocks, slots, minutes]);
  const therapist = f.therapist || (f.who && free.some((x) => x.m.id === f.who.primary_therapist_id) ? f.who.primary_therapist_id : free[0]?.m.id) || '';
  const hits = useMemo(() => { const s = searchKey(f.name).trim(); const d = digits(f.phone); if (f.who || (s.length < 2 && d.length < 5)) return [];
    return patients.filter((p) => p.status !== 'discharged' && ((s.length >= 2 && searchKey(`${p.first_name_ar || ''} ${p.last_name_ar || ''} ${p.first_name_en || ''} ${p.last_name_en || ''}`).includes(s)) || (d.length >= 5 && digits(p.phone).includes(d)))).slice(0, 4); }, [f.name, f.phone, f.who, patients]);
  const choose = (p) => { setEr({}); setF({ ...f, who: p, name: patientName(p), phone: p.phone || '', service: f.touched ? f.service : treat?.id || f.service }); };
  const save = (collect) => {
    const np = { name: f.name, phone: f.phone, gender: '', consent: f.consent }; const e = f.who ? {} : newPatientErrors(np); setEr(e); if (Object.keys(e).length) { showFirstError(); return; } if (!firstClick('walkin', 2500)) return;
    const pid = f.who?.id || addPatient(np, therapist || null); const now = new Date(); const sv = serviceById[f.service];
    const row = sync.insert('appointments', { patient_id: pid, therapist_id: therapist || null, service_id: f.service || null, kind: sv ? kindOf(sv) : 'treatment', starts_at: now.toISOString(), ends_at: new Date(now.getTime() + minutes * 60000).toISOString(), status: 'checked_in', arrived_at: now.toISOString(), allow_overlap: true });
    toast(T(`${f.name} is waiting for ${personName(therapists.find((m) => m.id === therapist))}`, `${f.name} مستني ${personName(therapists.find((m) => m.id === therapist))}`)); onClose(); if (collect) onCollect(row);
  };
  const price = Number(serviceById[f.service]?.price || 0);
  return (
    <Modal title={T('Came without a booking', 'دخل من غير ميعاد')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={() => save(false)}>{T('Save', 'سجّله')}</button>{can('billing.edit') && price > 0 && <button type="button" className="btn-primary btn-md" onClick={() => save(true)}>{T(`Save and collect ${money(price, clinic?.currency)}`, `سجّله وحصّل ${money(price, clinic?.currency)}`)}</button>}</>}>
      <div className="space-y-3">
        {f.who ? <div className="flex items-center justify-between gap-2 field min-h-11 py-2"><span className="truncate">{patientName(f.who)} <span className="muted ltr text-caption">{f.who.file_number}</span></span><button type="button" className="btn-ghost btn-sm" onClick={() => setF({ ...f, who: null, name: '', phone: '' })}>{T('Someone else', 'حد تاني')}</button></div> : <>
          <div className="grid sm:grid-cols-2 gap-3"><Input label={T('Name', 'الاسم')} dir="auto" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} error={er.np_name} /><Input label={T('Mobile', 'الموبايل')} type="tel" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} error={er.np_phone} /></div>
          {hits.length > 0 && <div><p className="hint mb-1">{T('Already has a file?', 'ليه ملف عندنا؟')}</p><ul className="divide-y line panel">{hits.map((p) => <li key={p.id}><button type="button" className="w-full text-start px-3 py-2.5 hover:bg-brand-50 dark:hover:bg-night-elevated rounded-field" onClick={() => choose(p)}><span className="text-label title">{patientName(p)}</span> <span className="muted ltr text-caption">{p.phone}</span></button></li>)}</ul></div>}</>}
        <Select label={T('For', 'جاي لـ')} value={f.service} onChange={(e) => setF({ ...f, service: e.target.value, touched: true })} options={active.map((s) => ({ value: s.id, label: `${L(s)} · ${money(s.price, clinic?.currency)}` }))} />
        <div><span className="label">{t('therapist')}</span><div className="flex flex-wrap gap-2" role="group">{free.map(({ m, busy, until }) => <button key={m.id} type="button" aria-pressed={therapist === m.id} className={`px-3.5 py-2 rounded-field border text-start ${therapist === m.id ? 'bg-brand-600 border-brand-600 text-white' : 'border-ink-300'}`} onClick={() => setF({ ...f, therapist: m.id })}><span className="block text-label">{personName(m)}</span><span className={`block text-caption ${therapist === m.id ? 'text-white/85' : 'muted'}`}>{!busy ? T('free now', 'فاضي دلوقتي') : until ? <>{T('free at', 'يفضى')} <span className="time">{fmtTime(until)}</span></> : T('busy now', 'مش فاضي دلوقتي')}</span></button>)}{!free.length && <span className="text-body-s muted">{T('Nobody is working today.', 'مفيش أخصائيين شغالين النهارده.')}</span>}</div></div>
        {!f.who && <div><Checkbox label={t('consent_label')} checked={f.consent} onChange={(v) => setF({ ...f, consent: v })} />{er.np_consent && <div className="error-text">{er.np_consent}</div>}</div>}
      </div>
    </Modal>
  );
}
