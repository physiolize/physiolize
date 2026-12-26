// زيادات نموذج الحجز: أول وقت فاضي، غرفة أو جهاز، تكرار، موافقة التأمين، والحالة
import { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { L } from '../lib/i18n.js';
import { addDays, fmtClock, fmtDate, patientName, personName, relDay, today, toTimestamp } from '../lib/format.js';
import { Input, Select } from '../components/ui.jsx';
import { DayChips } from './frontdesk.jsx';
import { chipBtn } from './parts.jsx';
import { approvalState, clashOf, currentApproval, freeSlots, repeatDates, roomClash } from './front.js';
import { Dialog, WaButton, confirmText } from './shared.jsx';
import { sync } from '../lib/sync.js';
import { T } from './catalog.js';

export const startExtras = (row, room) => ({ resource_ids: row?.resource_ids || (room ? [room] : []), case_id: row?.case_id || '', days: [], count: 8 });
/** التواريخ الزيادة لما الميعاد يتكرر. الأول هو اليوم المختار نفسه. */
export const laterDates = (f, x, holidays) => (x.days.length && Number(x.count) > 1 ? repeatDates(addDays(f.date, 1), x.days, Math.min(60, Number(x.count) - 1), holidays) : { dates: [], skipped: [] });

export function BookingExtras({ f, setF, x, setX, existing, extraIds, more = true }) {
  const { can } = useApp(); const appts = useTable('appointments'); const staffRows = useTable('appointment_staff'); const blocks = useTable('staff_blocks'); const rooms = useTable('resources').filter((r) => r.active); const holidays = useTable('clinic_holidays'); const clinicHours = useTable('clinic_hours'); const staffHours = useTable('staff_hours');
  const approvals = useTable('insurance_approvals'); const cases = useTable('patient_cases').filter((c) => c.patient_id === f.patient_id && !c.closed_on); const { therapists, staffById, patientById } = useLookups();
  const minutes = Number(f.minutes) || 45; const ok = f.date && f.time; const s = ok ? new Date(toTimestamp(f.date, f.time)) : null; const e = s && new Date(s.getTime() + minutes * 60000);
  const slots = useMemo(() => (existing ? [] : freeSlots({ from: f.date && f.date > today() ? f.date : today(), minutes, members: f.therapist_id ? [f.therapist_id] : therapists.filter((m) => m.active).map((m) => m.id), appts, staffRows, blocks, clinicHours, holidays, staffHours, rooms: x.resource_ids })),
    [existing, f.date, f.therapist_id, minutes, therapists, appts, staffRows, blocks, clinicHours, holidays, staffHours, x.resource_ids]);
  const blocked = s && [f.therapist_id, ...extraIds].filter(Boolean).filter((m) => blocks.some((b) => b.membership_id === m && new Date(b.starts_at) < e && new Date(b.ends_at) > s));
  const busy = s ? roomClash({ appts, ids: x.resource_ids, s, e, except: existing?.id }) : [];
  const later = laterDates(f, x, holidays); const clashes = ok ? later.dates.filter((d) => clashOf({ appts, staffRows, blocks, member: f.therapist_id, s: new Date(toTimestamp(d, f.time)), e: new Date(new Date(toTimestamp(d, f.time)).getTime() + minutes * 60000) })) : [];
  const ap = f.patient_id ? currentApproval(approvals, f.patient_id, today()) : null; const st = ap && approvalState(ap, appts, today()); const adding = existing ? 0 : 1 + later.dates.length; const last = later.dates.at(-1) || f.date;
  const needs = f.patient_id && patientById[f.patient_id]?.insurer_id && !ap && approvals.some((r) => r.patient_id === f.patient_id);
  const toggle = (id) => setX({ ...x, resource_ids: x.resource_ids.includes(id) ? x.resource_ids.filter((r) => r !== id) : [...x.resource_ids, id] });
  return (
    <>
      {slots.length > 0 && <div><span className="label flex items-center gap-1.5"><Sparkles size={15} />{T('First free times', 'أول أوقات فاضية')}</span>
        <div className="flex flex-wrap gap-1.5">{slots.map((o) => <button key={o.day + o.time + o.member} type="button" className={chipBtn(f.date === o.day && f.time === o.time)} onClick={() => setF({ ...f, date: o.day, time: o.time, therapist_id: f.therapist_id || o.member })}>{relDay(o.day)} <span className="time">{fmtClock(o.time)}</span>{!f.therapist_id && ` · ${personName(staffById[o.member])}`}</button>)}</div></div>}
      {blocked?.length > 0 && <p className="chip chip-warn whitespace-normal">{T(`${blocked.map((m) => personName(staffById[m])).join(', ')} blocked this time.`, `${blocked.map((m) => personName(staffById[m])).join('، ')} حاجز الوقت ده.`)}</p>}
      {more && rooms.length > 0 && <div><span className="label">{T('Room and devices', 'الغرفة والأجهزة')}</span><div className="flex flex-wrap gap-1.5">{rooms.map((r) => <button key={r.id} type="button" aria-pressed={x.resource_ids.includes(r.id)} className={chipBtn(x.resource_ids.includes(r.id))} onClick={() => toggle(r.id)}>{L(r)}</button>)}</div>
        {busy.length > 0 && <p className="chip chip-warn whitespace-normal mt-2">{T('In use then: ', 'مشغولة في الوقت ده: ')}{busy.map((id) => L(rooms.find((r) => r.id === id))).join('، ')}</p>}</div>}
      {cases.length > 0 && <Select label={T('For which case', 'لأنهي حالة')} value={x.case_id} placeholder={T('First case', 'الحالة الأولى')} onChange={(ev) => setX({ ...x, case_id: ev.target.value })} options={cases.map((c) => ({ value: c.id, label: c.title }))} />}
      {more && !existing && can('schedule.edit') && <div><span className="label">{T('Repeat on', 'كرّره كل')}</span><DayChips value={x.days} onChange={(days) => setX({ ...x, days })} />
        {x.days.length > 0 && <div className="mt-3 flex flex-wrap items-end gap-3"><Input className="w-40" label={T('Visits in all', 'عدد المواعيد كلها')} type="number" min="2" max="61" value={x.count} onChange={(ev) => setX({ ...x, count: ev.target.value })} />
          <p className="text-body-s muted pb-2">{later.dates.length > 0 && T(`Last one ${fmtDate(last)}`, `آخر ميعاد ${fmtDate(last)}`)}{later.skipped.length > 0 && ` · ${T(`${later.skipped.length} holidays skipped`, `اتعدّى ${later.skipped.length} إجازة`)}`}</p></div>}
        {clashes.length > 0 && <p className="chip chip-warn whitespace-normal mt-2">{T('Already busy on: ', 'مشغول أيام: ')}{clashes.slice(0, 6).map((d) => fmtDate(d, 'short')).join('، ')}{clashes.length > 6 && ` +${clashes.length - 6}`}</p>}</div>}
      {ap && <p className={`chip whitespace-normal ${st.free < adding || (ap.valid_to && last > ap.valid_to) ? 'chip-bad' : st.low ? 'chip-warn' : 'chip-grey'}`} role="note">
        {T(`Insurance approval: ${st.left} of ${ap.sessions_approved} left, ${st.booked} booked`, `موافقة التأمين: باقي ${st.left} من ${ap.sessions_approved}، ومحجوز ${st.booked}`)}{ap.valid_to && T(`, until ${fmtDate(ap.valid_to)}`, `، لحد ${fmtDate(ap.valid_to)}`)}{st.free < adding && T('. This booking goes over it.', '. الحجز ده زيادة عنها.')}{ap.valid_to && last > ap.valid_to && T(' It ends after the approval.', ' وبيعدّي تاريخها.')}</p>}
      {needs && <p className="chip chip-bad whitespace-normal" role="note">{T('The insurance approval has ended. Ask for a new one before the visit.', 'موافقة التأمين خلصت. اطلب واحدة جديدة قبل الميعاد.')}</p>}
    </>
  );
}

/** بعد الحجز: رسالة تأكيد بضغطة. */
export function BookedDialog({ id, onClose }) {
  const { clinic } = useApp(); const { patientById } = useLookups(); const a = useTable('appointments').find((r) => r.id === id); const n = useTable('appointments').filter((r) => a?.series_id && r.series_id === a.series_id).length; const p = a && patientById[a.patient_id];
  if (!a || !p) return null;
  return (
    <Dialog title={T('Visit booked', 'الميعاد اتحجز')} onClose={onClose}>
      <p className="text-body mb-4">{patientName(p)} · {fmtDate(a.starts_at, 'long')}{n > 1 && ` · ${T(`${n} visits`, `${n} مواعيد`)}`}</p>
      {p.phone ? <WaButton patient={p} kind="confirm" className="btn-primary btn-md" text={confirmText(a, p, clinic)} onSent={() => { sync.update('appointments', a.id, { confirm_sent_at: new Date().toISOString() }); onClose(); }}>{T('Send the confirmation on WhatsApp', 'ابعت التأكيد واتساب')}</WaButton> : <p className="muted text-body-s">{T('No phone number on file.', 'مفيش رقم تليفون في الملف.')}</p>}
    </Dialog>
  );
}
