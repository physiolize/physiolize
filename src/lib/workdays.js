// أيام شغل العيادة، وتوقّع إيراد الأسبوع عليها.
// الأيام مترقّمة زي getDay في الجافاسكريبت وزي clinic_hours.weekday: 0 = الأحد … 6 = السبت.

const ALL = [0, 1, 2, 3, 4, 5, 6];
const dow = (iso) => new Date(`${iso}T12:00:00`).getDay();
const plus = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * الأيام المفتوحة.
 * ١) لو العيادة سجّلت مواعيدها: أي يوم متعلّم «مقفول» بيتشال، والباقي مفتوح
 *    (يوم من غير صف بيشتغل زي ما كان — دي قاعدة شاشة المواعيد نفسها).
 * ٢) لو ما سجّلتش: بنستنتج من شغلها الفعلي في آخر 8 أسابيع. اليوم اللي جه
 *    فيه شغل في أسبوعين أو أكتر يبقى يوم شغل. عيادة قافلة الجمعة عمرها ما
 *    هيبقى عندها مواعيد يوم جمعة، فالجمعة بتطلع لوحدها.
 * ٣) لو الشغل قليل لدرجة إنه ما يكفيش نستنتج (أقل من 6 أيام شغل مختلفة)،
 *    بنعتبر كل الأيام مفتوحة بدل ما نخمّن.
 */
export function openWeekdays({ clinicHours = [], activityDates = [], today }) {
  if (clinicHours.length) {
    const closed = new Set(clinicHours.filter((h) => h.closed).map((h) => Number(h.weekday)));
    return ALL.filter((d) => !closed.has(d));
  }
  const from = plus(today, -56);
  const days = [...new Set(activityDates.filter((d) => d && d >= from && d < today))];
  if (days.length < 6) return ALL;
  // لكل يوم من أيام الأسبوع: في كام أسبوع مختلف كان فيه شغل
  const weeks = Object.fromEntries(ALL.map((d) => [d, new Set()]));
  for (const iso of days) {
    const weekIndex = Math.floor((new Date(`${today}T12:00:00`) - new Date(`${iso}T12:00:00`)) / (7 * 86400000));
    weeks[dow(iso)].add(weekIndex);
  }
  const open = ALL.filter((d) => weeks[d].size >= 2);
  return open.length ? open : ALL;
}

/**
 * الموظف ده شغال اليوم ده؟ اليوم من غير صف = شغال زي ما كان (قاعدة شاشة
 * المواعيد)، فالموظف بيبطّل يظهر بس لما يتعلّم «إجازة» صراحةً.
 */
export function staffDay(staffHours, membershipId, weekday) {
  const row = staffHours.find((r) => r.membership_id === membershipId && Number(r.weekday) === weekday) || null;
  return { works: !row?.off_day, row };
}

// ترتيب أيام الأسبوع بيبدأ السبت، زي weekStart في format.js
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

/**
 * توقّع آخر الأسبوع = متوسط اليوم المفتوح × عدد الأيام المفتوحة في الأسبوع.
 * بيرجّع null لو عدّى أقل من يومين شغل — توقّع على يوم واحد تخمين مش رقم.
 */
export function forecastWeek({ weekNow, weekStart, today, open }) {
  const openSet = new Set(open);
  let elapsed = 0;
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const day = plus(weekStart, i);
    if (!openSet.has(dow(day))) continue;
    total++;
    if (day <= today) elapsed++;
  }
  if (elapsed < 2 || total === 0) return null;
  return (weekNow / elapsed) * total;
}
