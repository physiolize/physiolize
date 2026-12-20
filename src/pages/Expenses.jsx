import { useMemo, useState } from 'react';
import { Plus, Download } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { money, fmtDate, today, monthStart, addMonths, downloadCsv } from '../lib/format.js';
import { PageHead, Stat, Empty, Modal, Input, Select, useToast, firstClick } from '../components/ui.jsx';

function ExpenseModal({ expense, onClose }) {
  const cats = useTable('expense_categories');
  const toast = useToast();
  const [f, setF] = useState(() => expense ? { ...expense } : { category_id: cats[0]?.id || '', spent_on: today(), amount: '', description: '', paid_to: '' });
  const [error, setError] = useState('');
  const save = () => {
    if (!Number(f.amount) || Number(f.amount) <= 0) return setError(t('required'));
    if (!firstClick('expense')) return;
    const row = { category_id: f.category_id || null, spent_on: f.spent_on, amount: Number(f.amount), description: f.description?.trim() || null, paid_to: f.paid_to?.trim() || null };
    if (expense) sync.update('expenses', expense.id, row); else sync.insert('expenses', row);
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={expense ? t('edit') : t('new_expense')} onClose={onClose}
      footer={<>
        {expense && <button type="button" className="btn-danger btn-md me-auto" onClick={() => { sync.softDelete('expenses', expense.id); onClose(); }}>{t('remove')}</button>}
        <button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button>
      </>}>
      <div className="grid grid-cols-2 gap-3">
        <Select label={t('category')} value={f.category_id || ''} onChange={(e) => setF({ ...f, category_id: e.target.value })} options={cats.map((c) => ({ value: c.id, label: L(c) }))} />
        <Input label={t('date')} type="date" value={f.spent_on} onChange={(e) => setF({ ...f, spent_on: e.target.value })} />
        <Input label={t('amount')} type="number" min="0" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} error={error} />
        <Input label={t('paid_to')} value={f.paid_to || ''} onChange={(e) => setF({ ...f, paid_to: e.target.value })} />
        <Input label={t('description')} value={f.description || ''} onChange={(e) => setF({ ...f, description: e.target.value })} className="col-span-2" />
      </div>
    </Modal>
  );
}

export default function Expenses() {
  const { can, clinic } = useApp();
  const expenses = useTable('expenses');
  const cats = useTable('expense_categories');
  const [month, setMonth] = useState(monthStart());
  const [edit, setEdit] = useState(null);
  const cur = clinic?.currency || 'EGP';
  const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
  const rows = useMemo(() => expenses.filter((e) => e.spent_on >= month && e.spent_on < addMonths(month, 1)).sort((a, b) => b.spent_on.localeCompare(a.spent_on)), [expenses, month]);
  const total = rows.reduce((s, e) => s + Number(e.amount), 0);
  const byCat = {};
  for (const e of rows) byCat[e.category_id] = (byCat[e.category_id] || 0) + Number(e.amount);
  return (
    <div className="rise">
      <PageHead title={t('expenses')} actions={<>
        <input type="month" className="field w-auto" value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} aria-label={t('month')} />
        <button type="button" className="btn-secondary btn-md" onClick={() => downloadCsv(`expenses-${month.slice(0, 7)}.csv`, [['Date', 'Category', 'Amount', 'Paid to', 'Description'], ...rows.map((e) => [e.spent_on, catById[e.category_id]?.name_en, e.amount, e.paid_to, e.description])])}><Download size={16} />{t('export_csv')}</button>
        {can('expenses.edit') && <button type="button" className="btn-primary btn-md" onClick={() => setEdit('new')}><Plus size={18} />{t('new_expense')}</button>}
      </>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label={t('total')} value={money(total, cur)} />
        {Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => <Stat key={k} label={L(catById[k]) || '—'} value={money(v, cur)} />)}
      </div>
      <div className="panel overflow-x-auto">
        {rows.length ? (
          <table className="table">
            <thead><tr><th>{t('date')}</th><th>{t('category')}</th><th>{t('description')}</th><th>{t('paid_to')}</th><th>{t('amount')}</th></tr></thead>
            <tbody>{rows.map((e) => (
              <tr key={e.id} className={can('expenses.edit') ? 'row-link' : ''} onClick={() => can('expenses.edit') && setEdit(e)}>
                <td className="tabular">{fmtDate(e.spent_on)}</td><td>{L(catById[e.category_id])}</td><td>{e.description || '—'}</td><td>{e.paid_to || '—'}</td><td className="tabular">{money(e.amount, cur)}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <Empty art="billing" />}
      </div>
      {edit && <ExpenseModal expense={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
