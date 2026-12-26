import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useLookups } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { t, getLang } from '../lib/i18n.js';
import { arCount, fmtTime, localDateOf, personName, relDay } from '../lib/format.js';
import { GROUPS, sentence } from '../lib/activity.js';
import { PageHead, Empty } from '../components/ui.jsx';

// نفس الحاجة من نفس الشخص في نفس العشر دقايق (حفظ مواعيد أسبوع كامل مثلًا) بتبان سطر واحد بعددها
function squeeze(list, cur) {
  const out = []; const seen = new Map();
  for (const r of list) {
    const s = sentence(r, cur); const key = [r.actor, s.text, s.detail].join('|'); const same = seen.get(key);
    if (same && Math.abs(new Date(same.r.at) - new Date(r.at)) < 600000) { same.n += 1; continue; }
    const row = { r, s, n: 1 }; seen.set(key, row); out.push(row);
  }
  return out;
}

// The activity log lives only on the server (it is never copied to devices).
export default function Activity() {
  const { clinicId, clinic } = useApp();
  const { staff } = useLookups();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    let live = true;
    let q = supabase.from('audit_log').select('*').eq('clinic_id', clinicId).order('at', { ascending: false }).range(page * 100, page * 100 + 99);
    if (group) q = q.in('table_name', GROUPS.find((g) => g[0] === group)[3]);
    q.then(({ data, error: e }) => { if (!live) return; if (e) setError(navigator.onLine ? e.message : t('online_only')); else setRows(data); });
    return () => { live = false; };
  }, [clinicId, group, page]);
  const byUser = Object.fromEntries(staff.filter((s) => s.user_id).map((s) => [s.user_id, s]));
  const days = [];
  for (const r of rows || []) { const d = localDateOf(r.at); if (days.at(-1)?.d !== d) days.push({ d, rows: [] }); days.at(-1).rows.push(r); }
  return (
    <div className="rise">
      <PageHead title={t('activity')} actions={
        <select className="field w-auto" value={group} onChange={(e) => { setGroup(e.target.value); setPage(0); setRows(null); }} aria-label={t('filter')}>
          <option value="">{t('all')}</option>{GROUPS.map((g) => <option key={g[0]} value={g[0]}>{getLang() === 'ar' ? g[2] : g[1]}</option>)}
        </select>} />
      {error && <p className="chip chip-warn mb-3">{error}</p>}
      {rows === null ? <p className="panel p-6 muted">{t('loading')}</p> : days.length ? days.map(({ d, rows: list }) => (
        <section key={d} className="mb-5">
          <h2 className="text-label muted mb-2">{relDay(d)}</h2>
          <ul className="panel divide-y line">{squeeze(list, clinic?.currency).map(({ r, s, n }) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5">
              <span className="text-body-s muted tabular time w-20 shrink-0">{fmtTime(r.at)}</span>
              <span className="flex-1 min-w-[200px]">{s.to ? <Link className="text-body title hover:underline" to={s.to}>{s.text}</Link> : <span className="text-body title">{s.text}</span>}{n > 1 && <span className="text-body-s muted tabular"> · {getLang() === 'ar' ? arCount(n, '', 'مرتين', 'مرات', 'مرة') : `${n} times`}</span>}
                {s.detail && <span className="block text-caption muted" dir="auto">{s.detail}</span>}</span>
              <span className="text-body-s muted">{personName(byUser[r.actor]) || t('by_system')}</span>
            </li>))}</ul>
        </section>)) : <div className="panel"><Empty art="activity" /></div>}
      <div className="flex justify-between mt-3">
        <button type="button" className="btn-secondary btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('previous')}</button>
        <button type="button" className="btn-secondary btn-sm" disabled={!rows || rows.length < 100} onClick={() => setPage(page + 1)}>{t('next')}</button>
      </div>
    </div>
  );
}
