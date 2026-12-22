// قائمة المتابعة: المرضى اللي وقفوا في نص الخطة من غير ميعاد جاي.
// حساب بس، من غير واجهة ومن غير أي كتابة، عشان يتختبر لوحده.
import { addDays, localDateOf } from './format.js';

export const QUIET_DAYS = 14;    // أسبوعين من غير حضور
export const EXPIRY_DAYS = 14;   // الباقة قربت تنتهي

// الأهم الأول: ده ترتيب القائمة، والسبب اللي بيظهر في الرسالة.
export const REASONS = ['expiring', 'missed', 'unused', 'quiet'];

// بعد كل نتيجة، المريض يستنى كام يوم قبل ما يرجع القائمة.
export const WAIT_DAYS = { sent: 3, no_answer: 1 };
export const OUTCOMES = ['sent', 'no_answer', 'call_back', 'declined'];
export const DECLINE_REASONS = ['improved', 'cost', 'distance', 'time', 'unhappy', 'other'];

const gap = (from, to) => Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);

/**
 * المريض بيدخل القائمة لو ملفه نشط، وعنده سبب من دول:
 *   expiring  باقته هتنتهي خلال أسبوعين وجلساتها أكتر من المحجوز قبل الانتهاء
 *   missed    آخر ميعاد ليه غاب عنه، ومفيش ميعاد جاي
 *   unused    عنده جلسات مدفوعة، ومفيش ميعاد جاي
 *   quiet     بقاله أسبوعين ما حضرش، ومفيش ميعاد جاي
 *
 * الموقوف (on_hold) مش بيدخل: الوقف بيبقى أحيانًا بسبب علامات خطر، وما ينفعش
 * الاستقبال يناديه يكمّل. والميعاد اللي فات ولسه محدش قفله بيتحسب نشاط،
 * لأن غالبًا المريض حضر وحد نسي يقفل الزيارة.
 *
 * لو حد كلّم المريض: waiting بتبقى true لحد يوم waitUntil. اللي قال مش
 * هيكمّل بيفضل waiting من غير يوم، لحد ما يحضر تاني.
 */
export function buildFollowUps({ patients, appointments, packages, contacts = [], day }) {
  const byPatient = {};
  const of = (id) => (byPatient[id] ||= { upcoming: [], past: [], packs: [] });
  for (const a of appointments) {
    if (a.deleted_at || a.status === 'cancelled') continue;
    const d = localDateOf(a.starts_at);
    const open = ['requested', 'scheduled', 'checked_in'].includes(a.status);
    if (open && d >= day) of(a.patient_id).upcoming.push(d);
    else if (d <= day) of(a.patient_id).past.push({ d, at: a.starts_at, status: a.status });
  }
  for (const k of packages) {
    if (k.deleted_at || (k.expires_on && k.expires_on < day)) continue;
    const left = Number(k.sessions_total) - Number(k.sessions_used);
    if (left > 0) of(k.patient_id).packs.push({ left, expires: k.expires_on || null });
  }

  const lastContact = {};
  for (const c of contacts) {
    if (c.deleted_at) continue;
    const cur = lastContact[c.patient_id];
    if (!cur || c.created_at > cur.created_at) lastContact[c.patient_id] = c;
  }

  const out = [];
  for (const p of patients) {
    if (p.deleted_at || p.status !== 'active') continue;
    const x = byPatient[p.id];
    if (!x) continue;
    const past = x.past.sort((a, b) => a.at.localeCompare(b.at));
    const latest = past[past.length - 1] || null;
    const seen = past.filter((a) => a.status !== 'no_show').pop() || null;
    const left = x.packs.reduce((s, k) => s + k.left, 0);
    const soon = x.packs.filter((k) => k.expires && k.expires <= addDays(day, EXPIRY_DAYS))
      .sort((a, b) => a.expires.localeCompare(b.expires))
      .find((k) => k.left > x.upcoming.filter((d) => d <= k.expires).length) || null;
    const booked = x.upcoming.length > 0;

    const reasons = [];
    if (soon) reasons.push('expiring');
    if (!booked && latest?.status === 'no_show') reasons.push('missed');
    if (!booked && left > 0) reasons.push('unused');
    if (!booked && seen && gap(seen.d, day) >= QUIET_DAYS) reasons.push('quiet');
    if (!reasons.length) continue;
    // تواصل قبل آخر حضور خلص دوره: المريض رجع، وده انقطاع جديد.
    let contact = lastContact[p.id] || null;
    if (contact && seen && seen.at > contact.created_at) contact = null;
    const waitUntil = !contact || contact.outcome === 'declined' ? null
      : contact.outcome === 'call_back' ? contact.call_back_on
        : addDays(localDateOf(contact.created_at), WAIT_DAYS[contact.outcome]);
    const waiting = !!contact && (contact.outcome === 'declined' || waitUntil > day);
    out.push({
      id: p.id, patient: p, reasons, left, booked, contact, waitUntil, waiting,
      expires: soon?.expires || null, lastSeen: seen?.d || null,
      days: seen ? gap(seen.d, day) : null,
    });
  }
  const rank = (r) => REASONS.indexOf(r.reasons[0]);
  return out.sort((a, b) => rank(a) - rank(b)
    || (a.expires || '').localeCompare(b.expires || '')
    || (b.days ?? 0) - (a.days ?? 0));
}
