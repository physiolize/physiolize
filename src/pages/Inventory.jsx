import { useMemo, useState } from 'react';
import { Plus, PackagePlus, PackageMinus, AlertTriangle } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { money, num, fmtDateTime, toLatinDigits } from '../lib/format.js';
import { PageHead, Stat, Empty, Modal, Input, useToast, firstClick } from '../components/ui.jsx';

function ItemModal({ item, onClose }) {
  const toast = useToast();
  const [f, setF] = useState(() => item ? { ...item } : { name_en: '', name_ar: '', category: '', unit: '', quantity: 0, reorder_level: 0, unit_cost: 0, supplier: '' });
  const [error, setError] = useState('');
  const save = () => {
    if (!f.name_en.trim() && !f.name_ar.trim()) return setError(t('required'));
    if (!firstClick('item')) return;
    const row = { name_en: f.name_en.trim() || f.name_ar.trim(), name_ar: f.name_ar.trim() || null, category: f.category || null, unit: f.unit || null,
      reorder_level: Number(f.reorder_level || 0), unit_cost: Number(f.unit_cost || 0), supplier: f.supplier || null };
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
        <Input label={t('supplier')} value={f.supplier || ''} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
      </div>
    </Modal>
  );
}

function MoveModal({ item, mode, onClose }) {
  const toast = useToast();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const have = Number(item.quantity) || 0;
  const save = () => {
    const n = Math.abs(Number(toLatinDigits(qty)));
    if (!n) return setError(t('required'));
    if (mode !== 'receive' && n > have) return setError(t('not_enough_stock', { n: have }));
    if (!firstClick('move')) return;
    sync.insert('inventory_movements', { item_id: item.id, change: mode === 'receive' ? n : -n, reason: mode === 'receive' ? 'received' : 'used', note: note.trim() || null });
    toast(t('saved'));
    onClose();
  };
  return (
    <Modal title={`${mode === 'receive' ? t('receive') : t('use')} · ${L(item)}`} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-3">
        <Input label={`${t('quantity')} (${item.unit || ''})`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setError(''); }}
          error={error} hint={mode !== 'receive' ? t('in_stock_now', { n: have }) : undefined} />
        <Input label={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

export default function Inventory() {
  const { can, clinic } = useApp();
  const items = useTable('inventory_items');
  const moves = useTable('inventory_movements');
  const [edit, setEdit] = useState(null);
  const [move, setMove] = useState(null);
  const cur = clinic?.currency || 'EGP';
  const low = useMemo(() => items.filter((i) => Number(i.quantity) <= Number(i.reorder_level)), [items]);
  const value = items.reduce((s, i) => s + Number(i.quantity) * Number(i.unit_cost), 0);
  const recent = useMemo(() => [...moves].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 15), [moves]);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  return (
    <div className="rise">
      <PageHead title={t('inventory')} actions={can('inventory.edit') && <button type="button" className="btn-primary btn-md" onClick={() => setEdit('new')}><Plus size={18} />{t('new_item')}</button>} />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        <Stat label={t('items')} value={items.length} />
        <Stat label={t('low_stock')} value={low.length} tone={low.length ? 'text-warn-600' : ''} />
        <Stat label={t('stock_value')} value={money(value, cur)} />
      </div>
      {low.length > 0 && <p className="chip chip-warn mb-4 whitespace-normal"><AlertTriangle size={14} />{t('reorder_list', { items: low.map((i) => L(i)).join('، ') })}</p>}
      <div className="panel overflow-x-auto mb-4">
        {items.length ? (
          <table className="table">
            <thead><tr><th>{t('item')}</th><th className="hidden md:table-cell">{t('category')}</th><th>{t('in_stock')}</th><th className="hidden md:table-cell">{t('reorder_at')}</th><th className="hidden lg:table-cell">{t('supplier')}</th><th /></tr></thead>
            <tbody>{[...items].sort((a, b) => L(a).localeCompare(L(b))).map((i) => {
              const isLow = Number(i.quantity) <= Number(i.reorder_level);
              return (
                <tr key={i.id}>
                  <td>{can('inventory.edit') ? <button type="button" className="hover:underline text-start" onClick={() => setEdit(i)}>{L(i)}</button> : L(i)}</td>
                  <td className="hidden md:table-cell">{i.category || '—'}</td>
                  <td><span className={`chip ${isLow ? 'chip-warn' : 'chip-ok'} tabular`}>{num(i.quantity, 2)} {i.unit}</span></td>
                  <td className="hidden md:table-cell tabular">{num(i.reorder_level, 2)}</td>
                  <td className="hidden lg:table-cell">{i.supplier || '—'}</td>
                  <td className="whitespace-nowrap">{can('inventory.edit') && <>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setMove({ item: i, mode: 'receive' })}><PackagePlus size={16} />{t('receive')}</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setMove({ item: i, mode: 'use' })}><PackageMinus size={16} />{t('use')}</button>
                  </>}</td>
                </tr>);
            })}</tbody>
          </table>
        ) : <Empty />}
      </div>
      {recent.length > 0 && (
        <div className="panel panel-pad">
          <h2 className="text-title-3 title mb-3">{t('activity')}</h2>
          <ul className="space-y-1.5 text-body-s">{recent.map((m) => (
            <li key={m.id} className="flex justify-between gap-2"><span>{L(byId[m.item_id])} · {m.note || t(m.change > 0 ? 'receive' : 'use')}</span>
              <span className={`tabular ltr ${m.change > 0 ? 'text-ok-600' : 'text-bad-600'}`}>{m.change > 0 ? '+' : ''}{num(m.change, 2)} · {fmtDateTime(m.created_at)}</span></li>
          ))}</ul>
        </div>
      )}
      {edit && <ItemModal item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {move && <MoveModal item={move.item} mode={move.mode} onClose={() => setMove(null)} />}
    </div>
  );
}
