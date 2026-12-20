import { Link } from 'react-router-dom';
import { AlertCircle, Check } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { useAlertList } from '../lib/useAlerts.js';
import { dismissAlert } from '../lib/alerts.js';
import { today } from '../lib/format.js';
import { t, L } from '../lib/i18n.js';

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// نص التنبيه: بالعدد للحاجات العامة، وباسم الصنف للمخزن.
export function alertText(a) {
  if (a.kind === 'count') return { title: t(`alert_${a.key}`, { n: a.count }) };
  const s = a.stat;
  const name = L(s.item);
  if (a.kind === 'overuse') {
    return {
      title: t('alert_overuse_title', { name }),
      detail: t('alert_overuse_detail', { used: fmt(s.usedWeek), normal: fmt(s.normalWeek) }),
    };
  }
  const left = t('alert_low_left', { n: fmt(s.quantity), unit: s.unit || '' }).trim();
  const when = s.daysLeft !== null ? ` · ${t('alert_runs_out', { d: s.daysLeft, o: s.orderQty })}` : '';
  return { title: t('alert_low_title', { name }), detail: left + when };
}

const TONE = { alert: 'text-bad-700', warn: 'text-warn-700', plain: 'title' };

// شريط «محتاج انتباهك»: اللي لازم صاحب المركز ياخد باله منه النهارده،
// سطر لكل حاجة ومعاه زرار «تمام» يقفله لآخر اليوم.
export default function Alerts() {
  const { clinicId } = useApp();
  const { list } = useAlertList();
  if (!list.length) return null;
  const day = today();

  return (
    <section className="panel panel-pad mb-5" aria-labelledby="alerts-head">
      <div className="flex items-center gap-2 mb-3">
        <AlertCircle size={18} className="text-warn-700 shrink-0" aria-hidden="true" />
        <h2 id="alerts-head" className="text-label title">{t('alerts_title_n', { n: list.length })}</h2>
      </div>
      <ul className="space-y-2">
        {list.map((a) => {
          const { title, detail } = alertText(a);
          return (
            <li key={a.key} className="flex items-center justify-between gap-3 text-body-s">
              <Link to={a.to} className="min-w-0 hover:underline">
                <span className={`block font-medium ${TONE[a.tone]}`}>{title}</span>
                {detail && <span className="block text-caption muted">{detail}</span>}
              </Link>
              <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => dismissAlert(clinicId, day, a.key)}
                aria-label={`${t('alert_ok')} — ${title}`}>
                <Check size={15} aria-hidden="true" />{t('alert_ok')}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
