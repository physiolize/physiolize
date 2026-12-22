import { useMemo, useState } from 'react';
import { CalendarPlus, AlertTriangle, CalendarOff } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, getLang } from '../lib/i18n.js';
import { personName, fmtDate, today, toTimestamp } from '../lib/format.js';
import { Modal, Select, Input, Checkbox, useToast, firstClick } from './ui.jsx';
import { WEEKDAYS, weekdayName } from './Hours.jsx';

/** Booking visits is booking visits, package or not. */
export function canBookPackage(can) {
  return can('schedule.edit');
}

/** A package still worth booking: not used up, not expired, not deleted. */
export function packageIsOpen(k) {
  return !k.deleted_at && !k.frozen_on && Number(k.sessions_used) < Number(k.sessions_total)
    && (!k.expires_on || k.expires_on >= today());
}

const MAX_WALK = 500; // a fixed stop, so a bad week can never spin forever

/**
 * The dates a fixed weekly plan lands on: walk forward from the start, take every
 * chosen weekday, and step over the clinic's holidays rather than booking into them.
 * Returns the dates it took and the holidays it stepped over, so the person is told.
 */
function planDates(startIso, weekdays, count, holidayByDate) {
  const dates = [];
  const skipped = [];
  if (!weekdays.length || count <= 0) return { dates, skipped };
  const d = new Date(`${startIso}T12:00:00`); // midday, so a DST shift cannot move the day
  for (let i = 0; i < MAX_WALK && dates.length < count; i++) {
    if (weekdays.includes(d.getDay())) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const holiday = holidayByDate[iso];
      if (holiday) skipped.push({ date: iso, name: holiday });
      else dates.push(iso);
    }
    d.setDate(d.getDate() + 1);
  }
  return { dates, skipped };
}

/**
 * What the clinic's week says about this weekday and time. The database keeps the
 * authoritative check for a single booking (slot_check); this reads the same tables
 * from this device so a whole plan can be checked at once, and offline.
 */
function weekdayNotes(weekday, time, minutes, hoursByDay, shiftByDay) {
  const notes = [];
  const endMinutes = (() => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m + Number(minutes);
  })();
  const asMinutes = (hhmm) => {
    const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
    return h * 60 + m;
  };
  const startMinutes = asMinutes(time);

  const ch = hoursByDay[weekday];
  if (ch) {
    if (ch.closed) notes.push({ tone: 'bad', text: t('slot_clinic_closed') });
    else if (ch.opens_at && ch.closes_at && (startMinutes < asMinutes(ch.opens_at) || endMinutes > asMinutes(ch.closes_at))) {
      notes.push({ tone: 'warn', text: `${t('slot_outside_clinic_hours')} · ${String(ch.opens_at).slice(0, 5)}-${String(ch.closes_at).slice(0, 5)}` });
    }
  }
  const sh = shiftByDay[weekday];
  if (sh) {
    if (sh.off_day) notes.push({ tone: 'bad', text: t('slot_therapist_off') });
    else if (sh.starts_at && sh.ends_at && (startMinutes < asMinutes(sh.starts_at) || endMinutes > asMinutes(sh.ends_at))) {
      notes.push({ tone: 'warn', text: `${t('slot_outside_staff_hours')} · ${String(sh.starts_at).slice(0, 5)}-${String(sh.ends_at).slice(0, 5)}` });
    }
  }
  return notes;
}

function PackageScheduleModal({ pkg, onClose }) {
  const { clinicId, clinic, me } = useApp();
  const { patients, therapists, services } = useLookups();
  const appts = useTable('appointments');
  const clinicHours = useTable('clinic_hours');
  const holidays = useTable('clinic_holidays');
  const staffHours = useTable('staff_hours');
  const toast = useToast();

  const patient = patients.find((p) => p.id === pkg.patient_id);
  const alreadyBooked = useMemo(() => appts.filter((a) => a.patient_package_id === pkg.id
    && !a.deleted_at && ['requested', 'scheduled', 'checked_in', 'completed'].includes(a.status)).length, [appts, pkg.id]);
  const remaining = Math.max(0, Number(pkg.sessions_total) - alreadyBooked);

  const [step, setStep] = useState('setup');
  const [weekdays, setWeekdays] = useState([]);
  const [time, setTime] = useState('10:00');
  const [minutes, setMinutes] = useState(clinic?.default_session_minutes || 45);
  const inList = (id) => !!id && therapists.some((s) => s.id === id);
  const [therapistId, setTherapistId] = useState(
    inList(patient?.primary_therapist_id) ? patient.primary_therapist_id : (inList(me?.id) ? me.id : ''));
  const [serviceId, setServiceId] = useState('');
  const [startOn, setStartOn] = useState(pkg.starts_on && pkg.starts_on > today() ? pkg.starts_on : today());
  const [count, setCount] = useState(remaining);
  const [forced, setForced] = useState({}); // dates the person chose to book despite a clash
  const [error, setError] = useState('');

  const hoursByDay = useMemo(() => Object.fromEntries(clinicHours.filter((r) => !r.deleted_at).map((r) => [r.weekday, r])), [clinicHours]);
  const shiftByDay = useMemo(() => Object.fromEntries(staffHours.filter((r) => !r.deleted_at && r.membership_id === therapistId).map((r) => [r.weekday, r])), [staffHours, therapistId]);
  const holidayByDate = useMemo(() => Object.fromEntries(holidays.filter((h) => !h.deleted_at)
    .map((h) => [h.on_date, (getLang() === 'ar' ? h.name_ar : h.name_en) || h.name_ar || h.name_en || t('slot_holiday')])), [holidays]);

  const toggleDay = (d) => setWeekdays((cur) => cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort());

  const plan = useMemo(() => planDates(startOn, weekdays, Number(count), holidayByDate), [startOn, weekdays, count, holidayByDate]);

  /** Each proposed visit, with the clash that would stop it if there is one. */
  const rows = useMemo(() => plan.dates.map((date) => {
    const startsAt = toTimestamp(date, time);
    const endsAt = new Date(new Date(startsAt).getTime() + Number(minutes) * 60000).toISOString();
    const clash = therapistId ? appts.find((a) => a.therapist_id === therapistId && !a.deleted_at
      && ['scheduled', 'checked_in'].includes(a.status)
      && new Date(a.starts_at) < new Date(endsAt) && new Date(a.ends_at) > new Date(startsAt)) : null;
    return { date, startsAt, endsAt, clash: !!clash, clashPatient: clash ? patients.find((p) => p.id === clash.patient_id) : null };
  }), [plan.dates, time, minutes, therapistId, appts, patients]);

  const included = rows.filter((r) => !r.clash || forced[r.date]);
  const dayNotes = useMemo(() => weekdays.map((d) => ({ day: d, notes: weekdayNotes(d, time, minutes, hoursByDay, shiftByDay) }))
    .filter((x) => x.notes.length), [weekdays, time, minutes, hoursByDay, shiftByDay]);

  const review = () => {
    if (!weekdays.length) return setError(t('pick_weekdays'));
    if (!(Number(count) > 0)) return setError(t('required'));
    if (!(Number(minutes) >= 5 && Number(minutes) <= 480)) return setError(t('minutes_range'));
    setError('');
    setStep('review');
  };

  const confirm = () => {
    if (!included.length) return setError(t('nothing_to_book'));
    if (!firstClick('package-schedule')) return;
    for (const r of included) {
      sync.insert('appointments', {
        id: crypto.randomUUID(), clinic_id: clinicId, patient_id: pkg.patient_id,
        therapist_id: therapistId || null, service_id: serviceId || null, kind: 'treatment',
        starts_at: r.startsAt, ends_at: r.endsAt, status: 'scheduled',
        patient_package_id: pkg.id, allow_overlap: !!(r.clash && forced[r.date]),
        notes: t('from_package'),
      });
    }
    toast(t('package_visits_booked', { n: included.length }));
    onClose();
  };

  const pickService = (id) => {
    const sv = services.find((s) => s.id === id);
    setServiceId(id);
    if (sv?.default_minutes) setMinutes(sv.default_minutes);
  };

  if (remaining <= 0) {
    return (
      <Modal title={t('book_package_visits')} onClose={onClose}
        footer={<button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('close')}</button>}>
        <p className="text-body-s">{t('package_all_booked', { n: alreadyBooked })}</p>
      </Modal>
    );
  }

  return (
    <Modal title={t('book_package_visits')} onClose={onClose} wide
      footer={step === 'setup' ? (<>
        <button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" onClick={review}>{t('show_dates')}</button>
      </>) : (<>
        <button type="button" className="btn-secondary btn-md" onClick={() => { setStep('setup'); setError(''); }}>{t('back')}</button>
        <button type="button" className="btn-primary btn-md" onClick={confirm}>{t('book_n_visits', { n: included.length })}</button>
      </>)}>
      {step === 'setup' ? (
        <div className="space-y-4">
          <p className="text-body-s muted">
            {t('package_remaining_note', { n: remaining, total: pkg.sessions_total })}
            {alreadyBooked > 0 && ` · ${t('package_already_booked', { n: alreadyBooked })}`}
          </p>

          <div>
            <span className="label">{t('fixed_weekdays')}</span>
            <div className="flex flex-wrap gap-2 mt-1">
              {WEEKDAYS.map((d) => (
                <button key={d} type="button" onClick={() => toggleDay(d)} aria-pressed={weekdays.includes(d)}
                  className={`min-h-11 px-3 rounded-lg border text-label-s ${weekdays.includes(d)
                    ? 'bg-brand-600 text-white border-brand-600' : 'line hover:bg-brand-50 dark:hover:bg-night-elevated'}`}>
                  {weekdayName(d)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={t('time')} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            <Input label={t('duration_minutes')} type="number" min="5" max="480" step="5" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            <Select label={t('therapist')} value={therapistId} onChange={(e) => setTherapistId(e.target.value)} placeholder={t('unassigned')}
              options={therapists.map((s) => ({ value: s.id, label: personName(s) }))} />
            <Select label={t('service')} value={serviceId} onChange={(e) => pickService(e.target.value)} placeholder="—"
              options={services.filter((s) => s.active).map((s) => ({ value: s.id, label: getLang() === 'ar' ? (s.name_ar || s.name_en) : s.name_en }))} />
            <Input label={t('starts_on')} type="date" value={startOn} min={today()} onChange={(e) => setStartOn(e.target.value)} />
            <Input label={t('sessions_to_book')} type="number" min="1" max={remaining} value={count} onChange={(e) => setCount(e.target.value)} />
          </div>

          {dayNotes.length > 0 && (
            <ul className="space-y-1">
              {dayNotes.map(({ day, notes }) => notes.map((n, i) => (
                <li key={`${day}-${i}`} role="note" className={`chip whitespace-normal ${n.tone === 'bad' ? 'chip-bad' : 'chip-warn'}`}>
                  {weekdayName(day)} · {n.text}
                </li>
              )))}
            </ul>
          )}
          {error && <p className="error-text">{error}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          {plan.skipped.length > 0 && (
            <p role="note" className="chip chip-warn whitespace-normal flex items-start gap-1.5">
              <CalendarOff size={14} className="shrink-0 mt-0.5" />
              {t('holidays_skipped')}: {plan.skipped.map((s) => `${fmtDate(s.date)} (${s.name})`).join('، ')}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-body-s">
              <thead><tr className="text-start muted">
                <th className="text-start py-2 pe-4">{t('date')}</th>
                <th className="text-start py-2 pe-4">{t('time')}</th>
                <th className="text-start py-2">{t('status')}</th>
              </tr></thead>
              <tbody className="divide-y line">
                {rows.map((r) => (
                  <tr key={r.date} className={r.clash && !forced[r.date] ? 'opacity-55' : ''}>
                    <td className="py-2 pe-4 align-top">{fmtDate(r.date)} <span className="muted">{weekdayName(new Date(`${r.date}T12:00:00`).getDay())}</span></td>
                    <td className="py-2 pe-4 tabular ltr align-top">{time}</td>
                    <td className="py-2 align-top">
                      {r.clash ? (
                        <div className="flex flex-col gap-1">
                          <span className="chip chip-bad whitespace-normal flex items-center gap-1">
                            <AlertTriangle size={13} className="shrink-0" />
                            {t('therapist_busy_then')}
                          </span>
                          <Checkbox label={t('book_anyway')} checked={!!forced[r.date]}
                            onChange={(v) => setForced((cur) => ({ ...cur, [r.date]: v }))} />
                        </div>
                      ) : <span className="chip chip-ok">{t('free')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-body-s muted">{t('package_plan_summary', { n: included.length, skipped: rows.length - included.length })}</p>
          {error && <p className="error-text">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

/** The button that opens it. Shown wherever a package is. */
export function PackageScheduleButton({ pkg, className = 'btn-secondary btn-sm' }) {
  const { can } = useApp();
  const [open, setOpen] = useState(false);
  if (!canBookPackage(can) || !packageIsOpen(pkg)) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <CalendarPlus size={15} /> {t('book_package_visits')}
      </button>
      {open && <PackageScheduleModal pkg={pkg} onClose={() => setOpen(false)} />}
    </>
  );
}
