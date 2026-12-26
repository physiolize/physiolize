// «الفلوس» لصاحب المركز: الشهر داخل وخارج، ومين عليه، والدرج، والمرتبات
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { L, t } from '../../lib/i18n.js';
import { addDays, addMonths, fmtDate, money, monthStart, patientName, today } from '../../lib/format.js';
import { round2 } from '../../lib/ledger.js';
import { DateField, PageHead } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { DrawerCounts, PayCard } from './Accountant.jsx';
import { MonthLines } from './Boss.jsx';
import { Card } from './parts.jsx';
import { useMoney, useMonthMoney } from './money.js';

const Bars = ({ rows, cur }) => { const top = Math.max(1, ...rows.map((r) => r[1])); return <ul className="space-y-2.5">{rows.map(([k, v]) => <li key={k}><div className="flex justify-between gap-3 text-body-s"><span>{k}</span><span className="tabular">{money(v, cur)}</span></div><div className="h-1.5 rounded-full bg-ink-200 dark:bg-night-elevated overflow-hidden mt-1" aria-hidden="true"><div className="h-full bg-brand-600 rounded-full" style={{ width: `${Math.max(2, Math.round((v / top) * 100))}%` }} /></div></li>)}</ul>; };

export default function MoneyPage() {
  const { can, clinic } = useApp(); const { patientById } = useLookups(); const cats = useTable('expense_categories'); const [month, setMonth] = useState(monthStart()); const m = useMoney(); const mm = useMonthMoney(month); const cur = clinic?.currency; const cat = Object.fromEntries(cats.map((c) => [c.id, c]));
  const by = (o, name) => Object.entries(o).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [name(k), v]); const debts = [...m.debts].sort((a, b) => b.due - a.due);
  const links = [['/billing', T('Invoices', 'الفواتير'), can('billing.view')], ['/insurance', T('Insurance', 'التأمين'), can('billing.view')], ['/expenses', t('nav_expenses'), can('expenses.view')], ['/payroll', t('nav_payroll'), can('payroll.view')], ['/reports', t('nav_reports'), can('reports.financial')]].filter((x) => x[2]);
  return (
    <div className="rise">
      <PageHead title={T('Money', 'الفلوس')} actions={<DateField type="month" required className="field w-auto" max={today().slice(0, 7)} value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} aria-label={t('month')} />} />
      <nav className="flex flex-wrap gap-2 mb-5" aria-label={T('Money', 'الفلوس')}>{links.map(([to, name]) => <Link key={to} className="btn-secondary btn-md" to={to}>{name}</Link>)}</nav>
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="space-y-5"><Card title={T('The month', 'الشهر')} action={<Link className="btn-ghost btn-sm" to={`/reports/pnl?from=${month}&to=${addDays(addMonths(month, 1), -1)}`}>{T('Profit and loss', 'الأرباح والخسائر')}</Link>}><MonthLines m={mm} cur={cur} /></Card>{can('payroll.view') && <PayCard />}</div>
        <div className="space-y-5"><Card title={T('How it came in', 'دخل إزاي')}>{Object.keys(mm.byMethod).length ? <Bars cur={cur} rows={by(mm.byMethod, (k) => t(`pm_${k}`))} /> : <p className="muted">{T('Nothing yet.', 'مفيش لسه.')}</p>}</Card>
          {mm.out !== null && <Card title={T('What it went on', 'اتصرف في إيه')}>{mm.out > 0 ? <Bars cur={cur} rows={by(mm.byCat, (k) => L(cat[k]) || T('Other', 'أخرى'))} /> : <p className="muted">{T('Nothing yet.', 'مفيش لسه.')}</p>}</Card>}</div>
        <div className="space-y-5"><Card title={T('Who owes', 'مين عليه فلوس')} action={<span className="tabular text-label title">{money(round2(debts.reduce((s, x) => s + x.due, 0)), cur)}</span>}>
          {debts.length ? <><ul>{debts.slice(0, 6).map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-2.5 border-t line first:border-t-0"><Link className="min-w-0 truncate text-label title hover:underline" to={`/patients/${x.id}`}>{patientName(patientById[x.id])}<span className="block text-caption muted font-normal">{T('since', 'من')} {fmtDate(x.since, 'short')}</span></Link><span className="tabular">{money(x.due, cur)}</span></li>)}</ul>{debts.length > 6 && <Link className="btn-ghost btn-sm mt-2" to="/billing?tab=overdue">{T(`All ${debts.length}`, `الكل (${debts.length})`)}</Link>}</> : <p className="muted">{T('Nobody owes anything.', 'محدش عليه حاجة.')}</p>}</Card>
          <DrawerCounts short /></div>
      </div>
    </div>
  );
}
