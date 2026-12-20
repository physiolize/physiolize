import { useMemo } from 'react';
import { useTable } from './app.jsx';
import { today, localDateOf } from './format.js';
import { openWeekdays } from './workdays.js';

// الأيام المفتوحة للعيادة، من نفس المصدر في كل الشاشات (لوحة التحكم،
// جدول الشفتات، الموظفين) عشان ما يختلفوش على يوم.
export function useOpenWeekdays() {
  const hours = useTable('clinic_hours');
  const appts = useTable('appointments');
  const d = today();
  return useMemo(() => openWeekdays({
    clinicHours: hours,
    activityDates: appts.filter((a) => a.status !== 'cancelled').map((a) => localDateOf(a.starts_at)),
    today: d,
  }), [hours, appts, d]);
}
