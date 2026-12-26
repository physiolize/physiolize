// تقارير التشغيل: مين بيكمّل، الناس بتيجي منين، ساعات الشغل، وأسباب الإلغاء
import { useMemo } from 'react';
import { Download } from 'lucide-react';
import { useTable, useLookups, useApp } from '../lib/app.jsx';
import { t, L } from '../lib/i18n.js';
import { fmtDate, money, num, personName, today } from '../lib/format.js';
import { useExport } from '../lib/exporting.js';
import { BarChart, Empty, Panel, Stat } from '../components/ui.jsx';
import { CANCEL_REASONS, SOURCES, frontReports } from './front.js';
import { T, nm } from './catalog.js';

const Rows = ({ data, names, unknown }) => { const total = Object.values(data).reduce((s, n) => s + n, 0); const rows = Object.entries(data).sort((a, b) => b[1] - a[1]); if (!rows.length) return <Empty title="—" />;
  return <ul className="space-y-2.5">{rows.map(([k, n]) => <li key={k}><div className="flex justify-between text-body-s"><span>{nm(names.find((x) => x[0] === k)) || unknown}</span><span className="tabular">{n} · {Math.round((n / total) * 100)}%</span></div><div className="h-2 rounded-full bg-ink-100 dark:bg-night-elevated mt-1"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${(n / total) * 100}%` }} /></div></li>)}</ul>; };
export default function FrontReports({ from }) {
  const saveFile = useExport();
  const { can, clinic } = useApp(); const patients = useTable('patients'); const appts = useTable('appointments'); const invoices = useTable('invoices'); const discharges = useTable('discharges'); const staffHours = useTable('staff_hours'); const clinicHours = useTable('clinic_hours'); const { therapists } = useLookups(); const to = today();
  const r = useMemo(() => frontReports({ patients, appts, invoices, discharges, staffHours, clinicHours, members: therapists, from, to }), [patients, appts, invoices, discharges, staffHours, clinicHours, therapists, from, to]);
  const mn = (m) => new Intl.DateTimeFormat(document.documentElement.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'short' }).format(new Date(`${m}T12:00:00`));
  const csv = () => saveFile('front desk report', 'front-desk-report.csv', [[`${from} → ${to}`], ['New patients who came 3+ times', r.kept, 'of', r.started], ['Average visits before discharge', r.avgToDischarge ?? '', 'files', r.discharged], [], ['Source', 'Patients'], ...Object.entries(r.sources), [], ['Month', 'New patients'], ...r.months.map((m) => [m.month.slice(0, 7), m.n]), [], ['Cancelled because', 'Visits'], ...Object.entries(r.cancels), [], ['Therapist', 'Booked hours', 'Working hours', '%'], ...r.util.map((u) => [personName(u.m, 'en'), u.booked, u.open || '', u.pct ?? '']), ...(can('reports.financial') ? [[], ['Sold', 'Count', 'Value'], ...r.top.map((x) => [x.name_en, x.qty, x.value])] : [])]);
  return (
    <section className="mt-8"><div className="flex items-center justify-between gap-3 mb-3"><h2 className="text-title-2 title">{T('Front desk and growth', 'التشغيل والنمو')}</h2><button type="button" className="btn-secondary btn-sm" onClick={csv}><Download size={15} />{t('export_csv')}</button></div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4"><Stat label={T('New patients who stayed', 'جداد كمّلوا معانا')} value={r.started ? `${Math.round((r.kept / r.started) * 100)}%` : '—'} hint={T(`${r.kept} of ${r.started} came 3 times or more`, `${r.kept} من ${r.started} حضروا 3 جلسات أو أكتر`)} hintWrap />
        <Stat label={T('Visits before discharge', 'جلسات لحد الخروج')} value={r.avgToDischarge != null ? num(r.avgToDischarge, 1) : '—'} hint={T(`average of ${r.discharged} files`, `متوسط ${r.discharged} ملف`)} /><Stat label={T('New this month', 'جداد الشهر ده')} value={r.months.at(-1).n} /></div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title={T('New patients each month', 'مرضى جداد كل شهر')}><BarChart data={r.months.map((m) => ({ label: mn(m.month), value: m.n }))} /></Panel>
        <Panel title={T('How they heard of us', 'عرفونا منين')}><Rows data={r.sources} names={SOURCES} unknown={T('Not written', 'مش مكتوب')} /></Panel>
        <Panel title={T('Booked hours', 'الساعات المحجوزة')}>{r.util.length ? <table className="table"><thead><tr><th>{t('therapist')}</th><th>{T('Booked', 'محجوز')}</th><th>{T('Working', 'متاح')}</th><th>%</th></tr></thead><tbody>{r.util.map((u) => <tr key={u.m.id}><td>{personName(u.m)}</td><td className="tabular">{u.booked}</td><td className="tabular">{u.open || '—'}</td><td className="tabular title">{u.pct != null ? `${u.pct}%` : '—'}</td></tr>)}</tbody></table> : <Empty title="—" />}{r.util.some((u) => !u.open) && <p className="hint mt-2">{T('Set working hours in Settings to see the percentage.', 'سجّل ساعات الشغل في الإعدادات عشان النسبة تظهر.')}</p>}</Panel>
        <Panel title={T('Why visits were cancelled', 'أسباب الإلغاء')}><Rows data={r.cancels} names={CANCEL_REASONS} unknown={T('Not written', 'مش مكتوب')} /></Panel>
        {can('reports.financial') && <Panel title={T('Best sellers', 'الأكتر مبيعًا')} className="lg:col-span-2">{r.top.length ? <table className="table"><thead><tr><th>{t('item')}</th><th>{t('qty')}</th><th>{T('Value before discount', 'القيمة قبل الخصم')}</th></tr></thead><tbody>{r.top.map((x, i) => <tr key={i}><td>{L(x)}</td><td className="tabular">{x.qty}</td><td className="tabular">{money(x.value, clinic?.currency)}</td></tr>)}</tbody></table> : <Empty title="—" />}</Panel>}
      </div><p className="text-caption muted mt-3">{fmtDate(from)} → {fmtDate(to)}</p></section>
  );
}
