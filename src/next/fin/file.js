// أي تقرير لورقة إكسل: نفس السطور اللي على الشاشة، والفلوس أرقام تتجمع والتاريخ تاريخ.
import { getLang, L } from '../../lib/i18n.js';
import { fmtDate, today } from '../../lib/format.js';
import { trialBalance } from '../../lib/books.js';
import { dayNumber, makeXlsx } from '../../lib/xlsx.js';
import { T } from '../catalog.js';
import { REPORTS, periodName } from './reports.js';
import { cellText, kindOf } from './table.jsx';
import { currencyName } from './use.js';

const END = { total: { n: 'moneyt', p: 'pctb', i: 'intb', f: 'intb', text: 'textt' }, sub: { n: 'moneyb', p: 'pctb', i: 'intb', f: 'intb', text: 'textb' }, head: { n: 'moneyb', p: 'pctb', i: 'intb', f: 'intb', d: 'dateb', text: 'bold' } };
const PLAIN = { n: 'money', p: 'pct', i: 'int', f: 'one', d: 'date', text: 'text' };
const cell = (v, kind, k) => { const s = (END[k] || PLAIN)[kind || 'text'] || (END[k] || PLAIN).text; if (v === null || v === undefined || v === '') return { v: '', s: k && k !== 'head' ? END[k].text : undefined }; if (kind === 'd' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return { v: dayNumber(v), s: k === 'head' ? 'dateb' : 'date' }; if (typeof v !== 'number') return { v, s: (END[k] || PLAIN).text }; return { v: kind === 'n' ? v / 100 : kind === 'p' ? v / 100 : Math.round(v * 10) / 10, s }; };

export const spanOf = (r, x, out) => out?.span || (r.period === 'on' ? `${T('As of', 'في يوم')} ${fmtDate(x.day)}` : periodName(x.from, x.to, x.b.today));
export function sheetOf(r, out, x) {
  const rows = [[{ v: L(x.d.clinic), s: 'title' }], [{ v: [r.name(), out.sub].filter(Boolean).join(': '), s: 'bold' }], [{ v: `${spanOf(r, x, out)} · ${currencyName(x.d.clinic?.currency)} · ${T('made on', 'طلع يوم')} ${fmtDate(today())}`, s: 'muted' }], []]; const wide = []; let freeze = 0;
  out.tables.forEach((t, n) => {
    if (n) rows.push([]); if (t.title) rows.push([{ v: t.title, s: 'bold' }]);
    if (t.over) rows.push(t.over.flatMap(([l, span]) => [{ v: l, s: 'head' }, ...Array.from({ length: span - 1 }, () => ({ v: '', s: 'head' }))]));
    rows.push(t.cols.map((c) => ({ v: c.l, s: 'head' }))); if (!n) freeze = rows.length;
    for (const r2 of t.rows) rows.push(t.cols.map((c, i) => cell(r2.c[i], kindOf(c, r2), r2.k))); if (!t.rows.length) rows.push([{ v: t.empty || T('Nothing in this period.', 'مفيش حاجة في الفترة دي.'), s: 'muted' }]);
    t.cols.forEach((c, i) => { const long = c.t ? (c.t === 'd' ? 12 : 14) : Math.max(8, ...t.rows.filter((y) => y.c.length > 1 || i).map((y) => String(cellText(y.c[i], c.t) || '').length)); wide[i] = Math.min(52, Math.max(wide[i] || 0, long + 2, Math.min(18, String(c.l).length + 2))); });
  });
  const notes = [out.ok, ...(out.warn || []).map((w) => w[0]), ...(out.notes || [])].filter(Boolean); if (notes.length) rows.push([], ...notes.map((v) => [{ v, s: 'muted' }]));
  return { name: r.name(), rtl: getLang() === 'ar', widths: wide.map((w) => w || 10), freeze: out.tables.length === 1 ? freeze : 0, wide: out.tables.some((t) => t.wide), rows };
}
/** دفتر الأستاذ: كل حساب وحركته ورا بعض. */
function allAccounts(x) {
  const parts = trialBalance(x.b, x.from, x.to).rows.map((a) => REPORTS.ledger.make({ ...x, q: { account: a.id } })); if (!parts.length) return null; const t = parts[0].tables[0];
  return { tables: [{ ...t, rows: parts.flatMap((p) => [{ k: 'head', c: ['', '', p.sub, null, null, null] }, ...p.tables[0].rows]) }] };
}
/** ملف المحاسب: كل التقارير اللي من حق اللي بيطلّعه، كل تقرير في ورقة. */
export function accountantFile(x, list) {
  const sheets = []; for (const r of list) { if (r.key === 'ledger') { const out = allAccounts(x); if (out) sheets.push(sheetOf({ ...r, name: () => T('General ledger', 'دفتر الأستاذ') }, out, x)); continue; } const out = r.make({ ...x, q: {} }); if (out.tables.some((t) => t.rows.length)) sheets.push(sheetOf(r, out, x)); }
  return makeXlsx(sheets);
}
