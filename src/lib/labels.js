import { t, getLang } from './i18n.js';

export const PATIENT_STATUS = {
  active: ['ok', 'status_active'],
  on_hold: ['warn', 'status_on_hold'],
  discharged: ['grey', 'status_discharged'],
};
export const APPT_STATUS = {
  requested: ['accent', 'appt_requested'],
  scheduled: ['brand', 'appt_scheduled'],
  checked_in: ['warn', 'appt_checked_in'],
  completed: ['ok', 'appt_completed'],
  cancelled: ['grey', 'appt_cancelled'],
  no_show: ['bad', 'appt_no_show'],
};
export const NOTE_STATUS = {
  draft: ['grey', 'draft'],
  signed: ['ok', 'signed'],
  awaiting_cosign: ['warn', 'awaiting_cosign'],
  cosigned: ['ok', 'cosigned'],
};
export const INVOICE_STATUS = {
  draft: ['grey', 'inv_draft'],
  issued: ['warn', 'inv_issued'],
  partially_paid: ['warn', 'inv_partially_paid'],
  paid: ['ok', 'inv_paid'],
  void: ['grey', 'inv_void'],
};
export const CLAIM_STATUS = {
  pending: ['grey', 'claim_pending'],
  submitted: ['brand', 'claim_submitted'],
  approved: ['ok', 'claim_approved'],
  partially_approved: ['warn', 'claim_partially_approved'],
  rejected: ['bad', 'claim_rejected'],
  paid: ['ok', 'claim_paid'],
};
export const PAYMENT_METHODS = ['cash', 'card', 'instapay', 'vodafone_cash', 'bank_transfer', 'insurance', 'installment'];
export const VISIT_KINDS = ['assessment', 'treatment', 'review', 'home_visit', 'video'];
export const FILE_KINDS = ['xray', 'mri', 'lab', 'report', 'photo_before', 'photo_after', 'consent', 'other'];

export const CONDITION_TYPES = [
  ['musculoskeletal', 'Musculoskeletal', 'العظام والعضلات'],
  ['neurological', 'Neurological', 'الأعصاب'],
  ['sports', 'Sports injury', 'إصابات رياضية'],
  ['post_surgical', 'Post-surgical', 'ما بعد الجراحة'],
  ['pediatric', 'Paediatric', 'الأطفال'],
  ['womens_health', 'Women\'s health', 'صحة المرأة'],
];
export const CONDITION_GROUPS = [
  ['Spine', 'العمود الفقري'], ['Shoulder', 'الكتف'], ['Knee', 'الركبة'], ['Hip', 'الحوض والفخذ'],
  ['Foot and ankle', 'القدم والكاحل'], ['Elbow and hand', 'الكوع واليد'], ['Neurological', 'الأعصاب'],
  ['Sports', 'رياضية'], ['Paediatric', 'الأطفال'], ['Women\'s health', 'صحة المرأة'], ['Other', 'أخرى'],
];
export const conditionGroupLabel = (v) => {
  const g = CONDITION_GROUPS.find((x) => x[0] === v);
  return g ? (getLang() === 'ar' ? g[1] : g[0]) : v || '—';
};
export const conditionTypeLabel = (v) => {
  const g = CONDITION_TYPES.find((x) => x[0] === v);
  return g ? (getLang() === 'ar' ? g[2] : g[1]) : v || '—';
};

export const COUNTRIES = [
  ['EG', 'Egypt', 'مصر', 'EGP'], ['SA', 'Saudi Arabia', 'السعودية', 'SAR'], ['AE', 'United Arab Emirates', 'الإمارات', 'AED'],
  ['KW', 'Kuwait', 'الكويت', 'KWD'], ['QA', 'Qatar', 'قطر', 'QAR'], ['BH', 'Bahrain', 'البحرين', 'BHD'], ['OM', 'Oman', 'عُمان', 'OMR'],
];
export const CURRENCIES = ['EGP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'USD'];

export const label = (map, v) => (map[v] ? t(map[v][1]) : v);
export const tone = (map, v) => (map[v] ? map[v][0] : 'grey');

// Screens a person can land on after signing in.
export const HOME_ROUTES = [
  ['/dashboard', 'nav_dashboard'], ['/today', 'nav_today'], ['/schedule', 'nav_schedule'],
  ['/patients', 'nav_patients'], ['/billing', 'nav_billing'],
];
