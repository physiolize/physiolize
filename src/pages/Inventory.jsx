import { useMemo, useState } from 'react';
import { Plus, PackagePlus, PackageMinus, ClipboardList } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { money, num, fmtDateTime, toLatinDigits, today, weekStart, dropNameCopies } from '../lib/format.js';
import { stockStats } from '../lib/stock.js';
import { PageHead, Stat, Empty, Modal, Input, useToast, firstClick } from '../components/ui.jsx';
import { nextOn } from '../lib/flags.js';
import { T } from '../next/catalog.js';

function ItemModal({ item, onClose }) {
  const toast = useToast();
  const [f, setF] = useState(() => item ? { ...dropNameCopies(item), name_ar: item.name_ar || '' } : { name_en: '', name_ar: '', category: '', unit: '', quantity: 0, reorder_level: 0, unit_cost: 0, supplier: '' });
  const [error, setError] = useState('');
  const save = () => {
    if (!f.name_en.trim() && !f.name_ar.trim()) return setError(t('required'));
    if (!firstClick('item')) return;
    const row = { name_en: f.name_en.trim() || f.name_ar.trim(), name_ar: f.name_ar.trim() || null, category: f.category || null, unit: f.unit || null,
      reorder_level: Number(f.reorder_level || 0), unit_cost: Number(f.unit_cost || 0), supplier: f.supplier || null };
    if (nextOn()) row.sale_price = f.sale_price === '' || f.sale_price == null ? null : Number(f.sale_price);
    if (item) sync.update('inventory_items', item.id, row);
    else {
      const created = sync.insert('inventory_items', { ...row, quantity: 0 });
      if (Number(f.quantity) > 0) sync.insert('inventory_movements', { item_id: created.id, change: Number(f.quantity), reason: 'received' });
    }
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={item ? t('edit') : t('new_item')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Input label={t('name_ar')} value={f.name_ar || ''} onChange={(e) => setF({ ...f, name_ar: e.target.value })} dir="rtl" error={error} />
        <Input label={t('name_en')} value={f.name_en || ''} onChange={(e) => setF({ ...f, name_en: e.target.value })} dir="ltr" />
        <Input label={t('category')} value={f.category || ''} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <Input label={t('unit')} value={f.unit || ''} onChange={(e) => setF({ ...f, unit: e.target.value })} />
        {!item && <Input label={t('in_stock')} type="number" min="0" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />}
        <Input label={t('reorder_at')} type="number" min="0" value={f.reorder_level} onChange={(e) => setF({ ...f, reorder_level: e.target.value })} />
        <Input label={t('unit_cost')} type="number" min="0" step="0.01" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} />
        {nextOn() && <Input label={T('Selling price', 'سعر البيع')} type="number" min="0" step="0.01" value={f.sale_price ?? ''} onChange={(e) => setF({ ...f, sale_price: e.target.value })} hint={T('With a price it can be sold on an invoice.', 'لو ليه سعر بيع، بيظهر في الفاتورة.')} />}
        <Input label={t('supplier')} value={f.supplier || ''} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
      </div>
    </Modal>
  );
}

function MoveModal({ item, mode, onClose }) {
  const toast = useToast();
  const { clinic } = useApp();
  const cur = clinic?.currency || 'EGP';
  const receive = mode === 'receive';
  const [qty, setQty] = useState(1);
  // سعر الوحدة متعبّي بآخر سعر شراء. لو اتكتب، الاستلام بيتسجّل مصروف لوحده
  // تحت «مشتريات المخزن» (trigger في الداتابيز) — مفيش فاتورة تتعمل بالإيد.
  const [cost, setCost] = useState(String(Number(item.unit_cost) || ''));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const have = Number(item.quantity) || 0;
  const n = Math.abs(Number(toLatinDigits(qty))) || 0;
  const c = Number(toLatinDigits(cost)) || 0;
  const save = () => {
    if (!n) return setError(t('required'));
    if (!receive && n > have) return setError(t('not_enough_stock', { n: have }));
    if (!firstClick('move')) return;
    sync.insert('inventory_movements', {
      item_id: item.id, change: receive ? n : -n, reason: receive ? 'received' : 'used', note: note.trim() || null,
      ...(receive && c > 0 ? { unit_cost: c } : {}),
    });
    toast(receive && c > 0 ? t('received_as_expense', { amount: money(n * c, cur) }) : t('saved'));
    onClose();
  };
  return (
    <Modal title={`${mode === 'receive' ? t('receive') : t('use')} · ${L(item)}`} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-3">
        <Input label={`${t('quantity')} (${item.unit || ''})`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setError(''); }}
          error={error} hint={!receive ? t('in_stock_now', { n: have }) : undefined} />
        {receive && (
          <>
            <Input label={t('unit_cost')} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)}
              hint={c > 0 ? t('receive_total_hint', { amount: money(n * c, cur) }) : t('receive_no_cost_hint')} />
            {item.supplier && <p className="text-caption muted">{t('supplier')}: {item.supplier}</p>}
          </>
        )}
        <Input label={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

// الجرد: بتعدّ الموجود فعلاً، والسيستم بيسجّل الفرق كحركة «تعديل».
// التعديل مش استهلاك، فما بيلخبطش حساب «هيخلص إمتى» ولا «استهلاك زيادة».
function CountModal({ item, onClose }) {
  const toast = useToast();
  const have = Number(item.quantity) || 0;
  const [counted, setCounted] = useState(String(have));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const n = Number(toLatinDigits(counted));
  const diff = Number.isFinite(n) ? n - have : 0;
  const save = () => {
    if (counted === '' || !Number.isFinite(n) || n < 0) return setError(t('required'));
    if (!firstClick('count')) return;
    if (diff === 0) { toast(t('count_matches')); return onClose(); }
    sync.insert('inventory_movements', { item_id: item.id, change: diff, reason: 'adjusted', note: note.trim() || t('count_note') });
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={`${t('stock_count')} · ${L(item)}`} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-3">
        <p className="text-body-s muted">{t('count_system', { n: num(have, 2), unit: item.unit || '' })}</p>
        <Input label={`${t('count_counted')} (${item.unit || ''})`} inputMode="decimal" value={counted}
          onChange={(e) => { setCounted(e.target.value); setError(''); }} error={error}
          hint={diff !== 0 && Number.isFinite(n) ? t(diff > 0 ? 'count_more' : 'count_less', { n: num(Math.abs(diff), 2) }) : undefined} />
        <Input label={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

const fmt1 = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const SEV_DOT = { alert: 'bg-bad-600', warn: 'bg-warn-600' };
const REASON_LABEL = { received: 'receive', used: 'use', adjusted: 'stock_count', expired: 'expired', sold: 'stock_sold', returned: 'stock_returned' };

export default function Inventory() {
  const { can, clinic } = useApp();
  const items = useTable('inventory_items');
  const moves = useTable('inventory_movements');
  const [edit, setEdit] = useState(null);
  const [move, setMove] = useState(null);
  const [count, setCount] = useState(null);
  const [filter, setFilter] = useState('all');
  const cur = clinic?.currency || 'EGP';
  const d = today();
  const threshold = Number(clinic?.overuse_threshold ?? 20);
  const stats = useMemo(() => stockStats(items, moves, { today: d, weekStart: weekStart(d), threshold }), [items, moves, d, threshold]);
  const statById = Object.fromEntries(stats.map((s) => [s.id, s]));
  // «قرب يخلص» = تحت الحد الأدنى، أو هيخلص خلال أسبوعين بالمعدل الحالي
  const lowList = stats.filter((s) => s.low || s.soon);
  const overList = stats.filter((s) => s.overuse);
  const value = items.reduce((s, i) => s + Number(i.quantity) * Number(i.unit_cost), 0);
  const recent = useMemo(() => [...moves].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 15), [moves]);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const shown = [...items]
    .filter((i) => filter === 'all' || (filter === 'low' ? lowList : overList).some((s) => s.id === i.id))
    // اللي محتاج انتباه فوق، والباقي بالاسم
    .sort((a, b) => ((statById[a.id]?.severity ? 0 : 1) - (statById[b.id]?.severity ? 0 : 1)) || L(a).localeCompare(L(b)));
  const FILTERS = [['all', t('filter_all'), items.length], ['low', t('low_stock'), lowList.length], ['overuse', t('filter_overuse'), overList.length]];

  return (
    <div className="rise">
      <PageHead title={t('inventory')} actions={can('inventory.edit') && <button type="button" className="btn-primary btn-md" onClick={() => setEdit('new')}><Plus size={18} />{t('new_item')}</button>} />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        <Stat label={t('stock_items')} value={items.length} />
        <Stat label={t('low_stock')} value={lowList.length} tone={lowList.length ? 'text-warn-600' : ''} />
        <Stat label={t('stock_value')} value={money(value, cur)} />
      </div>

      <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label={t('filter')}>
        {FILTERS.map(([key, label, n]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
            className={`btn-sm rounded-full px-3.5 ${filter === key ? 'btn-primary' : 'btn-secondary'}`}>
            {label} <span className="tabular opacity-80">{n}</span>
          </button>
        ))}
      </div>

      <div className="panel overflow-x-auto mb-4">
        {shown.length ? (
          <table className="table">
            <thead><tr><th>{t('item')}</th><th>{t('in_stock')}</th><th>{t('used_this_week')}</th><th className="hidden md:table-cell">{t('reorder_at')}</th><th className="hidden lg:table-cell">{t('supplier')}</th><th /></tr></thead>
            <tbody>{shown.map((i) => {
              const s = statById[i.id];
              return (
                <tr key={i.id}>
                  <td>
                    <span className="inline-flex items-center gap-2">
                      {s?.severity && <span className={`w-2 h-2 rounded-full shrink-0 ${SEV_DOT[s.severity]}`} aria-hidden="true" />}
                      {can('inventory.edit') ? <button type="button" className="hover:underline text-start" onClick={() => setEdit(i)}>{L(i)}</button> : L(i)}
                    </span>
                    {i.category && <span className="block text-caption muted">{i.category}</span>}
                  </td>
                  <td>
                    <span className={`chip ${s?.low ? 'chip-bad' : s?.soon ? 'chip-warn' : 'chip-ok'} tabular`}>{num(i.quantity, 2)} {i.unit}</span>
                    {s?.daysLeft !== null && s?.daysLeft !== undefined && (
                      <span className={`block text-caption mt-1 ${s.daysLeft <= 7 ? 'text-bad-700' : 'muted'}`}>{t('runs_out_order', { d: s.daysLeft, o: s.orderQty })}</span>
                    )}
                  </td>
                  <td className="tabular">
                    {fmt1(s?.usedWeek || 0)}
                    {s?.normalWeek !== null && s?.normalWeek !== undefined && <span className="text-caption muted"> / {t('normal_n', { n: fmt1(s.normalWeek) })}</span>}
                    {s?.overuse && <span className="chip chip-warn ms-1.5">{t('filter_overuse')}</span>}
                  </td>
                  <td className="hidden md:table-cell tabular">{num(i.reorder_level, 2)}</td>
                  <td className="hidden lg:table-cell">{i.supplier || '—'}</td>
                  <td className="whitespace-nowrap">{can('inventory.edit') && <>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setMove({ item: i, mode: 'receive' })}><PackagePlus size={16} />{t('receive')}</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setMove({ item: i, mode: 'use' })}><PackageMinus size={16} />{t('use')}</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setCount(i)}><ClipboardList size={16} />{t('stock_count')}</button>
                  </>}</td>
                </tr>);
            })}</tbody>
          </table>
        ) : items.length ? <p className="panel-pad text-body-s muted">{t('filter_none')}</p> : <Empty art="plan" />}
      </div>
      {recent.length > 0 && (
        <div className="panel panel-pad">
          <h2 className="text-title-3 title mb-3">{t('activity')}</h2>
          <ul className="space-y-1.5 text-body-s">{recent.map((m) => (
            <li key={m.id} className="flex justify-between gap-2"><span>{L(byId[m.item_id])} · {m.note || t(REASON_LABEL[m.reason] || (m.change > 0 ? 'receive' : 'use'))}</span>
              <span className={`tabular ${m.change > 0 ? 'text-ok-600' : 'text-bad-600'}`}><span className="ltr">{m.change > 0 ? '+' : ''}{num(m.change, 2)}</span> · {fmtDateTime(m.created_at)}</span></li>
          ))}</ul>
        </div>
      )}
      {edit && <ItemModal item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {move && <MoveModal item={move.item} mode={move.mode} onClose={() => setMove(null)} />}
      {count && <CountModal item={count} onClose={() => setCount(null)} />}
    </div>
  );
}
