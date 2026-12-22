// عرض الجدول لكل مستخدم على مزاجه، وعلامات النوت والفلوس على الميعاد
import { useMemo, useState } from 'react';
import { SlidersHorizontal, FileCheck2, FilePen, CircleDollarSign } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { t, getLang } from '../lib/i18n.js';
import { localDateOf } from '../lib/format.js';
import { isBilled } from '../lib/billing.js';
import { nextOn } from '../lib/flags.js';
import { Modal, Select, Checkbox } from '../components/ui.jsx';
import { chipBtn } from './parts.jsx';
import { T } from './catalog.js';

const DEFAULT = { from: 8, to: 22, dense: false, hideCancelled: false, onlyBusy: false, hiddenDays: [] };
export function useScheduleView() {
  const { prefs } = useApp();
  const saved = prefs.scheduleView;
  return useMemo(() => {
    const v = { ...DEFAULT, ...(nextOn() ? saved : null) };
    return { ...v, grid: (appts, day) => {
      // ميعاد بره الساعات المختارة لازم يفضل باين، فالجدول بيتمد لحد ما يشيله
      let { from, to } = v;
      for (const a of appts) if (localDateOf(a.starts_at) === day && a.status !== 'cancelled') { const s = new Date(a.starts_at); const e = new Date(a.ends_at); from = Math.min(from, s.getHours()); to = Math.max(to, localDateOf(a.ends_at) !== day ? 24 : e.getHours() + (e.getMinutes() ? 1 : 0)); }
      return { from, to, px: v.dense ? 1.1 : 1.6 };
    } };
  }, [saved]);
}
export function ViewButton() {
  const { setPrefs } = useApp();
  const v = useScheduleView();
  const [open, setOpen] = useState(false);
  const set = (patch) => setPrefs({ scheduleView: { from: v.from, to: v.to, dense: v.dense, hideCancelled: v.hideCancelled, onlyBusy: v.onlyBusy, hiddenDays: v.hiddenDays, ...patch } });
  const hour = (h) => ({ value: h, label: `${String(h).padStart(2, '0')}:00` });
  const dn = (i) => new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long' }).format(new Date(2026, 0, 4 + i));
  return (
    <>
      <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}><SlidersHorizontal size={15} />{T('View', 'العرض')}</button>
      {open && (
        <Modal title={T('How your schedule looks', 'شكل الجدول عندك')} onClose={() => setOpen(false)} footer={<><button type="button" className="btn-ghost btn-md me-auto" onClick={() => set(DEFAULT)}>{T('Reset', 'رجّع الأصلي')}</button><button type="button" className="btn-primary btn-md" onClick={() => setOpen(false)}>{t('close')}</button></>}>
          <div className="space-y-4">
            <p className="text-body-s muted">{T('Only for you, on this device.', 'ليك انت بس، على الجهاز ده.')}</p>
            <div className="grid grid-cols-2 gap-3"><Select label={T('From', 'من الساعة')} value={v.from} onChange={(e) => set({ from: Number(e.target.value) })} options={Array.from({ length: v.to }, (_, i) => hour(i))} /><Select label={T('To', 'لحد الساعة')} value={v.to} onChange={(e) => set({ to: Number(e.target.value) })} options={Array.from({ length: 24 - v.from }, (_, i) => hour(v.from + 1 + i))} /></div>
            <Checkbox label={T('Compact rows', 'صفوف مضغوطة')} checked={v.dense} onChange={(x) => set({ dense: x })} />
            <Checkbox label={T('Hide cancelled visits', 'اخفي المواعيد الملغية')} checked={v.hideCancelled} onChange={(x) => set({ hideCancelled: x })} />
            <Checkbox label={T('Only therapists with visits that day', 'الأخصائيين اللي عندهم مواعيد بس')} checked={v.onlyBusy} onChange={(x) => set({ onlyBusy: x })} />
            <div><span className="label">{T('Days in the week strip', 'الأيام اللي تظهر في الأسبوع')}</span><div className="flex flex-wrap gap-1.5">{[6, 0, 1, 2, 3, 4, 5].map((i) => { const on = !v.hiddenDays.includes(i); return <button key={i} type="button" aria-pressed={on} className={chipBtn(on)} onClick={() => (on ? v.hiddenDays.length < 6 && set({ hiddenDays: [...v.hiddenDays, i] }) : set({ hiddenDays: v.hiddenDays.filter((x) => x !== i) }))}>{dn(i)}</button>; })}</div></div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** نوت: اتكتبت ولا لسه. فلوس: اتحاسب عليها ولا لسه. بتظهر بعد الحضور بس، وللي ليه صلاحية يشوفها. */
export function ApptIcons({ a }) {
  const { can } = useApp();
  const sessions = useTable('treatment_sessions'); const assessments = useTable('assessments'); const invoices = useTable('invoices'); const usages = useTable('package_usages');
  if (!['checked_in', 'completed'].includes(a.status)) return null;
  const day = localDateOf(a.starts_at);
  const n = sessions.find((s) => s.appointment_id === a.id) || (a.kind === 'assessment' && assessments.find((x) => x.patient_id === a.patient_id && x.assessed_on === day));
  const icon = (Icon, cls, label) => <span title={label} className={`inline-block align-[-2px] me-1 ${cls}`}><Icon size={13} aria-label={label} /></span>;
  return (
    <>
      {can('clinical.view') && (n && n.status !== 'draft' ? icon(FileCheck2, 'text-ok-600', T('Note signed', 'النوت اتوقعت')) : icon(FilePen, 'text-warn-600', n ? T('Note is a draft', 'النوت مسودة') : T('Note not written', 'النوت لسه ما اتكتبتش')))}
      {can('billing.view') && a.status === 'completed' && (isBilled(a.id, invoices, usages) ? icon(CircleDollarSign, 'text-ok-600', T('Billed', 'اتحاسب عليها')) : icon(CircleDollarSign, 'text-bad-600', T('Not billed', 'لسه ما اتحاسبش عليها')))}
    </>
  );
}
