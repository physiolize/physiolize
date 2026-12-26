// صفحة أي تقرير مالي: الفترة، ولغة التقرير، والأرقام المهمة، والجدول، والطباعة، وملف الإكسل
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useApp, useTable } from '../../lib/app.jsx';
import { getLang } from '../../lib/i18n.js';
import { num, today } from '../../lib/format.js';
import { ACCOUNTS, accountOf, trialBalance } from '../../lib/books.js';
import { DateField, NotAllowed, PageHead } from '../../components/ui.jsx';
import { useExportFile } from '../../lib/exporting.js';
import { T } from '../catalog.js';
import { EntryDialog } from './Entry.jsx';
import { sheetOf } from './file.js';
import { amountsIn, spanOf } from './official.js';
import { HAND, KINDS, REPORTS, compareDay, entriesTotal, journalEntries, journalLines, journalText, sideOf } from './reports.js';
import { FinTable, amount, cash, hasMinus, hasPiasters } from './table.jsx';
import { DAYS, PERIODS, useBooks, usePeriod } from './use.js';
import { before, day, inLang, monthsIn } from './words.js';

const NAME = { 'billing.view': ['invoices', 'الفواتير'], 'expenses.view': ['expenses', 'المصروفات'], 'payroll.view': ['salaries', 'الأجور'], 'inventory.view': ['inventory', 'المخزون'] };
export const statText = (v, cur, whole) => (typeof v === 'number' ? cash(v, cur, whole) : v && typeof v === 'object' ? (v.p !== undefined ? `${num(v.p, 1)}%` : num(v.i)) : v);
export const toneOf = (k) => ({ bad: 'text-bad-600', ok: 'text-ok-600' }[k] || 'title');
/** الأرقام المهمة: كروت على الكمبيوتر، وسطور على الموبايل عشان الجدول يبان من غير نزول. */
const Figures = ({ list, cur, lang }) => <dl className="panel sm:!bg-transparent sm:!shadow-none mb-5 px-4 py-1 sm:p-0 grid sm:grid-cols-3 sm:gap-4">{list.map(([label, v, hint, tone]) => (
  <div key={label} className="flex items-center justify-between gap-4 py-2.5 border-t line first:border-t-0 sm:block sm:border-0 sm:rounded-panel sm:p-5 sm:bg-surface sm:[box-shadow:var(--lift)]"><dt className="text-body-s muted">{label}{hint && <span className="block text-caption sm:hidden">{hint}</span>}</dt><dd className={`text-title-3 ${typeof v === 'string' && v.length > 14 ? 'sm:text-title-2' : 'sm:text-title-1'} sm:mt-1 tabular text-end sm:text-start ${toneOf(tone)}`} style={{ fontWeight: 700 }}>{inLang(lang, () => statText(v, cur))}</dd>{hint && <dd className="hidden sm:block text-body-s muted mt-1">{hint}</dd>}</div>))}</dl>;

/** التقرير ممكن يطلع بلغة غير لغة الشاشة. */
export const LangPicker = ({ p }) => <select className="field w-auto" value={p.lang} onChange={(e) => p.set({ lang: e.target.value === getLang() ? null : e.target.value })} aria-label={T('Report language', 'لغة التقرير')}><option value="ar">العربية</option><option value="en">English</option></select>;
/** اختيار الفترة: جاهزة بضغطة، أو من شهر لشهر، أو من يوم ليوم. */
export function PeriodBar({ p, kind, children }) {
  const list = kind === 'on' ? DAYS : PERIODS; const d = today();
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4 no-print">
      <select className="field w-auto" value={p.picked} onChange={(e) => p.choose(e.target.value)} aria-label={T('Period', 'الفترة')}>{list.map(([k, en, ar]) => <option key={k} value={k}>{T(en, ar)}</option>)}</select>
      {p.picked === 'pick' && (kind === 'on' ? <DateField required className="field w-auto" max={d} value={p.to} onChange={(e) => e.target.value && p.set({ to: e.target.value })} aria-label={T('Day', 'اليوم')} />
        : ['from', 'to'].map((k) => <label key={k} className="inline-flex items-center gap-2 text-body-s">{k === 'from' ? T('From', 'من') : T('To', 'إلى')}{kind === 'm'
          ? <DateField type="month" required className="field w-auto" max={d.slice(0, 7)} value={p[k].slice(0, 7)} onChange={(e) => e.target.value && p.set({ [k]: `${e.target.value}-01` })} />
          : <DateField required className="field w-auto" max={d} value={p[k]} onChange={(e) => e.target.value && p.set({ [k]: e.target.value })} />}</label>))}
      <LangPicker p={p} />{children}
    </div>
  );
}

export const NeedPerms = ({ list }) => <div className="panel panel-pad max-w-xl"><p className="text-body">{T(`This report requires access to: ${list.map((k) => NAME[k][0]).join(', ')}. Without it the figures would be incomplete. Please ask the owner for it.`, `يتطلب هذا التقرير صلاحية الاطلاع على ${list.map((k) => NAME[k][1]).join(' و')}، وتكون أرقامه ناقصة بدونها. يُرجى طلبها من صاحب المركز.`)}</p></div>;
export const Loading = () => <p className="muted py-10 text-center" role="status">{T('Preparing the accounts…', 'جارٍ إعداد الحسابات…')}</p>;
export const Offline = () => <p className="chip chip-warn whitespace-normal !rounded-field py-1.5 mb-4">{T("No internet connection: accrued salaries and therapists' visits are not included in these figures.", 'لا يوجد اتصال بالإنترنت: الأجور المستحقة وزيارات الأخصائيين غير مدرجة في هذه الأرقام.')}</p>;
export const Warnings = ({ list, cur, lang }) => (list || []).map(([text, v, to], i) => <p key={i} className="chip chip-warn whitespace-normal !rounded-field py-1.5 mb-4 me-2">{text}{v ? ` ${inLang(lang, () => cash(v, cur))}.` : ''}{to && <Link className="underline ms-1" to={to}>{T('Review', 'مراجعة')}</Link>}</p>);

function Journal({ x, onEdit, lang }) {
  const [shown, setShown] = useState(100); const list = useMemo(() => inLang(lang, () => journalEntries(x)).reverse(), [x, lang]); const cents2 = list.some((e) => Object.values(e.lines).some((v) => v % 100)); const say = (f) => inLang(lang, f);
  if (!list.length) return <p className="panel panel-pad muted">{T('No entries match this selection.', 'لا توجد قيود مطابقة لهذا الاختيار.')}</p>; let dr = 0; for (const e of list) for (const v of Object.values(e.lines)) if (v > 0) dr += v;
  return (
    <section className="panel p-3 sm:p-5">
      <div className="overflow-x-auto"><table className="fin">
        <thead><tr>{say(() => <><th>{T('Description and accounts', 'البيان والحسابات')}</th><th className="num">{T('Debit', 'مدين')}</th><th className="num">{T('Credit', 'دائن')}</th></>)}</tr></thead>
        <tbody>{list.slice(0, shown).map((e, n) => say(() => [
          <tr key={`h${n}`} className="head"><th colSpan={3} scope="rowgroup"><span className="muted font-normal">{day(e.day)} · {T('Entry no.', 'قيد رقم')} {e.no}</span><span className="block" dir="auto">{journalText(e, x)}{onEdit && e.hand && HAND[e.kind] && <button type="button" className="btn-ghost btn-sm !h-7 ms-2" onClick={() => onEdit(x.d.entries.find((r) => r.id === e.id))}>{T('Edit', 'تعديل')}</button>}</span></th></tr>,
          ...journalLines(e, x.b).map((l) => <tr key={`${n}${l.id}`}><td className={l.v < 0 ? 'in' : undefined}>{sideOf(l.v)}{T(l.en, l.ar)}</td><td className="num">{l.v > 0 ? amount(l.v, cents2) : ''}</td><td className="num">{l.v < 0 ? amount(-l.v, cents2) : ''}</td></tr>)]))}
          <tr className="total"><td>{say(() => entriesTotal(list.length))}</td><td className="num">{amount(dr, cents2)}</td><td className="num">{amount(dr, cents2)}</td></tr></tbody>
      </table></div>
      {list.length > shown && <button type="button" className="btn-secondary btn-md mt-4" onClick={() => setShown(shown + 300)}>{T(`Show more (${num(list.length - shown)} remaining)`, `عرض المزيد (المتبقي ${num(list.length - shown)})`)}</button>}
    </section>
  );
}

const TYPES = [['cash', 'Cash and cash equivalents', 'النقدية وما في حكمها'], ['asset', 'Other current assets', 'أصول متداولة أخرى'], ['fixed', 'Fixed assets', 'الأصول الثابتة'], ['liab', 'Liabilities', 'الالتزامات'], ['equity', "Owner's equity", 'حقوق الملكية'], ['income', 'Operating revenue', 'إيرادات النشاط'], ['less', 'Deductions from revenue', 'خصومات ومردودات'], ['other', 'Other income', 'إيرادات أخرى'], ['direct', 'Cost of revenue', 'تكلفة النشاط'], ['expense', 'General and administrative expenses', 'المصروفات العمومية والإدارية'], ['finance', 'Finance costs', 'مصروفات تمويلية'], ['taxes', 'Income tax', 'ضريبة الدخل'], ['partners', 'Partners', 'الشركاء']];
function AccountPicker({ x, p }) {
  const now = String(x.q.account || 'bank'); const list = useMemo(() => { const m = Object.fromEntries(trialBalance(x.b, x.b.start, x.b.today).rows.map((a) => [a.id, a])); m[now] ||= accountOf(x.b, now); m.bank ||= ACCOUNTS.bank; return Object.values(m).sort((a, z) => a.code - z.code); }, [x.b, now]);
  return <select className="field w-auto max-w-full" value={now} onChange={(e) => p.set({ account: e.target.value })} aria-label={T('Account', 'الحساب')}>{TYPES.map(([k, en, ar]) => { const l = list.filter((a) => a.type === k); return l.length ? <optgroup key={k} label={T(en, ar)}>{l.map((a) => <option key={a.id} value={a.id}>{T(a.en, a.ar)}</option>)}</optgroup> : null; })}</select>;
}

// البحث بيستنى لحد ما الكتابة تقف، عشان دفاتر سنة كاملة ما تتفلترش مع كل حرف
function Search({ p, value }) {
  const [text, setText] = useState(value); useEffect(() => { if (text === value) return undefined; const w = setTimeout(() => p.set({ text }), 300); return () => clearTimeout(w); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input className="field !w-52" value={text} onChange={(e) => setText(e.target.value)} placeholder={T('Name, invoice, receipt…', 'اسم أو رقم فاتورة أو إيصال')} aria-label={T('Search', 'بحث')} />;
}

/** المقارنة بإيه. اللي الحسابات ما بتغطيهوش ما بيظهرش. */
function Compare({ r, x, p }) {
  const { b } = x; const list = r.key === 'sheet' ? (compareDay(b, p.day)?.endsWith('-12-31') && p.day.slice(5, 7) !== '01' ? [['', 'Compared with the end of the previous year', 'مقارنة بنهاية السنة السابقة'], ['month', 'Compared with the end of the previous month', 'مقارنة بنهاية الشهر السابق']] : [])
    : [['', 'Compared with the previous period', 'مقارنة بالفترة السابقة'], ...(before(p.from, p.to, 'year').to >= b.start ? [['year', 'Compared with the same period last year', 'مقارنة بالفترة نفسها من السنة السابقة']] : []), ...(r.key === 'pnl' && monthsIn(p.from, p.to).length > 1 ? [['month', 'Month by month', 'شهرًا بشهر']] : [])];
  return list.length > 1 ? <select className="field w-auto max-w-full" value={list.some((o) => o[0] === x.q.by) ? x.q.by : ''} onChange={(e) => p.set({ by: e.target.value })} aria-label={T('Comparison', 'المقارنة')}>{list.map(([k, en, ar]) => <option key={k} value={k}>{T(en, ar)}</option>)}</select> : null;
}
function Tools({ r, x, p }) {
  if (r.key === 'ledger') return <AccountPicker x={x} p={p} />; if (['pnl', 'sheet', 'cash', 'equity', 'ratios'].includes(r.key)) return <Compare r={r} x={x} p={p} />; if (r.key !== 'journal') return null;
  return <><select className="field w-auto" value={x.q.kind || ''} onChange={(e) => p.set({ kind: e.target.value })} aria-label={T('Type', 'النوع')}><option value="">{T('All entries', 'جميع القيود')}</option>{KINDS.map(([k, en, ar]) => <option key={k} value={k}>{T(en, ar)}</option>)}</select>
    <select className="field w-auto" value={x.q.by || ''} onChange={(e) => p.set({ by: e.target.value, text: null })} aria-label={T('Detail', 'التفصيل')}><option value="">{T('An entry per transaction', 'قيد لكل عملية')}</option><option value="day">{T('Daily totals', 'إجمالي كل يوم')}</option></select>
    {x.q.by !== 'day' && <Search p={p} value={x.q.text || ''} />}</>;
}
// زرار الكتابة اللي يخص التقرير ده
const ADD = { assets: ['asset', 'Add an asset', 'إضافة أصل'], equity: ['take_out', 'Record a drawing', 'تسجيل مسحوبات'], journal: ['', 'New entry', 'قيد جديد'], sheet: ['opening', 'Opening balances', 'الأرصدة الافتتاحية'], vat: ['tax', 'Record a VAT payment', 'تسجيل سداد الضريبة'] };

function Report({ r }) {
  const { can, clinic } = useApp(); const cur = clinic?.currency; const p = usePeriod(r.period); const { lang } = p; const { book, missing, offline } = useBooks(); const visits = useTable('appointments'); const appts = r.plain ? visits : null; const save = useExportFile(); const [write, setWrite] = useState(null); const [all, setAll] = useState(false); const say = (f) => inLang(lang, f);
  const need = r.needs.filter((k) => missing.includes(k)); const qs = JSON.stringify(p.q); const x = useMemo(() => book && { ...book, appts, from: p.from, to: p.to, day: p.day, q: JSON.parse(qs) }, [book, appts, p.from, p.to, p.day, qs]); const out = useMemo(() => (x && !need.length ? inLang(lang, () => r.make(x)) : null), [x, r, need.length, lang]);
  const back = r.plain ? '/reports?tab=work' : `/reports${p.search}`; const name = say(() => r.name()); if (need.length) return <div className="rise"><PageHead back={back} title={name} /><NeedPerms list={need} /></div>;
  if (!out) return <div className="rise"><PageHead back={back} title={name} /><Loading /></div>;
  const edit = can('expenses.edit'); const add = edit && ADD[r.key]; const parts = hasPiasters(out.tables); const rows = out.tables.reduce((s, y) => s + y.rows.length, 0); const print = `/print/report/${r.key}?${new URLSearchParams({ ...x.q, from: p.from, to: p.to })}`;
  const excel = () => save('financial reports', `${name} - ${r.period === 'on' ? p.day : say(() => T(`${p.from} to ${p.to}`, `من ${p.from} إلى ${p.to}`))}.xlsx`, rows, async () => { const { makeXlsx } = await import('../../lib/xlsx.js'); return makeXlsx([say(() => sheetOf(r, out, x))]); });
  // جدول من عمودين أو تلاتة ما ياخدش عرض الشاشة كله، عشان الرقم ما يبعدش عن اسمه
  const side = out.tables.filter((y) => y.side); const main = out.tables.filter((y) => !y.side && !y.below && !y.paper); const block = (y, i) => (
    <section key={y.title || i} className={`panel p-3 sm:p-5 ${!side.length && y.cols.length < 4 && !y.wide ? 'max-w-3xl' : ''}`}>{y.title && <h2 className="text-title-3 title mb-2 px-1.5 sm:px-2.5">{y.title}</h2>}
      {y.rows.length ? <div className="overflow-x-auto"><FinTable table={y} piasters={parts} lang={lang} limit={all ? 0 : 200} onEdit={edit ? (e) => setWrite({ entry: e }) : null} /></div> : <p className="muted px-1.5 sm:px-2.5 py-3">{y.empty || say(() => T('No items in this period.', 'لا توجد بنود خلال هذه الفترة.'))}</p>}
      {!all && y.rows.length > 201 && <button type="button" className="btn-secondary btn-md mt-4" onClick={() => setAll(true)}>{T(`Show all ${num(y.rows.length)} lines`, `عرض الكل (${num(y.rows.length)} سطرًا)`)}</button>}</section>);
  const notes = [...(hasMinus(out.tables) ? [say(() => T('Figures in brackets are deductions or negative amounts.', 'الأرقام بين قوسين مخصومة أو سالبة.'))] : []), ...(out.notes || []), ...(out.tips || [])];
  return (
    <div className="rise">
      <PageHead back={back} title={out.sub ? `${name}: ${out.sub}` : name} subtitle={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{say(() => [spanOf(r, x, out), !r.plain && amountsIn(cur)].filter(Boolean).join(' · '))}</span>{out.ok && <span className="chip chip-ok">{out.ok}</span>}</span>}
        actions={<>{add && (r.key !== 'sheet' || !x.b.set) && <button type="button" className="btn-secondary btn-md" onClick={() => setWrite({ kind: add[0] })}>{T(add[1], add[2])}</button>}{out.act && <Link className="btn-secondary btn-md" to={out.act[0]}>{out.act[1]}</Link>}
          <Link className="btn-secondary btn-md" to={print}><Printer size={16} aria-hidden="true" />{T('Print', 'طباعة')}</Link><button type="button" className="btn-secondary btn-md" onClick={excel}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button></>} />
      <PeriodBar p={p} kind={r.period}><Tools r={r} x={x} p={p} /></PeriodBar>
      {offline && r.full && <Offline />}
      {x.b.set && r.full && (r.period === 'on' ? p.day : p.from) < x.b.start && <p className="chip chip-warn whitespace-normal !rounded-field py-1.5 mb-4">{T(`The accounts start on ${day(x.b.start)}, the date of the opening balances. Earlier transactions are not in this report.`, `تبدأ الحسابات في ${day(x.b.start)}، وهو تاريخ الأرصدة الافتتاحية. ولا يشمل التقرير ما سبقه من عمليات.`)}</p>}
      <Warnings list={out.warn} cur={cur} lang={lang} />
      <div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
        {out.stats?.length > 0 && <Figures list={out.stats} cur={cur} lang={lang} />}
        {r.key === 'journal' ? <Journal x={x} lang={lang} onEdit={edit ? (e) => setWrite({ entry: e }) : null} />
          : <div className="space-y-5">{side.length ? <div className="grid xl:grid-cols-2 gap-5 items-start"><div className="space-y-5 min-w-0">{main.map(block)}</div><div className="space-y-5 min-w-0">{side.map(block)}</div></div> : main.map(block)}{out.tables.filter((y) => y.below).map(block)}</div>}
        {notes.length > 0 && <ul className="mt-4 space-y-1 text-body-s muted">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      </div>
      {write && <EntryDialog kind={write.kind} entry={write.entry} book={x} onClose={() => setWrite(null)} />}
    </div>
  );
}

export default function ReportPage() {
  const { key } = useParams(); const { can } = useApp(); const r = REPORTS[key];
  if (!(r?.open || ['reports.financial']).every(can)) return <NotAllowed />; return r ? <Report key={key} r={r} /> : <Navigate to="/reports" replace />;
}
