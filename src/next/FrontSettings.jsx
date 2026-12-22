// إعدادات الاستقبال: الغرف والأجهزة، رسوم الغياب، تقييم جوجل، وصفحة الحجز العامة
import { useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { Checkbox, Input, Panel, Select, TextArea, useToast } from '../components/ui.jsx';
import { chipBtn } from './parts.jsx';
import { pageUrl } from './shared.jsx';
import { T } from './catalog.js';

export default function FrontSettings({ CatalogEditor, nameCols }) {
  return <div className="space-y-4"><CatalogEditor table="resources" title={T('Rooms and devices', 'الغرف والأجهزة')} columns={[...nameCols, { key: 'kind', label: T('Kind', 'النوع'), options: [{ value: 'room', label: T('Room', 'غرفة') }, { value: 'device', label: T('Device', 'جهاز') }], default: 'room', render: (r) => (r.kind === 'device' ? T('Device', 'جهاز') : T('Room', 'غرفة')) }, { key: 'active', label: t('active'), type: 'bool', default: true }]} /><Fees /><BookingPage /></div>;
}
function Fees() {
  const { clinic } = useApp(); const toast = useToast(); const [f, setF] = useState({ kind: clinic.noshow_fee_kind || 'none', value: clinic.noshow_fee_value || 0, hours: clinic.late_cancel_hours || 0, url: clinic.review_url || '' }); const [error, setError] = useState('');
  const save = () => { const url = f.url.trim(); if (url && !/^https:\/\/\S+$/.test(url)) return setError(T('The link must start with https://', 'الرابط لازم يبدأ بـ https://')); setError(''); sync.update('clinics', clinic.id, { noshow_fee_kind: f.kind, noshow_fee_value: Math.max(0, Number(f.value) || 0), late_cancel_hours: Math.min(168, Math.max(0, Math.round(Number(f.hours) || 0))), review_url: url || null }); toast(t('saved')); };
  return (
    <Panel title={T('Missed visits and reviews', 'الغياب والتقييمات')}><div className="grid sm:grid-cols-3 gap-4"><Select label={T('Fee for a missed visit', 'رسوم الغياب')} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={[{ value: 'none', label: T('None', 'من غير') }, { value: 'amount', label: T('An amount', 'مبلغ ثابت') }, { value: 'percent', label: T('% of the service price', '% من سعر الخدمة') }]} hint={T('Reception decides each time. Nothing is charged by itself.', 'الاستقبال بيختار كل مرة. مفيش حاجة بتتحسب لوحدها.')} />
      {f.kind !== 'none' && <><Input label={f.kind === 'percent' ? '%' : t('amount')} type="number" min="0" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /><Input label={T('A cancellation is late within (hours)', 'الإلغاء متأخر لو قبل الميعاد بـ (ساعة)')} type="number" min="0" max="168" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></>}
      <Input className="sm:col-span-3" label={T('Google review link', 'رابط تقييم جوجل')} dir="ltr" placeholder="https://g.page/r/…" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} error={error} /></div><div className="flex justify-end mt-4"><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></div></Panel>
  );
}
function BookingPage() {
  const { clinic } = useApp(); const { services } = useLookups(); const row = useTable('booking_settings')[0]; const toast = useToast(); const make = () => (clinic.name_en || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'clinic';
  const [f, setF] = useState(() => ({ enabled: false, slug: make(), min_notice_hours: 12, days_ahead: 21, max_open_per_phone: 2, accept_new: true, slot_minutes: 30, service_ids: [], message: '', ...(row || {}) })); const [error, setError] = useState(''); const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setError(''); };
  const save = () => {
    const slug = f.slug.trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(slug)) return setError(T('Use 3 to 40 small English letters, digits or -', 'اكتب من 3 لـ40 حرف إنجليزي صغير أو رقم أو -')); if (f.enabled && !f.service_ids.length) return setError(T('Choose at least one service', 'اختار خدمة واحدة على الأقل'));
    const n = (k, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(f[k]) || 0))); const v = { enabled: !!f.enabled, slug, min_notice_hours: n('min_notice_hours', 0, 168), days_ahead: n('days_ahead', 1, 90), max_open_per_phone: n('max_open_per_phone', 1, 10), accept_new: !!f.accept_new, slot_minutes: Number(f.slot_minutes), service_ids: f.service_ids, message: (f.message || '').trim() || null };
    if (row) sync.update('booking_settings', row.id, v); else sync.insert('booking_settings', v); toast(t('saved')); };
  const url = pageUrl(`book/${f.slug}`); const links = [['', T('Link', 'الرابط')], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['google', 'Google']];
  return (
    <Panel title={T('Online booking page', 'صفحة الحجز')}><p className="text-body-s muted mb-4">{T('Visitors see your services and free times, never a patient or therapist name. What they send is a request: nothing is booked until reception confirms it.', 'الزائر بيشوف خدماتك والأوقات الفاضية بس، من غير اسم أي مريض أو معالج. واللي بيبعته طلب: مفيش حاجة بتتحجز غير لما الاستقبال يأكد.')}</p>
      <div className="space-y-4"><Checkbox label={T('Open the page to the public', 'افتح الصفحة للناس')} checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} />
        <div className="grid sm:grid-cols-2 gap-4"><Input label={T('Page name in the link', 'اسم الصفحة في الرابط')} dir="ltr" value={f.slug} onChange={set('slug')} /><Select label={T('A time every', 'ميعاد كل')} value={f.slot_minutes} onChange={set('slot_minutes')} options={[15, 20, 30, 45, 60].map((m) => ({ value: m, label: T(`${m} minutes`, `${m} دقيقة`) }))} />
          <Input label={T('Earliest booking (hours from now)', 'أقرب حجز بعد (ساعة)')} type="number" min="0" max="168" value={f.min_notice_hours} onChange={set('min_notice_hours')} /><Input label={T('How many days ahead', 'لحد كام يوم قدام')} type="number" min="1" max="90" value={f.days_ahead} onChange={set('days_ahead')} />
          <Input label={T('Open requests per phone', 'أقصى طلبات مفتوحة للرقم الواحد')} type="number" min="1" max="10" value={f.max_open_per_phone} onChange={set('max_open_per_phone')} /></div>
        <Checkbox label={T('Accept new patients', 'نقبل مرضى جداد')} checked={f.accept_new} onChange={(v) => setF({ ...f, accept_new: v })} />
        <div><span className="label">{T('Services on the page', 'الخدمات اللي تظهر')}</span><div className="flex flex-wrap gap-1.5">{services.filter((s) => s.active).map((s) => { const on = f.service_ids.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} className={chipBtn(on)} onClick={() => { setF({ ...f, service_ids: on ? f.service_ids.filter((x) => x !== s.id) : [...f.service_ids, s.id] }); setError(''); }}>{L(s)}</button>; })}</div></div>
        <TextArea label={T('A line for visitors (optional)', 'كلمة للزوار (اختياري)')} rows={2} maxLength={500} value={f.message || ''} onChange={set('message')} />{error && <p className="error-text" role="alert">{error}</p>}
        {row?.enabled && <div className="rounded-field border line p-3"><div className="ltr text-body-s break-all mb-2">{url}</div><div className="flex flex-wrap gap-2">{links.map(([k, name]) => <button key={name} type="button" className="btn-secondary btn-sm" onClick={async () => { await navigator.clipboard.writeText(k ? `${url}?src=${k}` : url); toast(T('Copied', 'اتنسخ')); }}><Copy size={14} />{name}</button>)}<a className="btn-ghost btn-sm" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />{t('open')}</a></div><p className="hint mt-2">{T('Each button copies its own link, so reports show where people came from.', 'كل زر بينسخ رابط خاص بيه، عشان تعرف الناس جاية منين.')}</p></div>}
        <div className="flex justify-end"><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></div></div></Panel>
  );
}
