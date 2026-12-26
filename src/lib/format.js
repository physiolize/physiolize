import { getLang, t } from './i18n.js';

// Western digits (0-9) in both languages, as the design system asks.
const loc = () => (getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

export function money(n, currency = 'EGP') {
  const v = Number(n || 0);
  try {
    return new Intl.NumberFormat(loc(), {
      style: 'currency', currency, currencyDisplay: 'symbol',
      minimumFractionDigits: 0, maximumFractionDigits: 2, numberingSystem: 'latn',
    }).format(v);
  } catch {
    return `${v.toLocaleString('en-GB')} ${currency}`;
  }
}

export const num = (n, digits = 0) =>
  new Intl.NumberFormat(loc(), { maximumFractionDigits: digits, numberingSystem: 'latn' }).format(Number(n || 0));

export const pct = (n) => `${num(n, 0)}%`;

// Calendar dates are kept as YYYY-MM-DD strings in the clinic's local time.
export const isoDate = (d = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const today = () => isoDate(new Date());
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};
export const monthStart = (iso = today()) => `${iso.slice(0, 7)}-01`;

// الأسبوع بيبدأ السبت. getDay: الأحد 0 … السبت 6، فعدد الأيام لآخر سبت
// هو (getDay + 1) % 7 — السبت نفسه بيدّي صفر.
export const weekStart = (iso = today()) =>
  addDays(iso, -((new Date(`${iso}T00:00:00`).getDay() + 1) % 7));

// عدد الأيام من تاريخ لتاريخ، شامل الطرفين.
export const daysBetween = (from, to) =>
  Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1;
export const addMonths = (iso, n) => {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00`);
  d.setMonth(d.getMonth() + n);
  return isoDate(d);
};

export function fmtDate(s, style = 'medium') {
  if (!s) return '—';
  const d = new Date(s.length === 10 ? `${s}T12:00:00` : s);
  if (Number.isNaN(d.getTime())) return '—';
  const opts = style === 'short' ? { day: 'numeric', month: 'short' }
    : style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    : style === 'numeric' ? { day: '2-digit', month: '2-digit', year: 'numeric' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  return new Intl.DateTimeFormat(loc(), { ...opts, numberingSystem: 'latn' }).format(d);
}

export function fmtTime(s) {
  if (!s) return '';
  // «10:00:00» من مواعيد الشغل وقت من غير يوم، وأي حاجة مش وقت ما توقّعش الصفحة
  const d = new Date(typeof s === 'string' && /^\d\d:\d\d/.test(s) ? `2026-01-01T${s.slice(0, 5)}:00` : s);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(loc(), { hour: '2-digit', minute: '2-digit', hour12: getLang() === 'ar', numberingSystem: 'latn' }).format(d);
}

/** «14:30» → «02:30 م». */
export const fmtClock = (hhmm) => (hhmm ? fmtTime(`2026-01-01T${hhmm.slice(0, 5)}:00`) : '');

export function fmtDateTime(s) {
  if (!s) return '—';
  return `${fmtDate(s)} · ${fmtTime(s)}`;
}

export function relDay(iso) {
  if (iso === today()) return t('rel_today');
  if (iso === addDays(today(), -1)) return t('yesterday');
  if (iso === addDays(today(), 1)) return t('tomorrow');
  return fmtDate(iso, 'long');
}

export function age(dob) {
  if (!dob) return '';
  const d = new Date(`${dob}T12:00:00`);
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
}

export const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);

// Local date + "HH:MM" → ISO timestamp (the browser's time zone is the clinic's).
export const toTimestamp = (dateIso, hhmm) => new Date(`${dateIso}T${hhmm}:00`).toISOString();
export const localDateOf = (ts) => isoDate(new Date(ts));
export const hhmmOf = (ts) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// وضع إخفاء الأسماء: الشاشة قدام المريض بتعرض الحروف الأولى بس. الورق المطبوع بالاسم الكامل دايمًا.
let hideNames = false;
export const setHideNames = (v) => { hideNames = !!v; };
const printing = () => typeof window !== 'undefined' && window.location.pathname.includes('/print/');
const mask = (name) => name.split(/\s+/).filter(Boolean).map((w) => `${w[0]}.`).join(' ');

export function patientName(p, lang = getLang()) {
  if (!p) return '—';
  if (hideNames && !printing()) return mask(fullName(p, lang));
  return fullName(p, lang);
}
export function fullName(p, lang = getLang()) {
  const ar = [p.first_name_ar, p.last_name_ar].filter(Boolean).join(' ');
  const en = [p.first_name_en, p.last_name_en].filter(Boolean).join(' ');
  return lang === 'ar' ? ar || en : en || ar;
}
// الاسم بلغة تانية، بس لو مختلف فعلاً. لو اتكتب بلغة واحدة بس، مفيش
// داعي نكرّره جنبه («محمد علي · محمد علي»).
export const patientOtherName = (p, lang = getLang()) => {
  const other = patientName(p, lang === 'ar' ? 'en' : 'ar');
  return other && other !== patientName(p, lang) ? other : '';
};

// اسم واحد يكفي، عربي أو إنجليزي. الداتابيز لسه محتاجة خانة الإنجليزي
// مليانة، فلما حد يكتب عربي بس بنحط العربي فيها كمان. الدالة دي بتشيل
// النسخة دي في شاشات التعديل، فالخانة تبان فاضية زي ما سابها، ولو صحّح
// الاسم العربي بعدين الإنجليزي بيتحدّث معاه بدل ما يفضل الاسم القديم.
export function dropNameCopies(row, bases = ['name']) {
  if (!row) return row;
  const out = { ...row };
  for (const b of bases) if (out[`${b}_en`] && out[`${b}_en`] === out[`${b}_ar`]) out[`${b}_en`] = '';
  return out;
}

export function personName(m, lang = getLang()) {
  if (!m) return '—';
  return lang === 'ar' ? m.full_name_ar || m.full_name_en : m.full_name_en || m.full_name_ar;
}

export const initials = (name = '') =>
  name.replace(/^(Dr\.|د\.)\s*/, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// Phone numbers for WhatsApp links: digits only, Egyptian local numbers get +20.
export function waNumber(phone) {
  if (!phone) return '';
  let d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return `20${d.slice(1)}`;
  return d;
}
export const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

export function downloadCsv(filename, rows) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    // Stop spreadsheet apps from treating a cell as a formula (CSV injection).
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Arabic-Indic and Persian digits typed on Arabic keyboards become 0-9, and the Arabic decimal comma a point.
export function toLatinDigits(v) {
  return String(v ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.');
}

// Search that ignores the spelling differences people make when typing Arabic names and phones.
export function searchKey(v) {
  let s = toLatinDigits(String(v ?? '').toLowerCase())
    .replace(/[ً-ْـ]/g, '') // harakat and tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  // phone numbers: +20 1xx and 01xx are the same number
  s = s.replace(/\+?20(?=1\d{9}\b)/g, '0').replace(/[\s-]/g, (c, i, str) => (/\d/.test(str[i - 1] || '') && /\d/.test(str[i + 1] || '') ? '' : c));
  return s;
}
export const matchesSearch = (q, values) => {
  const k = searchKey(q).trim();
  if (!k) return true;
  return values.some((v) => v != null && searchKey(v).includes(k));
};

/** العدد بالعربي: زيارة، زيارتين، 3 زيارات، 12 زيارة. */
export const arCount = (n, one, two, few, many = one) => (n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`);
