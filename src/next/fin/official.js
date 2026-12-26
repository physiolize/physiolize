// بيانات المنشأة الرسمية وترويسة التقرير، للورق وملف الإكسل.
// اسم المنشأة وتاريخ القايمة وعملتها لازم يظهروا (معيار المحاسبة المصري رقم 1، فقرة 51)، ورقم السجل التجاري ومكتبه (قانون 34 لسنة 1976، مادة 5)،
// ورقم التسجيل الضريبي (قانون 206 لسنة 2020، مادة 26) على مطبوعات المنشأة. البيان اللي مش مكتوب ما بيظهرش مكانه فاضي.
import { L, getLang } from '../../lib/i18n.js';
import { T } from '../catalog.js';
import { currencyName, day, dayLine, periodLine } from './words.js';

export const FORMS = [['sole', 'Sole proprietorship', 'منشأة فردية'], ['general', 'General partnership', 'شركة تضامن'], ['limited', 'Limited partnership', 'شركة توصية بسيطة'], ['llc', 'Limited liability company', 'شركة ذات مسؤولية محدودة'], ['opc', 'One-person company', 'شركة الشخص الواحد'], ['joint', 'Joint stock company', 'شركة مساهمة']];
export const formName = (k) => { const r = FORMS.find((f) => f[0] === k); return r ? T(r[1], r[2]) : ''; };
/** بيانات المنشأة بلغة التقرير. اللي مش مكتوب بالإنجليزي بيطلع زي ما هو مكتوب بالعربي، والاسم القانوني لو مش مكتوب يبقى اسم المركز. */
export function legalOf(clinic) {
  const l = { ...clinic?.legal, address: clinic?.address }; const pick = (k) => (getLang() === 'ar' ? l[k] || l[`${k}_en`] : l[`${k}_en`] || l[k]) || '';
  return { name: pick('name') || L(clinic), form: formName(l.form), register: l.register_no || '', office: pick('register_office'), tax: clinic?.tax_registration_number || '', taxOffice: pick('tax_office'), licence: l.licence_no || '', owner: pick('owner'), manager: pick('manager'), accountant: pick('accountant'), auditor: pick('auditor'), auditorNo: l.auditor_no || '', address: pick('address'), phone: clinic?.phone || '', email: clinic?.email || '' };
}
/** أرقام المنشأة الرسمية، كل رقم باسمه. */
export const numbersOf = (g) => [g.register && [T('Commercial register no.', 'سجل تجاري رقم'), g.register, g.office && T(`(${g.office} office)`, `(مكتب ${g.office})`)], g.tax && [T('Tax registration no.', 'رقم التسجيل الضريبي'), g.tax, g.taxOffice && `(${g.taxOffice})`], g.licence && [T('Ministry of Health licence no.', 'ترخيص وزارة الصحة رقم'), g.licence]].filter(Boolean);
export const missingIn = (g) => [!g.form && T('legal form', 'الشكل القانوني'), !g.register && T('commercial register number', 'رقم السجل التجاري'), !g.tax && T('tax registration number', 'رقم التسجيل الضريبي'), !g.licence && T('licence number', 'رقم الترخيص')].filter(Boolean);
/** «في 26 ديسمبر 2026» لقايمة في يوم، و«عن الفترة من … إلى …» لقايمة عن فترة. */
export const spanOf = (r, x, out) => (out?.span ? periodLine(out.span.from, out.span.to) : r.period === 'on' ? dayLine(x.day) : periodLine(x.from, x.to));
export const amountsIn = (c) => T(`All amounts are in ${currencyName(c)}`, `جميع المبالغ ب${currencyName(c)}`);
export const BRACKETS = () => T('Figures in brackets are deductions or negative amounts.', 'الأرقام بين قوسين مخصومة أو سالبة.');
export const SAMPLE = () => T('Sample data of an example centre. Not real figures.', 'بيانات تجريبية لمركز غير حقيقي');
/** مين مسؤول عن القايمة، من غير ما نقول إنها اتراجعت. */
export const standing = (set, plain) => (plain ? T('This statement is extracted from the records of the entity and is the responsibility of its management.', 'هذا البيان مستخرج من سجلات المنشأة وعلى مسؤولية إدارتها.') : T(`${set ? 'These statements are' : 'This report is'} extracted from the accounting records of the entity and ${set ? 'are' : 'is'} the responsibility of its management. ${set ? 'They are' : 'It is'} not audited unless signed and stamped by an auditor.`, set ? 'هذه القوائم مستخرجة من السجلات المحاسبية للمنشأة وعلى مسؤولية إدارتها، ولا تُعد مُراجَعة إلا بتوقيع مراقب الحسابات وختمه.' : 'هذا التقرير مستخرج من السجلات المحاسبية للمنشأة وعلى مسؤولية إدارتها، ولا يُعد مُراجَعًا إلا بتوقيع مراقب الحسابات وختمه.'));
const CODE = { activity: 'ST', pnl: 'PL', sheet: 'FP', cash: 'CF', trial: 'TB', journal: 'GJ', ledger: 'GL', equity: 'EQ', set: 'FS' };
/** رقم مرجعي بيتكتب على التقرير: نوعه ووقت إصداره. */
export const refOf = (key, at = new Date()) => { const p = (n) => String(n).padStart(2, '0'); return `${CODE[key] || key.slice(0, 3).toUpperCase()}-${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}`; };
export const issued = (iso, at = new Date()) => `${day(iso)}${T(', ', '، ')}${new Intl.DateTimeFormat(T('en-GB', 'ar-EG-u-nu-latn'), { hour: 'numeric', minute: '2-digit' }).format(at)}`;
/** اللي بيوقّعوا: مين أعد، ومين راجع، ومين اعتمد. */
export const signers = (g, plain) => [[T('Prepared by', 'إعداد'), ...(plain ? [T('Employee in charge', 'الموظف المختص'), ''] : [T('Accountant', 'المحاسب'), g.accountant])], [T('Reviewed by', 'مراجعة'), T('Manager', 'المدير المسؤول'), g.manager], [T('Approved by', 'اعتماد'), T('Owner or legal representative', 'صاحب المنشأة أو من يمثلها'), g.owner]];
