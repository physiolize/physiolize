// جدول المواعيد الجديد (كمبيوتر وتابلت): يوم أو أسبوع، بالأخصائيين أو بالغرف، وبيتسحب ويتمد.
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Undo2 } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fmtDate, fmtTime, hhmmOf, localDateOf, patientName, personName, today, toTimestamp } from '../lib/format.js';
import { useToast } from '../components/ui.jsx';
import { timingOf } from '../components/VisitFlow.jsx';
import { ApptIcons } from './schedule.jsx';
import { QuickStep } from './quick.jsx';
import { clashOf, roomClash, OPEN } from './front.js';
import { BlockModal } from './frontdesk.jsx';
import { Dialog } from './shared.jsx';
import { T } from './catalog.js';

const SNAP = 15;
const TONE = { completed: 'bg-ok-50 border-ok-600 dark:bg-[#10392d]', checked_in: 'bg-warn-50 border-warn-600 dark:bg-[#3a2e12]', no_show: 'bg-bad-50 border-bad-600 dark:bg-[#3d1a1c]',
  cancelled: 'bg-ink-100 border-ink-300 opacity-60 line-through dark:bg-night-elevated', requested: 'bg-accent-50 border-accent-500 dark:bg-[#3b0112]', scheduled: 'bg-brand-50 border-brand-600 dark:bg-night-elevated' };
const pad = (n) => String(n).padStart(2, '0');

export default function Grid({ day, week, mode, by, appts, staffIds, coBy, lanes, grid, flow, onOpen, therapistFilter }) {
  const { can } = useApp();
  const nav = useNavigate(); const toast = useToast();
  const all = useTable('appointments'); const staffRows = useTable('appointment_staff'); const blocks = useTable('staff_blocks'); const rooms = useTable('resources');
  const { staffById, patientById, serviceById } = useLookups();
  const canEdit = can('schedule.edit'); const { from, to, px } = grid;
  const [drag, setDrag] = useState(null); const [ask, setAsk] = useState(null); const [undo, setUndo] = useState(null); const [block, setBlock] = useState(null);
  const cols = useRef({}); const moved = useRef(false);

  const columns = useMemo(() => {
    if (mode === 'week') return week.map((d) => ({ key: d, day: d, title: fmtDate(d, 'short'), today: d === today() }));
    if (by === 'room') return [...rooms.filter((r) => r.active).map((r) => ({ key: r.id, day, room: r.id, title: L(r) })), { key: 'none', day, room: null, title: T('No room', 'من غير غرفة') }];
    return staffIds.map((id) => ({ key: id, day, staff: id, title: id === 'none' ? t('unassigned') : personName(staffById[id]) }));
  }, [mode, by, week, day, rooms, staffIds, staffById]);
  const inCol = (a, c) => localDateOf(a.starts_at) === c.day && (c.staff ? (a.therapist_id || 'none') === c.staff || (coBy[a.id] || []).includes(c.staff)
    : c.room !== undefined ? (c.room ? (a.resource_ids || []).includes(c.room) : !(a.resource_ids || []).some((id) => rooms.some((r) => r.id === id && r.active))) : true);
  const blocksIn = (c) => blocks.filter((b) => localDateOf(b.starts_at) === c.day && (c.staff ? b.membership_id === c.staff : mode === 'week' && (!therapistFilter || b.membership_id === therapistFilter)));
  const height = (to - from) * 60 * px;
  const minuteOf = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
  const topOf = (m) => Math.max(0, (m - from * 60) * px);

  // ------------------------------------------------------------ نقل وتمديد
  const commit = (a, patch) => {
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, a[k] ?? null]));
    sync.update('appointments', a.id, patch); setAsk(null); setUndo({ id: a.id, before });
    toast(T('Visit moved', 'الميعاد اتنقل'));
  };
  const propose = (a, col, startMin, minutes) => {
    const s = new Date(toTimestamp(col.day, `${pad(Math.floor(startMin / 60))}:${pad(startMin % 60)}`)); const e = new Date(s.getTime() + minutes * 60000);
    const patch = { starts_at: s.toISOString(), ends_at: e.toISOString() };
    if (col.staff && !(coBy[a.id] || []).includes(col.staff)) patch.therapist_id = col.staff === 'none' ? null : col.staff;
    if (col.room !== undefined && !(col.room && (a.resource_ids || []).includes(col.room))) { const keep = (a.resource_ids || []).filter((id) => rooms.find((r) => r.id === id)?.kind === 'device' && id !== col.room); patch.resource_ids = col.room ? [col.room, ...keep] : keep; }
    const who = 'therapist_id' in patch ? patch.therapist_id : a.therapist_id;
    if (new Date(a.starts_at).getTime() === s.getTime() && new Date(a.ends_at).getTime() === e.getTime() && !('therapist_id' in patch && patch.therapist_id !== a.therapist_id) && !patch.resource_ids) return;
    const clash = clashOf({ appts: all, staffRows, blocks, member: who, s, e, except: a.id });
    const busyRooms = roomClash({ appts: all, ids: patch.resource_ids || a.resource_ids || [], s, e, except: a.id });
    patch.allow_overlap = clash?.kind === 'visit' || !!a.group_session_id;
    // الميعاد اتغيّر، فالتذكير والتأكيد القدام ما بقوش صح
    if (patch.starts_at !== new Date(a.starts_at).toISOString()) { patch.reminder_sent_at = null; patch.confirm_sent_at = null; }
    const why = [clash?.kind === 'visit' && T(`${personName(staffById[who])} already has ${patientName(patientById[clash.a.patient_id])} then.`, `${personName(staffById[who])} عنده ${patientName(patientById[clash.a.patient_id])} في الوقت ده.`),
      clash?.kind === 'block' && T(`${personName(staffById[who])} has that time blocked.`, `${personName(staffById[who])} حاجز الوقت ده.`), busyRooms.length > 0 && T(`${busyRooms.map((id) => L(rooms.find((r) => r.id === id))).join(', ')} is in use then.`, `${busyRooms.map((id) => L(rooms.find((r) => r.id === id))).join('، ')} مشغولة في الوقت ده.`)].filter(Boolean);
    if (why.length) setAsk({ a, patch, why }); else commit(a, patch);
  };
  const down = (e, a, col, kind) => {
    if (!canEdit || !OPEN.includes(a.status) || e.button !== 0 || e.pointerType === 'touch') return;
    const start = minuteOf(a.starts_at); const len = Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 60000); const y0 = e.clientY; const x0 = e.clientX; moved.current = false;
    let cur = null; // الحالة الأخيرة هنا، مش في state، عشان الإفلات يقراها صح
    const move = (ev) => {
      if (!moved.current && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      moved.current = true; const dm = Math.round((ev.clientY - y0) / px / SNAP) * SNAP;
      if (kind === 'size') cur = { id: a.id, col, start, len: Math.max(SNAP, Math.min(480, len + dm)) };
      else { const c = columns.find((x) => { const r = cols.current[x.key]?.getBoundingClientRect(); return r && ev.clientX >= r.left && ev.clientX < r.right; }) || cur?.col || col; cur = { id: a.id, col: c, start: Math.max(0, Math.min(24 * 60 - len, start + dm)), len }; }
      setDrag(cur);
    };
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', esc); setDrag(null); };
    const up = () => { stop(); if (cur) propose(a, cur.col, cur.start, cur.len); setTimeout(() => { moved.current = false; }, 0); };
    const esc = (ev) => { if (ev.key === 'Escape') stop(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', esc);
  };
  const newAt = (e, c) => {
    if (!canEdit || moved.current || e.target !== e.currentTarget) return; // الإفلات بعد السحب بيبعت click للعمود
    const m = Math.floor((from * 60 + (e.clientY - e.currentTarget.getBoundingClientRect().top) / px) / SNAP) * SNAP;
    const q = new URLSearchParams({ date: c.day, time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }); const who = c.staff && c.staff !== 'none' ? c.staff : therapistFilter; if (who) q.set('therapist', who); if (c.room) q.set('room', c.room);
    nav(`/schedule/new?${q}`);
  };
  const dragged = drag && all.find((x) => x.id === drag.id);

  return (
    <>
      {undo && <div className="flex items-center gap-2 mb-3 no-print"><span className="chip chip-ok">{T('Visit moved', 'الميعاد اتنقل')}</span>
        <button type="button" className="btn-secondary btn-sm" onClick={() => { sync.update('appointments', undo.id, undo.before); setUndo(null); }}><Undo2 size={14} />{T('Undo', 'رجّعه')}</button></div>}
      <div className={`panel overflow-x-auto hidden md:block ${drag ? 'select-none' : ''}`} data-grid>
        <div className="flex min-w-full" style={{ minWidth: 80 + columns.length * (mode === 'week' ? 130 : 200) }}>
          <div className="w-16 flex-shrink-0 border-e line">
            <div className="h-12 border-b line" />
            <div className="relative" style={{ height }}>{Array.from({ length: to - from }, (_, i) => <div key={i} className="absolute inset-x-0 text-caption muted text-center ltr" style={{ top: i * 60 * px - 7 }}>{pad(from + i)}:00</div>)}</div>
          </div>
          {columns.map((c) => {
            const list = appts.filter((a) => inCol(a, c)); const lane = lanes(list.filter((a) => a.status !== 'cancelled'));
            return (
              <div key={c.key} className="flex-1 border-e line last:border-e-0" style={{ minWidth: mode === 'week' ? 120 : 180 }}>
                <div className={`h-12 border-b line px-3 flex items-center text-label title truncate ${c.today ? 'bg-brand-100 dark:bg-night-elevated' : ''}`}>{c.title}<span className="ms-2 chip chip-grey">{list.filter((a) => a.status !== 'cancelled').length}</span></div>
                <div className="relative" style={{ height }} data-col={c.key} ref={(el) => { cols.current[c.key] = el; }} onClick={(e) => newAt(e, c)}>
                  {Array.from({ length: to - from }, (_, i) => <div key={i} className="absolute inset-x-0 border-t line opacity-60 pointer-events-none" style={{ top: i * 60 * px }} />)}
                  {blocksIn(c).map((b) => <button key={b.id} type="button" onClick={() => setBlock(b)} className="absolute inset-x-1 rounded-lg text-caption muted px-2 py-1 text-start overflow-hidden border border-dashed line staff-block"
                    style={{ top: topOf(minuteOf(b.starts_at)) + 1, height: Math.max(20, (new Date(b.ends_at) - new Date(b.starts_at)) / 60000 * px - 2) }}>{b.title || T('Blocked', 'محجوز')}{mode === 'week' ? ` · ${personName(staffById[b.membership_id])}` : ''}</button>)}
                  {list.map((a) => {
                    const h = Math.max(30, ((new Date(a.ends_at) - new Date(a.starts_at)) / 60000) * px - 2); const ln = lane[a.id] || { lane: 0, of: 1 }; const row = flow?.byId[a.id]; const timing = timingOf(row); const live = canEdit && OPEN.includes(a.status);
                    return (
                      <div key={a.id} className={`absolute group ${drag?.id === a.id ? 'opacity-40' : ''}`} style={{ top: topOf(minuteOf(a.starts_at)) + 1, height: h, insetInlineStart: `calc(${(ln.lane * 100) / ln.of}% + 4px)`, width: `calc(${100 / ln.of}% - 8px)` }}>
                        <button type="button" data-appt={a.id} onPointerDown={(e) => down(e, a, c, 'move')} onClick={() => { if (!moved.current) onOpen(a); }}
                          className={`w-full h-full rounded-lg border-s-4 px-2 py-1 text-start overflow-hidden hover:shadow-card ${live ? 'cursor-grab' : ''} ${TONE[a.status]}`}>
                          <div className="text-label-s title truncate">{a.group_session_id && <span className="chip chip-brand me-1 !py-0">{t('group_badge')}</span>}<ApptIcons a={a} />{patientName(patientById[a.patient_id])}</div>
                          {h >= 44 && <div className="text-caption muted truncate"><bdi>{fmtTime(a.starts_at)}</bdi> · {timing ? <span className={row.tone === 'bad' ? 'text-bad-600' : 'title'}>{timing}</span> : mode === 'week' || by === 'room' ? personName(staffById[a.therapist_id]) : L(serviceById[a.service_id]) || t(`kind_${a.kind}`)}</div>}
                          {h >= 60 && (a.resource_ids || []).length > 0 && by !== 'room' && <div className="text-caption muted truncate">{a.resource_ids.map((id) => L(rooms.find((r) => r.id === id))).filter(Boolean).join('، ')}</div>}
                        </button>
                        {a.status !== 'cancelled' && <QuickStep a={a} onOpen={onOpen} compact={mode === 'week' || ln.of > 1 || h < 44} className="absolute bottom-1 end-1 z-10" />}
                        {live && <span role="presentation" data-size={a.id} title={T('Drag to change the length', 'اسحب عشان تغيّر المدة')} onPointerDown={(e) => { e.stopPropagation(); down(e, a, c, 'size'); }} className="absolute inset-x-2 bottom-0 h-2 cursor-ns-resize rounded-full opacity-0 group-hover:opacity-100 bg-brand-600/40" />}
                      </div>
                    );
                  })}
                  {drag && dragged && drag.col.key === c.key && (
                    <div className="absolute inset-x-1 rounded-lg border-2 border-brand-600 bg-brand-100/80 dark:bg-night-elevated px-2 py-1 pointer-events-none z-20" style={{ top: topOf(drag.start), height: Math.max(24, drag.len * px) }}>
                      <div className="text-label-s title truncate">{patientName(patientById[dragged.patient_id])}</div><div className="text-caption ltr">{pad(Math.floor(drag.start / 60))}:{pad(drag.start % 60)} – {pad(Math.floor((drag.start + drag.len) / 60))}:{pad((drag.start + drag.len) % 60)}</div>
                    </div>)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {canEdit && <p className="hidden md:block text-caption muted mt-2 no-print">{T('Drag a visit to move it, drag its lower edge to change its length, or click an empty time to book.', 'اسحب الميعاد عشان تنقله، واسحب طرفه اللي تحت عشان تغيّر المدة، أو اضغط على وقت فاضي عشان تحجز.')}</p>}
      {ask && <Dialog title={T('Move anyway?', 'ننقله برضه؟')} onClose={() => setAsk(null)} onSave={() => commit(ask.a, ask.patch)} saveLabel={T('Move it', 'انقله')}>
        <ul className="space-y-1.5">{ask.why.map((w) => <li key={w} className="text-body">{w}</li>)}</ul>
        <p className="text-body-s muted mt-3">{patientName(patientById[ask.a.patient_id])} → {fmtDate(ask.patch.starts_at)} <span className="ltr">{hhmmOf(ask.patch.starts_at)}</span></p></Dialog>}
      {block && <BlockModal block={block} onClose={() => setBlock(null)} />}
    </>
  );
}
