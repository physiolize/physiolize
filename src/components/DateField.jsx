// خانة التاريخ والشهر والوقت بشكل واحد على كل الأجهزة: عربي ويوم/شهر/سنة، مهما كانت لغة المتصفح.
// نفس شكل <input type="date"> من بره: القيمة YYYY-MM-DD، و onChange بياخد { target: { value } }.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { getLang } from '../lib/i18n.js';
import { fmtDate, isoDate, toLatinDigits, today } from '../lib/format.js';

const T = (en, ar) => (getLang() === 'ar' ? ar : en);
const loc = () => (getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const pad = (n) => String(n).padStart(2, '0');
const at = (iso) => new Date(`${iso}T12:00:00`);
export const monthName = (m, style = 'long') => new Intl.DateTimeFormat(loc(), { month: style }).format(new Date(2026, m, 15, 12));
const shown = (type, v) => (!v ? '' : type === 'month' ? `${monthName(Number(v.slice(5, 7)) - 1)} ${v.slice(0, 4)}` : fmtDate(v));
const editable = (type, v) => (!v ? '' : type === 'month' ? `${v.slice(5, 7)}/${v.slice(0, 4)}` : `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`);

/** «5/3/1980» أو «05031980» أو «1980-03-05» → 1980-03-05. أي حاجة مش تاريخ حقيقي → null. */
export function readDate(text, type = 'date') {
  const s = toLatinDigits(String(text || '')).trim();
  if (!s) return '';
  let d; let m; let y;
  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(s);
  if (iso) { y = iso[1]; m = iso[2]; d = iso[3] || '1'; }
  else {
    const p = /[/\-.\s]/.test(s) ? s.split(/[/\-.\s]+/).filter(Boolean) : type === 'month' ? [s.slice(0, 2), s.slice(2)] : [s.slice(0, 2), s.slice(2, 4), s.slice(4)];
    if (type === 'month') { [m, y] = p; d = '1'; } else [d, m, y] = p;
  }
  if (!d || !m || !y || !/^\d+$/.test(`${d}${m}${y}`)) return null;
  if (y.length === 2) y = Number(y) > (new Date().getFullYear() % 100) + 10 ? `19${y}` : `20${y}`;
  if (y.length !== 4) return null;
  const v = `${y}-${pad(m)}-${pad(d)}`; const real = at(v);
  if (Number.isNaN(real.getTime()) || isoDate(real) !== v) return null;
  return type === 'month' ? v.slice(0, 7) : v;
}
// الشرطات بتتحط لوحدها واحنا بنكتب أرقام بس
const mask = (raw, type, before) => {
  const s = toLatinDigits(raw).replace(/[^\d/\-.\s]/g, '');
  if (/[/\-.\s]/.test(s.replace(/\/$/, '')) && !/^\d{2}\/(\d{2}(\/\d*)?)?\d*$/.test(s)) return s;
  if (s.length < before.length) return s;
  const n = s.replace(/\D/g, '');
  if (type === 'month') return n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2, 6)}` : n;
  return n.length > 4 ? `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4, 8)}` : n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
};

function Calendar({ type, value, min, max, onPick, onClose, anchor, required, steal }) {
  const ref = useRef(null);
  const start = value ? (type === 'month' ? `${value}-01` : value) : max && max < today() ? max : min && min > today() ? min : today();
  const [cur, setCur] = useState(start);
  const y = Number(cur.slice(0, 4)); const m = Number(cur.slice(5, 7)) - 1;
  const years = useMemo(() => {
    const now = new Date().getFullYear(); const a = min ? Number(min.slice(0, 4)) : now - 105; const b = max ? Number(max.slice(0, 4)) : now + 5;
    return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => b - i);
  }, [min, max]);
  const allowed = (v) => (!min || v >= min.slice(0, v.length)) && (!max || v <= max.slice(0, v.length));
  const move = (n) => { const d = new Date(y, m + n, 1, 12); setCur(isoDate(d)); };
  const first = new Date(y, m, 1, 12); const lead = (first.getDay() + 1) % 7; const days = new Date(y, m + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${y}-${pad(m + 1)}-${pad(i + 1)}`)];
  const box = anchor.getBoundingClientRect(); const phone = window.innerWidth < 480;
  const h = type === 'month' ? 250 : 362; const up = box.bottom + h > window.innerHeight && box.top > window.innerHeight - box.bottom;
  const style = phone ? { insetInline: 8, bottom: 8 } : { width: 308, top: up ? undefined : box.bottom + 6, bottom: up ? window.innerHeight - box.top + 6 : undefined,
    left: Math.max(8, Math.min(window.innerWidth - 316, document.dir === 'rtl' ? box.right - 308 : box.left)) };
  useEffect(() => {
    if (steal) ref.current?.querySelector('[data-on]')?.focus();
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(true); return; }
      const step = { ArrowUp: -7, ArrowDown: 7, ArrowRight: document.dir === 'rtl' ? -1 : 1, ArrowLeft: document.dir === 'rtl' ? 1 : -1 }[e.key];
      if (!step || type === 'month' || !ref.current?.contains(document.activeElement) || document.activeElement.tagName === 'SELECT') return;
      e.preventDefault(); e.stopPropagation();
      setCur((c) => { const d = at(c); d.setDate(d.getDate() + step); return isoDate(d); });
      requestAnimationFrame(() => ref.current?.querySelector('[data-on]')?.focus());
    };
    const out = (e) => { if (!ref.current?.contains(e.target) && !anchor.contains(e.target)) onClose(false); };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', out, true);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', out, true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (value) setCur(type === 'month' ? `${value}-01` : value); }, [value, type]);
  const Side = ({ n }) => (
    <button type="button" className="btn-ghost btn-icon" onClick={() => move(type === 'month' ? n * 12 : n)} aria-label={n < 0 ? T('Before', 'اللي قبله') : T('After', 'اللي بعده')}>
      {(n < 0) === (document.dir === 'rtl') ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>);
  return createPortal(
    <div ref={ref} role="dialog" aria-label={T('Calendar', 'التقويم')} className="fixed z-[70] rounded-xl2 bg-surface shadow-lifted border line p-3 no-print" style={style}>
      <div className="flex items-center gap-1 mb-2">
        <Side n={-1} />
        {type === 'date' && <select className="field min-h-9 h-9 flex-[1.3] min-w-0 !px-2" value={m} onChange={(e) => setCur(`${y}-${pad(Number(e.target.value) + 1)}-01`)} aria-label={T('Month', 'الشهر')}>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{monthName(i)}</option>)}</select>}
        <select className="field min-h-9 h-9 flex-1 min-w-0 tabular !px-2" value={y} onChange={(e) => setCur(`${e.target.value}-${pad(m + 1)}-01`)} aria-label={T('Year', 'السنة')}>
          {(years.includes(y) ? years : [y, ...years]).map((v) => <option key={v} value={v}>{v}</option>)}</select>
        <Side n={1} />
      </div>
      {type === 'month' ? (
        <div className="grid grid-cols-3 gap-1.5">{Array.from({ length: 12 }, (_, i) => { const v = `${y}-${pad(i + 1)}`; const on = v === value; return (
          <button key={v} type="button" data-on={on || (!value && i === m) ? '' : undefined} disabled={!allowed(v)} className={`rounded-field py-2.5 text-label ${on ? 'bg-brand-600 text-white' : 'hover:bg-brand-50 dark:hover:bg-night-elevated disabled:opacity-40'}`} onClick={() => onPick(v)}>{monthName(i)}</button>); })}</div>
      ) : (
        <>
          <div className="grid grid-cols-7 text-center text-caption muted mb-1" aria-hidden="true">{(getLang() === 'ar' ? ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'] : ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']).map((d) => <span key={d}>{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-0.5">{cells.map((v, i) => (v ? (
            <button key={v} type="button" data-on={v === cur ? '' : undefined} disabled={!allowed(v)} tabIndex={v === cur ? 0 : -1} aria-label={fmtDate(v, 'long')} aria-pressed={v === value}
              className={`h-9 rounded-field text-label tabular ${v === value ? 'bg-brand-600 text-white' : v === today() ? 'border line-strong title' : 'hover:bg-brand-50 dark:hover:bg-night-elevated'} disabled:opacity-35`} onClick={() => onPick(v)}>{Number(v.slice(8))}</button>
          ) : <span key={`x${i}`} />))}</div>
        </>
      )}
      <div className="flex justify-between gap-2 mt-2">
        {allowed(type === 'month' ? today().slice(0, 7) : today()) ? <button type="button" className="btn-ghost btn-sm" onClick={() => onPick(type === 'month' ? today().slice(0, 7) : today())}>{type === 'month' ? T('This month', 'الشهر ده') : T('Today', 'النهارده')}</button> : <span />}
        {value && !required && type === 'date' && <button type="button" className="btn-ghost btn-sm" onClick={() => onPick('')}>{T('Clear', 'امسح')}</button>}
      </div>
    </div>, document.body);
}

const touch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** typed: خانة بتتكتب أسرع ما تتدوّر (تاريخ الميلاد)، فالتقويم بيفتح من علامته بس. */
export function DateField({ type = 'date', value, onChange, min, max, className = 'field', disabled, required, typed, onBlur, onFocus, ...rest }) {
  const v = value || ''; const wrap = useRef(null); const input = useRef(null);
  const [text, setText] = useState(null); // null = معروض، غير كده = بيتكتب فيه
  const [open, setOpen] = useState(false); // 'click' بيسيب الكتابة شغالة، و'key' بينقل للتقويم
  const send = (x) => { if (x !== v) onChange?.({ target: { value: x, name: rest.name } }); };
  const fits = (x) => (!min || x >= min.slice(0, x.length)) && (!max || x <= max.slice(0, x.length));
  const type_ = (raw) => {
    const next = /^\d{4}-\d{2}(-\d{2})?$/.test(raw) ? raw : mask(raw, type, text ?? ''); setText(next);
    const x = readDate(next, type); if (x && fits(x) && (type === 'month' ? next.length >= 7 : next.length >= 8)) send(x); else if (!next && !required && type === 'date') send('');
  };
  const leave = () => { const x = text === null ? null : readDate(text, type); if (x && fits(x)) send(x); setText(null); };
  return (
    <span ref={wrap} className={`relative block ${/w-auto/.test(className) ? 'w-fit' : ''}`}>
      <input {...rest} ref={input} type="text" inputMode={typed || !touch() ? 'numeric' : 'none'} autoComplete="off" data-date={v} className={`${className.replace('w-auto', 'w-44')} pe-10`} disabled={disabled} required={required}
        placeholder={type === 'month' ? T('month/year', 'شهر/سنة') : T('day/month/year', 'يوم/شهر/سنة')} value={text ?? shown(type, v)}
        onFocus={(e) => { setText(editable(type, v)); requestAnimationFrame(() => input.current?.select()); onFocus?.(e); }}
        onClick={() => { if (!typed && !open) setOpen('click'); }}
        onBlur={(e) => { leave(); onBlur?.(e); }} onChange={(e) => type_(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(false); requestAnimationFrame(() => setOpen('key')); } if (e.key === 'Enter') { leave(); setOpen(false); } if (e.key === 'Tab') setOpen(false); }} />
      <button type="button" tabIndex={-1} disabled={disabled} className="absolute inset-y-0 end-0 w-10 grid place-items-center muted hover:text-brand-600" onClick={() => setOpen(open ? false : 'key')} aria-label={T('Open the calendar', 'افتح التقويم')}><CalendarDays size={16} aria-hidden="true" /></button>
      {open && <Calendar type={type} value={v} min={min} max={max} required={required} anchor={wrap.current} steal={open === 'key'}
        onPick={(x) => { send(x); setText(null); setOpen(false); }} onClose={(back) => { setOpen(false); if (back) input.current?.focus(); }} />}
    </span>
  );
}

const clock = (v) => (v ? new Intl.DateTimeFormat(loc(), { hour: '2-digit', minute: '2-digit', hour12: getLang() === 'ar' }).format(new Date(`2026-01-01T${v.slice(0, 5)}:00`)) : '');
const GRID = Array.from({ length: 96 }, (_, i) => { const n = (i + 24) % 96; return `${pad(Math.floor(n / 4))}:${pad((n % 4) * 15)}`; });
/** الوقت: كل ربع ساعة بالعربي، و«وقت تاني» للي عايز دقيقة بعينها. نفس قيمة <input type="time"> بالظبط (HH:MM). */
export function TimeField({ value, onChange, className = 'field', step: _step, disabled, required, ...rest }) {
  const v = (value || '').slice(0, 5); const [free, setFree] = useState(false);
  const send = (x) => onChange?.({ target: { value: x, name: rest.name } });
  if (free) return <input {...rest} type="time" autoFocus className={className} value={v} disabled={disabled} onChange={(e) => send(e.target.value)} onBlur={() => setFree(false)} />;
  return (
    <select {...rest} className={className} value={v} disabled={disabled} onChange={(e) => (e.target.value === 'other' ? setFree(true) : send(e.target.value))}>
      {(!v || !required) && <option value="">—</option>}
      {v && !GRID.includes(v) && <option value={v}>{clock(v)}</option>}
      {GRID.map((x) => <option key={x} value={x}>{clock(x)}</option>)}
      <option value="other">{T('Another time…', 'وقت تاني…')}</option>
    </select>
  );
}
