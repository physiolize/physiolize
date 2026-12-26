// حضور وانصراف، ونسبة مختلفة لكل خدمة، واختيار الفرع
import { useMemo, useState } from 'react';
import { Clock, Download, Pencil, Timer, TimerOff, Trash2 } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { addMonths, fmtDate, fmtTime, hhmmOf, localDateOf, money, num, personName, today, toTimestamp } from '../lib/format.js';
import { useExport } from '../lib/exporting.js';
import { directError } from '../components/Closing.jsx';
import { Empty, Input, DateField, Panel, Select, useToast, firstClick } from '../components/ui.jsx';
import { Dialog } from './shared.jsx';
import { T } from './catalog.js';

export function ClockButton() {
  const { me, clinicId } = useApp(); const rows = useTable('staff_attendance'); const toast = useToast(); const [busy, setBusy] = useState(false); const open = rows.find((r) => r.membership_id === me?.id && !r.out_at); if (!me) return null;
  const go = async () => { setBusy(true); try { await sync.direct('clock', { p_clinic: clinicId, p_kind: open ? 'out' : 'in' }); toast(open ? T('Clocked out', 'انصرافك اتسجل') : T('Clocked in', 'حضورك اتسجل')); } catch (e) { toast(directError(e), 'bad'); } setBusy(false); };
  const label = open ? T(`Clock out (in since ${fmtTime(open.in_at)})`, `سجّل انصراف (حاضر من ${fmtTime(open.in_at)})`) : T('Clock in', 'سجّل حضور');
  return <button type="button" className={`btn-ghost btn-icon ${open ? 'text-ok-600' : ''}`} disabled={busy} onClick={go} aria-label={label} title={label}>{open ? <TimerOff size={18} /> : <Timer size={18} />}</button>;
}
export function BranchPicker({ full }) {
  const { prefs, setPrefs, clinicId, me } = useApp(); const mine = me?.branch_ids || []; const rows = useTable('branches').filter((b) => b.active && (me?.is_owner || !mine.length || mine.includes(b.id))); if (rows.length < 2) return null;
  return <select className={`field min-h-9 h-9 ${full ? 'w-full' : 'w-auto max-w-[150px]'}`} aria-label={T('Branch', 'الفرع')} value={prefs.branch?.[clinicId] || ''} onChange={(e) => setPrefs({ branch: { ...prefs.branch, [clinicId]: e.target.value || null } })}><option value="">{T('All branches', 'كل الفروع')}</option>{rows.map((b) => <option key={b.id} value={b.id}>{L(b)}</option>)}</select>;
}
const hours = (r) => (r.out_at ? (new Date(r.out_at) - new Date(r.in_at)) / 3600000 : 0);
export function AttendancePanel() {
  const saveFile = useExport();
  const { can } = useApp(); const all = useTable('staff_attendance'); const { staff, staffById } = useLookups(); const [month, setMonth] = useState(today().slice(0, 7)); const [open, setOpen] = useState(null); const [edit, setEdit] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const rows = useMemo(() => all.filter((r) => localDateOf(r.in_at).startsWith(month)).sort((a, b) => a.in_at.localeCompare(b.in_at)), [all, month]);
  const sums = staff.map((m) => { const mine = rows.filter((r) => r.membership_id === m.id); return { m, days: new Set(mine.map((r) => localDateOf(r.in_at))).size, hours: mine.reduce((s, r) => s + hours(r), 0), missing: mine.filter((r) => !r.out_at && localDateOf(r.in_at) < today()).length }; }).filter((x) => x.days);
  const save = async () => { if (!edit.reason.trim()) return setError(t('required')); const i = toTimestamp(edit.day, edit.in); let o = edit.out ? toTimestamp(edit.day, edit.out) : null; if (o && o <= i) o = new Date(new Date(o).getTime() + 86400000).toISOString(); setBusy(true); try { await sync.direct('fix_attendance', { p_id: edit.id, p_in: i, p_out: o, p_reason: edit.reason }); setEdit(null); } catch (e) { setError(directError(e)); } setBusy(false); };
  return (
    <Panel title={T('Attendance', 'الحضور والانصراف')} className="mt-6" actions={<div className="flex gap-2"><DateField type="month" className="field w-auto min-h-9 h-9" value={month} max={today().slice(0, 7)} min={addMonths(today(), -24).slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={T('Month', 'الشهر')} /><button type="button" className="btn-secondary btn-sm" onClick={() => saveFile('attendance', `attendance-${month}.csv`, [['Name', 'Day', 'In', 'Out', 'Hours', 'Corrected'], ...rows.map((r) => [personName(staffById[r.membership_id], 'en'), localDateOf(r.in_at), hhmmOf(r.in_at), r.out_at ? hhmmOf(r.out_at) : '', hours(r).toFixed(2), r.edit_reason || ''])])}><Download size={15} />{t('export_csv')}</button></div>}>
      {sums.length ? <table className="table"><thead><tr><th>{T('Name', 'الاسم')}</th><th>{T('Days', 'أيام')}</th><th>{T('Hours', 'ساعات')}</th><th /></tr></thead><tbody>{sums.map((x) => [<tr key={x.m.id} className="row-link" onClick={() => setOpen(open === x.m.id ? null : x.m.id)}><td>{personName(x.m)}</td><td className="tabular">{x.days}</td><td className="tabular">{num(x.hours, 1)}</td><td>{x.missing > 0 && <span className="chip chip-warn">{T(`${x.missing} without clock-out`, `${x.missing} من غير انصراف`)}</span>}</td></tr>,
        ...(open === x.m.id ? rows.filter((r) => r.membership_id === x.m.id).map((r) => <tr key={r.id} className="text-body-s"><td className="ps-8">{fmtDate(r.in_at)}</td><td><span className="time">{fmtTime(r.in_at)}</span></td><td>{r.out_at ? <span className="time">{fmtTime(r.out_at)}</span> : '—'}</td><td>{r.edit_reason && <span className="muted">{T('corrected: ', 'اتصحح: ')}{r.edit_reason}</span>}{can('staff.manage') && <button type="button" className="btn-ghost btn-icon" aria-label={t('edit')} onClick={() => { setError(''); setEdit({ id: r.id, day: localDateOf(r.in_at), in: hhmmOf(r.in_at), out: r.out_at ? hhmmOf(r.out_at) : '', reason: '' }); }}><Pencil size={14} /></button>}</td></tr>) : [])])}</tbody></table>
        : <Empty icon={Clock} title={T('Nobody clocked in this month', 'محدش سجّل حضور الشهر ده')}><p className="text-body-s muted">{T('Everyone has a clock-in button at the top of the page.', 'كل موظف عنده زر «سجّل حضور» في الشريط اللي فوق.')}</p></Empty>}
      {edit && <Dialog title={T('Correct the time', 'تصحيح الوقت')} onClose={() => setEdit(null)} onSave={save} busy={busy}><div className="grid grid-cols-2 gap-3"><Input label={T('In', 'حضور')} type="time" value={edit.in} onChange={(e) => setEdit({ ...edit, in: e.target.value })} /><Input label={T('Out', 'انصراف')} type="time" value={edit.out} onChange={(e) => setEdit({ ...edit, out: e.target.value })} /><Input className="col-span-2" label={T('Why?', 'السبب')} value={edit.reason} maxLength={300} onChange={(e) => { setEdit({ ...edit, reason: e.target.value }); setError(''); }} error={error} /></div></Dialog>}
    </Panel>
  );
}
/** نسبة أو مبلغ لخدمة معينة. الباقي بيمشي على عمولة الموظف العادية. */
export function ServiceRates({ memberId, kind }) {
  const { can, clinic } = useApp(); const rows = useTable('service_rates').filter((r) => r.membership_id === memberId); const { services, serviceById } = useLookups(); const edit = can('staff.manage') && can('payroll.view'); const [f, setF] = useState({ service: '', kind: 'percent', value: '' }); const [error, setError] = useState(''); if (!can('payroll.view') || kind === 'percent_profit') return null;
  const add = () => { const v = Number(f.value); if (!f.service || f.value === '' || !(v >= 0) || (f.kind === 'percent' && v > 100)) return setError(t('required')); if (!firstClick('rate')) return; sync.insert('service_rates', { membership_id: memberId, service_id: f.service, kind: f.kind, value: v }); setF({ service: '', kind: 'percent', value: '' }); setError(''); };
  return (
    <Panel title={T('A different rate for some services', 'نسبة مختلفة لخدمات معينة')} className="mt-4"><p className="text-body-s muted mb-3">{T('Services that are not listed use the commission above. Salaries already paid do not change.', 'الخدمات اللي مش هنا بتمشي على العمولة اللي فوق. والمرتبات اللي اتصرفت مش بتتغير.')}</p>
      <ul className="divide-y line">{rows.map((r) => <li key={r.id} className="flex items-center justify-between py-2"><span>{L(serviceById[r.service_id])}</span><span className="flex items-center gap-2 tabular title">{r.kind === 'percent' ? `${Number(r.value)}%` : money(r.value, clinic?.currency)}{edit && <button type="button" className="btn-ghost btn-icon" aria-label={t('remove')} onClick={() => sync.softDelete('service_rates', r.id)}><Trash2 size={16} /></button>}</span></li>)}</ul>
      {edit && <div className="flex flex-wrap items-end gap-3 mt-3"><Select label={t('service')} value={f.service} placeholder={t('choose')} onChange={(e) => setF({ ...f, service: e.target.value })} options={services.filter((s) => s.active && !rows.some((r) => r.service_id === s.id)).map((s) => ({ value: s.id, label: L(s) }))} /><Select label={T('How', 'بيتحسب')} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={[{ value: 'percent', label: T('% of the price', '% من السعر') }, { value: 'fixed', label: T('Amount per session', 'مبلغ للجلسة') }]} /><Input className="w-28" label={f.kind === 'percent' ? '%' : t('amount')} type="number" min="0" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} error={error} /><button type="button" className="btn-secondary btn-md" onClick={add}>{t('add')}</button></div>}</Panel>
  );
}
