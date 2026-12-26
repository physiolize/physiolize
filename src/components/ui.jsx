import { useEffect, useId, useRef, useState, createContext, useContext, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { X, Inbox, ShieldAlert, ChevronLeft, ChevronRight, Image as ImageIcon, Plus, Trash2, MoreHorizontal } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { t, getLang } from '../lib/i18n.js';
import { nextOn } from '../lib/flags.js';
import { toLatinDigits } from '../lib/format.js';
import { useApp } from '../lib/app.jsx';
import { DateField, TimeField } from './DateField.jsx';

export { DateField, TimeField };

export const asset = (p) => `${import.meta.env.BASE_URL}${p.replace(/^\//, '')}`;

// Arrow that points "back" in the reading direction.
export function BackIcon(props) {
  return getLang() === 'ar' ? <ChevronRight {...props} /> : <ChevronLeft {...props} />;
}
export function ForwardIcon(props) {
  return getLang() === 'ar' ? <ChevronLeft {...props} /> : <ChevronRight {...props} />;
}

export function PageHead({ title, subtitle, actions, back }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        {back && (
          <Link to={back} className="inline-flex items-center gap-1 text-label-s muted hover:underline mb-1 no-print">
            <BackIcon size={16} aria-hidden="true" />{t('back')}
          </Link>
        )}
        {title && <h1 className="text-title-1 title break-words">{title}</h1>}
        {subtitle && <div className="text-body muted mt-0.5">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className = '', pad = true }) {
  return (
    <section className={`panel min-w-0 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 sm:px-5 pt-4">
          {title && <h2 className="text-title-3 title">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={pad ? 'panel-pad' : ''}>{children}</div>
    </section>
  );
}

export function Stat({ icon: Icon, label, value, hint, hintWrap = false, tone = '', to, className = '' }) {
  // Four of these filled half a phone screen and pushed the day's actual list below
  // the fold, so on a narrow screen they sit on one line and give the room back.
  const body = (
    <div className="panel h-full p-3 sm:p-4 md:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-label-s muted truncate">{label}</div>
        {Icon && <Icon size={16} className="muted flex-shrink-0" aria-hidden="true" />}
      </div>
      <div className={`text-title-2 sm:text-title-1 mt-0.5 sm:mt-2 tabular ${tone || 'title'}`} style={{ fontWeight: 700 }}>{value}</div>
      {hint && <div className={`text-caption muted mt-1${hintWrap ? '' : ' truncate'}`}>{hint}</div>}
    </div>
  );
  return to ? <Link to={to} className={`block hover:opacity-90 ${className}`}>{body}</Link> : <div className={className}>{body}</div>;
}

// art: اسم رسمة من public/illustrations (من غير .svg). بتظهر في ثيم ERP بس،
// وبتاخد لون النص بتاع مكانها لأنها بتتعرض كقناع — ملف واحد للفاتح والغامق.
export function Empty({ icon: Icon = Inbox, art, title, children }) {
  return (
    <div className="text-center py-10 px-4">
      {art && (
        <span
          className="empty-art"
          style={{ '--art': `url("${import.meta.env.BASE_URL}illustrations/${art}.svg")` }}
          aria-hidden="true"
        />
      )}
      <Icon size={28} className={`mx-auto subtle${art ? ' empty-icon' : ''}`} aria-hidden="true" />
      <div className="text-label mt-2 muted">{title || t('nothing_yet')}</div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

export function NotAllowed() {
  return (
    <div className="panel panel-pad max-w-lg mx-auto mt-10 text-center">
      <ShieldAlert size={32} className="mx-auto subtle" aria-hidden="true" />
      <h1 className="text-title-3 mt-3 title">{t('not_allowed')}</h1>
      <p className="muted mt-1">{t('not_allowed_hint')}</p>
    </div>
  );
}

export function Field({ label, hint, error, required, children, className = '' }) {
  const id = useId();
  const child = typeof children === 'function' ? children(id) : children;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="label">
          {label}{required && <span className="text-bad-600" aria-hidden="true"> *</span>}
        </label>
      )}
      {typeof children === 'function' ? child : <div id={id}>{child}</div>}
      {error ? <div className="error-text" role="alert">{error}</div> : hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

// Number fields accept Arabic digits too (a number input silently drops them), and keep what the
// person is typing ("12." or "0.0") while the form holds the parsed number.
function NumberField({ value, onChange, type: _type, ...rest }) {
  const [raw, setRaw] = useState(value ?? '');
  const shown = raw !== '' && Number(raw) === Number(value) ? raw : (value ?? '');
  return (
    <input {...rest} type="text" inputMode="decimal" dir="ltr" value={shown}
      onChange={(e) => {
        const v = toLatinDigits(e.target.value);
        setRaw(v);
        if (v !== e.target.value) e.target.value = v;
        onChange?.(e);
      }} />
  );
}

// A double click or a double Enter must not save twice (two invoices, two bookings).
const lastSubmit = new Map();
export function firstClick(key, ms = 1200) {
  const now = Date.now();
  if (now - (lastSubmit.get(key) || 0) < ms) return false;
  lastSubmit.set(key, now);
  return true;
}

export function Input({ label, hint, error, required, className = '', ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id) => (props.type === 'number'
        ? <NumberField id={id} className="field" aria-invalid={error ? 'true' : undefined} required={required} {...props} />
        : ['date', 'month'].includes(props.type) ? <DateField id={id} aria-invalid={error ? 'true' : undefined} required={required} {...props} />
        : props.type === 'time' ? <TimeField id={id} aria-invalid={error ? 'true' : undefined} required={required} {...props} />
        : <input id={id} className="field" aria-invalid={error ? 'true' : undefined} required={required} {...props} />)}
    </Field>
  );
}

export function TextArea({ label, hint, error, required, className = '', rows = 3, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id) => <textarea id={id} rows={rows} dir="auto" className="field" aria-invalid={error ? 'true' : undefined} {...props} />}
    </Field>
  );
}

export function Select({ label, hint, error, required, className = '', options, placeholder, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id) => (
        <select id={id} className="field" aria-invalid={error ? 'true' : undefined} {...props}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}

export function Checkbox({ label, hint, checked, onChange, disabled }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" className="mt-1 h-4 w-4 accent-[#0b3954]" checked={!!checked} disabled={disabled}
        onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id} className="text-body">
        {label}
        {hint && <span className="block text-caption muted">{hint}</span>}
      </label>
    </div>
  );
}

// 0-10 pain scale. Colour plus words, never colour alone.
export function PainScale({ label, value, onChange, name }) {
  const tone = (n) => (n >= 7 ? 'bg-bad-600 text-white border-bad-600' : n >= 4 ? 'bg-warn-600 text-white border-warn-600' : 'bg-ok-600 text-white border-ok-600');
  return (
    <fieldset>
      {label && <legend className="label">{label}</legend>}
      <div className="flex flex-wrap gap-1.5 ltr" role="radiogroup" aria-label={label}>
        {Array.from({ length: 11 }, (_, n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} name={name}
            onClick={() => onChange(value === n ? null : n)}
            className={`h-11 w-11 rounded-field border text-label tabular ${value === n ? tone(n) : 'line bg-surface-raised title'}`}>
            {n}
          </button>
        ))}
      </div>
      {value != null && value > 6 && <div className="error-text">{t('pain_high')}</div>}
    </fieldset>
  );
}

// A 0-10 scale with no pain colours, for measures where a high score is good (balance, confidence).
export function NeutralScale({ label, value, onChange }) {
  return (
    <fieldset>
      {label && <legend className="label">{label}</legend>}
      <div className="flex flex-wrap gap-1.5 ltr" role="radiogroup" aria-label={label}>
        {Array.from({ length: 11 }, (_, n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={`h-11 w-11 rounded-field border text-label tabular ${value === n ? 'bg-brand-600 text-white border-brand-600' : 'line bg-surface-raised title'}`}>
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// On a phone eight tabs wrapped onto three lines and pushed the record off the screen.
// One line that scrolls keeps the page where the reader left it.
export function Tabs({ tabs, value, onChange }) {
  // على الموبايل التاب المفتوح بيبقى ظاهر حتى لو هو في آخر الصف
  const box = useRef(null);
  useEffect(() => {
    const c = box.current?.getBoundingClientRect(); const b = box.current?.querySelector('[aria-selected=true]')?.getBoundingClientRect();
    if (c && b && (b.left < c.left || b.right > c.right)) box.current.scrollLeft += b.left + b.width / 2 - (c.left + c.width / 2);
  }, [value, tabs.length]);
  return (
    <div ref={box} className="tabs-scroll flex gap-1 p-1 rounded-field bg-ink-100 dark:bg-night-elevated mb-4 overflow-x-auto max-w-full" role="tablist">
      {tabs.map((tb) => (
        <button key={tb.value} type="button" role="tab" aria-selected={value === tb.value}
          className={`tab shrink-0 whitespace-nowrap ${value === tb.value ? 'tab-on' : ''}`} onClick={() => onChange(tb.value)}>
          {tb.label}{tb.count != null && <span className="ms-1.5 subtle tabular">{tb.count}</span>}
        </button>
      ))}
    </div>
  );
}

// Open dialogs, newest last: only the top one answers Escape and keeps Tab inside it.
const modalStack = [];

/**
 * Secondary actions behind one button. Nine buttons in a row read as nine equal
 * choices; two and a menu say which two matter.
 */
export function MoreMenu({ label, children, className = 'btn-secondary btn-md' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button type="button" className={className} aria-expanded={open} aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal size={18} />{label}
      </button>
      {open && (
        <div role="menu" onClick={() => setOpen(false)}
          className="absolute z-30 mt-1 end-0 min-w-[13rem] panel p-1 shadow-lg flex flex-col">
          {children}
        </div>
      )}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }) {
  const ref = useRef(null);
  const bodyRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Runs once per opening: focus the first field of the body (or its autofocus field), never the close button.
  useEffect(() => {
    const prev = document.activeElement;
    const body = bodyRef.current;
    const first = body?.querySelector('[autofocus], [data-autofocus]') || body?.querySelector('input:not([type=hidden]), select, textarea')
      || ref.current?.querySelector('button');
    first?.focus();
    const me = {};
    modalStack.push(me);
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== me) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
        else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); modalStack.splice(modalStack.indexOf(me), 1); prev?.focus?.(); };
  }, []);
  // Rendered at page level, so no parent (such as the blurred header) can clip or trap it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={`rise w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} max-h-[92vh] overflow-y-auto rounded-t-xl2 sm:rounded-xl2 bg-surface shadow-lifted`}>
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-title-3 title">{title}</h2>
          <button type="button" className="btn-ghost btn-icon" onClick={onClose} aria-label={t('close')}><X size={18} /></button>
        </div>
        <div ref={bodyRef} className="px-5 pb-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-5 py-3 border-t line">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, tone = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), tone === 'bad' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className={`fixed ${nextOn() ? 'bottom-20 lg:bottom-4' : 'bottom-4'} inset-x-0 z-[60] flex flex-col items-center gap-2 pointer-events-none px-4 no-print`} aria-live="polite">
        {items.map((i) => (
          <div key={i.id} className={`rise pointer-events-auto rounded-field px-4 py-2.5 text-label shadow-lifted ${i.tone === 'bad' ? 'bg-bad-600 text-white' : 'bg-brand-600 text-white'}`}>
            {i.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Avatar({ name, size = 36, src }) {
  const initials = (name || '').replace(/^(Dr\.|د\.)\s*/, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2);
  if (src) {
    return (
      <img src={src} alt="" className="rounded-full object-cover flex-shrink-0 bg-brand-100 dark:bg-night-elevated"
        style={{ width: size, height: size }} />
    );
  }
  return (
    <span className="inline-flex items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-night-elevated dark:text-brand-300 text-label-s flex-shrink-0"
      style={{ width: size, height: size }} aria-hidden="true">{initials}</span>
  );
}

// A clinic's logo is in a public bucket -- it is already on every invoice a patient takes home --
// so its address is worked out here without asking the server for a link.
export const clinicLogoUrl = (path) =>
  (path ? supabase.storage.from('clinic-logos').getPublicUrl(path).data.publicUrl : null);

// A picture of a member of staff is personal, so it is private and reached through a link that
// expires. Links are kept for the session: a list of twenty people must not ask for twenty links
// every time it draws.
const photoLinks = new Map();
export function useStaffPhoto(path) {
  const fresh = () => {
    const hit = path && photoLinks.get(path);
    return hit && hit.until > Date.now() ? hit.url : null;
  };
  const [url, setUrl] = useState(fresh);
  useEffect(() => {
    const cached = fresh();
    setUrl(cached);
    if (!path || cached) return undefined;
    let live = true;
    supabase.storage.from('staff-photos').createSignedUrl(path, 3600).then(({ data }) => {
      if (!live || !data?.signedUrl) return;
      photoLinks.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
      setUrl(data.signedUrl);
    });
    return () => { live = false; };
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

/** A colleague's face where one has been uploaded, their initials where it has not. */
export function StaffAvatar({ name, path, size = 32 }) {
  const url = useStaffPhoto(path);
  return <Avatar name={name} size={size} src={url} />;
}

/** Shows the picture there is, and the two things anybody wants to do with it. */
export function PicturePicker({ label, hint, url, round, busy, onPick, onRemove }) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="flex items-center gap-4">
          <span className={`overflow-hidden grid place-items-center bg-ink-50 dark:bg-night-elevated border line flex-shrink-0 ${round ? 'rounded-full' : 'rounded-xl'}`}
            style={{ width: 72, height: 72 }}>
            {url ? <img src={url} alt="" className={`w-full h-full ${round ? 'object-cover' : 'object-contain p-1.5'}`} />
                 : <ImageIcon size={22} className="muted" aria-hidden="true" />}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={id} className={`btn-secondary btn-sm ${busy ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}>
              {busy ? t('uploading') : t('choose_picture')}
            </label>
            <input id={id} type="file" className="sr-only" disabled={busy}
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); }} />
            {url && onRemove && (
              <button type="button" className="btn-ghost btn-sm" onClick={onRemove} disabled={busy}>{t('remove')}</button>
            )}
          </div>
        </div>
      )}
    </Field>
  );
}

export function Guard({ perm, children }) {
  const { can } = useApp();
  const ok = Array.isArray(perm) ? perm.some(can) : can(perm);
  return ok ? children : <NotAllowed />;
}

/* Small SVG charts, no chart library. */
export function BarChart({ data, height = 180, series = [{ key: 'value', color: '#5da399', label: '' }], format = (v) => v }) {
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => d[s.key] || 0)));
  const groupW = 100 / Math.max(1, data.length);
  const barW = (groupW * 0.7) / series.length;
  const H = height / 2;
  return (
    <div className="ltr">
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img">
        {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1="0" x2="100" y1={H * (1 - g)} y2={H * (1 - g)} stroke="var(--line)" strokeWidth="0.2" />)}
        {data.map((d, i) => series.map((s, j) => {
          const h = ((d[s.key] || 0) / max) * (H - 2);
          return (
            // style مش fill: خاصية fill ما بتقراش var(--…)، فاللون ما كانش هيمشي مع الثيم.
            // الألوان الـhex اللي التقارير بتبعتها شغالة زي ما هي.
            <rect key={`${i}-${j}`} x={i * groupW + groupW * 0.15 + j * barW} width={barW * 0.9} y={H - h} height={h} rx="0.6" style={{ fill: s.color }}>
              <title>{`${d.label}${s.label ? ` · ${s.label}` : ''}: ${format(d[s.key] || 0)}`}</title>
            </rect>
          );
        }))}
      </svg>
      <div className="flex mt-1.5">
        {data.map((d, i) => <div key={i} className="text-center text-caption muted truncate" style={{ width: `${groupW}%` }}>{d.label}</div>)}
      </div>
      {series.length > 1 && (
        <div className="flex flex-wrap gap-4 mt-2 justify-center">
          {series.map((s) => <span key={s.key} className="inline-flex items-center gap-1.5 text-caption muted"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}
        </div>
      )}
    </div>
  );
}

/** A small editable table: a list of like rows, each a few fields wide. */
export function Rows({ title, rows, setRows, columns, disabled }) {
  return (
    <section className="panel panel-pad">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-title-3 title">{title}</h2>
        {!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => setRows([...rows, {}])}><Plus size={16} />{t('add_row')}</button>}
      </div>
      {rows.length === 0 && <p className="muted text-body-s">—</p>}
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr)) auto` }}>
            {columns.map((c) => (
              <div key={c.key}>
                {i === 0 && <div className="text-caption muted mb-1">{c.label}</div>}
                {c.options ? (
                  <select className="field" value={r[c.key] ?? ''} disabled={disabled} aria-label={c.label}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))}>
                    <option value="">—</option>
                    {c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input className="field" type={c.type || 'text'} value={r[c.key] ?? ''} disabled={disabled} aria-label={c.label}
                    min={c.min} max={c.max} inputMode={c.type === 'number' ? 'decimal' : undefined}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [c.key]: c.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value } : x)))} />
                )}
              </div>
            ))}
            {!disabled && <button type="button" className="btn-ghost btn-icon" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('remove')}><Trash2 size={16} /></button>}
          </div>
        ))}
      </div>
    </section>
  );
}

export function LineChart({ points, height = 150, max = 10, color = 'var(--chart-line, #0b3954)' }) {
  if (points.length < 2) return <Empty title="—" />;
  const W = 300; const H = 100;
  const step = W / (points.length - 1);
  const xy = points.map((p, i) => [i * step, H - (p.value / max) * (H - 10) - 5]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <div className="ltr">
      <svg viewBox={`-6 0 ${W + 12} ${H}`} className="w-full" style={{ height }} role="img">
        {[0, 0.5, 1].map((g) => <line key={g} x1="0" x2={W} y1={5 + (H - 10) * g} y2={5 + (H - 10) * g} stroke="var(--line)" strokeWidth="0.6" />)}
        <path d={d} fill="none" style={{ stroke: color }} strokeWidth="2.2" strokeLinejoin="round" />
        {xy.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3.4" fill="var(--surface)" style={{ stroke: color }} strokeWidth="2"><title>{`${points[i].label}: ${points[i].value}/${max}`}</title></circle>
        ))}
      </svg>
      <div className="flex justify-between text-caption muted mt-1"><span>{points[0].label}</span><span>{points[points.length - 1].label}</span></div>
    </div>
  );
}

export function Donut({ parts, size = 140 }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let acc = 0;
  const r = 15.9155;
  return (
    <div className="flex items-center gap-5 flex-wrap">
      <svg viewBox="0 0 42 42" style={{ width: size, height: size }} role="img">
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
        {parts.map((p, i) => {
          const pctV = (p.value / total) * 100;
          const el = <circle key={i} cx="21" cy="21" r={r} fill="none" stroke={p.color} strokeWidth="6" strokeDasharray={`${pctV} ${100 - pctV}`} strokeDashoffset={25 - acc}><title>{`${p.label}: ${p.value}`}</title></circle>;
          acc += pctV;
          return el;
        })}
      </svg>
      <ul className="space-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2 text-body-s muted">
            <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: p.color }} />{p.label} <span className="tabular">({p.value})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const CHART_COLORS = ['#0b3954', '#5da399', '#93032e', '#9a5b00', '#41726b', '#aed1cc', '#486a7f', '#c98196', '#859caa', '#2f7a55'];

export function StatusChip({ tone, children }) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}

export function ConfirmButton({ children, message, onConfirm, className = 'btn-secondary btn-md', disabled, check }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => { if (!check || check()) setOpen(true); }}>{children}</button>
      {open && (
        <Modal title={t('confirm')} onClose={() => setOpen(false)}
          footer={<>
            <button type="button" className="btn-secondary btn-md" onClick={() => setOpen(false)}>{t('cancel')}</button>
            <button type="button" className="btn-primary btn-md" onClick={() => { setOpen(false); onConfirm(); }}>{t('confirm')}</button>
          </>}>
          <p className="text-body">{message}</p>
        </Modal>
      )}
    </>
  );
}

/** After a failed save, bring the first error into view and focus its field. */
export function showFirstError() {
  requestAnimationFrame(() => {
    const el = document.querySelector('[aria-invalid="true"], .error-text');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    let field = el.matches('input,select,textarea') ? el : null;
    for (let box = el.parentElement; !field && box && box !== document.body; box = box.parentElement) field = box.querySelector('input,select,textarea');
    field?.focus({ preventScroll: true });
  });
}
