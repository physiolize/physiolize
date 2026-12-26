import { useMemo, useSyncExternalStore } from 'react';
import { useApp, useTable } from './app.jsx';
import { unbilledVisits } from './billing.js';
import { today, addDays, weekStart } from './format.js';
import { stockStats } from './stock.js';
import { openShortages } from './ledger.js';
import { buildAlerts, buildItemAlerts, sortAlerts, subscribeDismissed, getDismissed } from './alerts.js';

// مصدر واحد للتنبيهات: الشريط في لوحة التحكم والرقم اللي على أيقونتها
// بيقروا من هنا، فمستحيل يختلفوا.
export function useAlertList() {
  const { can, clinicId, clinic, me } = useApp();
  const day = today();
  const dismissed = useSyncExternalStore(subscribeDismissed, () => getDismissed(clinicId, day));
  const sessions = useTable('treatment_sessions');
  const appts = useTable('appointments');
  const invoices = useTable('invoices');
  const usages = useTable('package_usages');
  const items = useTable('inventory_items');
  const moves = useTable('inventory_movements');
  const requests = useTable('approval_requests');
  const closings = useTable('cash_closings');
  // النسبة بتيجي من إعدادات العيادة؛ لحد ما تتحفظ، 20% زي ملف CLINIC ERP.
  const threshold = Number(clinic?.overuse_threshold ?? 20);

  return useMemo(() => {
    const counts = {
      approvals: requests.filter((r) => r.status === 'pending').length,
      drawer: openShortages(closings, { me, can }).length,
      cosign: sessions.filter((s) => s.status === 'awaiting_cosign').length,
      unbilled: unbilledVisits(appts, invoices, usages, addDays(day, -30)).length,
      unpaid: invoices.filter((i) => i.status === 'issued' || i.status === 'partially_paid').length,
    };
    const stats = stockStats(items, moves, { today: day, weekStart: weekStart(day), threshold });
    const list = sortAlerts([...buildAlerts(counts, can, dismissed), ...buildItemAlerts(stats, can, dismissed)]);
    return { list, stats, counts };
  }, [sessions, appts, invoices, usages, items, moves, requests, closings, me, threshold, can, dismissed, day]);
}
