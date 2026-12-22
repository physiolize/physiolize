import { useEffect, useState } from 'react';
import { useApp, useLookups } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { t, hasText, getLang } from '../lib/i18n.js';
import { fmtDateTime, personName } from '../lib/format.js';
import { PageHead, Empty } from '../components/ui.jsx';

// Turns a column name such as full_name_ar into a readable label.
function fieldLabel(col) {
  const m = col.match(/^(.*)_(ar|en)$/);
  const base = m ? m[1] : col;
  const text = hasText(base) ? t(base) : hasText(col) ? t(col) : base.replace(/_/g, ' ');
  if (!m || hasText(col)) return text;
  return `${text} (${m[2] === 'ar' ? (getLang() === 'ar' ? 'عربي' : 'Arabic') : (getLang() === 'ar' ? 'إنجليزي' : 'English')})`;
}

const TABLES = {
  patients: ['Patients', 'المرضى'], treatment_sessions: ['Session notes', 'ملاحظات الجلسات'], assessments: ['Assessments', 'التقييمات'],
  appointments: ['Appointments', 'المواعيد'], invoices: ['Invoices', 'الفواتير'], payments: ['Payments', 'المدفوعات'],
  memberships: ['Staff', 'الموظفون'], expenses: ['Expenses', 'المصروفات'], clinics: ['Clinic settings', 'إعدادات العيادة'],
  medical_history: ['Medical history', 'التاريخ المرضي'], discharges: ['Discharges', 'خطابات الخروج'], patient_packages: ['Patient packages', 'باقات المرضى'],
  package_usages: ['Package sessions used', 'جلسات الباقات المستخدمة'], insurance_claims: ['Insurance claims', 'مطالبات التأمين'], installments: ['Instalments', 'الأقساط'],
  cash_closings: ['Cash closings', 'إغلاق الخزينة'], inventory_items: ['Inventory', 'المخزن'], payroll_runs: ['Payroll', 'المرتبات'],
  services: ['Services', 'الخدمات'], packages: ['Packages', 'الباقات'], coupons: ['Coupons', 'الكوبونات'], insurers: ['Insurers', 'شركات التأمين'],
  drawer_moves: ['Drawer moves', 'حركة الدرج'], month_closings: ['Month closings', 'إقفال الشهور'], revenue_entries: ['Manual income', 'إيراد يدوي'],
  patient_contacts: ['Patient contacts', 'التواصل مع المرضى'], branches: ['Branches', 'الفروع'], patient_files: ['Patient files', 'ملفات المرضى'], inventory_movements: ['Stock movements', 'حركة المخزن'], payroll_entries: ['Payroll', 'المرتبات'],
};
const tableLabel = (name) => (TABLES[name] ? TABLES[name][getLang() === 'ar' ? 1 : 0] : fieldLabel(name));

// The activity log lives only on the server (it is never copied to devices).
export default function Activity() {
  const { clinicId } = useApp();
  const { staff } = useLookups();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [table, setTable] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    let live = true;
    let q = supabase.from('audit_log').select('*').eq('clinic_id', clinicId).order('at', { ascending: false }).range(page * 100, page * 100 + 99);
    if (table) q = q.eq('table_name', table);
    q.then(({ data, error: e }) => { if (!live) return; if (e) setError(navigator.onLine ? e.message : t('online_only')); else setRows(data); });
    return () => { live = false; };
  }, [clinicId, table, page]);
  const byUser = Object.fromEntries(staff.filter((s) => s.user_id).map((s) => [s.user_id, s]));
  const tables = ['patients', 'medical_history', 'treatment_sessions', 'assessments', 'discharges', 'appointments', 'invoices', 'payments', 'memberships', 'expenses', 'clinics'];
  return (
    <div className="rise">
      <PageHead title={t('activity')} actions={
        <select className="field w-auto" value={table} onChange={(e) => { setTable(e.target.value); setPage(0); }} aria-label={t('filter')}>
          <option value="">{t('all')}</option>{tables.map((x) => <option key={x} value={x}>{tableLabel(x)}</option>)}
        </select>} />
      {error && <p className="chip chip-warn mb-3">{error}</p>}
      <div className="panel overflow-x-auto">
        {rows === null ? <p className="p-6 muted">{t('loading')}</p> : rows.length ? (
          <table className="table">
            <thead><tr><th>{t('time')}</th><th>{t('who')}</th><th>{t('what')}</th><th>{t('details')}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td className="tabular whitespace-nowrap">{fmtDateTime(r.at)}</td>
                <td>{personName(byUser[r.actor]) || '—'}</td>
                <td>{t(`action_${r.action}`)}: {tableLabel(r.table_name)}</td>
                <td className="text-caption muted max-w-[420px] truncate text-start">{r.changed ? Object.keys(r.changed).filter((k) => k !== 'updated_at').map(fieldLabel).join(getLang() === 'ar' ? '، ' : ', ') : ''}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <Empty art="activity" />}
      </div>
      <div className="flex justify-between mt-3">
        <button type="button" className="btn-secondary btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('previous')}</button>
        <button type="button" className="btn-secondary btn-sm" disabled={!rows || rows.length < 100} onClick={() => setPage(page + 1)}>{t('next')}</button>
      </div>
    </div>
  );
}
