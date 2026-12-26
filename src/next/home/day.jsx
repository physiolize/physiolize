// حالة كل زيارة النهارده: مكتوبة إزاي، ومستنية إيه من مين. مصدر واحد لكل الشاشات.
import { useMemo } from 'react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { inBranch } from '../../lib/branch.js';
import { addDays, fmtDate, fmtTime, localDateOf, money, relDay, toTimestamp, today } from '../../lib/format.js';
import { patientDueOn, round2 } from '../../lib/ledger.js';
import { openPackage } from '../../pages/Billing.jsx';
import { freeSlots } from '../front.js';
import { T } from '../catalog.js';

const mins = (from, to = new Date()) => Math.max(0, Math.floor((new Date(to) - new Date(from)) / 60000));
export const since = (at) => { const m = mins(at); return m < 1 ? T('just now', 'دلوقتي') : m === 1 ? T('1 min', 'من دقيقة') : m === 2 ? T('2 min', 'من دقيقتين') : m < 60 ? T(`${m} min`, `من ${m} ${m < 11 ? 'دقايق' : 'دقيقة'}`) : T(`${Math.floor(m / 60)} h ${m % 60} min`, `من ${Math.floor(m / 60) === 1 ? 'ساعة' : `${Math.floor(m / 60)} ساعات`}${m % 60 ? ` و${m % 60} دقيقة` : ''}`); };
export const dayTitle = (d) => fmtDate(d, 'long').replace(/[،,]?\s*\d{4}$/, '');
export const shortWhen = (at) => `${relDay(localDateOf(at))} ${fmtTime(at)}`;
export const waitLabel = (n) => T(`${n}`, `${n}`);

/** نصيب المريض من سعر الخدمة بعد التأمين. */
export function priceFor(a, { serviceById, patientById, insurerById }) {
  const list = Number(serviceById[a.service_id]?.price || 0); const ins = insurerById[patientById[a.patient_id]?.insurer_id];
  const cover = ins ? Number(ins.coverage_percent) : 0;
  return { list, cover, insurer: ins || null, patient: round2(list - (list * cover) / 100) };
}

export function useVisits() {
  const appts = useTable('appointments'); const invoices = useTable('invoices'); const payments = useTable('payments'); const usages = useTable('package_usages'); const pkgs = useTable('patient_packages');
  const look = useLookups(); const { clinic, can, prefs } = useApp(); const cur = clinic?.currency; const seesMoney = can('billing.view');
  return useMemo(() => {
    const all = appts.filter(inBranch); const inv = {}; const use = {}; const next = {}; const now = new Date();
    for (const i of invoices) if (i.appointment_id && i.status !== 'void') inv[i.appointment_id] = i;
    for (const u of usages) if (u.appointment_id) use[u.appointment_id] = u;
    for (const a of all) if (['scheduled', 'requested'].includes(a.status) && new Date(a.starts_at) > now && (!next[a.patient_id] || new Date(a.starts_at) < new Date(next[a.patient_id].starts_at))) next[a.patient_id] = a;
    const pkgById = Object.fromEntries(pkgs.map((k) => [k.id, k]));
    // key: الحالة، text: الكلام، tone: اللون، act: الخطوة الجاية للريسبشن
    const stateOf = (a) => {
      const st = { a, invoice: inv[a.id], next: next[a.patient_id], price: priceFor(a, look) };
      if (a.status === 'cancelled') return { ...st, key: 'cancelled', tone: 'grey', text: T('Cancelled', 'اتلغى') };
      if (a.status === 'no_show') return { ...st, key: 'no_show', tone: 'grey', text: T('Did not come', 'ما جاش') };
      if (a.status === 'requested') return { ...st, key: 'requested', tone: 'warn', text: T('Asked for it', 'طالب الميعاد') };
      if (a.status === 'scheduled') { const late = mins(a.starts_at); const isLate = new Date(a.starts_at) < new Date() && late >= 5; return { ...st, key: 'booked', late: isLate, tone: isLate ? 'warn' : 'brand', act: 'arrive', text: isLate ? T(`${late} min late`, late < 60 ? `متأخر ${late} دقيقة` : `متأخر ${Math.floor(late / 60)} ساعة`) : T('Booked', 'محجوز') }; }
      if (a.status === 'checked_in') return a.started_at ? { ...st, key: 'in', tone: 'brand', text: T('With the therapist', 'جوه مع الأخصائي') } : { ...st, key: 'waiting', tone: 'warn', text: T(`Waiting ${since(a.arrived_at || a.starts_at)}`, `مستني ${since(a.arrived_at || a.starts_at)}`) };
      // خلصت
      if (use[a.id]) { const k = pkgById[use[a.id].patient_package_id]; const left = k ? k.sessions_total - k.sessions_used : null; return { ...st, key: 'package', left, tone: 'ok', act: 'next', text: left == null ? T('Taken from the package', 'اتخصمت من الباقة') : left > 0 ? T(`From the package, ${left} left`, `اتخصمت من الباقة، باقي ${left}`) : T('Last session of the package', 'آخر جلسة في الباقة') }; }
      if (!seesMoney) return { ...st, key: 'done', tone: 'ok', text: T('Finished', 'خلصت') };
      const bill = inv[a.id]; const due = bill ? Math.max(0, patientDueOn(bill, payments)) : null;
      if (!bill) return { ...st, key: 'bill', due: st.price.patient, tone: 'ok', act: 'collect', text: T('Finished', 'خلصت') };
      if (due > 0.004) return { ...st, key: 'due', due, tone: 'warn', act: 'collect', text: T(`${money(due, cur)} left`, `باقي ${money(due, cur)}`) };
      return { ...st, key: 'paid', tone: 'ok', act: 'next', text: T('Paid', 'اتدفعت') };
    };
    const on = (day) => all.filter((a) => localDateOf(a.starts_at) === day).sort((x, y) => new Date(x.starts_at) - new Date(y.starts_at));
    return { all, on, stateOf, next, packageOf: (pid) => openPackage(pkgs, pid) };
  }, [appts, invoices, payments, usages, pkgs, look, cur, seesMoney, prefs.branch]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** كل اللي بيحتاجه حساب الأوقات الفاضية. */
export function useSlots() {
  const appts = useTable('appointments'); const staffRows = useTable('appointment_staff'); const blocks = useTable('staff_blocks'); const clinicHours = useTable('clinic_hours'); const holidays = useTable('clinic_holidays'); const staffHours = useTable('staff_hours');
  return useMemo(() => {
    const base = { appts, staffRows, blocks, clinicHours, holidays, staffHours };
    return {
      find: (o) => freeSlots({ ...base, ...o }),
      /** فاضي من كام لكام لأخصائي في يوم: فترات، مش مواعيد متقطعة. */
      gaps(member, day, minutes = 45, now = new Date()) {
        const wd = new Date(`${day}T12:00:00`).getDay(); const ch = clinicHours.find((h) => Number(h.weekday) === wd); const sh = staffHours.find((h) => h.membership_id === member && Number(h.weekday) === wd);
        if (ch?.closed || sh?.off_day || holidays.some((h) => !h.deleted_at && h.on_date === day)) return [];
        const t = (hhmm) => new Date(toTimestamp(day, String(hhmm).slice(0, 5))).getTime();
        let from = Math.max(t(ch?.opens_at || '09:00'), sh?.starts_at ? t(sh.starts_at) : 0); const to = Math.min(t(ch?.closes_at || '21:00'), sh?.ends_at ? t(sh.ends_at) : Infinity);
        from = Math.max(from, Math.ceil(now.getTime() / 900000) * 900000);
        const mineIds = new Set(staffRows.filter((r) => !r.deleted_at && r.membership_id === member).map((r) => r.appointment_id));
        const busy = [...appts.filter((a) => ['scheduled', 'checked_in', 'requested'].includes(a.status) && (a.therapist_id === member || mineIds.has(a.id)) && localDateOf(a.starts_at) === day).map((a) => [new Date(a.starts_at).getTime(), new Date(a.ends_at).getTime()]),
          ...blocks.filter((b) => !b.deleted_at && b.membership_id === member).map((b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()])].sort((x, y) => x[0] - y[0]);
        const out = [];
        for (const [s, e] of [...busy, [to, to]]) { if (s - from >= minutes * 60000) out.push({ from: new Date(from), to: new Date(Math.min(s, to)) }); from = Math.max(from, e); if (from >= to) break; }
        return out;
      },
      works(member, day) { const wd = new Date(`${day}T12:00:00`).getDay(); const ch = clinicHours.find((h) => Number(h.weekday) === wd); const sh = staffHours.find((h) => h.membership_id === member && Number(h.weekday) === wd); return !ch?.closed && !sh?.off_day; },
    };
  }, [appts, staffRows, blocks, clinicHours, holidays, staffHours]);
}

/** 3 مواعيد مقترحة للجلسة الجاية: نفس الساعة ونفس الأخصائي الأول، وبعدها أقرب فاضي. */
export function useNextTimes() {
  const slots = useSlots();
  return (a) => {
    const minutes = Math.max(15, Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 60000)); const day = localDateOf(a.starts_at) > today() ? localDateOf(a.starts_at) : today();
    const d = new Date(a.starts_at); const m = d.getHours() * 60 + d.getMinutes(); const members = a.therapist_id ? [a.therapist_id] : []; const out = [];
    const add = (list) => { for (const s of list) if (out.length < 3 && !out.some((x) => x.day === s.day)) out.push(s); };
    if (!members.length) return [];
    add(slots.find({ from: addDays(day, 2), days: 9, minutes, members, limit: 6, perDay: 1, after: Math.max(0, m), before: Math.min(1440, m + minutes + 1) }));
    if (out.length < 3) add(slots.find({ from: addDays(day, 1), days: 14, minutes, members, limit: 9, perDay: 1, after: Math.max(0, m - 120), before: 1440 }));
    return out.sort((x, y) => `${x.day}${x.time}`.localeCompare(`${y.day}${y.time}`));
  };
}
export const slotStart = (s) => toTimestamp(s.day, s.time);
