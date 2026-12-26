// «التقارير»: القوايم المالية الخمسة فوق برقم كل واحدة، وتحتها باقي التقارير بالكلام، وملف واحد للمحاسب.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useApp, useTable } from '../../lib/app.jsx';
import { L, t } from '../../lib/i18n.js';
import { addMonths, monthStart, num } from '../../lib/format.js';
import { monthEnd, profitLoss } from '../../lib/books.js';
import { useExportFile } from '../../lib/exporting.js';
import { ForwardIcon, PageHead, Tabs } from '../../components/ui.jsx';
import Work from '../../pages/Reports.jsx';
import { T } from '../catalog.js';
import { EntryDialog } from './Entry.jsx';
import { Legal } from './Legal.jsx';
import { legalOf, missingIn } from './official.js';
import { GROUPS, REPORTS, reportsFor } from './reports.js';
import { amount, cash } from './table.jsx';
import { PeriodBar, Offline, Loading, statText, toneOf } from './View.jsx';
import { useBooks, usePeriod } from './use.js';
import { inLang, monthName } from './words.js';

const short = (n) => (n >= 1e6 ? T(`${num(n / 1e6, 1)}M`, `${num(n / 1e6, 1)} مليون`) : n >= 1e4 ? T(`${num(n / 1e3, 0)}K`, `${num(n / 1e3, 0)} ألف`) : num(n));
const step = (top) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, top / 3))); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((s) => s * 3 >= top) || p * 10; };

/** الإيراد والتكاليف كل شهر، وتحت كل شهر ربحه. الأرقام كلها في تقرير «شهر بشهر». */
function Trend({ b, cur }) {
  const [on, setOn] = useState(null); const now = monthStart();
  const rows = useMemo(() => Array.from({ length: 6 }, (_, i) => addMonths(now, i - 5)).filter((m) => monthEnd(m) >= b.start).map((m) => { const p = profitLoss(b, m, monthEnd(m) < b.today ? monthEnd(m) : b.today); return { m, in: p.revenue, out: p.spent + p.share, left: p.profit }; }), [b, now]);
  if (rows.length < 2) return null; const s = step(Math.max(...rows.flatMap((r) => [r.in, r.out])) / 100); const top = s * 3; const h = (v) => `${Math.max(0, (v / 100 / top) * 100)}%`; const both = [['in', T('Revenue', 'الإيرادات'), 'var(--fin-in)'], ['out', T('Costs', 'التكاليف'), 'var(--fin-out)']];
  return (
    <section className="panel p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-4"><h2 className="text-title-3 title">{T('Monthly revenue and costs', 'الإيرادات والتكاليف الشهرية')}</h2>
        <div className="flex flex-wrap items-center gap-4">{both.map(([k, l, c]) => <span key={k} className="inline-flex items-center gap-1.5 text-body-s muted"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: c }} aria-hidden="true" />{l}</span>)}<Link className="btn-ghost btn-sm" to={`/reports/pnl?from=${rows[0].m}&to=${b.today}&by=month`}>{T('Month by month', 'شهرًا بشهر')}</Link></div></div>
      <div className="ltr grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div className="relative w-14 h-40" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className="absolute end-0 text-caption subtle tabular -translate-y-1/2" style={{ top: `${100 - (i / 3) * 100}%` }} dir="auto">{short(s * i)}</span>)}</div>
        <div className="relative h-40">{[0, 1, 2, 3].map((i) => <span key={i} className="absolute inset-x-0 border-t line" style={{ top: `${100 - (i / 3) * 100}%` }} aria-hidden="true" />)}
          <div className="absolute inset-0 flex">{rows.map((r) => (
            <button key={r.m} type="button" className={`relative flex-1 flex items-end justify-center gap-[2px] rounded-t-md outline-offset-[-2px] ${on === r.m ? 'bg-ink-100/60 dark:bg-night-elevated/60' : ''}`} onMouseEnter={() => setOn(r.m)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(r.m)} onBlur={() => setOn(null)} aria-label={`${monthName(r.m)}: ${both[0][1]} ${cash(r.in, cur, true)}, ${both[1][1]} ${cash(r.out, cur, true)}`}>
              {both.map(([k, , c]) => <span key={k} className="w-1/3 max-w-[24px] rounded-t" style={{ height: h(r[k]), background: c }} />)}
              {on === r.m && <span role="status" className="absolute z-20 bottom-full mb-1 left-1/2 -translate-x-1/2 panel shadow-lifted px-3 py-2 text-body-s text-start whitespace-nowrap pointer-events-none" dir={document.documentElement.dir || 'rtl'}><span className="block muted">{monthName(r.m)}</span>{both.map(([k, l, c]) => <span key={k} className="flex items-center gap-2"><span className="w-3 h-0.5" style={{ background: c }} /><b className="tabular">{cash(r[k], cur, true)}</b><span className="muted">{l}</span></span>)}</span>}
            </button>))}</div></div>
        <span /><div className="flex pt-2">{rows.map((r) => <div key={r.m} className="flex-1 min-w-0 text-center"><div className="text-caption muted truncate">{monthName(r.m, 'short')}</div><div className={`text-label-s tabular ${r.left < 0 ? 'text-bad-600' : 'title'}`} dir="ltr">{amount(Math.round(r.left / 100) * 100)}</div></div>)}</div>
      </div>
      <p className="text-caption muted mt-2">{T('The figure under each month is its net profit.', 'الرقم أسفل كل شهر هو صافي ربحه.')}</p>
    </section>
  );
}

function Money() {
  const p = usePeriod('m'); const { can, clinic } = useApp(); const cur = clinic?.currency; const { book, missing, offline } = useBooks(); const invoices = useTable('invoices'); const branches = useTable('branches'); const save = useExportFile(); const [write, setWrite] = useState(null); const [legal, setLegal] = useState(false); const [busy, setBusy] = useState(false); const edit = can('expenses.edit');
  const x = useMemo(() => book && { ...book, from: p.from, to: p.to, day: p.day, q: {} }, [book, p.from, p.to, p.day]); const list = useMemo(() => reportsFor(clinic, branches, invoices), [clinic, branches, invoices]); const ok = (r) => !r.needs.some((k) => missing.includes(k));
  const fig = useMemo(() => { if (!x || missing.length) return {}; const at = (k, n) => REPORTS[k].make(x).stats[n]; const tr = REPORTS.trial.make(x); return { pnl: at('pnl', 2), sheet: at('sheet', 0), cash: at('cash', 0), trial: [tr.ok ? T('Debits = credits', 'المدين = الدائن') : T('Debits and credits differ', 'المدين لا يساوي الدائن'), tr.ok ? T('Balanced', 'متزن') : T('Not balanced', 'غير متزن'), '', tr.ok ? 'ok' : 'bad'], journal: [T('Entries in the period', 'عدد قيود الفترة'), { i: REPORTS.journal.make(x).count }] }; }, [x, missing.length]);
  const file = async () => { setBusy(true); try { const { accountantFile } = await import('./file.js'); await save('financial reports', inLang(p.lang, () => `${T('Accounts', 'ملف الحسابات')} - ${L(clinic)} - ${T(`${p.from} to ${p.to}`, `من ${p.from} إلى ${p.to}`)}.xlsx`), book.b.entries.length, () => inLang(p.lang, () => accountantFile(x, list.filter(ok)))); } finally { setBusy(false); } };
  const main = list.filter((r) => r.group === 'main'); const link = (r) => `/reports/${r.key}${r.period === 'on' ? `?to=${p.to}${p.search.includes('&lang=') ? `&lang=${p.lang}` : ''}` : p.search}`;
  return (
    <>
      <PeriodBar p={p} kind="m"><span className="ms-auto flex flex-wrap gap-2">{edit && <button type="button" className="btn-secondary btn-md" onClick={() => setWrite('')}>{T('New entry', 'تسجيل قيد')}</button>}<button type="button" className="btn-secondary btn-md" disabled={!x || busy} onClick={file}><FileSpreadsheet size={16} aria-hidden="true" />{T('Excel for the accountant', 'ملف Excel للمحاسب')}</button>{!missing.length && <Link className="btn-primary btn-md" to={`/print/report/set${p.search}`}><Printer size={16} aria-hidden="true" />{T('Complete financial statements', 'القوائم المالية الكاملة')}</Link>}</span></PeriodBar>
      {offline && <Offline />}
      {x && !x.b.set && edit && <div className="panel p-4 mb-5 flex flex-wrap items-center gap-x-4 gap-y-3"><p className="flex-1 min-w-[220px] text-body">{T('Record the opening balances once, so that the balance sheet shows the actual financial position.', 'سجّل الأرصدة الافتتاحية مرة واحدة لتعبر الميزانية عن المركز المالي الفعلي.')}</p><button type="button" className="btn-primary btn-md" onClick={() => setWrite('opening')}>{T('Record them', 'تسجيلها')}</button></div>}
      {can('settings.manage') && missingIn(legalOf(clinic)).length > 2 && <div className="panel p-4 mb-5 flex flex-wrap items-center gap-x-4 gap-y-3"><p className="flex-1 min-w-[220px] text-body">{T('Add the official details of the centre (commercial register, tax and licence numbers), so that they appear at the top of the printed reports.', 'أضف البيانات الرسمية للمركز (السجل التجاري والرقم الضريبي والترخيص) لتظهر أعلى التقارير المطبوعة.')}</p><button type="button" className="btn-secondary btn-md" onClick={() => setLegal(true)}>{T('Add them', 'إضافتها')}</button></div>}
      {!x ? <Loading /> : <div className="space-y-5">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">{main.map((r) => { const f = fig[r.key]; return (
          <Link key={r.key} to={link(r)} className="panel p-4 sm:p-5 flex sm:block items-center justify-between gap-3 hover:opacity-90"><span className="min-w-0"><h2 className="text-title-3 title">{r.name()}</h2><span className="block text-body-s muted sm:hidden">{f ? f[0] : ok(r) ? r.hint() : T('Requires further access', 'يتطلب صلاحيات إضافية')}</span></span>{f && <p className={`text-title-3 sm:text-title-2 tabular shrink-0 sm:mt-2 ${toneOf(f[3])}`} style={{ fontWeight: 700 }}>{statText(f[1], cur, true)}</p>}<p className="hidden sm:block text-body-s muted mt-0.5">{f ? f[0] : ok(r) ? r.hint() : T('Requires further access', 'يتطلب صلاحيات إضافية')}</p></Link>); })}</div>
        <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-5 items-start">{!missing.length && <Trend b={x.b} cur={cur} />}{Object.entries(GROUPS).filter(([g]) => g !== 'main').map(([g, [en, ar]]) => <section key={g} className="panel p-5"><h2 className="text-title-3 title mb-1">{T(en, ar)}</h2><ul>{list.filter((r) => r.group === g).map((r) => <li key={r.key} className="border-t line first:border-t-0"><Link to={link(r)} className="flex items-center gap-3 py-3 group"><span className="flex-1 min-w-0"><span className="block text-label title group-hover:underline">{r.name()}</span><span className="block text-body-s muted">{ok(r) ? r.hint() : T('Requires further access', 'يتطلب صلاحيات إضافية')}</span></span><ForwardIcon size={18} className="subtle shrink-0" aria-hidden="true" /></Link></li>)}</ul></section>)}</div>
      </div>}
      {write !== null && <EntryDialog kind={write} book={x} onClose={() => setWrite(null)} />}{legal && <Legal onClose={() => setLegal(false)} />}
    </>
  );
}

export default function ReportsHome() {
  const { can } = useApp(); const [params, setParams] = useSearchParams(); const sheet = can('reports.view') && can('patients.view_all') && <Link className="btn-primary btn-md" to="/reports/activity"><Printer size={16} aria-hidden="true" />{T('Official statistics statement', 'بيان إحصائي رسمي')}</Link>; if (!can('reports.financial')) return <Work actions={sheet} />; const tab = can('reports.view') && params.get('tab') === 'work' ? 'work' : 'money';
  return (
    <div className="rise">
      <PageHead title={t('reports')} />
      {can('reports.view') && <Tabs value={tab} onChange={(v) => setParams(v === 'work' ? { tab: v } : {}, { replace: true })} tabs={[{ value: 'money', label: T('Financial reports', 'التقارير المالية') }, { value: 'work', label: T('Operational reports', 'التقارير التشغيلية') }]} />}
      {tab === 'work' ? <Work inside actions={sheet} /> : <Money />}
    </div>
  );
}
