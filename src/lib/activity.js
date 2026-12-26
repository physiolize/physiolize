// سجل النشاط بكلام الناس: «فاتورة جديدة لـ سارة محمد · 400 ج.م» بدل «أنشأ: invoices».
import { sync } from './sync.js';
import { getLang, t, hasText, L } from './i18n.js';
import { fmtDate, fmtTime, money, patientName, personName } from './format.js';

const T = (en, ar) => (getLang() === 'ar' ? ar : en);
// [الجدول، بالإنجليزي، بالعربي]
const NOUN = {
  patients: ['patient file', 'ملف مريض'], medical_history: ['medical history', 'التاريخ المرضي'], patient_files: ['patient document', 'ملف في سجل المريض'], measurements: ['measurement', 'قياس'],
  treatment_plans: ['treatment plan', 'خطة علاج'], treatment_sessions: ['session note', 'نوت جلسة'], assessments: ['assessment', 'تقييم'], discharges: ['end of treatment', 'إنهاء علاج'], note_addenda: ['addition to a note', 'إضافة على نوت'],
  appointments: ['visit', 'ميعاد'], appointment_staff: ['second therapist on a visit', 'أخصائي تاني على ميعاد'], waitlist: ['waiting list entry', 'اسم في قايمة الانتظار'], patient_contacts: ['call to a patient', 'مكالمة متابعة'], leads: ['enquiry', 'حد بيسأل'],
  booking_requests: ['online booking', 'طلب حجز من النت'], booking_settings: ['booking page', 'صفحة الحجز'], patient_links: ['family link', 'صلة قرابة'], patient_merges: ['merge of two files', 'دمج ملفين'], patient_cases: ['second condition', 'حالة تانية لمريض'],
  invoices: ['invoice', 'فاتورة'], payments: ['payment', 'دفعة'], installments: ['instalment', 'قسط'], insurance_claims: ['insurance claim', 'مطالبة تأمين'], insurance_approvals: ['insurance approval', 'موافقة تأمين'], patient_packages: ['package', 'باقة'], package_changes: ['package change', 'تعديل باقة'],
  patient_credits: ['patient credit', 'رصيد مريض'], coupons: ['coupon', 'كوبون خصم'], approval_requests: ['request to the manager', 'طلب للمدير'], cash_closings: ['drawer closing', 'قفل الدرج'], drawer_moves: ['drawer move', 'حركة على الدرج'], revenue_entries: ['other income', 'إيراد تاني'], month_closings: ['month closing', 'قفل شهر'],
  expenses: ['expense', 'مصروف'], ledger_entries: ['move in the accounts', 'حركة في الحسابات'], inventory_movements: ['stock move', 'حركة مخزن'], payroll_entries: ['salary', 'مرتب'], staff_advances: ['staff advance', 'سلفة موظف'], service_rates: ['pay per service', 'نسبة موظف في خدمة'], services: ['service or its price', 'خدمة أو سعرها'], packages: ['package on sale', 'باقة في القايمة'],
  memberships: ['staff member', 'موظف'], staff_hours: ['staff hours', 'مواعيد موظف'], staff_blocks: ['blocked time', 'وقت محجوز لموظف'], staff_attendance: ['attendance', 'حضور موظف'], clinics: ['centre settings', 'إعدادات المركز'], clinic_hours: ['opening hours', 'مواعيد المركز'], clinic_holidays: ['holiday', 'إجازة المركز'],
  resources: ['room or device', 'غرفة أو جهاز'], text_snippets: ['ready text', 'جملة جاهزة'], care_templates: ['ready plan', 'خطة جاهزة'], guardians: ['guardian', 'ولي أمر'], patient_guardians: ['guardian of a child', 'ولي أمر طفل'], consents: ['consent', 'موافقة'],
  dev_assessments: ['development test', 'اختبار نمو'], dev_assessment_results: ['development test result', 'نتيجة اختبار نمو'], classification_records: ['classification', 'تصنيف حالة'], patient_milestones: ['milestone', 'مرحلة نمو'], goals: ['goal', 'هدف علاج'], goal_reviews: ['goal review', 'مراجعة هدف'], care_plans: ['care plan', 'خطة رعاية'], care_plan_lines: ['line in a care plan', 'بند في خطة رعاية'],
};
const EXPORTS = { patients: ['the patients', 'بيانات المرضى'], invoices: ['the invoices', 'الفواتير'], expenses: ['the expenses', 'المصروفات'], payroll: ['the salaries', 'المرتبات'], attendance: ['attendance', 'الحضور والانصراف'],
  'insurance claims': ['insurance claims', 'مطالبات التأمين'], 'therapist report': ['the therapist report', 'تقرير الأخصائيين'], 'front desk report': ['the front desk report', 'تقرير الريسبشن'], 'financial reports': ['the financial reports', 'التقارير المالية'] };
const HAND_KIND = { opening: ['opening balances', 'أرصدة البداية'], put_in: ['owner put money in', 'صاحب المركز حط فلوس'], take_out: ['owner took money out', 'صاحب المركز سحب فلوس'], transfer: ['between accounts', 'تحويل بين الحسابات'], asset: ['equipment', 'جهاز'], loan_in: ['loan received', 'قرض استلمناه'], loan_out: ['loan repaid', 'سداد قرض'], bill: ['bill not paid yet', 'فاتورة علينا'], bill_paid: ['bill paid', 'سداد فاتورة'], tax: ['VAT paid', 'توريد ضريبة'], manual: ['journal entry', 'قيد يدوي'] };
const moneyOf = (lines, cur) => (Array.isArray(lines) ? money(lines.reduce((s, l) => s + Number(l.debit || 0), 0), cur) : '');
const INNER = new Set(['updated_at', 'created_at', 'id', 'clinic_id', 'number', 'receipt_number', 'permissions', 'created_by', 'branch_id', 'exercises', 'answers', 'items', 'data', 'expected', 'token', 'user_id']);

export const GROUPS = [
  ['patients', 'Patients', 'المرضى', ['patients', 'medical_history', 'patient_files', 'patient_links', 'patient_merges', 'patient_contacts', 'patient_cases', 'leads']],
  ['visits', 'Visits', 'المواعيد', ['appointments', 'appointment_staff', 'waitlist', 'booking_requests', 'staff_blocks']],
  ['notes', 'Notes and assessments', 'النوت والتقييم', ['treatment_sessions', 'assessments', 'discharges', 'treatment_plans', 'measurements', 'note_addenda']],
  ['money', 'Money', 'الفلوس', ['invoices', 'payments', 'installments', 'insurance_claims', 'patient_packages', 'package_changes', 'patient_credits', 'approval_requests', 'cash_closings', 'drawer_moves', 'revenue_entries', 'month_closings', 'expenses', 'ledger_entries', 'services', 'packages', 'coupons']],
  ['staff', 'Staff', 'الموظفين', ['memberships', 'staff_hours', 'staff_attendance', 'payroll_entries', 'staff_advances', 'service_rates']],
  ['exports', 'Downloads', 'ملفات نزلت', ['exports']],
  ['settings', 'Settings', 'الإعدادات', ['clinics', 'clinic_hours', 'clinic_holidays', 'resources', 'booking_settings', 'text_snippets', 'care_templates']],
];

const field = (col) => { const base = col.replace(/_(ar|en)$/, ''); return hasText(base) ? t(base) : hasText(col) ? t(col) : null; };

/** { text, detail, to } لسطر واحد من السجل. */
export function sentence(r, cur) {
  const c = r.changed || {}; const has = (k) => k in c; const row = sync.row(r.table_name, r.row_id) || {};
  const pid = r.table_name === 'patients' ? r.row_id : row.patient_id; const p = pid && sync.row('patients', pid); const who = p ? patientName(p) : '';
  const made = r.action === 'insert'; const gone = r.action === 'delete' || (has('deleted_at') && c.deleted_at);
  const out = (en, ar, detail, to) => ({ text: T(en, ar) + (who ? `: ${who}` : ''), detail: detail || '', to: to || (pid ? `/patients/${pid}` : null) });
  const at = r.table_name === 'appointments' && row.starts_at ? `${fmtDate(row.starts_at, 'short')} ${fmtTime(row.starts_at)}` : '';
  if (r.table_name === 'exports') { const x = EXPORTS[c.what] || [c.what, c.what]; return { text: `${T('Downloaded', 'نزّل ملف')}: ${T(x[0], x[1])}`, detail: T(`${c.rows} rows`, `${c.rows} سطر`), to: null }; }
  if (!gone) switch (r.table_name) {
    case 'patients':
      if (made) return out('New patient', 'مريض جديد');
      if (has('status')) return out(...({ discharged: ['Treatment ended', 'العلاج خلص'], on_hold: ['Put on hold', 'العلاج اتوقف مؤقتًا'], active: ['File opened again', 'الملف اتفتح تاني'] }[c.status] || ['File changed', 'تعديل ملف']));
      if (has('primary_therapist_id')) return out('Moved to another therapist', 'اتحوّل لأخصائي تاني', personName(sync.row('memberships', c.primary_therapist_id)));
      break;
    case 'appointments':
      if (made) return out('Visit booked', 'حجز ميعاد', at);
      if (has('status')) return out(...({ checked_in: ['Arrived', 'المريض وصل'], completed: ['Visit finished', 'الزيارة خلصت'], cancelled: ['Visit cancelled', 'إلغاء ميعاد'], no_show: ['Did not come', 'المريض ما جاش'], scheduled: ['Back to booked', 'الميعاد رجع محجوز'], requested: ['Asked for a visit', 'طلب ميعاد'] }[c.status] || ['Visit changed', 'تعديل ميعاد']), at);
      if (has('starts_at')) return out('Visit moved', 'نقل ميعاد', at);
      if (has('started_at')) return out('Treatment started', 'الجلسة بدأت', at);
      if (has('therapist_id')) return out('Therapist changed', 'تغيير الأخصائي', personName(sync.row('memberships', c.therapist_id)));
      if (has('reminder_sent_at') || has('confirm_sent_at')) return out('Message sent about the visit', 'رسالة عن الميعاد', at);
      break;
    case 'treatment_sessions': case 'assessments': { const n = r.table_name === 'assessments' ? ['assessment', 'تقييم'] : ['note', 'نوت']; const s = made ? row.status : c.status;
      if (['signed', 'awaiting_cosign'].includes(s)) return out(`Signed ${n[0]}`, `توقيع ${n[1]}`);
      if (s === 'cosigned') return out(`Approved ${n[0]}`, `اعتماد ${n[1]}`);
      if (s === 'draft' && has('review_comment')) return out(`Returned ${n[0]}`, `رجوع ${n[1]} للتعديل`, c.review_comment);
      return out(made ? `New ${n[0]}` : `${n[0]} changed`, made ? `${n[1]} جديد` : `تعديل ${n[1]}`); }
    case 'discharges': { const s = made ? row.status : c.status;
      return s === 'awaiting_cosign' ? out('Asked to end treatment', 'طلب إنهاء علاج') : s === 'returned' ? out('End of treatment returned', 'رجوع إنهاء العلاج', c.review_comment) : out('Treatment ended', 'إنهاء علاج', row.reason); }
    case 'invoices': { const no = row.number || ''; const to = `/invoices/${r.row_id}`;
      if (made) return out('New invoice', 'فاتورة جديدة', [no, row.total != null && money(row.total, cur)].filter(Boolean).join(' · '), to);
      if (c.status === 'void') return out('Invoice cancelled', 'إلغاء فاتورة', [no, c.void_reason].filter(Boolean).join(' · '), to);
      if (has('written_off')) return out('Debt written off', 'إعدام دين', no, to);
      if (has('status')) return out(c.status === 'paid' ? 'Invoice paid' : 'Part of an invoice paid', c.status === 'paid' ? 'فاتورة اتدفعت' : 'جزء من فاتورة اتدفع', no, to);
      break; }
    case 'payments': if (made) return out(row.kind === 'refund' ? 'Money returned' : 'Money received', row.kind === 'refund' ? 'مرتجع' : 'تحصيل', row.amount != null ? `${money(row.amount, cur)} · ${t(`pm_${row.method}`)}` : '', row.invoice_id ? `/invoices/${row.invoice_id}` : null); break;
    case 'care_templates': if (row.kind === 'test_video') return { text: T(made ? 'Video added for a test' : 'Video of a test changed', made ? 'فيديو جديد لاختبار' : 'تغيير فيديو اختبار'), detail: row.name || '', to: null }; break;
    case 'patient_packages': if (made) return out('New package', 'باقة جديدة'); if (has('sessions_used')) return out('A package session was used', 'جلسة اتخصمت من الباقة'); break;
    case 'approval_requests': { const n = row.kind === 'void' ? ['cancel an invoice', 'إلغاء فاتورة'] : ['discount', 'خصم'];
      if (made) return out(`Asked for: ${n[0]}`, `طلب ${n[1]}`, row.reason); if (has('status')) return out(...({ approved: [`Approved: ${n[0]}`, `موافقة على ${n[1]}`], refused: [`Refused: ${n[0]}`, `رفض ${n[1]}`], used: [`Used: ${n[0]}`, `الخصم اتعمل`], withdrawn: [`Withdrawn: ${n[0]}`, `سحب طلب ${n[1]}`] }[c.status] || ['Request', 'طلب']), c.decision_note); break; }
    case 'memberships': { const name = personName(row); const say = (en, ar, d) => ({ text: `${T(en, ar)}: ${name}`, detail: d || '', to: `/staff/${r.row_id}` });
      if (made) return say('New staff member', 'موظف جديد'); if (has('active')) return c.active ? say('Account back on', 'الحساب اتفتح تاني') : say('Account stopped', 'إيقاف حساب');
      if (has('permissions') || has('role_key') || has('extra_roles')) return say('Role or access changed', 'تغيير الدور أو الصلاحيات'); if (has('monthly_salary') || has('commission_value') || has('commission_percent')) return say('Pay changed', 'تغيير المرتب أو العمولة');
      if (has('user_id')) return say('Signed in for the first time', 'دخل على حسابه أول مرة'); return say('Staff details changed', 'تعديل بيانات موظف'); }
    case 'ledger_entries': { const k = HAND_KIND[row.kind]; return { text: `${T(...(made ? ['New move in the accounts', 'حركة جديدة في الحسابات'] : ['Move in the accounts changed', 'تعديل حركة في الحسابات']))}${k ? `: ${T(...k)}` : ''}`, detail: [row.note, moneyOf(row.lines, cur)].filter(Boolean).join(' · '), to: '/reports/journal' }; }
    case 'expenses': if (made) return { text: T('New expense', 'مصروف جديد'), detail: [row.description, row.amount != null && money(row.amount, cur)].filter(Boolean).join(' · '), to: '/expenses' }; break;
    case 'services': case 'packages': if (has('price')) return { text: `${T('Price changed', 'تغيير سعر')}: ${L(row)}`, detail: money(c.price, cur), to: null }; break;
    case 'cash_closings': if (made) return { text: T('Drawer closed', 'قفل الدرج'), detail: [row.closed_on && fmtDate(row.closed_on), Number(row.difference) ? `${t('difference')} ${money(row.difference, cur)}` : ''].filter(Boolean).join(' · '), to: '/billing?tab=close' };
      if (has('reopen_reason')) return { text: T('Drawer reopened', 'فتح الدرج تاني'), detail: c.reopen_reason, to: '/billing?tab=close' }; if (has('reviewed_at') || has('owner_seen_at')) return { text: T('Drawer difference reviewed', 'مراجعة فرق الدرج'), detail: c.review_note || '', to: '/billing?tab=close' }; break;
    case 'staff_attendance': return { text: `${made ? T('Clocked in', 'تسجيل حضور') : has('out_at') ? T('Clocked out', 'تسجيل انصراف') : T('Attendance corrected', 'تصحيح حضور')}: ${personName(sync.row('memberships', row.membership_id))}`, detail: c.edit_reason || '', to: null };
    default:
  }
  const n = NOUN[r.table_name] || ['record', 'بيان']; const one = row.membership_id && sync.row('memberships', row.membership_id); const what = L({ name_en: row.name_en, name_ar: row.name_ar }) || row.name || (one ? personName(one) : '');
  const fields = made || gone ? '' : [...new Set(Object.keys(c).filter((k) => !INNER.has(k)).map(field).filter(Boolean))].slice(0, 6).join(T(', ', '، '));
  return { text: `${gone ? T('Removed', 'حذف') : made ? T('Added', 'إضافة') : T('Changed', 'تعديل')} ${T(n[0], n[1])}${who || what ? `: ${who || what}` : ''}`, detail: fields, to: pid ? `/patients/${pid}` : null };
}
export const knowsTable = (name) => name === 'exports' || name in NOUN;
