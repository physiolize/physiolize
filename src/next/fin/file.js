// أي تقرير لورقة إكسل: نفس السطور اللي على الشاشة بنفس الترويسة الرسمية، والفلوس أرقام تتجمع والتاريخ تاريخ.
import { getLang } from '../../lib/i18n.js';
import { today } from '../../lib/format.js';
import { trialBalance } from '../../lib/books.js';
import { dayNumber, makeXlsx } from '../../lib/xlsx.js';
import { T } from '../catalog.js';
import { BRACKETS, SAMPLE, amountsIn, issued, legalOf, numbersOf, refOf, signers, spanOf, standing } from './official.js';
import { REPORTS } from './reports.js';
import { cellText, hasMinus, kindOf } from './table.jsx';

const END = { total: { n: 'moneyt', p: 'pctt', i: 'intt', f: 'intt', text: 'textt' }, sub: { n: 'moneyb', p: 'pctb', i: 'intb', f: 'intb', text: 'textb' }, head: { n: 'moneyb', p: 'pctb', i: 'intb', f: 'intb', d: 'dateb', text: 'bold' } };
const PLAIN = { n: 'money', p: 'pct', i: 'int', f: 'one', d: 'date', text: 'text' };
const cell = (v, kind, k) => { const s = (END[k] || PLAIN)[kind || 'text'] || (END[k] || PLAIN).text; if (v === null || v === undefined || v === '') return { v: '', s: k && k !== 'head' ? END[k].text : undefined }; if (kind === 'd' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return { v: dayNumber(v), s: k === 'head' ? 'dateb' : 'date' }; if (typeof v !== 'number') return { v, s: (END[k] || PLAIN).text }; return { v: kind === 'n' ? v / 100 : kind === 'p' ? v / 100 : Math.round(v * 10) / 10, s }; };
/** القوايم اللي بتتوقّع. */
const SIGNED = new Set(['pnl', 'sheet', 'cash', 'equity', 'trial', 'activity']);

export function sheetOf(r, out, x, to) {
  const g = legalOf(x.d.clinic); const n = Math.max(...out.tables.map((t) => t.cols.length)); const body = []; const wide = []; let first = null; const total = () => wide.reduce((s, w) => s + (w || 10), 0);
  out.tables.forEach((t, i) => {
    if (i) body.push([]); if (t.title) body.push([{ v: t.title, s: 'bold' }]); const from = body.length;
    if (t.over) body.push(t.over.flatMap(([l, span]) => [{ v: l, s: 'head', span }, ...Array.from({ length: span - 1 }, () => ({ v: '', s: 'head' }))]));
    body.push(t.cols.map((c) => ({ v: c.l, s: 'head' }))); if (!i) first = [from, body.length];
    for (const y of t.rows) body.push(t.cols.map((c, k) => cell(y.c[k], kindOf(c, y), y.k))); if (!t.rows.length) body.push([{ v: t.empty || T('No items in this period.', 'لا توجد بنود خلال هذه الفترة.'), s: 'muted' }]);
    t.cols.forEach((c, k) => { const long = c.t ? (c.t === 'd' ? 12 : 14) : Math.max(8, ...t.rows.filter((y) => y.c.length > 1 || k).map((y) => String(cellText(y.c[k], c.t) || '').length)); wide[k] = Math.min(52, Math.max(wide[k] || 0, long + 2, Math.min(18, String(c.l).length + 2))); });
  });
  // الورقة الضيقة عناوينها بتاخد عرض أكبر من جدولها
  if (total() < 70) wide[0] = (wide[0] || 10) + 70 - total(); const row = (v, s, h) => Object.assign([{ v, s, span: n }], h ? { h } : {}); const long = (v) => row(v, 'note', 14 * Math.max(1, Math.ceil(String(v).length / (total() * 1.05))) + 3);
  const top = [row(g.name, 'title', 24), ...(g.form ? [row(g.form, 'mutedc')] : []), ...(numbersOf(g).length ? [row(numbersOf(g).map((p) => p.filter(Boolean).join(' ')).join('  ·  '), 'mutedc')] : []), row([r.title(), out.sub].filter(Boolean).join(': '), 'middleb', 22), row(spanOf(r, x, out), 'middle'), ...(r.plain ? [] : [row(amountsIn(x.d.clinic?.currency), 'mutedc')]), ...(to ? [row(T(`Submitted to: ${to}`, `مقدم إلى: ${to}`), 'middle')] : []), ...(x.d.clinic?.is_demo ? [row(SAMPLE(), 'middleb')] : []), []];
  const notes = [...(hasMinus(out.tables) ? [BRACKETS()] : []), ...(x.inside ? (out.warn || []).map((w) => w[0]) : []), ...(out.notes || [])]; const sign = SIGNED.has(r.key) ? [[], ...signers(g, r.plain).map(([a, b, c]) => row(`${a} - ${b}: ${c || '........................................'}    ${T('Signature', 'التوقيع')}: ........................................`, 'text', 24)), row(`${T('Stamp of the entity', 'ختم المنشأة')}:`, 'text', 24)] : [];
  const end = [...(notes.length ? [[], row(T('Notes', 'إيضاحات'), 'bold'), ...notes.map((v, i) => long(`${i + 1}. ${v}`))] : []), [], long(standing(false, r.plain)), ...sign, [], row(`${T('Issued', 'تاريخ الإصدار')}: ${issued(today())}  ·  ${T('Reference', 'المرجع')}: ${refOf(r.key)}`, 'muted')];
  return { name: r.sheet?.() || r.name(), rtl: getLang() === 'ar', widths: Array.from({ length: n }, (_, i) => wide[i] || 10), freeze: out.tables.length === 1 ? top.length + first[1] : 0, repeat: [top.length + first[0] + 1, top.length + first[1]], foot: T('Page &P of &N', 'صفحة &P من &N'), wide: out.tables.some((t) => t.wide && t.cols.length > 5), rows: [...top, ...body, ...end] };
}
/** دفتر الأستاذ: كل حساب وحركته ورا بعض. */
function allAccounts(x) {
  const parts = trialBalance(x.b, x.from, x.to).rows.map((a) => REPORTS.ledger.make({ ...x, q: { ...x.q, account: a.id } })); if (!parts.length) return null; const t = parts[0].tables[0];
  return { tables: [{ ...t, rows: parts.flatMap((p) => [{ k: 'head', c: ['', '', p.sub, null, null, null] }, ...p.tables[0].rows]) }] };
}
/** ملف المحاسب: كل التقارير اللي من حق اللي بيطلّعه، كل تقرير في ورقة. */
export function accountantFile(x0, list) {
  const x = { ...x0, inside: true }; const sheets = []; for (const r of list) { if (r.key === 'ledger') { const out = allAccounts(x); if (out) sheets.push(sheetOf({ ...r, title: () => T('General Ledger', 'دفتر الأستاذ العام') }, out, x)); continue; } const out = r.make(x); if (out.tables.some((t) => t.rows.length)) sheets.push(sheetOf(r, out, x)); }
  return makeXlsx(sheets);
}
