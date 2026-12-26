// جداول مدى الحركة والقوة: يمين جنب شمال، والطبيعي، ورقم المرة اللي فاتت.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { t } from '../lib/i18n.js';
import { searchKey, toLatinDigits } from '../lib/format.js';
import { REGIONS, MUSCLES, MMT, muscleOf, movementsOf, regionName, nm, T, sideName } from './catalog.js';
import { HelpButton, GRADE_STEPS } from './guide/results.jsx';

const keyOf = (r) => r.k || searchKey(`${r.joint || r.muscle || ''}|${r.movement || ''}`);
const find = (rows, k, side) => rows.find((r) => keyOf(r) === k && (r.side || '') === side);
const n = (v) => (v === '' || v == null ? null : Number(v));

function Cell({ value, onChange, disabled, label, min, max, prev }) {
  const bad = value !== '' && value != null && (Number.isNaN(Number(value)) || Number(value) < min || Number(value) > max);
  return (
    <div>
      <input className="field tabular text-center !px-1 min-w-0" inputMode="decimal" dir="ltr" aria-label={label} aria-invalid={bad || undefined} disabled={disabled} value={value ?? ''}
        onChange={(e) => { const v = toLatinDigits(e.target.value).trim(); onChange(v === '' ? null : /^-?\d*\.?\d*$/.test(v) ? (v === '-' || v.endsWith('.') ? v : Number(v)) : value); }} />
      {prev != null && <div className="text-caption muted text-center tabular">{T('last', 'كان')} {prev}</div>}
    </div>
  );
}

const known = (k) => { const [r, m] = String(k).split('.'); return movementsOf(r).some((x) => x.m[0] === m); };
/** الصفوف بتتحفظ بشكلها القديم (joint, movement, active, passive, normal) ومعاها side، فالتقارير القديمة تقراها. */
export function RomTable({ rows = [], setRows, region, disabled, previous = [], onHelp }) {
  const [custom, setCustom] = useState(false);
  const [f, setF] = useState({ joint: '', movement: '' });
  const listed = movementsOf(region).map(({ m, axial }) => ({ k: `${region}.${m[0]}`, joint: regionName(region), movement: nm(m), normal: m[3], axial }));
  const seen = new Set(listed.map((x) => x.k));
  for (const r of rows) if (!seen.has(keyOf(r))) { seen.add(keyOf(r)); listed.push({ k: keyOf(r), raw: !r.k, joint: r.joint, movement: r.movement, normal: r.normal, axial: !r.side, extra: true }); }
  const shown = disabled ? listed.filter((x) => rows.some((r) => keyOf(r) === x.k && (r.active != null || r.passive != null))) : listed;
  const set = (line, side, field, v) => {
    const cur = find(rows, line.k, side);
    const next = { ...(cur || { ...(line.raw ? {} : { k: line.k }), joint: line.joint, movement: line.movement, side, normal: line.normal ?? null }), [field]: v };
    setRows(cur ? rows.map((r) => (r === cur ? next : r)) : [...rows, next]);
  };
  if (!region && !rows.length && !custom) return <p className="muted text-body-s">{T('Choose the body region first and the movements appear here.', 'اختار منطقة الجسم الأول، والحركات هتظهر هنا.')}</p>;
  return (
    <div className="space-y-3">
      {shown.map((line) => {
        const R = find(rows, line.k, 'R'); const Lf = find(rows, line.k, 'L');
        const diff = n(R?.active) != null && n(Lf?.active) != null ? Math.abs(R.active - Lf.active) : 0;
        const sides = line.axial ? [''] : ['R', 'L'];
        return (
          <div key={line.k} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)] gap-x-4 gap-y-1.5 items-start border-b line pb-3 last:border-0">
            <div className="sm:pt-6">
              <div className="text-label title">{line.extra && line.joint ? `${line.joint} · ` : ''}{line.movement || '—'}
                {line.extra && !disabled && <button type="button" className="btn-ghost btn-icon !h-8 !w-8 ms-1 align-middle" aria-label={t('remove')} onClick={() => setRows(rows.filter((r) => keyOf(r) !== line.k))}><Trash2 size={14} /></button>}
                {!disabled && onHelp && known(line.k) && <span className="align-middle"><HelpButton small name={line.movement} onClick={() => onHelp(`rom:${line.k}`)} /></span>}</div>
              <div className="text-caption muted">{line.normal != null && `${T('Normal', 'الطبيعي')} ${line.normal}°`}{diff >= 10 && <span className="text-warn-600"> · {T(`${diff}° difference`, `فرق ${diff}°`)}</span>}</div>
            </div>
            <div className={`grid gap-2 ${line.axial ? 'grid-cols-2' : 'grid-cols-4'}`}>
              {sides.flatMap((s) => ['active', 'passive'].map((fld) => {
                const lb = [sideName(s), fld === 'active' ? T('active', 'إيجابي') : T('passive', 'سلبي')].filter(Boolean).join(' ');
                return (
                  <div key={s + fld}>
                    <div className="text-caption muted text-center truncate" aria-hidden="true">{lb}</div>
                    <Cell label={`${line.movement} ${lb}`} min={-30} max={200} disabled={disabled} value={find(rows, line.k, s)?.[fld]} prev={find(previous, line.k, s)?.[fld]} onChange={(v) => set(line, s, fld, v)} />
                  </div>
                );
              }))}
            </div>
          </div>
        );
      })}
      {disabled && !shown.length && <p className="muted text-body-s">—</p>}
      {!disabled && (custom ? (
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2">
          <select className="field" aria-label={t('rom_joint')} value={f.joint} onChange={(e) => setF({ joint: e.target.value, movement: '' })}>
            <option value="">{t('rom_joint')}</option>{REGIONS.filter((r) => r[0] !== region && movementsOf(r[0]).length).map((r) => <option key={r[0]} value={r[0]}>{nm(r)}</option>)}
          </select>
          <select className="field" aria-label={t('rom_movement')} value={f.movement} onChange={(e) => setF({ ...f, movement: e.target.value })}>
            <option value="">{t('rom_movement')}</option>{movementsOf(f.joint).map(({ m }) => <option key={m[0]} value={m[0]}>{nm(m)}</option>)}
          </select>
          <button type="button" className="btn-secondary btn-md" disabled={!f.movement} onClick={() => {
            const { m, axial } = movementsOf(f.joint).find((x) => x.m[0] === f.movement);
            const base = { k: `${f.joint}.${m[0]}`, joint: regionName(f.joint), movement: nm(m), normal: m[3], active: null, passive: null };
            if (!rows.some((r) => keyOf(r) === base.k)) setRows([...rows, ...(axial ? [{ ...base, side: '' }] : [{ ...base, side: 'R' }, { ...base, side: 'L' }])]);
            setCustom(false); setF({ joint: '', movement: '' });
          }}>{t('add')}</button>
        </div>
      ) : <button type="button" className="btn-ghost btn-sm" onClick={() => setCustom(true)}><Plus size={16} />{T('Another joint', 'مفصل تاني')}</button>)}
    </div>
  );
}

/** اسم مكتوب باليد لعضلة معروفة عندنا، بالعربي أو الإنجليزي */
const muscleByName = (s) => { const k = searchKey(s).trim(); return MMT.find((m) => [m[1], m[2]].some((x) => searchKey(x) === k)); };
export function StrengthTable({ rows = [], setRows, region, disabled, previous = [], onHelp }) {
  const [name, setName] = useState('');
  const add = () => {
    const m = muscleByName(name); const text = m ? nm(m) : name.trim(); setName('');
    if (m && (listed.some((x) => x.k === m[0]))) return;
    setRows([...rows, ...(m?.[3] ? [''] : ['R', 'L']).map((side) => ({ ...(m ? { k: m[0] } : {}), muscle: text, side, grade: null }))]);
  };
  const listed = (MUSCLES[region] || []).map((m) => ({ k: m[0], muscle: nm(m), axial: !!m[3] }));
  const seen = new Set(listed.map((x) => x.k));
  for (const r of rows) if (!seen.has(keyOf(r))) { seen.add(keyOf(r)); listed.push({ k: keyOf(r), raw: !r.k, muscle: r.muscle, axial: !['R', 'L'].includes(r.side), extra: true, side: r.side }); }
  const shown = disabled ? listed.filter((x) => rows.some((r) => keyOf(r) === x.k && r.grade != null)) : listed;
  const set = (line, side, v) => {
    const cur = find(rows, line.k, side);
    const next = { ...(cur || { ...(line.raw ? {} : { k: line.k }), muscle: line.muscle, side }), grade: v };
    setRows(cur ? rows.map((r) => (r === cur ? next : r)) : [...rows, next]);
  };
  return (
    <div className="space-y-3">
      {shown.map((line) => (
        <div key={line.k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-3 items-center border-b line pb-3 last:border-0">
          <div className="text-label title">{line.muscle}{line.extra && !disabled && <button type="button" className="btn-ghost btn-icon !h-8 !w-8 ms-1 align-middle" aria-label={t('remove')} onClick={() => setRows(rows.filter((r) => keyOf(r) !== line.k))}><Trash2 size={14} /></button>}
            {!disabled && onHelp && muscleOf(line.k) && <span className="align-middle"><HelpButton small name={line.muscle} onClick={() => onHelp(`#${line.k}`)} /></span>}</div>
          <div className={`grid gap-2 ${line.axial ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {(line.axial ? [line.side || ''] : ['R', 'L']).map((s) => (
              <div key={s}>
                {!line.axial && <div className="text-caption muted text-center" aria-hidden="true">{sideName(s)}</div>}
                <select className="field tabular" aria-label={`${line.muscle} ${sideName(s)}`} disabled={disabled} value={find(rows, line.k, s)?.grade ?? ''} onChange={(e) => set(line, s, e.target.value === '' ? null : Number(e.target.value))}>
                  <option value="">—</option>{GRADE_STEPS.map((g) => <option key={g} value={g}>{g}/5</option>)}
                </select>
                {find(previous, line.k, s)?.grade != null && <div className="text-caption muted text-center tabular">{T('last', 'كان')} {find(previous, line.k, s).grade}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
      {disabled && !shown.length && <p className="muted text-body-s">—</p>}
      {!disabled && (
        <div className="flex gap-2">
          <input className="field" list="muscle-names" value={name} placeholder={T('Another muscle', 'عضلة تانية')} aria-label={T('Another muscle', 'عضلة تانية')} onChange={(e) => setName(e.target.value)} />
          <datalist id="muscle-names">{MMT.filter((m) => !listed.some((x) => x.k === m[0])).map((m) => <option key={m[0]} value={nm(m)}>{T(m[2], m[1])}</option>)}</datalist>
          <button type="button" className="btn-secondary btn-md" disabled={!name.trim()} onClick={add}>{t('add')}</button>
        </div>
      )}
    </div>
  );
}
export const romSummary = (rows = []) => {
  const by = new Map();
  for (const r of rows) if (r.active != null || r.passive != null) { const k = keyOf(r); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  return [...by.values()].map((g) => `${g[0].joint || ''} ${g[0].movement || ''}: ${g.map((r) => [sideName(r.side), `\u2066${r.active ?? '—'}°${r.passive != null ? `/${r.passive}°` : ''}\u2069`].filter(Boolean).join(' ')).join('، ')}`);
};
export const strengthSummary = (rows = []) => {
  const by = new Map();
  for (const r of rows) if (r.grade != null && r.grade !== '') { const k = keyOf(r); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  return [...by.values()].map((g) => `${g[0].muscle}: ${g.map((r) => `${sideName(r.side) || (r.side === 'L+R' ? sideName('B') : '')} ${r.grade}/5`.trim()).join('، ')}`);
};
