// حسابات مشتركة بين شاشة المحاسب والمدير وصاحب المركز
import { useMemo } from 'react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { incomeRows, sumBetween } from '../../lib/income.js';
import { addDays, addMonths, localDateOf, monthStart, today } from '../../lib/format.js';
import { isSalaryCategory, openShortages, patientDueOn, round2 } from '../../lib/ledger.js';
import { inBranch } from '../../lib/branch.js';
import { useUnbilled } from '../under.js';
import { priceFor } from './day.jsx';

export function useMoney() {
  const { me, can, prefs } = useApp(); const look = useLookups(); const payments = useTable('payments'); const revenue = useTable('revenue_entries'); const invoices = useTable('invoices'); const claims = useTable('insurance_claims'); const closings = useTable('cash_closings');
  const unbilled = useUnbilled();
  return useMemo(() => {
    const d = today(); const rows = incomeRows(payments, revenue).filter((r) => r.method !== 'insurance'); const live = invoices.filter((i) => inBranch(i) && !['void', 'draft'].includes(i.status));
    const dayIncome = sumBetween(rows, d, d); const week = addDays(d, -7); const hm = new Date().toTimeString().slice(0, 5);
    // نفس اليوم الأسبوع اللي فات لحد نفس الساعة، عشان المقارنة تبقى عادلة
    const lastWeek = round2(payments.filter((p) => !p.deleted_at && p.method !== 'insurance' && localDateOf(p.paid_at) === week && new Date(p.paid_at).toTimeString().slice(0, 5) <= hm).reduce((s, p) => s + (p.kind === 'refund' ? -1 : 1) * Number(p.amount), 0));
    const owed = {}; for (const i of live) { const due = patientDueOn(i, payments); if (due > 0.004) { const o = (owed[i.patient_id] ||= { id: i.patient_id, due: 0, since: i.issued_on, n: 0 }); o.due = round2(o.due + due); o.n++; if (i.issued_on < o.since) o.since = i.issued_on; } }
    const debts = Object.values(owed).sort((a, b) => a.since.localeCompare(b.since)); const old = debts.filter((x) => x.since < addDays(d, -30));
    const worth = (list) => round2(list.reduce((s, a) => s + priceFor(a, look).patient, 0));
    const claimed = new Set(claims.filter((c) => !c.deleted_at).map((c) => c.invoice_id)); const ready = claims.filter((c) => !c.deleted_at && c.status === 'pending'); const missing = live.filter((i) => Number(i.insurer_share) > 0 && !claimed.has(i.id) && i.issued_on >= addDays(d, -120));
    const m0 = monthStart(d); const before = addMonths(m0, -1); const sameDay = addDays(before, Number(d.slice(8)) - 1);
    return { income: dayIncome, lastWeek, debts, old, unbilled, worth, ready, missing, shortages: openShortages(closings, { me, can }),
      byMethod: rows.filter((r) => r.day === d).reduce((m, r) => ({ ...m, [r.method]: round2((m[r.method] || 0) + r.amount) }), {}), month: sumBetween(rows, m0, d), monthBefore: sumBetween(rows, before, sameDay < m0 ? sameDay : addDays(m0, -1)), closedToday: closings.find((c) => c.closed_on === d && !c.deleted_at) };
  }, [payments, revenue, invoices, unbilled, claims, closings, look, me, can, prefs.branch]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** شهر كامل: داخل، ومصروفات من غير المرتبات، والباقي قبل المرتبات. */
export function useMonthMoney(month) {
  const { can } = useApp(); const payments = useTable('payments'); const revenue = useTable('revenue_entries'); const expenses = useTable('expenses'); const cats = useTable('expense_categories'); const seesOut = can('expenses.view');
  return useMemo(() => {
    const end = addDays(addMonths(month, 1), -1); const to = end < today() ? end : today(); const rows = incomeRows(payments, revenue).filter((r) => r.day >= month && r.day <= to); const salary = new Set(cats.filter(isSalaryCategory).map((c) => c.id));
    const spent = expenses.filter((e) => !e.deleted_at && e.spent_on >= month && e.spent_on <= to && !salary.has(e.category_id)); const add = (list, key) => list.reduce((m, r) => ({ ...m, [key(r)]: round2((m[key(r)] || 0) + Number(r.amount)) }), {});
    const income = round2(rows.reduce((s, r) => s + r.amount, 0)); const out = seesOut ? round2(spent.reduce((s, e) => s + Number(e.amount), 0)) : null;
    return { income, out, rest: out === null ? null : round2(income - out), byMethod: add(rows, (r) => r.method), byCat: add(spent, (e) => e.category_id || '') };
  }, [payments, revenue, expenses, cats, month, seesOut]);
}
