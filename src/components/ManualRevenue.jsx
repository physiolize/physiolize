import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { fmtDate, money, today, personName, toLatinDigits } from '../lib/format.js';
import { useClosed } from './Closing.jsx';
import { Input, Select, Modal, Empty, useToast, ConfirmButton, firstClick } from './ui.jsx';

// فلوس دخلت العيادة من غير فاتورة مريض: تأجير غرفة، كورس، بيع منتج، تبرّع…
// بتتحسب في الإيراد وفي «المحصّل» وفي تقفيل اليوم زي أي دفعة.
export const REVENUE_METHODS = ['cash', 'card', 'instapay', 'vodafone_cash', 'bank_transfer'];

export function ManualRevenueModal({ onClose }) {
  const toast = useToast();
  const { clinic } = useApp();
  const cur = clinic?.currency || 'EGP';
  const [f, setF] = useState({ received_on: today(), amount: '', method: 'cash', description: '', received_from: '' });
  const closedIn = useClosed();
  const [err, setErr] = useState({});
  const save = () => {
    const amount = Number(toLatinDigits(f.amount));
    const e = {};
    if (!(amount > 0)) e.amount = t('required');
    if (!f.description.trim()) e.description = t('required');
    if (closedIn.month(f.received_on)) e.received_on = t('month_closed_msg');
    else if (closedIn.day(f.received_on)) e.received_on = t('day_closed_money');
    setErr(e);
    if (Object.keys(e).length || !firstClick('rev')) return;
    sync.insert('revenue_entries', {
      received_on: f.received_on, amount, method: f.method,
      description: f.description.trim(), received_from: f.received_from.trim() || null,
    });
    toast(t('manual_revenue_saved', { amount: money(amount, cur) }));
    onClose();
  };
  return (
    <Modal title={t('manual_revenue_new')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-3">
        <p className="text-caption muted">{t('manual_revenue_help')}</p>
        <Input label={t('description')} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} error={err.description} placeholder={t('manual_revenue_example')} />
        <div className="grid grid-cols-2 gap-3">
          <Input label={t('amount')} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} error={err.amount} />
          <Select label={t('method')} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}
            options={REVENUE_METHODS.map((m) => ({ value: m, label: t(`pm_${m}`) }))} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label={t('date')} type="date" max={today()} value={f.received_on} onChange={(e) => setF({ ...f, received_on: e.target.value })} error={err.received_on} />
          <Input label={t('received_from')} value={f.received_from} onChange={(e) => setF({ ...f, received_from: e.target.value })} />
        </div>
      </div>
    </Modal>
  );
}

export function ManualRevenueList({ cur }) {
  const { can } = useApp();
  const rows = useTable('revenue_entries').filter((r) => !r.deleted_at);
  // created_by هو حساب الشخص (auth.uid)، مش رقم العضوية — فبندوّر بالـ user_id.
  const staff = useTable('memberships');
  const byUser = Object.fromEntries(staff.map((m) => [m.user_id, m]));
  const closedIn = useClosed();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      {can('billing.edit') && <button type="button" className="btn-primary btn-md" onClick={() => setOpen(true)}><Plus size={18} />{t('manual_revenue_new')}</button>}
      <div className="panel overflow-x-auto">
        {rows.length ? (
          <table className="table">
            <thead><tr><th>{t('date')}</th><th>{t('description')}</th><th>{t('amount')}</th><th>{t('method')}</th><th className="hidden md:table-cell">{t('received_from')}</th><th className="hidden md:table-cell">{t('by', { name: '' }).trim()}</th><th /></tr></thead>
            <tbody>{[...rows].sort((a, b) => (b.received_on + b.created_at).localeCompare(a.received_on + a.created_at)).slice(0, 300).map((r) => (
              <tr key={r.id}>
                <td className="tabular">{fmtDate(r.received_on)}</td>
                <td className="truncate max-w-[240px]">{r.description}</td>
                <td className="tabular">{money(r.amount, cur)}</td>
                <td>{t(`pm_${r.method}`)}</td>
                <td className="hidden md:table-cell">{r.received_from || '—'}</td>
                <td className="hidden md:table-cell">{personName(byUser[r.created_by]) || '—'}</td>
                <td>{can('billing.edit') && !closedIn.day(r.received_on) && !closedIn.month(r.received_on) && (
                  <ConfirmButton className="btn-ghost btn-sm" message={t('manual_revenue_delete_confirm')}
                    onConfirm={() => sync.update('revenue_entries', r.id, { deleted_at: new Date().toISOString() })}><Trash2 size={16} aria-hidden="true" /><span className="sr-only">{t('delete')}</span></ConfirmButton>
                )}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <Empty art="billing" title={t('manual_revenue_none')} />}
      </div>
      {open && <ManualRevenueModal onClose={() => setOpen(false)} />}
    </div>
  );
}
