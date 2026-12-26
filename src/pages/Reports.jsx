import { lazy, Suspense, useMemo, useState } from 'react';
import { Users, CalendarCheck, TrendingDown, Wallet, UserX, Download } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { t, L } from '../lib/i18n.js';
import { money, num, pct, today, addDays, monthStart, addMonths, fmtDate, localDateOf, personName } from '../lib/format.js';
import { useExport } from '../lib/exporting.js';
import { conditionGroupLabel } from '../lib/labels.js';
import { incomeRows } from '../lib/income.js';
import { nextOn } from '../lib/flags.js';
import { NO_DATA, w as formal } from '../next/workwords.js';
import { entryNet, isSalaryCategory } from '../lib/ledger.js';
import { PageHead, Panel, Stat, BarChart, Donut, CHART_COLORS, Empty } from '../components/ui.jsx';

const FrontReports = lazy(() => import('../next/FrontReports.jsx'));

// inside: جوه تاب «التقارير التشغيلية» في الشكل الجديد. العنوان فوقه، والفلوس ليها تقاريرها.
export default function Reports({ inside, actions }) {
  const w = nextOn() ? formal : t; const none = nextOn() ? NO_DATA() : undefined;
  const saveFile = useExport();
  const { can, clinic, me } = useApp();
  const appts = useTable('appointments');
  const sessions = useTable('treatment_sessions');
  const patients = useTable('patients');
  const payments = useTable('payments');
  const revenueRows = useTable('revenue_entries');
  const expenses = useTable('expenses');
  const payroll = useTable('payroll_entries');
  const advances = useTable('staff_advances');
  const cats = useTable('expense_categories');
  const invoices = useTable('invoices');
  const claims = useTable('insurance_claims');
  const { therapists, staff, staffById, insurerById, serviceById } = useLookups();
  const [period, setPeriod] = useState('90');
  // كل واحد بيشوف الأرقام اللي من حقه: الأخصائي أرقامه هو، واللي مش بيقرا النوتات بيشوف الزيارات مش «0 جلسة»
  const everyone = can('patients.view_all');
  const seesNotes = can('clinical.view');
  const [picked, setScope] = useState('clinic');
  const scope = everyone ? picked : 'mine';
  const cur = clinic?.currency || 'EGP';
  const from = period === 'year' ? `${today().slice(0, 4)}-01-01` : addDays(today(), -Number(period));
  const financial = can('reports.financial') && !inside;
  // من غير صلاحية المرتبات ما نقدرش نخصمها، فالشاشة بتقول «قبل المرتبات» بدل صافي ناقص.
  const seesPay = can('payroll.view');

  const r = useMemo(() => {
    const inRange = (d) => d >= from && d <= today();
    const mineOnly = scope === 'mine';
    const A = appts.filter((a) => inRange(localDateOf(a.starts_at)) && (!mineOnly || a.therapist_id === me?.id));
    const S = sessions.filter((s) => inRange(s.session_date) && s.note_type !== 'progress' && ['signed', 'cosigned', 'awaiting_cosign'].includes(s.status) && (!mineOnly || s.author_id === me?.id));
    const attended = A.filter((a) => a.status === 'completed').length;
    const missed = A.filter((a) => a.status === 'no_show').length;

    // Pain drop: first vs latest recorded pain per patient in the period.
    const byPatient = {};
    for (const s of [...S].sort((a, b) => a.session_date.localeCompare(b.session_date))) {
      if (s.pain_before == null) continue;
      (byPatient[s.patient_id] ||= []).push(s.pain_after ?? s.pain_before);
    }
    const drops = Object.values(byPatient).filter((v) => v.length >= 2).map((v) => v[0] - v[v.length - 1]);
    const avgDrop = drops.length ? drops.reduce((x, y) => x + y, 0) / drops.length : 0;

    // Sessions per week (last 8 weeks of the period)
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(today(), -7 * (7 - i)));
    const perWeek = weeks.map((w) => ({ label: fmtDate(w, 'short'), value: (seesNotes ? S.map((s) => s.session_date) : A.filter((a) => a.status === 'completed').map((a) => localDateOf(a.starts_at))).filter((d) => d > addDays(w, -7) && d <= w).length }));

    const groups = {};
    for (const p of patients.filter((x) => !mineOnly || x.primary_therapist_id === me?.id)) groups[p.condition_group || 'Other'] = (groups[p.condition_group || 'Other'] || 0) + 1;
    const conditionParts = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v], i) => ({ label: conditionGroupLabel(k), value: v, color: CHART_COLORS[i % CHART_COLORS.length] }));

    const perf = (scope === 'mine' ? staff.filter((m) => m.id === me?.id) : therapists).map((th) => {
      const ts = S.filter((s) => s.author_id === th.id);
      const ta = A.filter((a) => a.therapist_id === th.id);
      const billed = ta.filter((a) => a.status === 'completed').reduce((s, a) => s + Number(serviceById[a.service_id]?.price || 0), 0);
      const pd = {};
      for (const s of [...ts].sort((a, b) => a.session_date.localeCompare(b.session_date))) if (s.pain_before != null) (pd[s.patient_id] ||= []).push(s.pain_after ?? s.pain_before);
      const dd = Object.values(pd).filter((v) => v.length >= 2).map((v) => v[0] - v[v.length - 1]);
      const done = ta.filter((a) => a.status === 'completed');
      return {
        th, sessions: seesNotes ? ts.length : done.length, patients: new Set((seesNotes ? ts : done).map((s) => s.patient_id)).size, billed,
        noShow: ta.length ? (ta.filter((a) => a.status === 'no_show').length / ta.length) * 100 : 0,
        drop: dd.length ? dd.reduce((x, y) => x + y, 0) / dd.length : null,
      };
    }).filter((x) => x.sessions || x.billed).sort((a, b) => b.sessions - a.sessions);

    // دفعات الفواتير + الإيراد اليدوي — نفس الحساب في الداشبورد والحسابات.
    const income = incomeRows(payments, revenueRows);
    const months = Array.from({ length: 6 }, (_, i) => addMonths(monthStart(), i - 5));
    const costs = expenses.filter((e) => !(seesPay && e.payroll_covered)).map((e) => ({ day: e.spent_on, amount: Number(e.amount) }));
    // الكاش اللي خرج للموظفين يوم ما خرج: صافي المرتب، والسلفة يوم ما اتاخدت.
    const pay = seesPay ? [
      ...payroll.filter((e) => e.paid_on && !e.deleted_at).map((e) => ({ day: e.paid_on, amount: entryNet(e) })),
      ...advances.filter((a) => !a.deleted_at).map((a) => ({ day: a.given_on, amount: Number(a.amount) })),
    ] : [];
    const salaryCats = new Set(cats.filter(isSalaryCategory).map((c) => c.id));
    const maybeTwice = pay.some((x) => inRange(x.day))
      ? expenses.filter((e) => inRange(e.spent_on) && salaryCats.has(e.category_id) && !e.payroll_covered).reduce((s, e) => s + Number(e.amount), 0) : 0;
    const disc = {};
    for (const i of invoices.filter((x) => x.status !== 'void' && inRange(x.issued_on) && Number(x.discount_amount) > 0)) {
      const k = i.coupon_id ? 'coupon' : i.discount_reason || 'none';
      disc[k] = (disc[k] || 0) + Number(i.discount_amount);
    }
    const byUser = Object.fromEntries(staff.map((m) => [m.user_id, m]));
    const discBy = {};
    for (const i of invoices.filter((x) => x.status !== 'void' && inRange(x.issued_on) && Number(x.discount_amount) > 0 && !x.coupon_id)) {
      const k = byUser[i.created_by]?.id || '';
      discBy[k] = (discBy[k] || 0) + Number(i.discount_amount);
    }
    const money6 = months.map((m) => {
      const next = addMonths(m, 1);
      return {
        label: new Intl.DateTimeFormat(document.documentElement.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'short' }).format(new Date(`${m}T12:00:00`)),
        revenue: income.filter((r) => r.day >= m && r.day < next).reduce((s, r) => s + r.amount, 0),
        expenses: [...costs, ...pay].filter((e) => e.day >= m && e.day < next).reduce((s, e) => s + e.amount, 0),
      };
    });
    const P = income.filter((r) => inRange(r.day));
    const revenue = P.reduce((s, r) => s + r.amount, 0);
    const spent = costs.filter((e) => inRange(e.day)).reduce((s, e) => s + e.amount, 0);
    const paidPay = pay.filter((e) => inRange(e.day)).reduce((s, e) => s + e.amount, 0);
    const methods = {};
    for (const r of P) methods[r.method] = (methods[r.method] || 0) + r.amount;
    const methodParts = Object.entries(methods).sort((a, b) => b[1] - a[1]).map(([k, v], i) => ({ label: t(`pm_${k}`), value: Math.round(v), color: CHART_COLORS[i % CHART_COLORS.length] }));
    const recv = {};
    for (const c of claims.filter((x) => !['paid', 'rejected'].includes(x.status))) recv[c.insurer_id] = (recv[c.insurer_id] || 0) + Number(c.amount);

    return {
      activePatients: patients.filter((p) => p.status === 'active' && (!mineOnly || p.primary_therapist_id === me?.id)).length,
      attended, missed,
      attendance: attended + missed ? (attended / (attended + missed)) * 100 : 0,
      avgDrop, perWeek, conditionParts, perf, money6, revenue, spent, paidPay, maybeTwice, disc, discBy, methodParts, recv,
    };
  }, [appts, sessions, patients, payments, revenueRows, expenses, payroll, advances, cats, invoices, staff, seesPay, claims, therapists, serviceById, from, scope, seesNotes, me]);

  const exportPerf = () => saveFile('therapist report', 'therapist-performance.csv', [
    ['Therapist', 'Sessions', 'Patients', 'Missed %', 'Avg pain drop', 'Billed'],
    ...r.perf.map((x) => [personName(x.th, 'en'), x.sessions, x.patients, Math.round(x.noShow), x.drop?.toFixed(1) ?? '', x.billed]),
  ]);

  return (
    <div className="rise">
      <PageHead title={inside ? null : t('reports')} subtitle={everyone ? undefined : w('reports_mine')}
        actions={<>
          <select className="field w-auto" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label={w('date')}>
            <option value="30">{w('last_30')}</option><option value="90">{w('last_90')}</option><option value="year">{w('this_year')}</option>
          </select>
          {can('clinical.edit') && everyone && <select className="field w-auto" value={scope} onChange={(e) => setScope(e.target.value)} aria-label={w('filter')}>
            <option value="clinic">{L(clinic)}</option><option value="mine">{w('my_patients')}</option>
          </select>}
          {actions}
        </>} />

      {can('reports.view') && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
            <Stat icon={Users} label={w('patients_in_care')} value={r.activePatients} />
            <Stat icon={CalendarCheck} label={w('attendance')} value={pct(r.attendance)} hint={`${r.attended} · ${w('appt_no_show')} ${r.missed}`} />
            {seesNotes && <Stat icon={TrendingDown} label={w('avg_pain_drop')} value={w('pts', { n: num(r.avgDrop, 1) })} hint={w('first_vs_latest')} />}
            <Stat icon={UserX} label={w('no_show_rate')} value={pct(100 - r.attendance)} tone={100 - r.attendance > 15 ? 'text-bad-600' : ''} />
          </div>
          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <Panel title={w(seesNotes ? 'sessions_by_week' : 'visits_by_week')} className={seesNotes ? 'lg:col-span-2' : 'lg:col-span-3'}><BarChart data={r.perWeek} /></Panel>
            {seesNotes && <Panel title={w('by_condition')}>{r.conditionParts.length ? <Donut parts={r.conditionParts} /> : <Empty art="reports" title={none} />}</Panel>}
          </div>
          <Panel title={w(scope === 'mine' ? 'my_numbers' : 'therapist_performance')} className="mb-4" pad={false}
            actions={<button type="button" className="btn-ghost btn-sm" onClick={exportPerf}><Download size={16} />{w('export_csv')}</button>}>
            <div className="overflow-x-auto">
              {r.perf.length ? (
                <table className="table">
                  <thead><tr><th>{w('therapist')}</th><th>{w(seesNotes ? 'sessions' : 'visits_done')}</th><th>{w('patients_count')}</th><th>{w('no_show_rate')}</th>{seesNotes && <th>{w('avg_pain_drop')}</th>}{financial && <th>{w('billed')}</th>}</tr></thead>
                  <tbody>{r.perf.map((x) => (
                    <tr key={x.th.id}>
                      <td>{personName(x.th)}</td><td className="tabular">{x.sessions}</td><td className="tabular">{x.patients}</td>
                      <td className="tabular">{pct(x.noShow)}</td>{seesNotes && <td className="tabular">{x.drop == null ? '—' : w('pts', { n: num(x.drop, 1) })}</td>}
                      {financial && <td className="tabular">{money(x.billed, cur)}</td>}
                    </tr>))}
                  </tbody>
                </table>
              ) : <Empty title={none} />}
            </div>
          </Panel>
        </>
      )}

      {financial && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
            <Stat icon={Wallet} label={t('revenue')} value={money(r.revenue, cur)} />
            <Stat label={t('expenses')} value={money(r.spent, cur)} />
            {seesPay && <Stat label={t('salaries_paid')} value={money(r.paidPay, cur)} />}
            <Stat label={t(seesPay ? 'net' : 'net_before_pay')} value={money(r.revenue - r.spent - r.paidPay, cur)} tone={r.revenue - r.spent - r.paidPay < 0 ? 'text-bad-600' : 'text-ok-600'} />
          </div>
          {r.maybeTwice > 0 && <p className="chip chip-warn whitespace-normal mb-4">{t('salaries_twice', { amount: money(r.maybeTwice, cur) })}</p>}
          <div className="grid lg:grid-cols-3 gap-4">
            <Panel title={t('revenue_by_month')} className="lg:col-span-2">
              <BarChart data={r.money6} format={(v) => money(v, cur)} series={[
                { key: 'revenue', color: '#0b3954', label: t('revenue') }, { key: 'expenses', color: '#5da399', label: t('expenses') }]} />
            </Panel>
            <div className="space-y-4">
              <Panel title={t('by_method')}>{r.methodParts.length ? <Donut parts={r.methodParts} size={120} /> : <Empty />}</Panel>
              {Object.keys(r.disc).length > 0 && (
                <Panel title={t('discounts_given')}>
                  <ul className="space-y-1.5">{Object.entries(r.disc).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                    <li key={k} className="flex justify-between text-body-s"><span>{t(`disc_${k}`)}</span><span className="tabular title">{money(v, cur)}</span></li>))}</ul>
                  {Object.keys(r.discBy).length > 0 && (
                    <ul className="space-y-1.5 mt-3 pt-3 border-t line">{Object.entries(r.discBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                      <li key={k} className="flex justify-between text-body-s"><span className="muted">{personName(staffById[k])}</span><span className="tabular">{money(v, cur)}</span></li>))}</ul>)}
                </Panel>
              )}
              <Panel title={t('insurance_receivable')}>
                {Object.keys(r.recv).length ? (
                  <ul className="space-y-1.5">{Object.entries(r.recv).map(([k, v]) => (
                    <li key={k} className="flex justify-between text-body-s"><span>{L(insurerById[k])}</span><span className="tabular title">{money(v, cur)}</span></li>
                  ))}</ul>
                ) : <Empty />}
              </Panel>
            </div>
          </div>
        </>
      )}
      {nextOn() && can('reports.view') && can('schedule.edit') && scope === 'clinic' && <Suspense fallback={null}><FrontReports from={from} /></Suspense>}
    </div>
  );
}
