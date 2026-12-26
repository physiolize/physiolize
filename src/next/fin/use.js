// بيجمّع بيانات التقارير من على الجهاز، ومعاها المرتبات المستحقة وشغل الأخصائيين من السيرفر
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { supabase } from '../../lib/supabase.js';
import { buildBooks, monthEnd } from '../../lib/books.js';
import { addDays, addMonths, monthStart, today } from '../../lib/format.js';
import { isSalaryCategory } from '../../lib/ledger.js';
import { T } from '../catalog.js';

// التقارير بتحسب المركز كله، فبتقرا الجداول زي ما هي مهما كان الفرع المختار
const TABLES = { invoices: 'invoices', payments: 'payments', packs: 'patient_packages', uses: 'package_usages', credits: 'patient_credits', revenue: 'revenue_entries', expenses: 'expenses', cats: 'expense_categories', payroll: 'payroll_entries', advances: 'staff_advances', moves: 'drawer_moves', closings: 'cash_closings', items: 'inventory_items', stock: 'inventory_movements', entries: 'ledger_entries' };
const NEEDS = ['billing.view', 'expenses.view', 'payroll.view', 'inventory.view'];
let kept = null; // آخر رد من السيرفر، عشان التنقل بين التقارير ما يستناش كل مرة

export function useBooks() {
  const { clinic, clinicId, can, me } = useApp(); const look = useLookups(); const rows = {}; for (const [k, name] of Object.entries(TABLES)) rows[k] = useTable(name); // eslint-disable-line react-hooks/rules-of-hooks
  const claims = useTable('insurance_claims'); const hours = useTable('clinic_hours'); const branches = useTable('branches'); const day = today(); const vals = Object.keys(TABLES).map((k) => rows[k]);
  const from = useMemo(() => rows.entries.find((e) => e.kind === 'opening')?.entry_on || [...rows.invoices.map((i) => i.issued_on), ...rows.expenses.map((e) => e.spent_on), day].reduce((a, b) => (b < a ? b : a)), [rows.entries, rows.invoices, rows.expenses, day]);
  const key = `${clinicId}|${me?.id}|${from.slice(0, 7)}|${day}`; const [extra, setExtra] = useState(() => (kept?.key === key ? kept.data : undefined));
  // مرتب اتصرف أو نوت اتوقّعت بيغيّروا المستحق، فبيتسأل تاني
  useEffect(() => { let live = true; supabase.rpc('books_extra', { p_clinic: clinicId, p_from: from }).then(({ data, error }) => { if (!live) return; if (!error) kept = { key, data }; setExtra(error ? (kept?.key === key ? kept.data : null) : data); }, () => live && setExtra(kept?.key === key ? kept.data : null)); return () => { live = false; }; }, [key, clinicId, from, rows.payroll, rows.expenses, rows.invoices.length, look.staff]);
  const book = useMemo(() => {
    if (extra === undefined) return null; const d = { ...rows, clinic, extra, today: day }; const b = buildBooks(d); if (b.wrong.length) console.error('entries that do not balance', b.wrong.slice(0, 5));
    // أول حركة حقيقية: جهاز اتشرى زمان، أو صنف اتسجّل قبل الشغل، ما يخلوش الحسابات تبدأ بدري
    if (!b.set) b.start = b.entries.find((e) => !['asset', 'dep', 'stock_in'].includes(e.kind))?.day || day;
    return { b, d, look, claims, branches, salaryCats: new Set(rows.cats.filter(isSalaryCategory).map((c) => c.id)), offDays: new Set(hours.some((h) => h.closed) ? hours.filter((h) => h.closed).map((h) => Number(h.weekday)) : [5]) };
  }, [extra, clinic, look, claims, branches, hours, day, ...vals]); // eslint-disable-line react-hooks/exhaustive-deps
  return { book, missing: NEEDS.filter((p) => !can(p)), offline: extra === null };
}

const ON = () => { const d = today(); return { today: d, last: addDays(monthStart(), -1), before: `${Number(d.slice(0, 4)) - 1}-12-31` }; };
const PRESETS = () => { const d = today(); const m = monthStart(); return { this: [m, d], last: [addMonths(m, -1), addDays(m, -1)], q: [addMonths(m, -2), d], year: [`${d.slice(0, 4)}-01-01`, d], before: [`${Number(d.slice(0, 4)) - 1}-01-01`, `${Number(d.slice(0, 4)) - 1}-12-31`] }; };
export const PERIODS = [['this', 'This month', 'الشهر ده'], ['last', 'Last month', 'الشهر اللي فات'], ['q', 'Last 3 months', 'آخر 3 شهور'], ['year', 'This year', 'السنة دي'], ['before', 'Last year', 'السنة اللي فاتت'], ['pick', 'Another period', 'فترة تانية']];
export const DAYS = [['today', 'Today', 'النهارده'], ['last', 'End of last month', 'آخر الشهر اللي فات'], ['before', 'End of last year', 'آخر السنة اللي فاتت'], ['pick', 'Another day', 'يوم تاني']];
/** أول أسبوع في الشهر التقارير بتفتح على الشهر اللي فات، عشان ما تفتحش فاضية. */
export const usualPeriod = () => PRESETS()[Number(today().slice(8)) < 7 ? 'last' : 'this'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function usePeriod(kind) {
  const [params, setParams] = useSearchParams(); const p = PRESETS(); const usual = usualPeriod(); const d = today(); const ok = (v) => (ISO.test(v || '') ? v : null);
  let from = ok(params.get('from')) || usual[0]; let to = ok(params.get('to')) || (kind === 'on' ? d : usual[1]); if (to > d) to = d; if (from > to) from = `${to.slice(0, 7)}-01`; if (kind === 'm') { from = `${from.slice(0, 7)}-01`; const e = monthEnd(to); to = e < d ? e : d; }
  const on = ON(); const picked = params.get('pick') ? 'pick' : (kind === 'on' ? Object.keys(on).find((k) => on[k] === to) : Object.keys(p).find((k) => p[k][0] === from && p[k][1] === to)) || 'pick'; const q = Object.fromEntries(params);
  const set = (patch) => setParams((old) => { const n = new URLSearchParams(old); for (const [k, v] of Object.entries(patch)) if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  return { from, to, day: to, picked, q, set, choose: (k) => (k === 'pick' ? set({ from, to, pick: '1' }) : kind === 'on' ? set({ to: on[k], from: null, pick: null }) : set({ from: p[k][0], to: p[k][1], pick: null })), search: `?from=${from}&to=${to}` };
}
export const currencyName = (c) => ({ EGP: T('Egyptian pounds', 'بالجنيه المصري'), SAR: T('Saudi riyals', 'بالريال السعودي'), AED: T('UAE dirhams', 'بالدرهم الإماراتي'), KWD: T('Kuwaiti dinars', 'بالدينار الكويتي'), QAR: T('Qatari riyals', 'بالريال القطري') }[c] || c);
