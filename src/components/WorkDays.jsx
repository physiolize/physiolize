import { t, getLang } from '../lib/i18n.js';
import { staffDay, WEEK_ORDER } from '../lib/workdays.js';

// اسم اليوم المختصر من المتصفح نفسه. 2026-12-20 كان أحد، فنزوّد عليه رقم اليوم.
const shortDay = (wd) => new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short' })
  .format(new Date(2026, 11, 20 + wd));

// شرايح أيام الشغل لموظف: لو شغال كل أيام العيادة، شريحة واحدة «كل الأيام».
export default function WorkDays({ membershipId, staffHours, open }) {
  const days = WEEK_ORDER.filter((wd) => open.includes(wd) && staffDay(staffHours, membershipId, wd).works);
  if (!days.length) return <span className="text-caption muted">—</span>;
  if (days.length === open.length) return <span className="chip chip-brand">{t('works_every_day')}</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {days.map((wd) => <span key={wd} className="chip chip-brand" title={t(`weekday_${wd}`)}>{shortDay(wd)}</span>)}
    </span>
  );
}
