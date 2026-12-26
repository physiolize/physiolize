// شريط «محتاج انتباهك» في لوحة التحكم (البريف، قسم ٣).
// المنطق هنا من غير واجهة عشان يتختبر لوحده.
import { WARN_DAYS } from './stock.js';

// تنبيهات بالعدد: حاجات مالهاش اسم واحد (ملاحظات، زيارات، فواتير).
export const ALERT_DEFS = [
  { key: 'approvals', perm: 'staff.manage', to: '/approvals', tone: 'alert' },
  { key: 'drawer', perm: 'billing.view', to: '/billing?tab=close', tone: 'alert' },
  { key: 'cosign',   perm: 'sessions.cosign', to: '/cosign',  tone: 'warn' },
  { key: 'unbilled', perm: 'billing.view',    to: '/billing', tone: 'warn' },
  { key: 'unpaid',   perm: 'billing.view',    to: '/billing', tone: 'plain' },
];

/**
 * counts: { cosign, unbilled, unpaid } أرقام
 * can:    دالة الصلاحيات
 * dismissed: مصفوفة مفاتيح اتقفلت النهارده
 */
export function buildAlerts(counts, can, dismissed = []) {
  return ALERT_DEFS
    .filter((d) => (counts[d.key] || 0) > 0)
    .filter((d) => can(d.perm))
    .filter((d) => !dismissed.includes(d.key))
    .map((d) => ({ ...d, kind: 'count', count: counts[d.key] }));
}

/**
 * تنبيه لكل صنف باسمه (بدل «3 أصناف قربت تخلص»).
 * stats: من stockStats. كل صنف ممكن يطلع له تنبيهين مستقلين — قرب يخلص
 * واستهلاك زيادة — وكل واحد بيتقفل لوحده، لأن قفل واحد مش معناه إن التاني اتحل.
 */
export function buildItemAlerts(stats, can, dismissed = []) {
  if (!can('inventory.view')) return [];
  const out = [];
  for (const s of stats) {
    if (s.low || (s.daysLeft !== null && s.daysLeft <= WARN_DAYS)) {
      const key = `low:${s.id}`;
      if (!dismissed.includes(key)) out.push({ key, kind: 'low', tone: s.severity === 'alert' ? 'alert' : 'warn', stat: s, to: '/inventory' });
    }
    if (s.overuse) {
      const key = `overuse:${s.id}`;
      if (!dismissed.includes(key)) out.push({ key, kind: 'overuse', tone: 'warn', stat: s, to: '/inventory' });
    }
  }
  return out;
}

// الأحمر فوق، بعدين الأصفر، بعدين العادي. جوه كل درجة الترتيب زي ما هو.
const RANK = { alert: 0, warn: 1, plain: 2 };
export const sortAlerts = (list) => list
  .map((a, i) => [a, i])
  .sort((x, y) => (RANK[x[0].tone] - RANK[y[0].tone]) || (x[1] - y[1]))
  .map(([a]) => a);

// ── الإخفاء ─────────────────────────────────────────────────────────────
// بيوم واحد بس: لو الحاجة لسه موجودة بكرة، التنبيه يرجع. غير كده التنبيه
// يتقفل مرة وما يبانش تاني أبدًا وهو لسه محتاج شغل.
// والحالة مشتركة بين الشريط والرقم اللي على أيقونة لوحة التحكم، فـ«تمام»
// بتنزّل الرقم في نفس اللحظة.
const keyFor = (clinicId, day) => `physiolize:alerts:${clinicId}:${day}`;
const listeners = new Set();
let cache = { key: null, list: [] };

export function readDismissed(clinicId, day) {
  try {
    const raw = localStorage.getItem(keyFor(clinicId, day));
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

export function subscribeDismissed(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// نفس المرجع لحد ما يتغيّر — useSyncExternalStore محتاج كده.
export function getDismissed(clinicId, day) {
  const k = keyFor(clinicId, day);
  if (cache.key !== k) cache = { key: k, list: readDismissed(clinicId, day) };
  return cache.list;
}

export function dismissAlert(clinicId, day, key) {
  const next = [...new Set([...readDismissed(clinicId, day), key])];
  try {
    localStorage.setItem(keyFor(clinicId, day), JSON.stringify(next));
    // تنضيف أيام فاتت عشان التخزين ما يكبرش على الأجهزة اللي مش بتتقفل
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('physiolize:alerts:') && !k.endsWith(`:${day}`)) localStorage.removeItem(k);
    }
  } catch { /* الوضع الخاص: التنبيه هيرجع بعد الريفرش، ومفيش ضرر */ }
  cache = { key: keyFor(clinicId, day), list: next };
  listeners.forEach((f) => f());
  return next;
}
