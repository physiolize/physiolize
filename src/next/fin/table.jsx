// جدول القوايم المالية: نفس الأرقام ونفس الشكل على الشاشة والورق. السالب بين قوسين زي ما المحاسبين بيكتبوه.
import { Link, useNavigate } from 'react-router-dom';
import { getLang } from '../../lib/i18n.js';
import { T } from '../catalog.js';
import { day, inLang } from './words.js';

const made = {}; const F = (min, max = min) => (made[`${min}|${max}`] ||= new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max }));
const minus = (v, s) => (v < 0 && /[1-9]/.test(s) ? `(${s})` : s);
export const amount = (v, piasters) => minus(v, F(piasters ? 2 : 0).format(Math.abs(v) / 100));
/** مبلغ بعملته. القروش بتبان خانتين أو ما تبانش. whole: من غير قروش خالص. */
export const cash = (v, cur, whole) => { const d = !whole && v % 100 ? 2 : 0; try { return new Intl.NumberFormat(T('en-GB', 'ar-EG-u-nu-latn'), { style: 'currency', currency: cur || 'EGP', minimumFractionDigits: d, maximumFractionDigits: d }).format(v / 100); } catch { return `${amount(v, d)} ${cur}`; } };
/** القروش بتبان في الجدول كله أو ما تبانش خالص، عشان الخانات تفضل تحت بعضها. */
export const kindOf = (col, row) => (col.t === 'n' && row.tp ? row.tp : col.t);
export const hasPiasters = (tables) => tables.some((t) => t.rows.some((r) => r.c.some((v, i) => typeof v === 'number' && kindOf(t.cols[i] || {}, r) === 'n' && v % 100 !== 0)));
export function cellText(v, kind, piasters) {
  if (v === null || v === undefined || v === '') return ''; if (typeof v !== 'number') return kind === 'd' && /^\d{4}-/.test(v) ? day(v) : v; const a = Math.abs(v);
  if (kind === 'n') return v ? amount(v, piasters) : '-';
  return kind === 'p' ? (v ? minus(v, `${F(1).format(a)}%`) : '-') : minus(v, F(0, kind === 'f' ? 1 : 0).format(a));
}
export const hasMinus = (tables) => tables.some((t) => t.rows.some((r) => r.c.some((v, i) => typeof v === 'number' && v < 0 && t.cols[i]?.t)));

/** lang: لغة التقرير لو غير لغة الشاشة. */
export function FinTable({ table, piasters, onEdit, limit, paper, lang = getLang() }) {
  const nav = useNavigate(); const { cols, over } = table; const lead = Math.max(0, cols.findIndex((c) => !c.t && !c.hide && !c.id)); const cls = (c) => [c.t && c.t !== 'd' ? 'num' : c.t === 'd' ? 'day' : c.mid ? 'mid' : '', c.b ? 'main' : '', c.hide && !paper ? 'wide-only' : ''].join(' ').trim() || undefined;
  const all = table.rows; const cut = limit && all.length > limit + 1; const rows = cut ? [...all.slice(0, limit), ...all.slice(-1).filter((r) => r.k === 'total')] : all;
  return (
    <table className={`fin${cols.filter((c) => c.t && c.t !== 'd').length < 5 ? ' few' : ''}`}>
      <thead>
        {over && <tr className="over">{over.map(([l, span, hide], i) => <th key={i} colSpan={span} className={`${l ? 'grp' : ''} ${hide && !paper ? 'wide-only' : ''}`.trim() || undefined}>{l}</th>)}</tr>}
        <tr>{cols.map((c, i) => <th key={i} scope="col" className={cls(c)}>{c.l}</th>)}</tr>
      </thead>
      <tbody>{rows.map((r, n) => {
        if (r.k === 'head' && r.c.length === 1) return <tr key={n} className="head"><th scope="colgroup" colSpan={cols.length}>{r.c[0]}</th></tr>;
        const go = !paper && r.go;
        return (
          <tr key={n} className={[r.k || '', go ? 'go' : ''].join(' ').trim() || undefined} onClick={go ? (e) => { if (!e.target.closest('a,button') && !String(window.getSelection())) nav(go); } : undefined}>
            {cols.map((c, i) => { const text = `${i === lead && r.pre ? r.pre : ''}${inLang(lang, () => cellText(r.c[i], kindOf(c, r), piasters))}`; return (
              <td key={i} className={`${cls(c) || ''}${i === lead && r.in ? ' in' : ''}`.trim() || undefined}>
                {i !== lead ? text : <>{go ? <Link to={go}>{text}</Link> : text}{onEdit && r.edit && !paper && <button type="button" className="btn-ghost btn-sm !h-7 ms-2" onClick={() => onEdit(r.edit)}>{T('Edit', 'تعديل')}</button>}</>}
              </td>); })}
          </tr>);
      })}</tbody>
    </table>
  );
}
