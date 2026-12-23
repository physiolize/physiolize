// منطق المواعيد والاستقبال والحسابات الجديدة: حساب بس، من غير واجهة ومن غير كتابة، عشان يتختبر لوحده.
import { addDays, addMonths, localDateOf, toTimestamp } from '../lib/format.js';
import { dueOn, patientDueOn, round2 } from '../lib/ledger.js';

export const SOURCES = [['doctor', 'Doctor', 'دكتور حوّله'], ['friend', 'Friend or family', 'صاحب أو قريب'], ['facebook', 'Facebook', 'فيسبوك'], ['instagram', 'Instagram', 'إنستجرام'], ['tiktok', 'TikTok', 'تيك توك'],
  ['google', 'Google', 'جوجل'], ['website', 'Website', 'الموقع'], ['walk_in', 'Walked in', 'عدّى من قدام المركز'], ['insurance', 'Insurance', 'شركة التأمين'], ['other', 'Other', 'غير كده']];
export const CANCEL_REASONS = [['sick', 'Ill', 'تعبان'], ['no_time', 'No time', 'مشغول'], ['cost', 'Cost', 'التكلفة'], ['distance', 'Distance or transport', 'المشوار'], ['improved', 'Feels better', 'اتحسن'],
  ['other_clinic', 'Went elsewhere', 'راح مركز تاني'], ['clinic', 'The clinic cancelled', 'إحنا اللي لغينا'], ['other', 'Other', 'غير كده']];
export const LEAD_STATUS = [['new', 'New', 'جديد'], ['contacted', 'Contacted', 'اتكلمنا معاه'], ['booked', 'Booked', 'حجز'], ['lost', 'Lost', 'مش هييجي']];
export const LOST_REASONS = [['cost', 'Cost', 'التكلفة'], ['distance', 'Distance', 'المشوار'], ['time', 'Times', 'المواعيد'], ['other_clinic', 'Went elsewhere', 'راح مركز تاني'], ['no_answer', 'No answer', 'ما بيردّش'], ['other', 'Other', 'غير كده']];
export const RELATIONS = [['parent', 'Parent', 'أب أو أم'], ['child', 'Child', 'ابن أو بنت'], ['spouse', 'Spouse', 'زوج أو زوجة'], ['sibling', 'Sibling', 'أخ أو أخت'], ['other', 'Relative', 'قريب']];
const FLIP = { parent: 'child', child: 'parent' };

export const OPEN = ['scheduled', 'checked_in'];
const mins = (hhmm) => { const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number); return h * 60 + m; };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const cross = (a, s, e) => new Date(a.starts_at) < e && new Date(a.ends_at) > s;
const tail = (p) => String(p || '').replace(/\D/g, '').slice(-9);
export const samePhone = (a, b) => tail(a).length >= 8 && tail(a) === tail(b);

/** مين مشغول في الوقت ده: ميعاد، أو معالج مشارك، أو وقت محجوز. */
export function clashOf({ appts, staffRows = [], blocks = [], member, s, e, except }) {
  if (!member) return null;
  const co = new Set(staffRows.filter((r) => !r.deleted_at && r.membership_id === member).map((r) => r.appointment_id));
  const a = appts.find((x) => x.id !== except && !x.deleted_at && OPEN.includes(x.status) && (x.therapist_id === member || co.has(x.id)) && cross(x, s, e));
  if (a) return { kind: 'visit', a };
  const b = blocks.find((x) => !x.deleted_at && x.membership_id === member && cross(x, s, e));
  return b ? { kind: 'block', b } : null;
}
export function roomClash({ appts, ids = [], s, e, except }) {
  if (!ids.length) return [];
  return ids.filter((id) => appts.some((x) => x.id !== except && !x.deleted_at && OPEN.includes(x.status) && (x.resource_ids || []).includes(id) && cross(x, s, e)));
}

/** أول أوقات فاضية. من غير مواعيد مسجلة للمركز بيشتغل من 9 الصبح لـ9 بالليل. وقت أو اتنين في اليوم، عشان الاختيارات تتوزع. */
export function freeSlots({ from, days = 14, minutes, members, appts, staffRows, blocks, clinicHours = [], holidays = [], staffHours = [], now = new Date(), step = 15, limit = 6, perDay = 2, rooms = [], after = 0, before = 1440 }) {
  const out = []; const off = new Set(holidays.filter((h) => !h.deleted_at).map((h) => h.on_date));
  const live = appts.filter((x) => !x.deleted_at && OPEN.includes(x.status) && new Date(x.ends_at) > now);
  for (let i = 0; i < days && out.length < limit; i++) {
    const day = addDays(from, i); if (off.has(day)) continue;
    const wd = new Date(`${day}T12:00:00`).getDay(); const ch = clinicHours.find((h) => Number(h.weekday) === wd); if (ch?.closed) continue;
    let found = 0; let last = -1;
    for (let m = Math.max(after, ch?.opens_at ? mins(ch.opens_at) : 540); m + minutes <= Math.min(before, ch?.closes_at ? mins(ch.closes_at) : 1260) && found < perDay && out.length < limit; m += step) {
      const s = new Date(toTimestamp(day, hhmm(m))); if (s <= now || (last >= 0 && m < last + 120)) continue;
      const e = new Date(s.getTime() + minutes * 60000);
      const who = members.find((id) => { const sh = staffHours.find((r) => r.membership_id === id && Number(r.weekday) === wd);
        return !sh?.off_day && !(sh?.starts_at && m < mins(sh.starts_at)) && !(sh?.ends_at && m + minutes > mins(sh.ends_at)) && !clashOf({ appts: live, staffRows, blocks, member: id, s, e }); });
      if (!who || roomClash({ appts: live, ids: rooms, s, e }).length) continue;
      out.push({ day, time: hhmm(m), member: who }); found++; last = m;
    }
  }
  return out;
}

/** تواريخ ميعاد متكرر: أيام ثابتة، وبيعدّي الإجازات. */
export function repeatDates(start, weekdays, count, holidays = []) {
  const off = new Set(holidays.filter((h) => !h.deleted_at).map((h) => h.on_date)); const dates = []; const skipped = [];
  for (let i = 0; i < 400 && dates.length < count && weekdays.length; i++) {
    const d = addDays(start, i); if (!weekdays.includes(new Date(`${d}T12:00:00`).getDay())) continue;
    (off.has(d) ? skipped : dates).push(d);
  }
  return { dates, skipped };
}

export const creditBalance = (rows, pid) => round2(rows.filter((r) => r.patient_id === pid && !r.deleted_at).reduce((s, r) => s + (r.kind === 'deposit' ? 1 : -1) * Number(r.amount), 0));

/** دفعة واحدة على كذا فاتورة: الأقدم الأول، والباقي رصيد. */
export function spread(amount, invoices, payments) {
  let left = round2(amount); const rows = [];
  for (const i of [...invoices].sort((a, b) => (a.issued_on + (a.number || '')).localeCompare(b.issued_on + (b.number || '')))) {
    const due = Math.min(patientDueOn(i, payments), dueOn(i, payments)); if (due <= 0) continue;
    const pay = round2(Math.min(left, due)); rows.push({ invoice: i, due, pay }); left = round2(left - pay);
  }
  return { rows, left };
}
export const openInvoices = (invoices, payments, pid) => invoices.filter((i) => i.patient_id === pid && !['void', 'draft'].includes(i.status) && patientDueOn(i, payments) > 0.004);

/** موافقة التأمين: اتستهلك كام، ومحجوز كام، وباقي كام. */
export function approvalState(x, appts, day) {
  const mine = appts.filter((a) => a.patient_id === x.patient_id && !a.deleted_at && localDateOf(a.starts_at) >= x.valid_from && (!x.valid_to || localDateOf(a.starts_at) <= x.valid_to));
  const used = mine.filter((a) => a.status === 'completed').length; const booked = mine.filter((a) => OPEN.includes(a.status)).length;
  const left = x.sessions_approved - used; const daysLeft = x.valid_to ? Math.round((new Date(`${x.valid_to}T12:00:00`) - new Date(`${day}T12:00:00`)) / 86400000) : null;
  return { used, booked, left, free: left - booked, daysLeft, expired: daysLeft != null && daysLeft < 0, low: left - booked <= 2 || (daysLeft != null && daysLeft <= 7) };
}
export const currentApproval = (rows, pid, day) => rows.filter((r) => r.patient_id === pid && !r.deleted_at && (!r.valid_to || r.valid_to >= day)).sort((a, b) => String(b.valid_from).localeCompare(String(a.valid_from)))[0] || null;

export const familyOf = (links, pid) => links.filter((l) => !l.deleted_at && (l.patient_id === pid || l.related_id === pid))
  .map((l) => (l.patient_id === pid ? { link: l, id: l.related_id, relation: l.relation } : { link: l, id: l.patient_id, relation: FLIP[l.relation] || l.relation }));

/** اللي حجز أقل من خطته: المطلوب ناقص اللي حضره واللي محجوز. */
export function underPlan({ patients, plans, appts }) {
  return patients.filter((p) => p.status === 'active').map((p) => {
    const plan = plans.filter((x) => x.patient_id === p.id && x.status === 'active' && x.visits_per_week && x.weeks).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    if (!plan) return null;
    const from = localDateOf(plan.created_at); const mine = appts.filter((a) => a.patient_id === p.id && localDateOf(a.starts_at) >= from);
    const total = plan.visits_per_week * plan.weeks; const done = mine.filter((a) => a.status === 'completed').length; const booked = mine.filter((a) => ['requested', ...OPEN].includes(a.status)).length;
    return { patient: p, total, done, booked, missing: total - done - booked };
  }).filter((x) => x && x.missing > 0).sort((a, b) => (a.booked > 0) - (b.booked > 0) || b.missing - a.missing);
}

/** يستاهل نطلب منه تقييم: خرج، أو ألمه نزل 3 درجات أو أكتر، ولسه ما اتطلبش منه. */
export function reviewList({ patients, sessions, log }) {
  const asked = new Set(log.filter((m) => m.kind === 'review' && !m.deleted_at).map((m) => m.patient_id)); const by = {};
  for (const s of [...sessions].filter((x) => x.status !== 'draft').sort((a, b) => a.session_date.localeCompare(b.session_date))) { if (s.pain_before != null) (by[s.patient_id] ||= []).push(s.pain_after ?? s.pain_before); }
  return patients.filter((p) => p.phone && !asked.has(p.id) && p.status !== 'on_hold').map((p) => { const v = by[p.id] || []; return { patient: p, drop: v.length > 1 ? v[0] - v[v.length - 1] : 0, done: p.status === 'discharged' }; })
    .filter((x) => x.drop >= 3).sort((a, b) => b.drop - a.drop);
}

/** التقارير الجديدة كلها في مرة واحدة. */
export function frontReports({ patients, appts, invoices, discharges, staffHours, clinicHours, members, from, to }) {
  const inR = (d) => d >= from && d <= to; const first = {}; const done = {};
  for (const a of appts) if (a.status === 'completed') { const d = localDateOf(a.starts_at); (done[a.patient_id] ||= []).push(d); if (!first[a.patient_id] || d < first[a.patient_id]) first[a.patient_id] = d; }
  // الاحتفاظ: من اللي بدأوا في الفترة، كام واحد كمّل 3 جلسات أو أكتر. اللي بدأ من أقل من أسبوعين لسه بدري عليه
  const started = Object.keys(first).filter((id) => inR(first[id]) && first[id] <= addDays(to, -14));
  const kept = started.filter((id) => done[id].length >= 3).length;
  const sources = {}; for (const p of patients) if (inR(localDateOf(p.created_at || `${to}T12:00:00`))) { const k = p.referral_source || 'unknown'; sources[k] = (sources[k] || 0) + 1; }
  const m0 = `${to.slice(0, 7)}-01`; const months = Array.from({ length: 6 }, (_, i) => addMonths(m0, i - 5)).map((m) => ({ month: m, n: patients.filter((p) => { const d = localDateOf(p.created_at || `${to}T12:00:00`); return d >= m && d < addMonths(m, 1); }).length }));
  const top = {}; for (const i of invoices) if (!['void', 'draft'].includes(i.status) && inR(i.issued_on)) for (const l of i.items || []) { const k = l.service_id || l.package_id || l.item_id || l.name_ar || l.name_en; const r = (top[k] ||= { name_ar: l.name_ar, name_en: l.name_en, type: l.type, qty: 0, value: 0 }); r.qty += Number(l.qty); r.value = round2(r.value + Number(l.qty) * Number(l.price)); }
  const lens = discharges.filter((d) => !d.deleted_at && inR(d.discharged_on)).map((d) => (done[d.patient_id] || []).filter((x) => x <= d.discharged_on).length).filter((n) => n > 0);
  const cancels = {}; for (const a of appts) if (a.status === 'cancelled' && inR(localDateOf(a.starts_at))) { const k = a.cancel_reason || 'unknown'; cancels[k] = (cancels[k] || 0) + 1; }
  // مركز لسه فاتح: الساعات بتتحسب من أول ميعاد، مش من أول الفترة
  const opened = appts.reduce((x, a) => { const d = localDateOf(a.starts_at); return d < x ? d : x; }, to); const start = opened > from ? opened : from;
  const util = members.map((m) => {
    let open = 0; for (let d = start; d <= to; d = addDays(d, 1)) { const wd = new Date(`${d}T12:00:00`).getDay(); const sh = staffHours.find((r) => r.membership_id === m.id && Number(r.weekday) === wd); const ch = clinicHours.find((h) => Number(h.weekday) === wd);
      if (sh?.off_day || ch?.closed) continue; const w = sh?.starts_at && sh?.ends_at ? sh : null; if (w) open += mins(w.ends_at) - mins(w.starts_at); else if (ch?.opens_at && ch?.closes_at) open += mins(ch.closes_at) - mins(ch.opens_at); }
    const booked = appts.filter((a) => a.therapist_id === m.id && [...OPEN, 'completed'].includes(a.status) && inR(localDateOf(a.starts_at))).reduce((s, a) => s + (new Date(a.ends_at) - new Date(a.starts_at)) / 60000, 0);
    return { m, open: Math.round(open / 60), booked: Math.round(booked / 60), pct: open ? Math.round((booked / open) * 100) : null };
  }).filter((x) => x.open || x.booked);
  return { started: started.length, kept, sources, months, top: Object.values(top).sort((a, b) => b.value - a.value).slice(0, 10), avgToDischarge: lens.length ? round2(lens.reduce((s, n) => s + n, 0) / lens.length) : null, discharged: lens.length, cancels, util };
}

/** «عبد الرحمن محمد» اسمه الأول «عبد الرحمن»، مش «عبد». */
export function splitName(name) {
  const w = (name || '').trim().split(/\s+/).filter(Boolean); const n = w.length > 2 && /^(عبد|أبو|ابو|abdel?|abd|abu)$/i.test(w[0]) ? 2 : 1;
  return { first: w.slice(0, n).join(' '), last: w.slice(n).join(' ') };
}

/** نوع الزيارة من اسم الخدمة: «تقييم أولي» تبقى تقييم، مش علاج. الاستقبال يقدر يغيّره. */
export const kindOf = (sv) => { const n = `${sv?.name_en || ''} ${sv?.name_ar || ''}`.toLowerCase(); return /assess|evaluat|تقييم|تقيم|كشف/.test(n) ? 'assessment' : /home|منزل/.test(n) ? 'home_visit' : /video|online|فيديو|أونلاين/.test(n) ? 'video' : /review|متابعة|مراجعة/.test(n) ? 'review' : 'treatment'; };
