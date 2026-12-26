// كلام التقارير المالية: عربي فصيح أو إنجليزي رسمي، لأن أي تقرير منها ممكن تطلبه جهة حكومية أو بنك.
// أي كلمة التقارير بتاخدها من باقي السيستم (طرق الدفع وأسباب الخصم ومصدر المريض) ليها هنا اسمها الرسمي.
import { getLang, inLang } from '../../lib/i18n.js';
import { addDays, addMonths } from '../../lib/format.js';
import { monthEnd } from '../../lib/books.js';
import { T } from '../catalog.js';

const loc = () => T('en-GB', 'ar-EG-u-nu-latn'); const at = (d) => new Date(`${d.slice(0, 10)}T12:00:00`);
export const mon = (d, style = 'long') => new Intl.DateTimeFormat(loc(), { month: style }).format(at(`${d.slice(0, 7)}-15`));
export const monthName = (d, style = 'long') => `${mon(d, style)}${style === 'long' ? ` ${d.slice(0, 4)}` : ''}`;
/** التاريخ كامل: 26 ديسمبر 2026. */
export const day = (d) => (d ? new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long', year: 'numeric' }).format(at(d)) : '');
export const monthOf = (d) => `${d.slice(0, 7)}-01`;
export const monthsIn = (from, to) => { const out = []; for (let m = monthOf(from); m <= to; m = addMonths(m, 1)) out.push(m); return out; };
/** العدد والمعدود: 1 جلسة واحدة · 2 جلستان · 3 جلسات · 11 جلسة. */
export const count = (n, [one, two, few, many], en) => (getLang() === 'ar' ? (n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`) : `${n} ${n === 1 ? en[0] : en[1]}`);
export const DAYS = [['يوم واحد', 'يومان', 'أيام', 'يومًا'], ['day', 'days']]; export const YEARS = [['سنة واحدة', 'سنتان', 'سنوات', 'سنة'], ['year', 'years']]; export const MONTHS = [['شهر واحد', 'شهران', 'أشهر', 'شهرًا'], ['month', 'months']];
export const SESSIONS = [['جلسة واحدة', 'جلستان', 'جلسات', 'جلسة'], ['session', 'sessions']]; export const PATIENTS = [['مريض واحد', 'مريضان', 'مرضى', 'مريضًا'], ['patient', 'patients']]; export const PEOPLE = [['عامل واحد', 'عاملان', 'عاملين', 'عاملًا'], ['employee', 'employees']];

/** الفترة في عنوان العمود: «ديسمبر 2026» أو «1 - 26 ديسمبر 2026» أو «أكتوبر - ديسمبر 2026» أو «سنة 2026». */
export function periodName(from, to) {
  const [y, y0] = [to.slice(0, 4), from.slice(0, 4)]; const same = from.slice(0, 7) === to.slice(0, 7); const whole = from === monthOf(from) && to === monthEnd(to);
  if (from === to) return day(from); if (from === `${y}-01-01` && to === `${y}-12-31`) return T(`Year ${y}`, `سنة ${y}`); if (whole) return same ? monthName(to) : `${mon(from)}${y0 !== y ? ` ${y0}` : ''} - ${monthName(to)}`;
  return same ? `${Number(from.slice(8))} - ${day(to)}` : `${y0 !== y ? day(from) : `${Number(from.slice(8))} ${mon(from)}`} - ${day(to)}`;
}
/** سطر الفترة تحت عنوان القايمة على الورق. */
export const periodLine = (from, to) => { const y = to.slice(0, 4); return from === `${y}-01-01` && to === `${y}-12-31` ? T(`For the financial year ended ${day(to)}`, `عن السنة المالية المنتهية في ${day(to)}`) : from === to ? T(`For ${day(to)}`, `عن يوم ${day(to)}`) : T(`For the period from ${day(from)} to ${day(to)}`, `عن الفترة من ${day(from)} إلى ${day(to)}`); };
export const dayLine = (d) => T(`As at ${day(d)}`, `في ${day(d)}`);
/** فترة المقارنة: اللي قبلها بنفس الطول، أو نفسها من السنة اللي فاتت. */
export const before = (from, to, vs) => { if (vs === 'year') { const back = (d) => `${Number(d.slice(0, 4)) - 1}${d.slice(4) === '-02-29' ? '-02-28' : d.slice(4)}`; return { from: back(from), to: to === monthEnd(to) ? monthEnd(back(`${to.slice(0, 7)}-01`)) : back(to) }; } const n = monthsIn(from, to).length; return { from: addMonths(from, -n), to: addDays(monthOf(from), -1) }; };

const pickOf = (map) => (k, or = '') => { const w = map[k]; return w ? T(w[0], w[1]) : or; };
export const method = pickOf({ cash: ['Cash', 'نقدًا'], card: ['Bank card', 'بطاقة بنكية'], instapay: ['InstaPay', 'إنستاباي'], vodafone_cash: ['Mobile wallet', 'محفظة إلكترونية'], bank_transfer: ['Bank transfer', 'تحويل بنكي'], insurance: ['Insurance company', 'شركة تأمين'], installment: ['Instalment', 'قسط'], credit: ['Patient credit', 'من رصيد المريض'] });
export const reason = pickOf({ family: ['Staff or relative', 'عاملون وأقاربهم'], hardship: ['Financial hardship', 'ظروف مادية'], loyal: ['Returning patient', 'مريض متكرر'], campaign: ['Promotional offer', 'عرض ترويجي'], referral: ['Referral', 'إحالة'], complaint: ['Complaint settlement', 'تسوية شكوى'], other: ['Other', 'أسباب أخرى'], coupon: ['Coupon', 'قسيمة خصم'], none: ['Not stated', 'غير محدد السبب'] });
export const drawer = pickOf({ change: ['Change float', 'نقدية لصرف الباقي'], owner: ['The owner', 'صاحب المركز'], bank: ['Bank', 'البنك'], salary: ['Salary', 'أجر'], advance: ['Staff advance', 'سلفة عامل'], other: ['Other', 'أخرى'] });
export const source = pickOf({ doctor: ['Doctor', 'إحالة طبيب'], friend: ['Friend or family', 'صديق أو قريب'], facebook: ['Facebook', 'فيسبوك'], instagram: ['Instagram', 'إنستجرام'], tiktok: ['TikTok', 'تيك توك'], google: ['Google', 'جوجل'], website: ['Website', 'الموقع الإلكتروني'], walk_in: ['Walked in', 'حضور مباشر'], insurance: ['Insurance company', 'شركة تأمين'], other: ['Other', 'أخرى'] });
export const currencyName = (c) => ({ EGP: T('Egyptian pounds', 'الجنيه المصري'), SAR: T('Saudi riyals', 'الريال السعودي'), AED: T('UAE dirhams', 'الدرهم الإماراتي'), KWD: T('Kuwaiti dinars', 'الدينار الكويتي'), QAR: T('Qatari riyals', 'الريال القطري') }[c] || c || '');
export const moneyLine = (c) => T(`All amounts in ${currencyName(c)}`, `جميع المبالغ ب${currencyName(c)}`);
/** اسم البند حسب إشارته: ربح أو خسارة، ولو فترة كده وفترة كده يبقى «ربح (خسارة)». */
export const bySign = (v, up, down, both) => (v.every((n) => n >= 0) ? up : v.every((n) => n <= 0) ? down : both);
/** اسم أو عنوان جوه جملة بلغة تانية: بيتقرا باتجاهه هو. */
export const own = (s) => `\u2068${s}\u2069`;
export { inLang };
