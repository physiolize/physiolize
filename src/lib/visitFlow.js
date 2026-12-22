// حركة مرضى النهارده جوه العيادة: حساب بس، من غير واجهة ومن غير كتابة، عشان يتختبر لوحده.
export const SLOW_MIN = 15;  // تأخير يستاهل ينتبه له
export const LATE_MIN = 30;  // تأخير لازم حد يتصرف فيه

const mins = (from, to) => Math.max(0, Math.floor((new Date(to) - new Date(from)) / 60000));
const later = (a, b) => (new Date(a) > new Date(b) ? a : b);

export function stageOf(a) {
  if (a.status === 'scheduled') return 'expected';
  if (a.status === 'checked_in') return a.started_at ? 'treating' : 'waiting';
  if (a.status === 'completed') return 'done';
  return null; // طلب لسه ما اتأكدش، ملغي، أو غاب
}

/**
 * بياخد مواعيد النهارده (متفلترة جاهزة).
 * wait بيتحسب من وصول المريض. أما delay فبيتحسب من ميعاده أو وصوله، أيهما
 * بعد: اللي جه بدري نص ساعة مش متأخر على العيادة. اللون بيمشي على delay.
 */
export function buildFlow(appointments, now) {
  const f = { expected: [], waiting: [], treating: [], done: [], byId: {} };
  const waits = [];
  for (const a of appointments) {
    const stage = a.deleted_at ? null : stageOf(a);
    if (!stage) continue;
    const row = { a, stage, wait: null, delay: 0, spent: null };
    if (stage === 'expected') row.delay = mins(a.starts_at, now);
    if (stage === 'waiting') {
      row.wait = a.arrived_at ? mins(a.arrived_at, now) : null;
      row.delay = mins(a.arrived_at ? later(a.arrived_at, a.starts_at) : a.starts_at, now);
    }
    if (stage === 'treating') row.spent = mins(a.started_at, now);
    if (a.arrived_at && a.started_at) waits.push(mins(later(a.arrived_at, a.starts_at), a.started_at));
    row.tone = stage === 'treating' || stage === 'done' ? 'grey'
      : row.delay >= LATE_MIN ? 'bad' : row.delay >= SLOW_MIN ? 'warn' : 'grey';
    f[stage].push(row);
    f.byId[a.id] = row;
  }
  // الأقدم ميعادًا يدخل الأول؛ اللي وصل بدري ما بياخدش دور اللي قبله
  const at = (k) => (x, y) => String(x.a[k] || x.a.starts_at).localeCompare(String(y.a[k] || y.a.starts_at));
  f.expected.sort(at('starts_at'));
  f.waiting.sort(at('starts_at'));
  f.treating.sort(at('started_at'));
  f.late = f.expected.filter((r) => r.delay > 0);
  f.avgWait = waits.length ? Math.round(waits.reduce((s, n) => s + n, 0) / waits.length) : null;
  return f;
}
