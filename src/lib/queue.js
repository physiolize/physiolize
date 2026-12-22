// طابور اليوم: حساب بس، من غير واجهة ومن غير كتابة، عشان يتختبر لوحده.
import { localDateOf } from './format.js';

export const SLOW_MIN = 15;  // تأخير يستاهل ينتبه له
export const LATE_MIN = 30;  // تأخير لازم حد يتصرف فيه
export const STAGES = ['expected', 'waiting', 'treating', 'done'];

const mins = (from, to) => Math.max(0, Math.floor((new Date(to) - new Date(from)) / 60000));
const later = (a, b) => (new Date(a) > new Date(b) ? a : b);

export function stageOf(a) {
  if (a.status === 'scheduled') return 'expected';
  if (a.status === 'checked_in') return a.started_at ? 'treating' : 'waiting';
  if (a.status === 'completed') return 'done';
  return null; // طلب لسه ما اتأكدش، ملغي، أو غاب
}

/**
 * wait بيتحسب من وصول المريض. أما delay فبيتحسب من ميعاده أو وصوله، أيهما
 * بعد: اللي جه بدري نص ساعة مش متأخر على العيادة. اللون بيمشي على delay.
 */
export function buildQueue({ appointments, day, now, therapist = '' }) {
  const q = { expected: [], waiting: [], treating: [], done: [] };
  const waits = [];
  for (const a of appointments) {
    if (a.deleted_at || localDateOf(a.starts_at) !== day) continue;
    if (therapist && a.therapist_id !== therapist) continue;
    const stage = stageOf(a);
    if (!stage) continue;
    const row = { a, stage, wait: null, delay: 0, spent: null };
    if (stage === 'expected') row.delay = mins(a.starts_at, now);
    if (stage === 'waiting') {
      row.wait = a.arrived_at ? mins(a.arrived_at, now) : null;
      row.delay = mins(a.arrived_at ? later(a.arrived_at, a.starts_at) : a.starts_at, now);
    }
    if (stage === 'treating') row.spent = mins(a.started_at, now);
    if (stage === 'done' && a.started_at && a.finished_at) row.spent = mins(a.started_at, a.finished_at);
    if (a.arrived_at && a.started_at) waits.push(mins(later(a.arrived_at, a.starts_at), a.started_at));
    row.tone = stage === 'treating' || stage === 'done' ? 'grey'
      : row.delay >= LATE_MIN ? 'bad' : row.delay >= SLOW_MIN ? 'warn' : 'grey';
    q[stage].push(row);
  }
  const at = (k) => (x, y) => String(x.a[k] || x.a.starts_at).localeCompare(String(y.a[k] || y.a.starts_at));
  q.expected.sort(at('starts_at'));
  // الأقدم ميعادًا يدخل الأول؛ اللي وصل بدري ما بياخدش دور اللي قبله
  q.waiting.sort(at('starts_at'));
  q.treating.sort(at('started_at'));
  q.done.sort((x, y) => at('finished_at')(y, x));
  return { ...q, avgWait: waits.length ? Math.round(waits.reduce((s, n) => s + n, 0) / waits.length) : null };
}
