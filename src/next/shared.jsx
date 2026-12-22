// حاجات صغيرة مشتركة بين الشاشات الجديدة
import { MessageCircle } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { getLang, L } from '../lib/i18n.js';
import { fmtDate, fmtTime, waLink } from '../lib/format.js';
import { Modal } from '../components/ui.jsx';
import { t } from '../lib/i18n.js';
import { T } from './catalog.js';

export const firstName = (p) => (getLang() === 'ar' ? p?.first_name_ar : p?.first_name_en) || p?.first_name_en || '';
export const opts = (rows) => rows.map((r) => ({ value: r[0], label: T(r[1], r[2]) }));
export const pageUrl = (path) => `${window.location.origin}${import.meta.env.BASE_URL}${path}`;

/** زر واتساب بيسجّل إن الرسالة اتفتحت، عشان محدش يبعتها مرتين. من غير رقم ما بيظهرش. */
export function WaButton({ patient, text, kind, children, className = 'btn-secondary btn-md', onSent }) {
  const { me } = useApp();
  if (!patient?.phone) return null;
  return (
    <a className={className} href={waLink(patient.phone, text)} target="_blank" rel="noopener noreferrer"
      onClick={() => { if (kind && me) sync.insert('message_log', { patient_id: patient.id, kind, author_id: me.id }); onSent?.(); }}>
      <MessageCircle size={16} />{children || t('whatsapp')}
    </a>
  );
}
export const confirmText = (a, p, clinic) => T(
  `Hello ${firstName(p)}, your visit at ${L(clinic)} is booked for ${fmtDate(a.starts_at, 'long')} at ${fmtTime(a.starts_at)}.${clinic?.address ? ` Address: ${clinic.address}.` : ''} If the time does not suit you, please tell us.`,
  `أهلًا ${firstName(p)}، ميعادك في ${L(clinic)} اتحجز يوم ${fmtDate(a.starts_at, 'long')} الساعة ${fmtTime(a.starts_at)}.${clinic?.address ? ` العنوان: ${clinic.address}.` : ''} لو الميعاد مش مناسب عرّفنا.`);

export function Dialog({ title, onClose, onSave, saveLabel, danger, busy, wide, children }) {
  return (
    <Modal title={title} onClose={onClose} wide={wide} footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t(onSave ? 'back' : 'close')}</button>
      {onSave && <button type="button" className={`${danger ? 'btn-danger' : 'btn-primary'} btn-md`} disabled={busy} onClick={onSave}>{saveLabel || t('save')}</button>}</>}>{children}</Modal>
  );
}
