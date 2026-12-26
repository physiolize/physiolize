// حالة الزيارة على الجهاز. السيرفر هو اللي بيقفل الزيارة لما النوت تتوقّع؛ هنا بنبيّنها على طول من غير ما نستنى.
import { sync } from './sync.js';
import { localDateOf } from './format.js';

const OPEN = ['scheduled', 'checked_in'];

/** ميعاد النوت: المكتوب عليها، أو ميعاد نفس المريض في نفس اليوم (نفس قاعدة السيرفر app.visit_of_note). */
export function visitOfNote({ appointmentId, patientId, authorId, day }) {
  if (appointmentId) return sync.row('appointments', appointmentId);
  const v = sync.rows('appointments').filter((a) => a.patient_id === patientId && OPEN.includes(a.status) && localDateOf(a.starts_at) === day);
  return v.filter((a) => a.therapist_id === authorId || !a.therapist_id || v.length === 1)
    .sort((a, b) => (b.therapist_id === authorId) - (a.therapist_id === authorId) || (b.status === 'checked_in') - (a.status === 'checked_in') || a.starts_at.localeCompare(b.starts_at))[0];
}

export function showVisitDone(a) {
  if (!a || !OPEN.includes(a.status)) return;
  sync.maps.appointments[a.id] = { ...a, status: 'completed', finished_at: a.finished_at || new Date().toISOString() };
  sync.emit(['appointments']);
}
