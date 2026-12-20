import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, CalendarOff } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { supabase } from '../lib/supabase.js';
import { t, getLang } from '../lib/i18n.js';
import { fmtDate } from '../lib/format.js';
import { Panel, Empty, Input, Checkbox, useToast } from './ui.jsx';

// 0 is Sunday, as the database stores it and as the browser's getDay() reports it.
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
export const weekdayName = (d) => t(`weekday_${d}`);

/**
 * One week of opening times. A clinic that sets none behaves as it always has:
 * an empty table is a table with nothing to contradict, so no warnings.
 */
export function ClinicHours() {
  const { clinicId, can } = useApp();
  const rows = useTable('clinic_hours');
  const toast = useToast();
  const disabled = !can('settings.manage');

  const byDay = useMemo(() => Object.fromEntries(rows.map((r) => [r.weekday, r])), [rows]);

  const set = (weekday, patch) => {
    const row = byDay[weekday];
    if (row) sync.update('clinic_hours', row.id, patch);
    else sync.insert('clinic_hours', {
      id: crypto.randomUUID(), clinic_id: clinicId, weekday,
      opens_at: '09:00', closes_at: '17:00', closed: false, ...patch,
    });
  };

  return (
    <Panel title={t('clinic_hours')}>
      <p className="text-body-s muted mb-4">{t('clinic_hours_note')}</p>
      <div className="space-y-2">
        {WEEKDAYS.map((d) => {
          const row = byDay[d];
          const closed = row ? row.closed : false;
          return (
            <div key={d} className="grid grid-cols-[7rem,auto] sm:grid-cols-[9rem,1fr] items-center gap-3 py-1.5 border-b line last:border-0">
              <span className="text-label">{weekdayName(d)}</span>
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox label={t('hours_closed')} checked={closed} disabled={disabled}
                  onChange={(c) => set(d, { closed: c })} />
                {!closed && (
                  <>
                    <input type="time" step="300" className="field w-auto min-h-9 h-9" disabled={disabled}
                      aria-label={`${weekdayName(d)} ${t('opens_at')}`}
                      value={row?.opens_at?.slice(0, 5) || '09:00'}
                      onChange={(e) => set(d, { opens_at: e.target.value })} />
                    <span className="muted">—</span>
                    <input type="time" step="300" className="field w-auto min-h-9 h-9" disabled={disabled}
                      aria-label={`${weekdayName(d)} ${t('closes_at')}`}
                      value={row?.closes_at?.slice(0, 5) || '17:00'}
                      onChange={(e) => set(d, { closes_at: e.target.value })} />
                  </>
                )}
                {!row && <span className="text-caption muted">{t('not_set')}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {!disabled && rows.length > 0 && (
        <p className="text-caption muted mt-3">{t('saved_as_you_type')}</p>
      )}
      <span className="hidden">{toast ? '' : ''}</span>
    </Panel>
  );
}

/** Days the whole clinic is shut. */
export function ClinicHolidays() {
  const { clinicId, can } = useApp();
  const rows = useTable('clinic_holidays');
  const toast = useToast();
  const disabled = !can('settings.manage');
  const ar = getLang() === 'ar';
  const [date, setDate] = useState('');
  const [name, setName] = useState('');

  const add = () => {
    if (!date) return;
    if (rows.some((r) => r.on_date === date)) return toast(t('holiday_exists'), 'bad');
    sync.insert('clinic_holidays', {
      id: crypto.randomUUID(), clinic_id: clinicId, on_date: date,
      name_ar: ar ? (name.trim() || null) : null,
      name_en: ar ? null : (name.trim() || null),
    });
    setDate(''); setName('');
  };

  const sorted = useMemo(() => [...rows].sort((a, b) => a.on_date.localeCompare(b.on_date)), [rows]);

  return (
    <Panel title={t('holidays')}>
      <p className="text-body-s muted mb-4">{t('holidays_note')}</p>
      {!disabled && (
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <Input label={t('date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
          <Input label={t('holiday_name')} value={name} onChange={(e) => setName(e.target.value)} className="w-auto" />
          <button type="button" className="btn-secondary btn-md" onClick={add}><Plus size={16} />{t('add')}</button>
        </div>
      )}
      {sorted.length === 0 ? <Empty art="schedule" title={t('no_holidays')} /> : (
        <ul className="space-y-1.5">
          {sorted.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-1.5 border-b line last:border-0">
              <span className="flex items-center gap-2.5">
                <CalendarOff size={15} className="muted shrink-0" />
                <span className="text-label tabular">{fmtDate(h.on_date)}</span>
                <span className="text-body-s muted">{(ar ? h.name_ar : h.name_en) || (h.name_ar || h.name_en) || ''}</span>
              </span>
              {!disabled && (
                <button type="button" className="btn-ghost btn-icon" aria-label={t('remove')}
                  onClick={() => sync.softDelete('clinic_holidays', h.id)}>
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** One person's week, on their own staff page. */
export function StaffHours({ membershipId }) {
  const { clinicId, can } = useApp();
  const rows = useTable('staff_hours');
  const disabled = !can('staff.manage');
  const mine = useMemo(
    () => Object.fromEntries(rows.filter((r) => r.membership_id === membershipId).map((r) => [r.weekday, r])),
    [rows, membershipId]);

  if (!membershipId) return null;

  const set = (weekday, patch) => {
    const row = mine[weekday];
    if (row) sync.update('staff_hours', row.id, patch);
    else sync.insert('staff_hours', {
      id: crypto.randomUUID(), clinic_id: clinicId, membership_id: membershipId, weekday,
      starts_at: '09:00', ends_at: '17:00', off_day: false, ...patch,
    });
  };

  return (
    <Panel title={t('staff_hours')}>
      <p className="text-body-s muted mb-4">{t('staff_hours_note')}</p>
      <div className="space-y-2">
        {WEEKDAYS.map((d) => {
          const row = mine[d];
          const off = row ? row.off_day : false;
          return (
            <div key={d} className="grid grid-cols-[7rem,auto] sm:grid-cols-[9rem,1fr] items-center gap-3 py-1.5 border-b line last:border-0">
              <span className="text-label">{weekdayName(d)}</span>
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox label={t('hours_off')} checked={off} disabled={disabled}
                  onChange={(c) => set(d, { off_day: c })} />
                {!off && (
                  <>
                    <input type="time" step="300" className="field w-auto min-h-9 h-9" disabled={disabled}
                      aria-label={`${weekdayName(d)} ${t('starts_at')}`}
                      value={row?.starts_at?.slice(0, 5) || '09:00'}
                      onChange={(e) => set(d, { starts_at: e.target.value })} />
                    <span className="muted">—</span>
                    <input type="time" step="300" className="field w-auto min-h-9 h-9" disabled={disabled}
                      aria-label={`${weekdayName(d)} ${t('ends_at')}`}
                      value={row?.ends_at?.slice(0, 5) || '17:00'}
                      onChange={(e) => set(d, { ends_at: e.target.value })} />
                  </>
                )}
                {!row && <span className="text-caption muted">{t('not_set')}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/**
 * Asks the database what is wrong with a slot. It warns and never refuses:
 * clinics run on exceptions, and the person booking knows things the table
 * does not.
 */
export function useSlotWarnings(clinicId, startsAt, endsAt, therapistId) {
  const [warnings, setWarnings] = useState([]);
  useEffect(() => {
    if (!clinicId || !startsAt || !endsAt) { setWarnings([]); return undefined; }
    let live = true;
    supabase.rpc('slot_check', {
      p_clinic: clinicId, p_starts_at: startsAt, p_ends_at: endsAt,
      p_therapist: therapistId || null,
    }).then(({ data }) => { if (live) setWarnings(data || []); });
    return () => { live = false; };
  }, [clinicId, startsAt, endsAt, therapistId]);
  return warnings;
}

export function SlotWarnings({ warnings }) {
  if (!warnings?.length) return null;
  return (
    <>
      {warnings.map((w) => (
        <p key={w.code} className="chip chip-warn whitespace-normal">
          {t(`slot_${w.code}`)}{w.detail ? ` · ${w.detail}` : ''}
        </p>
      ))}
    </>
  );
}
