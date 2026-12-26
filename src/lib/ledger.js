// حساب الفاتورة في مكان واحد: مدفوع كام، اتشال كام بمرتجع، وباقي كام.
// نفس حساب السيرفر (app.invoice_credit)، فأي شاشة بتعرض «متبقي» تاخده من هنا.
import { INVOICE_STATUS, label, tone } from './labels.js';
import { t } from './i18n.js';

export const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
export const signedAmount = (p) => (p.kind === 'refund' ? -Number(p.amount) : Number(p.amount));
const byPatient = (p) => p.method !== 'insurance' && !p.claim_id;
const on = (invoice, payments) => payments.filter((p) => p.invoice_id === invoice.id && !p.deleted_at);
const sum = (rows) => rows.reduce((s, p) => s + signedAmount(p), 0);

export const paidOn = (invoiceId, payments) => round2(sum(on({ id: invoiceId }, payments)));

/** اللي اتشال من الفاتورة بمرتجع. لو المريض دفع تاني، اللي دفعه بيرجع يتحسب. */
export function creditOn(invoice, payments) {
  const mine = on(invoice, payments);
  const refunds = mine.filter((p) => p.kind === 'refund' && p.refund_kind !== 'redo').reduce((s, p) => s + Number(p.amount), 0);
  // دين اتعدم بيتشال من المتبقي زي المرتجع بالظبط
  const gone = Number(invoice.written_off || 0);
  return round2(Math.max(0, Math.min(refunds, Number(invoice.patient_share) - gone - sum(mine.filter(byPatient)))) + gone);
}
export const dueOn = (invoice, payments) => round2(Number(invoice.total) - creditOn(invoice, payments) - paidOn(invoice.id, payments));
export const patientDueOn = (invoice, payments) => round2(Number(invoice.patient_share) - creditOn(invoice, payments)
  - sum(on(invoice, payments).filter(byPatient)));

/** «مدفوعة» على فاتورة رجعت فلوسها كلها بتلخبط، فبتتكتب باسمها. */
export function invoiceStatus(invoice, payments) {
  if (invoice.status !== 'void' && Number(invoice.written_off) > 0) return { tone: 'grey', label: t('inv_written_off') };
  if (invoice.status !== 'void' && creditOn(invoice, payments) > 0 && paidOn(invoice.id, payments) <= 0) return { tone: 'grey', label: t('inv_refunded') };
  return { tone: tone(INVOICE_STATUS, invoice.status), label: label(INVOICE_STATUS, invoice.status) };
}

/** صافي مرتب متسجّل، بعد كل الإضافات والخصومات. */
export const entryNet = (e) => round2(Number(e.base_salary || 0) + Number(e.commission || 0) + Number(e.bonus || 0)
  + Number(e.correction || 0) - Number(e.deductions || 0) - Number(e.advance_deduction || 0));

export const isSalaryCategory = (c) => !!c && (/^salar/i.test(c.name_en || '') || (c.name_ar || '').includes('مرتبات'));

/** فرق الشهور القديمة لكل شخص: المستحق ناقص اللي اتصرف، ناقص اللي اتسوّى قبل كده. */
export function priorBalance(review, entries, membershipId, exceptEntryId) {
  const diff = review.filter((r) => r.membership_id === membershipId && !r.accepted).reduce((s, r) => s + Number(r.should_be) - Number(r.paid), 0);
  const settled = entries.filter((e) => e.membership_id === membershipId && !e.deleted_at && e.id !== exceptEntryId).reduce((s, e) => s + Number(e.correction || 0), 0);
  const v = round2(diff - settled);
  return Math.abs(v) < 1 ? 0 : v;
}

/** المتوقع في الدرج: افتتاحي + كاش دخل − كاش خرج. */
export function drawerExpected({ opening = 0, income = 0, spent = 0, movedIn = 0, movedOut = 0 }) {
  return round2(Number(opening) + income - spent + movedIn - movedOut);
}
export function lastLeft(closings, day) {
  const last = closings.filter((c) => !c.deleted_at && c.closed_on < day).sort((a, b) => b.closed_on.localeCompare(a.closed_on))[0];
  return Number(last?.left_in_drawer || 0);
}

/** فروق الدرج اللي لسه محدش بصّ عليها. لصاحب المركز: لحد ما هو يشوفها. للمحاسب والمدير: لحد ما حد يراجعها. */
export function openShortages(closings, { me, can }) {
  if (!me?.is_owner && !can('staff.manage') && !can('reports.financial')) return [];
  const from = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  return closings.filter((c) => !c.deleted_at && Number(c.difference) !== 0 && c.difference != null && c.closed_on >= from && c.reviewed_at !== undefined && (me?.is_owner ? !c.owner_seen_at : !c.reviewed_at))
    .sort((a, b) => b.closed_on.localeCompare(a.closed_on));
}
