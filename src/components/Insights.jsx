import { Sparkles } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { t, L } from '../lib/i18n.js';
import { WARN_DAYS } from '../lib/stock.js';
import { Panel } from './ui.jsx';

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const DOT = { ok: 'bg-ok-600', warn: 'bg-warn-600' };

/**
 * «ملاحظات ذكية»: جمل جاهزة متركّبة من الأرقام — مش ذكاء اصطناعي، فمفيش
 * تكلفة ومفيش تأليف. كل جملة بتظهر بس للي عنده صلاحية الرقم اللي وراها.
 */
export function buildInsights({ weekDelta, stats, unbilled }, can) {
  const out = [];
  if (can('reports.financial') && weekDelta !== null && weekDelta !== 0) {
    out.push({ tone: weekDelta > 0 ? 'ok' : 'warn',
      text: t(weekDelta > 0 ? 'insight_revenue_up' : 'insight_revenue_down', { n: Math.abs(weekDelta) }) });
  }
  if (can('inventory.view')) {
    stats.filter((s) => s.daysLeft !== null && s.daysLeft <= WARN_DAYS)
      .sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 2)
      .forEach((s) => out.push({ tone: 'warn', text: t('insight_runs_out', { name: L(s.item), d: s.daysLeft, o: s.orderQty }) }));
    stats.filter((s) => s.overuse).slice(0, 2)
      .forEach((s) => out.push({ tone: 'warn', text: t('insight_overuse', { name: L(s.item), used: fmt(s.usedWeek), normal: fmt(s.normalWeek) }) }));
  }
  if (can('billing.view') && unbilled > 0) {
    out.push({ tone: 'warn', text: t('insight_unbilled', { n: unbilled }) });
  }
  return out.slice(0, 5);
}

export default function Insights({ weekDelta, stats, unbilled, className = '' }) {
  const { can } = useApp();
  const lines = buildInsights({ weekDelta, stats, unbilled }, can);
  if (!lines.length) return null;
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><Sparkles size={17} aria-hidden="true" />{t('insights_title')}</span>} className={className}>
      <ul className="space-y-2">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start gap-2.5 text-body-s rounded-field bg-surface-soft px-3 py-2">
            <span className={`mt-[7px] w-2 h-2 rounded-full shrink-0 ${DOT[l.tone]}`} aria-hidden="true" />
            <span>{l.text}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
