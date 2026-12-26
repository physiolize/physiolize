// كلام تاب «التقارير التشغيلية» في الشكل الجديد: عربي فصيح أو إنجليزي زي باقي التقارير. الشكل القديم بيفضل على كلامه.
import { getLang, t } from '../lib/i18n.js';
import { T } from './catalog.js';

const FORMAL = {
  date: ['Period', 'الفترة'], last_30: ['Last 30 days', 'آخر 30 يومًا'], last_90: ['Last 90 days', 'آخر 90 يومًا'], this_year: ['Current year', 'السنة الحالية'], filter: ['Scope', 'النطاق'], reports_mine: ['Your own patients and visits only.', 'تقتصر الأرقام على مرضاك وزياراتك.'],
  patients_in_care: ['Patients under treatment', 'مرضى قيد العلاج'], patients_count: ['Patients', 'عدد المرضى'], attendance: ['Attendance rate', 'نسبة الحضور'], appt_no_show: ['No-shows', 'لم يحضر'], no_show_rate: ['No-show rate', 'نسبة عدم الحضور'],
  avg_pain_drop: ['Average reduction in pain', 'متوسط انخفاض الألم'], first_vs_latest: ['First record against the latest', 'أول تقييم مقارنًا بآخر تقييم'], visits_by_week: ['Completed visits by week', 'الزيارات المنفذة أسبوعيًا'], visits_done: ['Completed visits', 'الزيارات المنفذة'],
  therapist_performance: ['Performance by therapist', 'أداء الأخصائيين'], export_csv: ['Export to Excel', 'تصدير إلى Excel'],
};
export const w = (k, v) => { const s = FORMAL[k]?.[getLang() === 'ar' ? 1 : 0]; return s || t(k, v); };
export const NO_DATA = () => T('No data for this period.', 'لا توجد بيانات خلال هذه الفترة.');
export const cancelReason = (k) => { const r = { sick: ['Illness', 'ظرف صحي'], no_time: ['Lack of time', 'ضيق الوقت'], cost: ['Cost', 'التكلفة'], distance: ['Distance or transport', 'بُعد المسافة'], improved: ['Condition improved', 'تحسن الحالة'], other_clinic: ['Moved to another centre', 'الانتقال إلى مركز آخر'], clinic: ['Cancelled by the centre', 'إلغاء من المركز'], other: ['Other reasons', 'أسباب أخرى'] }[k]; return r ? T(r[0], r[1]) : ''; };
