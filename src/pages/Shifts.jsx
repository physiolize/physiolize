import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { t, getLang } from '../lib/i18n.js';
import { today, localDateOf, fmtTime, personName } from '../lib/format.js';
import { openWeekdays, staffDay, WEEK_ORDER } from '../lib/workdays.js';
import { useRoleLabel } from '../lib/roles.js';
import { PageHead, Avatar, Empty } from '../components/ui.jsx';

// جدول الشفتات: كارت لكل يوم شغل فيه مين شغال. بيتبني من مواعيد كل موظف
// (staff_hours) — الشاشة دي للعرض بس، والتعديل من صفحة الموظف نفسه.
export default function Shifts() {
  const { can } = useApp();
  const staff = useTable('memberships');
  const staffHours = useTable('staff_hours');
  const hours = useTable('clinic_hours');
  const appts = useTable('appointments');
  const roleLabel = useRoleLabel();
  const d = today();
  const wdToday = new Date(`${d}T12:00:00`).getDay();
  const clock = (hhmm) => fmtTime(`${d}T${String(hhmm).slice(0, 5)}:00`);

  const days = useMemo(() => {
    const open = openWeekdays({
      clinicHours: hours,
      activityDates: appts.filter((a) => a.status !== 'cancelled').map((a) => localDateOf(a.starts_at)),
      today: d,
    });
    const active = staff.filter((m) => m.active);
    return WEEK_ORDER.map((wd) => ({
      wd,
      open: open.includes(wd),
      people: open.includes(wd)
        ? active.map((m) => ({ m, ...staffDay(staffHours, m.id, wd) })).filter((x) => x.works)
        : [],
    }));
  }, [staff, staffHours, hours, appts, d]);

  const openDays = days.filter((x) => x.open);
  const closedDays = days.filter((x) => !x.open);
  const noneSet = staffHours.length === 0;

  return (
    <div className="rise">
      <PageHead title={t('shift_schedule')} subtitle={t('shifts_subtitle')} />

      {noneSet && (
        <p className="panel panel-pad mb-5 text-body-s muted">
          {t('shifts_none_set')}{' '}
          {can('staff.manage') && <Link to="/staff" className="text-teal-strong hover:underline">{t('shifts_set_link')}</Link>}
        </p>
      )}

      {openDays.length === 0 ? <Empty icon={CalendarRange} title={t('shifts_empty')} /> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {openDays.map(({ wd, people }) => (
            <section key={wd} className={`panel panel-pad ${wd === wdToday ? 'ring-2 ring-brand-600' : ''}`}
              aria-current={wd === wdToday ? 'date' : undefined}>
              <div className="flex items-start justify-between gap-2 mb-3">
                <h2 className="text-title-3 title">{t(`weekday_${wd}`)}</h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  {wd === wdToday && <span className="chip chip-brand">{t('today_chip')}</span>}
                  <span className="text-caption muted">{t('people_n', { n: people.length })}</span>
                </div>
              </div>
              <ul className="space-y-2.5">
                {people.map(({ m, row }) => (
                  <li key={m.id} className="flex items-center gap-2.5">
                    <Avatar name={personName(m)} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-label-s title truncate">{personName(m)}</span>
                      <span className="block text-caption muted truncate">
                        {roleLabel(m.role_key)}{row ? ` · ${clock(row.starts_at)} – ${clock(row.ends_at)}` : ''}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {closedDays.length > 0 && (
        <p className="text-body-s muted mt-4">
          {t('shifts_closed_days', {
            days: new Intl.ListFormat(getLang() === 'ar' ? 'ar' : 'en', { type: 'conjunction' })
              .format(closedDays.map((x) => t(`weekday_${x.wd}`))),
          })}
        </p>
      )}
    </div>
  );
}
