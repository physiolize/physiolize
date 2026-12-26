import { useEffect, useMemo, useState } from 'react';
import { HandCoins, ShieldCheck } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';
import { personName, money, fmtDate, fmtDateTime } from '../lib/format.js';
import { nextOn } from '../lib/flags.js';
import { Empty, Modal, Select, Input, useToast } from './ui.jsx';
import { PaidFrom, outOfDrawer } from './PaidFrom.jsx';

/** Who may hand one out: whoever runs the staff, or whoever runs the money. */
export function canGiveAdvance(can) {
  return can('staff.manage') || (can('payroll.view') && can('expenses.edit'));
}

function GiveAdvanceModal({ onClose }) {
  const { clinicId, me } = useApp();
  const staff = useTable('memberships');
  const toast = useToast();
  const [memberId, setMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [repayKind, setRepayKind] = useState('instalments');
  const [instalment, setInstalment] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [from, setFrom] = useState('cash_outside');

  const save = () => {
    const amt = Number(amount);
    const inst = Number(instalment);
    if (!memberId || !(amt > 0)) return setError(t('required'));
    if (repayKind === 'instalments' && !(inst > 0)) return setError(t('advance_needs_instalment'));
    if (repayKind === 'instalments' && inst > amt) return setError(t('advance_instalment_too_big'));
    sync.insert('staff_advances', {
      id: crypto.randomUUID(), clinic_id: clinicId, membership_id: memberId,
      amount: amt, repay_kind: repayKind,
      instalment_amount: repayKind === 'instalments' ? inst : 0,
      note: note.trim() || null, author_id: me?.id || null, ...(nextOn() ? { paid_from: from } : {}),
    });
    if (nextOn() && from === 'cash') outOfDrawer('advance', amt);
    toast(t('advance_given'));
    onClose();
  };

  return (
    <Modal title={t('give_advance')} onClose={onClose}
      footer={<>
        <button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button>
      </>}>
      <div className="space-y-4">
        <Select label={t('staff_member')} value={memberId} onChange={(e) => setMemberId(e.target.value)}
          placeholder="—"
          options={staff.filter((m) => m.active).map((m) => ({ value: m.id, label: personName(m) }))} />
        <Input label={t('amount')} type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Select label={t('advance_repay')} value={repayKind} onChange={(e) => setRepayKind(e.target.value)}
          options={[
            { value: 'instalments', label: t('advance_instalments') },
            { value: 'full_next', label: t('advance_full_next') },
          ]} />
        {repayKind === 'instalments' && (
          <Input label={t('advance_instalment')} type="number" min="1" value={instalment}
            hint={t('advance_instalment_hint')} onChange={(e) => setInstalment(e.target.value)} />
        )}
        {nextOn() && <PaidFrom value={from} onChange={setFrom} />}
        <Input label={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="text-caption muted flex items-start gap-1.5">
          <ShieldCheck size={14} className="shrink-0 mt-0.5" />
          {t('advance_will_notify')}
        </p>
        {error && <p className="error-text">{error}</p>}
      </div>
    </Modal>
  );
}

/** The same button wherever money or staff are handled. */
export function GiveAdvanceButton({ className = 'btn-secondary btn-md' }) {
  const { can } = useApp();
  const [open, setOpen] = useState(false);
  if (!canGiveAdvance(can)) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <HandCoins size={16} />{t('give_advance')}
      </button>
      {open && <GiveAdvanceModal onClose={() => setOpen(false)} />}
    </>
  );
}

/** Advances as a money record: when it went out, to whom, and whether it was confirmed. */
export function AdvancesList({ cur }) {
  const advances = useTable('staff_advances');
  const staff = useTable('memberships');
  const rows = useMemo(() => advances
    .filter((a) => !a.deleted_at)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), [advances]);

  if (!rows.length) return <Empty title={t('no_advances')} />;
  return (
    <div className="panel overflow-x-auto">
      <table className="table">
        <thead><tr>
          <th>{t('given_at')}</th><th>{t('staff_member')}</th><th>{t('amount')}</th>
          <th>{t('advance_repay')}</th><th>{t('received_confirmed')}</th><th>{t('notes')}</th>
        </tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.id}>
            <td className="tabular">{fmtDateTime(a.created_at)}</td>
            <td>{personName(staff.find((m) => m.id === a.membership_id))}</td>
            <td className="tabular">{money(a.amount, cur)}</td>
            <td className="text-body-s">
              {a.repay_kind === 'full_next'
                ? t('advance_full_next')
                : `${t('advance_instalments')} · ${money(a.instalment_amount, cur)}`}
            </td>
            <td>
              {a.acknowledged_at
                ? <span className="chip chip-ok">{fmtDateTime(a.acknowledged_at)}</span>
                : <span className="chip chip-warn">{t('awaiting_receipt')}</span>}
            </td>
            <td className="text-body-s muted">{a.note || '—'}</td>
          </tr>))}
        </tbody>
        <tfoot><tr>
          <td colSpan={2} className="text-end text-label">{t('total')}</td>
          <td className="tabular text-label title">{money(rows.reduce((s, a) => s + Number(a.amount), 0), cur)}</td>
          <td colSpan={3} />
        </tr></tfoot>
      </table>
    </div>
  );
}

/**
 * The person's own advances, waiting to be confirmed. This is the whole point
 * of the feature: a deduction the person it comes out of cannot see is a
 * deduction anybody could have invented.
 */
export function MyAdvancesNotice() {
  const { clinicId, clinic, me } = useApp();
  const [rows, setRows] = useState([]);
  const toast = useToast();
  const cur = clinic?.currency || 'EGP';

  const load = useMemo(() => () => {
    supabase.rpc('my_advances').then(({ data }) => {
      if (data) setRows(data.filter((a) => a.clinic_id === clinicId && !a.acknowledged_at));
    });
  }, [clinicId]);
  useEffect(() => { load(); }, [load]);

  const confirm = async (a) => {
    const { error } = await supabase.from('staff_advances')
      .update({ acknowledged_at: new Date().toISOString(), acknowledged_by: me?.id })
      .eq('id', a.id);
    if (error) return toast(error.message, 'bad');
    toast(t('receipt_confirmed'));
    load();
  };

  if (!rows.length) return null;
  return (
    <div className="panel panel-pad mb-4 border-s-4 border-accent-600 no-print">
      <div className="flex items-center gap-2 mb-1">
        <HandCoins size={17} className="text-accent-600" />
        <h2 className="text-title-3 title">{t('advance_for_you')}</h2>
      </div>
      <p className="text-body-s muted mb-3">{t('advance_for_you_note')}</p>
      <ul className="space-y-2">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3">
            <span className="text-label title tabular">{money(a.amount, cur)}</span>
            <span className="text-body-s muted">{fmtDate(a.given_on)}</span>
            <span className="text-body-s muted">
              {a.repay_kind === 'full_next'
                ? t('advance_full_next')
                : `${t('advance_instalments')} · ${money(a.instalment_amount, cur)}`}
            </span>
            {a.note && <span className="text-body-s muted">{a.note}</span>}
            <button type="button" className="btn-primary btn-sm" onClick={() => confirm(a)}>
              {t('confirm_receipt')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
