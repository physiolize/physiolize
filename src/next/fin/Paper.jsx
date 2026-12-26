// أي تقرير مالي على ورق المركز. الجدول العريض بيتطبع بالعرض.
import { useMemo } from 'react';
import { useApp } from '../../lib/app.jsx';
import { T } from '../catalog.js';
import { spanOf } from './file.js';
import { REPORTS } from './reports.js';
import { FinTable, hasMinus, hasPiasters } from './table.jsx';
import { currencyName, useBooks, usePeriod } from './use.js';

export function ReportSheet({ id, Sheet }) {
  const r = REPORTS[id]; const { can, clinic } = useApp(); const p = usePeriod(r?.period); const { book, missing } = useBooks(); const qs = JSON.stringify(p.q); const x = useMemo(() => book && { ...book, from: p.from, to: p.to, day: p.day, q: JSON.parse(qs) }, [book, p.from, p.to, p.day, qs]);
  if (!r || !can('reports.financial') || r.needs.some((k) => missing.includes(k))) return null; if (!x) return <p className="p-10 text-center muted">{T('Putting the accounts together…', 'بنجمّع الحسابات…')}</p>;
  const out = r.make(x); const wide = out.tables.some((t) => t.wide && t.cols.length > 5); const parts = hasPiasters(out.tables);
  return (
    <><style>{`@media print { @page { size: A4 ${wide ? 'landscape' : 'portrait'}; margin: 12mm; } }`}</style>
      <Sheet wide={wide} tight title={out.sub ? `${r.name()}: ${out.sub}` : r.name()}><p className="text-body-s text-ink-600 -mt-4 mb-5">{spanOf(r, x, out)} · {currencyName(clinic?.currency)}{out.ok ? ` · ${out.ok}` : ''}</p>
        {out.tables.map((y, i) => <section key={i} className={`mb-7 ${y.rows.length < 20 ? 'break-inside-avoid' : ''}`}>{y.title && <h2 className="text-title-3 mb-1 break-after-avoid">{y.title}</h2>}{y.rows.length ? <div className="overflow-x-auto print:overflow-visible"><FinTable table={y} piasters={parts} paper /></div> : <p>{y.empty}</p>}</section>)}
        <ul className="text-caption text-ink-600 space-y-0.5">{hasMinus(out.tables) && <li>{T('A number in brackets is below zero.', 'الرقم اللي بين قوسين معناه بالسالب.')}</li>}{(out.warn || []).map((w) => <li key={w[0]}>{w[0]}</li>)}{(out.notes || []).map((n) => <li key={n}>{n}</li>)}</ul></Sheet></>
  );
}
