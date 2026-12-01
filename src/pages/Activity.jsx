import { useEffect, useState } from 'react';
import { useApp, useLookups } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';
import { fmtDateTime, personName } from '../lib/format.js';
import { PageHead, Empty } from '../components/ui.jsx';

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
  const tables = ['patients', 'treatment_sessions', 'assessments', 'appointments', 'invoices', 'payments', 'memberships', 'expenses', 'clinics'];
  return (
    <div className="rise">
      <PageHead title={t('activity')} actions={
        <select className="field w-auto" value={table} onChange={(e) => { setTable(e.target.value); setPage(0); }} aria-label={t('filter')}>
          <option value="">{t('all')}</option>{tables.map((x) => <option key={x} value={x}>{x}</option>)}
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
                <td>{t(`action_${r.action}`)} · <span className="ltr">{r.table_name}</span></td>
                <td className="text-caption muted max-w-[420px] truncate ltr text-start">{r.changed ? Object.keys(r.changed).join(', ') : ''}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <Empty />}
      </div>
      <div className="flex justify-between mt-3">
        <button type="button" className="btn-secondary btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('previous')}</button>
        <button type="button" className="btn-secondary btn-sm" disabled={!rows || rows.length < 100} onClick={() => setPage(page + 1)}>{t('next')}</button>
      </div>
    </div>
  );
}
