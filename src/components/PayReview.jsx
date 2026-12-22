import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { fmtDate, money, personName, addMonths } from '../lib/format.js';
import { round2, isSalaryCategory } from '../lib/ledger.js';
import { Panel, Checkbox } from './ui.jsx';

const monthName = (m) => fmtDate(m).replace(/^\d+\s*/, '');

/**
 * Partners paid before the figures were put right: what they were paid against what was due.
 * Nothing here changes a paid salary. The owner settles the difference in the open month, or
 * accepts what was paid.
 */
export function PayReview({ review, rows, cur, canPay, locked, onApply }) {
  const staff = useTable('memberships');
  const shown = review.filter((r) => Math.abs(Number(r.should_be) - Number(r.paid)) >= 1);
  const open = shown.filter((r) => !r.accepted);
  const pending = rows.filter((x) => x.owedBefore && !x.paid);
  if (!open.length && !pending.length) return null;
  return (
    <Panel title={t('pay_review')} className="mb-4">
      <p className="text-body-s muted mb-3">{t('pay_review_body')}</p>
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t('month')}</th><th>{t('name')}</th><th>{t('pay_paid')}</th><th>{t('pay_due')}</th><th>{t('difference')}</th><th /></tr></thead>
          <tbody>{shown.map((r) => {
            const d = round2(Number(r.should_be) - Number(r.paid));
            return (
              <tr key={r.entry_id} className={r.accepted ? 'muted' : ''}>
                <td>{monthName(r.period_month)}</td>
                <td>{personName(staff.find((s) => s.id === r.membership_id))}</td>
                <td className="tabular">{money(r.paid, cur)}</td>
                <td className="tabular">{money(r.should_be, cur)}</td>
                <td className={`tabular ${d < 0 && !r.accepted ? 'text-bad-600' : ''}`}>{money(d, cur)}</td>
                <td>{canPay ? <Checkbox label={t('pay_accept')} checked={r.accepted} onChange={(v) => sync.update('payroll_entries', r.entry_id, { commission_accepted: v })} /> : r.accepted && t('pay_accept')}</td>
              </tr>);
          })}
          </tbody>
        </table>
      </div>
      {pending.map((x) => (
        <div key={x.r.membership_id} className="flex flex-wrap items-center justify-between gap-2 mt-3">
          <span className="text-body">{t(x.owedBefore < 0 ? 'pay_over' : 'pay_under', { name: personName(x.r), amount: money(Math.abs(x.owedBefore), cur) })}</span>
          {canPay && !locked && x.fits !== x.correction && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => onApply(x.r.membership_id, x.fits)}>{t('pay_settle', { amount: money(x.fits, cur) })}</button>
          )}
        </div>
      ))}
    </Panel>
  );
}

/** Salaries typed again as an expense come off the profit twice. Only the owner knows which are the same money. */
export function SalaryExpenses({ month, cur }) {
  const { can } = useApp();
  const cats = useTable('expense_categories');
  const entries = useTable('payroll_entries');
  const ids = new Set(cats.filter(isSalaryCategory).map((c) => c.id));
  const rows = useTable('expenses').filter((e) => !e.deleted_at && ids.has(e.category_id) && e.spent_on >= month && e.spent_on < addMonths(month, 1));
  if (!can('expenses.view') || !rows.length || !entries.some((e) => e.paid_on)) return null;
  return (
    <Panel title={t('salary_expenses')} className="mb-4">
      <p className="text-body-s muted mb-3">{t('salary_expenses_body')}</p>
      <ul className="space-y-2">{rows.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
          <Checkbox label={`${fmtDate(e.spent_on)} · ${e.description || e.paid_to || t('expenses')}`} checked={e.payroll_covered} disabled={!can('expenses.edit')}
            onChange={(v) => sync.update('expenses', e.id, { payroll_covered: v })} />
          <span className="tabular">{money(e.amount, cur)}</span>
        </li>))}
      </ul>
    </Panel>
  );
}
