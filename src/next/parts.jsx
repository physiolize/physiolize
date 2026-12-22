// القطع المشتركة بين التقييم والنوت: قسم بيتقفل على ملخص، شريط تنقل، لوحة الحالة، وخانة بعبارات محفوظة.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, Quote, Copy, FileClock } from 'lucide-react';
import { useApp, useTable, useLookups } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fmtDate, fmtDateTime, personName, today, localDateOf } from '../lib/format.js';
import { Modal, TextArea, useToast } from '../components/ui.jsx';
import { T } from './catalog.js';

/** قسم: وهو مقفول بيبان كنص مقروء من غير الخانات الفاضية. */
export function Section({ id, title, summary = [], open, onToggle, done, children, actions }) {
  const lines = summary.filter(Boolean);
  return (
    <section id={`sec-${id}`} className="panel min-w-0 scroll-mt-32">
      <h2>
        <button type="button" className="w-full flex items-center gap-2 px-4 sm:px-5 py-4 text-start" aria-expanded={open} aria-controls={`body-${id}`} onClick={() => onToggle(id)}>
          {done ? <CheckCircle2 size={18} className="text-ok-600 shrink-0" aria-label={T('Filled', 'اتملى')} /> : <span className="w-[18px] h-[18px] rounded-full border-2 line shrink-0" aria-hidden="true" />}
          <span className="text-title-3 title flex-1">{title}</span>
          <ChevronDown size={18} className={`muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      {open ? (
        <div id={`body-${id}`} className="px-4 sm:px-5 pb-5 space-y-4">{actions}{children}</div>
      ) : lines.length > 0 && (
        <div className="px-4 sm:px-5 pb-4 ps-11 sm:ps-12 space-y-1">
          {lines.map((x, i) => <p key={i} className="text-body-s whitespace-pre-line">{x}</p>)}
        </div>
      )}
    </section>
  );
}

/** شريط ثابت بأسماء الأقسام: بيفتح القسم ويروح له. */
export function SectionNav({ items, onGo }) {
  return (
    <nav className="sticky top-16 z-20 -mx-1 px-1 py-2 bg-surface/95 dark:bg-night-bg/95 backdrop-blur mb-3 no-print" aria-label={T('Sections', 'الأقسام')}>
      <div className="tabs-scroll flex gap-1.5 overflow-x-auto">
        {items.map((s) => (
          <button key={s.id} type="button" onClick={() => onGo(s.id)} className={`chip shrink-0 h-9 px-3 ${s.done ? 'chip-ok' : 'chip-grey'}`}>
            {s.done && <CheckCircle2 size={13} aria-hidden="true" />}{s.title}
          </button>
        ))}
      </div>
    </nav>
  );
}
export function useSections(initial) {
  const [open, setOpen] = useState(() => new Set(initial));
  const toggle = (id) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const go = (id) => {
    setOpen((s) => new Set(s).add(id));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.getElementById(`sec-${id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true });
    }));
  };
  return { open, toggle, go, setOpen };
}

// ---------------------------------------------------------------------------
// العبارات المحفوظة
// ---------------------------------------------------------------------------
export function useSnippets() {
  const rows = useTable('text_snippets');
  return useMemo(() => [...rows].sort((a, b) => a.shortcut.localeCompare(b.shortcut)), [rows]);
}

/** خانة كتابة: اكتب /اختصار ومسافة فتتحول لعبارة، أو اختار من القائمة. copy = نص الجلسة اللي فاتت. */
export function PhraseArea({ label, value, onChange, disabled, rows = 3, previous, className = '' }) {
  const id = useId();
  const ref = useRef(null);
  const snippets = useSnippets();
  const [list, setList] = useState(false);
  const change = (text, caret) => {
    const before = text.slice(0, caret);
    const hit = before.match(/(^|\s)\/(\S+)\s$/);
    const sn = hit && snippets.find((s) => s.shortcut.toLowerCase() === hit[2].toLowerCase());
    if (!sn) return onChange(text);
    const start = before.length - hit[2].length - 2;
    const next = `${text.slice(0, start)}${sn.body} ${text.slice(caret)}`;
    onChange(next);
    const pos = start + sn.body.length + 1;
    requestAnimationFrame(() => ref.current?.setSelectionRange(pos, pos));
  };
  const add = (body) => { onChange(value?.trim() ? `${value.trimEnd()}\n${body}` : body); setList(false); ref.current?.focus(); };
  return (
    <div className={className}>
      <div className="flex items-end justify-between gap-2 mb-1.5">
        <label htmlFor={id} className="label !mb-0">{label}</label>
        {!disabled && (
          <span className="flex gap-1">
            {previous && <button type="button" className="btn-ghost btn-sm !h-8" onClick={() => add(previous)}><Copy size={14} />{T('Copy last', 'انسخ اللي فات')}</button>}
            <button type="button" className="btn-ghost btn-sm !h-8" aria-expanded={list} onClick={() => setList(!list)}><Quote size={14} />{T('Phrases', 'عبارات')}</button>
          </span>
        )}
      </div>
      {list && (
        <div className="panel p-2 mb-2 max-h-52 overflow-y-auto">
          {snippets.length ? snippets.map((s) => (
            <button key={s.id} type="button" className="w-full text-start px-2 py-2 rounded-field hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => add(s.body)}>
              <span className="chip chip-grey me-2">/{s.shortcut}</span><span className="text-body-s" dir="auto">{s.body}</span>
            </button>
          )) : <p className="text-body-s muted p-2">{T('No saved phrases yet. Add them from your profile.', 'لسه مفيش عبارات محفوظة. ضيفها من «ملفي».')}</p>}
        </div>
      )}
      <textarea ref={ref} id={id} rows={rows} dir="auto" className="field" value={value || ''} disabled={disabled} onChange={(e) => change(e.target.value, e.target.selectionStart)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ملخص الحالة جنب الشاشة
// ---------------------------------------------------------------------------
/** caseId: undefined = أي حالة، '' = الحالة الأولى. */
export const activePlan = (plans, pid, caseId) => plans.filter((p) => p.patient_id === pid && p.status === 'active' && (caseId === undefined || (p.case_id || '') === caseId))
  .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null;

/** عدد الجلسات اللي اتعملت من يوم الخطة، والمطلوب. */
export function visitCount(plan, appts, pid) {
  const from = plan ? localDateOf(plan.created_at) : '';
  const done = appts.filter((a) => a.patient_id === pid && a.status === 'completed' && localDateOf(a.starts_at) >= from && (!plan || (a.case_id || '') === (plan.case_id || ''))).length;
  const total = plan?.visits_per_week && plan?.weeks ? plan.visits_per_week * plan.weeks : null;
  return { done, total };
}
export const planReview = (plan) => {
  if (!plan?.review_on) return null;
  const days = Math.round((new Date(`${plan.review_on}T12:00:00`) - new Date(`${today()}T12:00:00`)) / 86400000);
  return { days, due: days <= 0, soon: days <= 7 };
};

export function CasePanel({ patient, caseId }) {
  const { can } = useApp();
  const { staffById } = useLookups();
  const plans = useTable('treatment_plans');
  const appts = useTable('appointments');
  const sessions = useTable('treatment_sessions');
  const pkgs = useTable('patient_packages');
  const assessments = useTable('assessments');
  const [open, setOpen] = useState(false);
  const d = useMemo(() => {
    const pid = patient.id;
    const plan = activePlan(plans, pid, caseId);
    const same = (r) => caseId === undefined || (r.case_id || '') === caseId;
    const last = sessions.filter((s) => s.patient_id === pid && same(s) && s.status !== 'draft').sort((a, b) => b.session_date.localeCompare(a.session_date))[0];
    const as = assessments.filter((a) => a.patient_id === pid && same(a) && a.status !== 'draft').sort((a, b) => b.assessed_on.localeCompare(a.assessed_on))[0];
    const next = appts.filter((a) => a.patient_id === pid && ['scheduled', 'requested'].includes(a.status) && new Date(a.starts_at) > new Date()).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
    const left = pkgs.filter((k) => k.patient_id === pid && (!k.expires_on || k.expires_on >= today())).reduce((s, k) => s + k.sessions_total - k.sessions_used, 0);
    return { plan, last, as, next, left, n: visitCount(plan, appts, pid) };
  }, [patient.id, plans, sessions, assessments, appts, pkgs, caseId]);
  const review = planReview(d.plan);
  const goal = d.as?.answers?.x_patient_goal || d.plan?.goals || d.as?.goals;
  const rows = [
    [t('diagnosis'), patient.diagnosis],
    [T('Goal', 'الهدف'), goal],
    [T('Sessions', 'الجلسات'), d.n.total ? T(`${d.n.done} of ${d.n.total}`, `${d.n.done} من ${d.n.total}`) : d.n.done || null],
    can('billing.view') && [T('Left in package', 'باقي في الباقة'), d.left || null],
    [T('Last pain', 'آخر ألم'), d.last?.pain_after != null ? `${d.last.pain_after}/10` : d.last?.pain_before != null ? `${d.last.pain_before}/10` : null],
    [T('Plan last time', 'خطة آخر جلسة'), d.last?.plan],
    [t('next_visit'), d.next ? fmtDateTime(d.next.starts_at) : null],
    [t('primary_therapist'), staffById[patient.primary_therapist_id] ? personName(staffById[patient.primary_therapist_id]) : null],
  ].filter((r) => r && r[1] != null && r[1] !== '');
  return (
    <aside className="xl:sticky xl:top-20 xl:w-72 shrink-0 mb-4 no-print">
      <div className="panel panel-pad">
        <button type="button" className="xl:hidden w-full flex items-center justify-between text-label title" aria-expanded={open} onClick={() => setOpen(!open)}>
          {T('Case summary', 'ملخص الحالة')}<ChevronDown size={18} className={open ? 'rotate-180' : ''} />
        </button>
        <h2 className="hidden xl:block text-title-3 title mb-2">{T('Case summary', 'ملخص الحالة')}</h2>
        <div className={`${open ? 'block mt-3' : 'hidden'} xl:block`}>
          {review?.soon && <p className={`chip whitespace-normal mb-3 ${review.due ? 'chip-bad' : 'chip-warn'}`}>{reviewText(review)}</p>}
          <dl className="space-y-2.5">
            {rows.map(([k, v]) => <div key={k}><dt className="text-caption muted">{k}</dt><dd className="text-body-s title line-clamp-4 whitespace-pre-line"><bdi>{v}</bdi></dd></div>)}
          </dl>
          <Link className="text-label-s text-teal-strong hover:underline inline-block mt-3" to={`/patients/${patient.id}?tab=plan`}>{T('Open the plan', 'افتح الخطة')}</Link>
        </div>
      </div>
    </aside>
  );
}
export const reviewText = (r) => (r.days < 0 ? T(`Re-assessment is ${-r.days} days late`, `إعادة التقييم متأخرة ${-r.days} يوم`)
  : r.days === 0 ? T('Re-assessment is due today', 'إعادة التقييم النهارده') : T(`Re-assessment in ${r.days} days`, `إعادة التقييم بعد ${r.days} يوم`));

// ---------------------------------------------------------------------------
// ملحق النوت الموقعة
// ---------------------------------------------------------------------------
export function Addenda({ table, note }) {
  const { me, can } = useApp();
  const { staffById } = useLookups();
  const all = useTable('note_addenda');
  const toast = useToast();
  const [body, setBody] = useState(null);
  const rows = useMemo(() => all.filter((a) => a.note_id === note.id && a.note_table === table).sort((a, b) => a.created_at.localeCompare(b.created_at)), [all, note.id, table]);
  const save = () => {
    if (!body.trim()) return;
    sync.insert('note_addenda', { patient_id: note.patient_id, note_table: table, note_id: note.id, body: body.trim(), author_id: me.id });
    toast(t('saved'));
    setBody(null);
  };
  if (note.status === 'draft') return null;
  return (
    <div className="mb-4 space-y-2">
      {rows.map((a) => (
        <div key={a.id} className="panel panel-pad border-s-4 border-brand-400">
          <div className="text-caption muted flex items-center gap-1.5"><FileClock size={14} />{T('Addendum', 'ملحق')} · {personName(staffById[a.author_id])} · {fmtDateTime(a.created_at)}</div>
          <p className="text-body-s mt-1 whitespace-pre-line" dir="auto">{a.body}</p>
        </div>
      ))}
      {can('clinical.edit') && <button type="button" className="btn-secondary btn-sm" onClick={() => setBody('')}>{T('Add an addendum', 'إضافة ملحق')}</button>}
      {body !== null && (
        <Modal title={T('Add an addendum', 'إضافة ملحق')} onClose={() => setBody(null)}
          footer={<><button type="button" className="btn-secondary btn-md" onClick={() => setBody(null)}>{t('cancel')}</button>
            <button type="button" className="btn-primary btn-md" disabled={!body.trim()} onClick={save}>{t('save')}</button></>}>
          <TextArea label={T('What needs adding or correcting?', 'إيه اللي محتاج يتضاف أو يتصحح؟')} rows={5} value={body} onChange={(e) => setBody(e.target.value)}
            hint={T('The signed note stays as it is. The addendum is saved with your name and the time, and cannot be changed later.', 'النوت الموقعة بتفضل زي ما هي. الملحق بيتحفظ باسمك والوقت، وما بيتعدلش بعد كده.')} />
        </Modal>
      )}
    </div>
  );
}

export const chipBtn = (on) => `chip h-9 px-3 border ${on ? 'chip-brand border-brand-600' : 'bg-white dark:bg-night-elevated line title'}`;
export function Chips({ options, value, onChange, disabled, multi, label }) {
  const has = (k) => (multi ? (value || []).includes(k) : value === k);
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o[0]} type="button" disabled={disabled} aria-pressed={has(o[0])} className={chipBtn(has(o[0]))}
          onClick={() => onChange(multi ? (has(o[0]) ? value.filter((x) => x !== o[0]) : [...(value || []), o[0]]) : has(o[0]) ? null : o[0])}>
          {T(o[1], o[2])}
        </button>
      ))}
    </div>
  );
}
export const useSaveShortcut = (fn) => {
  const f = useRef(fn);
  useEffect(() => { f.current = fn; });
  useEffect(() => {
    const on = (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); f.current?.(); } };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);
};
export { L, fmtDate };
