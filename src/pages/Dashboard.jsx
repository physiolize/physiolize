import { unbilledVisits } from '../lib/billing.js';
import { subscriptionState, useSubscription } from '../lib/subscription.js';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Users, CalendarCheck, PenLine, Wallet, UserPlus, CalendarDays, ListChecks, BarChart3, PackageOpen, Receipt } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { nextOn } from '../lib/flags.js';
import { useSheet } from '../next/visit.jsx';
import { t, L } from '../lib/i18n.js';
import { money, fmtTime, today, monthStart, relDay, patientName, personName, localDateOf, fmtDate, addDays, weekStart } from '../lib/format.js';
import { openWeekdays, forecastWeek, staffDay } from '../lib/workdays.js';
import { incomeRows, sumBetween } from '../lib/income.js';
import { patientDueOn } from '../lib/ledger.js';
import { APPT_STATUS, label, tone } from '../lib/labels.js';
import { PageHead, Panel, Stat, Empty, StatusChip, Avatar, BarChart } from '../components/ui.jsx';
import Alerts from '../components/Alerts.jsx';
import Insights from '../components/Insights.jsx';
import { useAlertList } from '../lib/useAlerts.js';
import { useRoleLabel } from '../lib/roles.js';

export function VisitRow({ a, showTherapist = true }) {
  const { can } = useApp();
  const { patientById, staffById, serviceById } = useLookups();
  const nav = useNavigate();
  const sheets = useSheet();
  const sheet = nextOn() ? sheets(a).main : { to: `/patients/${a.patient_id}/session/new?appt=${a.id}`, label: t('write_note') };
  const p = patientById[a.patient_id];
  const mins = Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 60000);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 px-4 sm:px-5 border-t line first:border-t-0">
      <div className="w-16 flex-shrink-0">
        <div className="text-label title tabular time text-start">{fmtTime(a.starts_at)}</div>
        <div className="text-caption muted">{t('minutes', { n: mins })}</div>
      </div>
      <div className="flex-1 min-w-[8rem]">
        <Link to={`/patients/${a.patient_id}`} className="text-label title hover:underline truncate block">{patientName(p)}</Link>
        <div className="text-caption muted truncate">
          {L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}{showTherapist && a.therapist_id ? ` · ${personName(staffById[a.therapist_id])}` : ''}
        </div>
      </div>
      <div className="flex items-center gap-2 ms-auto">
      <StatusChip tone={tone(APPT_STATUS, a.status)}>{label(APPT_STATUS, a.status)}</StatusChip>
      {can('clinical.edit') && ['scheduled', 'checked_in', 'completed'].includes(a.status) && (
        <button type="button" className="btn-primary btn-sm" onClick={() => nav(sheet.to)}>{sheet.label}</button>
      )}
      </div>
    </li>
  );
}

export default function Dashboard() {
  const { me, clinic, clinicId, can } = useApp();
  const [sub] = useSubscription(clinicId);
  const subOff = can('settings.manage') && !clinic?.is_demo && subscriptionState(sub).kind === 'inactive';
  const patients = useTable('patients');
  const appts = useTable('appointments');
  const sessions = useTable('treatment_sessions');
  const payments = useTable('payments');
  const revenue = useTable('revenue_entries');
  const invoices = useTable('invoices');
  const items = useTable('inventory_items');
  const usages = useTable('package_usages');
  const hours = useTable('clinic_hours');
  const staff = useTable('memberships');
  const staffHours = useTable('staff_hours');
  const { stats, counts } = useAlertList();
  const roleLabel = useRoleLabel();
  const { patientById } = useLookups();
  const nav = useNavigate();
  const cur = clinic?.currency || 'EGP';
  const d = today();

  const data = useMemo(() => {
    const todays = appts.filter((a) => localDateOf(a.starts_at) === d && a.status !== 'cancelled').sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    // دفعات الفواتير + الإيراد اليدوي (تأجير، كورس، بيع منتج) في حساب واحد.
    const income = incomeRows(payments, revenue);
    const collected = sumBetween(income, monthStart(d), d);
    const unpaid = invoices.filter((i) => i.status === 'issued' || i.status === 'partially_paid');

    // إيراد الأسبوع مقابل **نفس الأيام** من الأسبوع اللي فات (قسم ٣ في البريف).
    // المقارنة بنفس عدد الأيام عشان يوم الأربع ما يتقارنش بأسبوع كامل.
    const paidBetween = (from, to) => sumBetween(income, from, to);
    const wStart = weekStart(d);
    const weekNow = paidBetween(wStart, d);
    const weekPrev = paidBetween(addDays(wStart, -7), addDays(d, -7));
    // أيام الشغل: من مواعيد العيادة لو متسجّلة، وإلا من شغلها الفعلي.
    // التوقّع القديم كان بيضرب في 7، فعيادة قافلة الجمعة كان توقّعها
    // مضروب بزيادة حوالي 17%.
    const open = openWeekdays({
      clinicHours: hours,
      activityDates: appts.filter((a) => a.status !== 'cancelled').map((a) => localDateOf(a.starts_at)),
      today: d,
    });
    // الإيراد يوم بيوم: أيام الشغل بس، الأسبوع ده مقابل نفس اليوم اللي فات.
    // الأيام اللي لسه ما جتش بتطلع فاضية مش صفر مرسوم.
    const byDay = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(wStart, i);
      const wd = new Date(`${day}T12:00:00`).getDay();
      if (!open.includes(wd)) continue;
      byDay.push({ wd, now: day <= d ? paidBetween(day, day) : 0, prev: paidBetween(addDays(day, -7), addDays(day, -7)) });
    }

    // شفت النهارده: لو العيادة قافلة النهارده، مفيش حد. الموظف اللي ما
    // اتسجّلش له مواعيد بيشتغل زي ما كان (قاعدة شاشة المواعيد نفسها).
    const wdToday = new Date(`${d}T12:00:00`).getDay();
    const clinicToday = hours.find((h) => Number(h.weekday) === wdToday) || null;
    const closedToday = !open.includes(wdToday);
    const onShift = closedToday ? [] : staff
      .filter((m) => m.active)
      .map((m) => ({ m, ...staffDay(staffHours, m.id, wdToday) }))
      .filter((x) => x.works);

    return {
      todays,
      byDay,
      clinicToday,
      closedToday,
      onShift,
      weekNow,
      weekPrev,
      // النسبة ليها معنى بس لو الأسبوع اللي فات فيه إيراد
      weekDelta: weekPrev > 0 ? Math.round(((weekNow - weekPrev) / weekPrev) * 100) : null,
      // متوسط يوم الشغل × أيام الشغل في الأسبوع. بيتخفي لو عدّى أقل من يومين شغل.
      weekForecast: forecastWeek({ weekNow, weekStart: wStart, today: d, open }),
      open,
      active: patients.filter((p) => p.status === 'active').length,
      cosign: sessions.filter((s) => s.status === 'awaiting_cosign').length,
      collected,
      unpaid,
      low: items.filter((i) => Number(i.quantity) <= Number(i.reorder_level)),
      unbilled: unbilledVisits(appts, invoices, usages, addDays(d, -30)),
      newest: [...patients].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 5),
    };
  }, [appts, payments, revenue, invoices, patients, sessions, items, usages, hours, staff, staffHours, d]);

  const hour = new Date().getHours();
  const greet = t(hour < 12 ? 'greeting_morning' : 'greeting_evening', { name: personName(me)?.replace(/^(Dr\.|د\.)\s*/, '').split(' ')[0] });
  // مواعيد العيادة في الترحيب: من المواعيد المتسجّلة بس. لو مش متسجّلة
  // ما بنكتبش «من 9 لـ 5» من عندنا — ده يبقى رقم متأّلف.
  const clock = (hhmm) => fmtTime(`${d}T${String(hhmm).slice(0, 5)}:00`);
  const hoursLine = data.clinicToday?.closed ? t('clinic_closed_today')
    : data.clinicToday ? t('clinic_open_today', { from: clock(data.clinicToday.opens_at), to: clock(data.clinicToday.closes_at) })
    : null;

  return (
    <div className="rise">
      <PageHead title={greet} subtitle={hoursLine ? `${relDay(d)} · ${hoursLine}` : relDay(d)}
        actions={can('schedule.edit') && <button type="button" className="btn-primary btn-md" onClick={() => nav('/schedule/new')}><CalendarCheck size={18} />{t('book_visit')}</button>} />
      {subOff && (
        <div className="panel panel-pad mb-5 flex flex-col sm:flex-row sm:items-center gap-3 border-warn-400 bg-warn-50 dark:bg-night-elevated" role="status">
          <AlertCircle size={20} className="text-warn-700 shrink-0" />
          <div className="flex-1"><div className="text-label title">{t('sub_inactive')}</div><div className="text-body-s muted">{t('sub_inactive_body')}</div></div>
          <Link to="/settings" state={{ tab: 'subscription' }} className="btn-secondary btn-md">{t('sub_open')}</Link>
        </div>
      )}

      <Alerts />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 mb-5">
        {can('reports.financial') && (
          <Stat icon={BarChart3} label={t('revenue_this_week')} value={money(data.weekNow, cur)} to="/reports" hintWrap className="col-span-2 lg:col-span-1"
            hint={
              <span className="flex items-center gap-1.5 flex-wrap">
                {data.weekDelta === null ? null : (
                  <span className={data.weekDelta >= 0 ? 'text-ok-600' : 'text-bad-600'}>
                    {data.weekDelta >= 0 ? '▲' : '▼'} {Math.abs(data.weekDelta)}%
                  </span>
                )}
                <span>{data.weekDelta === null ? t('no_last_week') : t('vs_last_week')}</span>
                {data.weekForecast !== null && (
                  <span>· {t('week_forecast')} {money(data.weekForecast, cur)}</span>
                )}
              </span>
            } />
        )}
        {can('patients.view') && <Stat icon={Users} label={t('patients_in_care')} value={data.active} to="/patients" />}
        {can('schedule.view') && <Stat icon={CalendarDays} label={t('visits_today')} value={data.todays.length} to="/schedule" />}
        {can('clinical.view') && <Stat icon={PenLine} label={t('awaiting_cosign')} value={data.cosign} tone={data.cosign ? 'text-warn-600' : ''} to={can('sessions.cosign') ? '/cosign' : undefined} />}
        {can('reports.financial') && <Stat icon={Wallet} label={t('collected_month')} value={money(data.collected, cur)} to="/reports" />}
      </div>

      {/* ملاحظات ذكية + الإيراد يوم بيوم. لو مفيش ملاحظات، الرسم ياخد العرض كله. */}
      <div className="grid lg:grid-cols-5 gap-4 mb-5">
        {/* الاتنين بيملوا العرض لو التاني مش موجود: الملاحظات لو آخر عنصر، والرسم لو أول عنصر */}
        <Insights weekDelta={data.weekDelta} stats={stats} unbilled={counts.unbilled} className="lg:col-span-2 last:lg:col-span-5" />
        {can('reports.financial') && data.byDay.length > 0 && (
          <Panel title={t('revenue_by_day')} className="lg:col-span-3 first:lg:col-span-5">
            <BarChart height={200} format={(v) => money(v, cur)}
              data={data.byDay.map((x) => ({ label: t(`weekday_${x.wd}`), now: x.now, prev: x.prev }))}
              series={[
                { key: 'prev', color: 'rgb(var(--brand-200))', label: t('chart_last_week') },
                { key: 'now', color: 'rgb(var(--brand-600))', label: t('chart_this_week') },
              ]} />
          </Panel>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {can('schedule.view') && (
          <Panel title={t('todays_visits')} className="lg:col-span-2" pad={false}
            actions={<Link to="/schedule" className="text-label-s text-teal-strong hover:underline">{t('full_schedule')}</Link>}>
            {data.todays.length ? <ul className="pt-2">{data.todays.map((a) => <VisitRow key={a.id} a={a} />)}</ul>
              : <Empty art="schedule" icon={CalendarDays} title={t('no_visits_today')} />}
          </Panel>
        )}
        <div className="space-y-4">
          {can('schedule.view') && (
            <Panel title={t('shift_today')}
              actions={<Link to="/shifts" className="text-label-s text-teal-strong hover:underline">{t('shift_schedule')}</Link>}>
              {data.closedToday ? <p className="text-body-s muted">{t('clinic_closed_today')}</p> : (
                <>
                  <div className="text-caption muted mb-2">{t('on_shift_n', { n: data.onShift.length })}</div>
                  <ul className="space-y-2.5">
                    {data.onShift.map(({ m, row }) => (
                      <li key={m.id} className="flex items-center gap-2.5">
                        <Avatar name={personName(m)} size={30} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-label-s title truncate">{personName(m)}</span>
                          <span className="block text-caption muted truncate">
                            {roleLabel(m.role_key)}{row ? ` · ${clock(row.starts_at)} – ${clock(row.ends_at)}` : ''}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>
          )}
          <Panel title={t('shortcuts')}>
            <div className="grid gap-2">
              {can('patients.edit') && <Link to="/patients/new" className="btn-secondary btn-md justify-start"><UserPlus size={18} />{t('new_patient')}</Link>}
              {can('schedule.view') && <Link to="/schedule" className="btn-secondary btn-md justify-start"><CalendarDays size={18} />{t('nav_schedule')}</Link>}
              {can('billing.edit') && <Link to="/billing/invoice/new" className="btn-secondary btn-md justify-start"><Receipt size={18} />{t('new_invoice')}</Link>}
              {(can('reports.view') || can('reports.financial')) && <Link to="/reports" className="btn-secondary btn-md justify-start"><BarChart3 size={18} />{t('nav_reports')}</Link>}
              {can('sessions.cosign') && <Link to="/cosign" className="btn-secondary btn-md justify-start"><ListChecks size={18} />{t('notes_to_cosign')}</Link>}
            </div>
          </Panel>
          {can('inventory.view') && data.low.length > 0 && (
            <Panel title={t('low_stock')} actions={<Link to="/inventory" className="text-label-s text-teal-strong hover:underline">{t('see_all')}</Link>}>
              <ul className="space-y-2">
                {data.low.slice(0, 5).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 text-body-s">
                    <span className="flex items-center gap-2 min-w-0"><PackageOpen size={16} className="text-warn-600 flex-shrink-0" /><span className="truncate">{L(i)}</span></span>
                    <span className="chip chip-warn tabular">{Number(i.quantity)} {i.unit}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {can('billing.view') && data.unbilled.length > 0 && (
            <Panel title={t('unbilled_visits')} actions={<span className="chip chip-warn tabular">{data.unbilled.length}</span>}>
              <ul className="space-y-2">
                {data.unbilled.slice(0, 6).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 text-body-s">
                    <span className="min-w-0 truncate">{patientName(patientById[a.patient_id])} · <span className="muted">{fmtDate(a.starts_at)}</span></span>
                    {can('billing.edit') && <Link className="btn-secondary btn-sm" to={`/billing/invoice/new?patient=${a.patient_id}&appointment=${a.id}${a.service_id ? `&service=${a.service_id}` : ''}`}>{t('bill')}</Link>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {can('billing.view') && (
            <Panel title={t('unpaid_invoices')} actions={<Link to="/billing" className="text-label-s text-teal-strong hover:underline">{t('see_all')}</Link>}>
              <div className="text-title-2 title tabular">{data.unpaid.length}</div>
              <div className="text-caption muted">{money(data.unpaid.reduce((s, i) => s + Math.max(0, patientDueOn(i, payments)), 0), cur)}</div>
            </Panel>
          )}
          {can('patients.view') && (
            <Panel title={t('newest_patients')} actions={<Link to="/patients" className="text-label-s text-teal-strong hover:underline">{t('see_all')}</Link>}>
              <ul className="space-y-2.5">
                {data.newest.map((p) => (
                  <li key={p.id}>
                    <Link to={`/patients/${p.id}`} className="flex items-center gap-2.5 hover:underline">
                      <Avatar name={patientName(p)} size={30} />
                      <span className="min-w-0">
                        <span className="block text-label-s title truncate">{patientName(p)}</span>
                        <span className="block text-caption muted">{fmtDate(p.created_at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
