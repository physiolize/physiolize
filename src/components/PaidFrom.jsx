// المرتب أو السلفة اتدفعوا منين. «من الدرج» بيسجّل حركة الدرج لوحده، عشان العدّ آخر اليوم يطلع مظبوط.
import { useApp } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { today } from '../lib/format.js';
import { useClosed } from './Closing.jsx';
import { Select } from './ui.jsx';

const SOURCES = ['cash_outside', 'cash', 'bank_transfer', 'instapay', 'vodafone_cash'];
export function PaidFrom({ value, onChange }) {
  const { can } = useApp(); const shut = useClosed().day(today()); const list = SOURCES.filter((m) => m !== 'cash' || (can('billing.edit') && !shut));
  return <Select label={t('paid_from')} value={list.includes(value) ? value : 'cash_outside'} onChange={(e) => onChange(e.target.value)} options={list.map((m) => ({ value: m, label: t(m === 'cash' ? 'paid_from_drawer' : m === 'cash_outside' ? 'paid_outside_drawer' : `pm_${m}`) }))} />;
}
/** الكاش خرج من الدرج: حركة باسمها. */
export const outOfDrawer = (reason, amount, note) => amount > 0 && sync.insert('drawer_moves', { moved_on: today(), direction: 'out', reason, amount, note: note || null });
