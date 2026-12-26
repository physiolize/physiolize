// اختيار التمارين من المكتبة، ومحرر الجرعات. مستخدمين في الخطة وفي نوت الجلسة.
import { useMemo, useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import { t } from '../lib/i18n.js';
import { searchKey } from '../lib/format.js';
import { Modal } from '../components/ui.jsx';
import { ExerciseFigure } from './figures.jsx';
import { EXERCISES, REGIONS, exerciseRow, exerciseName, nm, T } from './catalog.js';

export function ExercisePicker({ have = [], region, onAdd, onClose }) {
  const [q, setQ] = useState('');
  const [reg, setReg] = useState(EXERCISES.some((e) => e[3].includes(region)) ? region : '');
  const [sel, setSel] = useState([]);
  const list = useMemo(() => { const s = searchKey(q).trim(); return EXERCISES.filter((e) => (!reg || e[3].includes(reg)) && (!s || searchKey(`${e[1]} ${e[2]}`).includes(s))); }, [q, reg]);
  const names = new Set(have.map((r) => r.k || r.name));
  return (
    <Modal title={T('Exercise library', 'مكتبة التمارين')} wide onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" disabled={!sel.length} onClick={() => { onAdd(sel.map(exerciseRow)); onClose(); }}>{T(`Add ${sel.length || ''}`, `أضف ${sel.length || ''}`)}</button></>}>
      <div className="grid sm:grid-cols-2 gap-2 mb-3">
        <span className="relative"><Search size={16} className="absolute top-3.5 start-3 muted" aria-hidden="true" /><input className="field !ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} /></span>
        <select className="field" value={reg} aria-label={T('Body region', 'منطقة الجسم')} onChange={(e) => setReg(e.target.value)}><option value="">{T('Every region', 'كل المناطق')}</option>{REGIONS.filter((r) => EXERCISES.some((e) => e[3].includes(r[0]))).map((r) => <option key={r[0]} value={r[0]}>{nm(r)}</option>)}</select>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {list.map((e) => {
          const on = sel.includes(e[0]); const used = names.has(e[0]);
          return (
            <button key={e[0]} type="button" disabled={used} aria-pressed={on} onClick={() => setSel(on ? sel.filter((x) => x !== e[0]) : [...sel, e[0]])}
              className={`rounded-field border p-2 text-center flex flex-col items-center gap-1 ${on ? 'border-brand-600 bg-brand-50 dark:bg-night-elevated ring-1 ring-brand-600' : 'line'} ${used ? 'opacity-50' : ''}`}>
              <ExerciseFigure k={e[0]} size={64} /><span className="text-label-s title">{nm(e)}</span>{used && <span className="text-caption muted">{T('already in the list', 'موجود')}</span>}
            </button>
          );
        })}
      </div>
      {!list.length && <p className="muted text-center py-6">{t('no_results')}</p>}
    </Modal>
  );
}

const NUM = [['sets', 'Sets', 'مجموعات'], ['reps', 'Reps', 'عدّات'], ['hold_s', 'Hold (s)', 'ثبات (ث)']];
export function ExerciseEditor({ rows = [], setRows, disabled, region, plan }) {
  const [picker, setPicker] = useState(false);
  const [name, setName] = useState('');
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="rounded-field border line p-3 flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="flex items-center gap-3 sm:w-56 min-w-0">
            <ExerciseFigure k={r.k} size={46} />
            <span className="text-label title flex-1 min-w-0 break-words">{exerciseName(r)}</span>
            {!disabled && <button type="button" className="btn-ghost btn-icon sm:hidden" aria-label={t('remove')} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
          </div>
          <div className={`grid grid-cols-3 gap-2 flex-1 ${plan ? 'sm:grid-cols-[1fr_1fr_1fr_1.6fr_1.6fr]' : 'sm:grid-cols-[1fr_1fr_1fr_2fr]'}`}>
            {NUM.map(([k, en, ar]) => <label key={k} className="text-caption muted">{T(en, ar)}<input className="field tabular !px-2" type="number" min="0" max="999" inputMode="numeric" disabled={disabled} value={r[k] ?? ''} onChange={(e) => set(i, { [k]: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })} /></label>)}
            <label className="text-caption muted">{T('Resistance', 'المقاومة')}<input className="field !px-2" dir="auto" maxLength={40} disabled={disabled} placeholder={T('2 kg', '2 كجم')} value={r.load || ''} onChange={(e) => set(i, { load: e.target.value })} /></label>
            {plan ? <label className="text-caption muted">{T('How often', 'كل قد إيه')}<input className="field !px-2" dir="auto" maxLength={60} disabled={disabled} placeholder={T('twice a day', 'مرتين في اليوم')} value={r.frequency || ''} onChange={(e) => set(i, { frequency: e.target.value })} /></label> : null}
          </div>
          <div className="flex items-center gap-2">
            {plan && <label className="flex items-center gap-2 text-body-s whitespace-nowrap"><input type="checkbox" className="h-4 w-4 accent-[#0b3954]" disabled={disabled} checked={!!r.home} onChange={(e) => set(i, { home: e.target.checked })} />{T('At home', 'في البيت')}</label>}
            {!disabled && <button type="button" className="btn-ghost btn-icon hidden sm:inline-flex" aria-label={t('remove')} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
          </div>
        </div>
      ))}
      {!rows.length && <p className="muted text-body-s">{T('No exercises yet.', 'لسه مفيش تمارين.')}</p>}
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-md" onClick={() => setPicker(true)}><Plus size={16} />{T('From the library', 'من المكتبة')}</button>
          <span className="flex gap-2 flex-1 min-w-[220px]"><input className="field" dir="auto" maxLength={120} value={name} placeholder={T('Or write a name', 'أو اكتب اسم')} aria-label={T('Exercise name', 'اسم التمرين')} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="btn-secondary btn-md" disabled={!name.trim()} onClick={() => { setRows([...rows, { name: name.trim(), sets: 3, reps: 10, hold_s: '', load: '', frequency: '', home: false }]); setName(''); }}>{t('add')}</button></span>
        </div>
      )}
      {picker && <ExercisePicker have={rows} region={region} onAdd={(x) => setRows([...rows, ...x])} onClose={() => setPicker(false)} />}
    </div>
  );
}
