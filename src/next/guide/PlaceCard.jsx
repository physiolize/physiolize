// كارت المكان: أول ما الأخصائي يختار منطقة من الخريطة أو قطعة من الـ3D، تظهر هنا كل مشاكلها واختباراتها.
// اللي بيتعلّم هنا بيتكتب في الشيت نفسه: المشكلة في «المشاكل والأهداف»، والنتيجة في الاختبارات أو القوة أو مدى الحركة.
import { useMemo, useState } from 'react';
import { ArrowUp, Check, ChevronDown, MapPin, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { t } from '../../lib/i18n.js';
import { getLang } from '../../lib/i18n.js';
import { Chips } from '../parts.jsx';
import { TESTS, GENERAL, PAIN_TYPES, PAIN_PATTERNS, movementsOf, sideName, nm, T } from '../catalog.js';
import { TestRow } from './results.jsx';

const PAIN_ROLES = [['felt', 'Where it hurts', 'مكان الألم'], ['source', 'Suspected source', 'مصدر مشتبه فيه']];
const pill = (on, size = 'h-9 px-3') => `chip ${size} border shrink-0 ${on ? 'chip-brand border-brand-600' : 'bg-white dark:bg-night-elevated line title'}`;
// أسماء قصيرة للأزرار، والاسم الكامل مكتوب فوق كل مجموعة
const SHORT = { m: ['Muscles', 'عضلات'], t: ['Tendons', 'أوتار'], j: ['Joints', 'مفاصل'], l: ['Ligaments', 'أربطة'], n: ['Nerves', 'أعصاب'], o: ['Other', 'أخرى'] };
const SHORT_TEST = { s: ['Special', 'خاصة'], l: ['Ligaments', 'أربطة'], '#': ['Strength', 'قوة'], t: ['Length', 'مرونة'], rom: ['Range', 'مدى حركة'], n: ['Nerves', 'أعصاب'], j: ['Joints', 'مفاصل'], f: ['Balance', 'اتزان'], b: ['Breathing', 'تنفس'], r: ['Safety', 'أمان'], general: ['General', 'عامة'] };

function Filter({ label, options, value, onChange }) {
  return (
    <div className="tabs-scroll flex gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-visible" role="group" aria-label={label}>
      {options.map((o) => <button key={o[0]} type="button" aria-pressed={value === o[0]} className={pill(value === o[0], 'h-9 px-3 lg:h-8 lg:px-2.5')} onClick={() => onChange(o[0])}>{o[1]}<span className="tabular opacity-70">{o[2]}</span></button>)}
    </div>
  );
}
const Group = ({ title, children }) => <section><h4 className="text-label-s muted pt-2 pb-0.5">{title}</h4><ul className="divide-y line">{children}</ul></section>;

function Problem({ p, on, dx, sheet, side, guide, open, onOpen, onHelp }) {
  const name = guide.problemName(p); const text = side ? `${name} (${sideName(side)})` : name;
  return (
    <li className="py-1.5">
      <div className="flex items-start gap-1.5">
        <button type="button" role="checkbox" aria-checked={on} aria-label={T(`The patient has it: ${name}`, `عند المريض: ${name}`)} onClick={() => sheet.toggleProblem(p.k, text, side)}
          className={`mt-0.5 h-9 w-9 shrink-0 grid place-items-center rounded-field border ${on ? 'bg-brand-600 border-brand-600 text-white' : 'line bg-white dark:bg-night-elevated text-transparent hover:text-ink-300'}`}><Check size={18} aria-hidden="true" /></button>
        <button type="button" className="flex-1 min-w-0 text-start flex items-start gap-2 rounded-field px-1.5 py-1 hover:bg-brand-50 dark:hover:bg-night-elevated" aria-expanded={open} onClick={onOpen}>
          <span className="flex-1 min-w-0"><span className="text-label title">{name}</span>{getLang() === 'ar' && <span className="block text-caption muted"><bdi>{p.en}</bdi></span>}
            {p.refer && <span className="chip chip-bad mt-0.5">{T('Doctor first', 'محتاج دكتور الأول')}</span>}</span>
          <ChevronDown size={16} className={`muted mt-1 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div className="ps-11 pe-1 pb-2 space-y-2">
          <p className="text-body-s">{T(p.sign[0], p.sign[1])}</p>
          {p.tests.length > 0 && <div><p className="text-label-s muted">{T('Tests that help', 'اختبارات تأكدها أو تنفيها')}</p><ul className="divide-y line">{p.tests.map((id) => <TestRow key={id} id={id} sheet={sheet} onHelp={onHelp} />)}</ul></div>}
          <button type="button" className={pill(dx.includes(text))} aria-pressed={dx.includes(text)} onClick={() => sheet.toggleDx(text)}>{dx.includes(text) ? <Check size={14} /> : <Plus size={14} />}{T('Use as the physiotherapy diagnosis', 'خليها تشخيص العلاج الطبيعي')}</button>
        </div>
      )}
    </li>
  );
}

function ProblemsTab({ g, guide, sheet, side, onHelp }) {
  const [type, setType] = useState(''); const [open, setOpen] = useState(null);
  const types = guide.PROBLEM_TYPES.map((x) => ({ k: x[0], label: nm(x), rows: g.problems.filter((p) => p.type === x[0]) })).filter((x) => x.rows.length);
  const has = (p) => sheet.problems.some((x) => x.k === p.k && (!side || !x.side || x.side === side));
  const picked = g.problems.filter(has).length;
  return (
    <div className="space-y-1.5">
      {types.length > 1 && <Filter label={T('Kind of problem', 'نوع المشكلة')} value={type} onChange={setType} options={[['', T('All', 'الكل'), g.problems.length], ...types.map((x) => [x.k, T(...SHORT[x.k]), x.rows.length])]} />}
      <p className="text-caption muted">{picked ? <button type="button" className="inline-flex items-center gap-1 text-teal-strong" onClick={() => sheet.go('problems')}><Check size={13} aria-hidden="true" /><span className="underline">{T('In Problems and goals', 'في «المشاكل والأهداف»')}: {picked}</span></button> : T('Tick what this patient has. It is added to Problems and goals by itself.', 'علّم ✓ على اللي عند المريض، وهيتضاف لوحده في «المشاكل والأهداف».')}</p>
      {types.filter((x) => !type || x.k === type).map((x) => <Group key={x.k} title={x.label}>{x.rows.map((p) => <Problem key={p.k} p={p} on={has(p)} dx={sheet.dx} sheet={sheet} side={side} guide={guide} open={open === p.k} onOpen={() => setOpen(open === p.k ? null : p.k)} onHelp={onHelp} />)}</Group>)}
    </div>
  );
}

const movesOf = (region) => movementsOf(region).map(({ m }) => `rom:${region}.${m[0]}`);
export const countTests = (g) => g.tests.length + g.muscles.length + movementsOf(g.region).length;
function TestsTab({ g, guide, sheet, onHelp }) {
  const [type, setType] = useState('');
  const by = guide.groupTests(g.tests, g.region); const pick = (k) => by.filter((x) => x.type === k).map((x) => ({ k, label: x.label, ids: x.items.map((i) => i.ref) }));
  const groups = [...pick('s'), ...pick('l'),
    { k: '#', label: T('Muscle strength (MMT)', 'قوة العضلات (MMT)'), ids: g.muscles.map((k) => `#${k}`), help: 'grades' }, ...pick('t'), { k: 'rom', label: T('Range of motion', 'مدى الحركة'), ids: movesOf(g.region) },
    ...pick('n'), ...pick('j'), ...pick('f'), ...pick('b'), ...pick('r')].filter((x) => x.ids.length);
  const inside = new Set(g.tests); const general = TESTS.general.map((d) => `general.${d[0]}`).filter((id) => !inside.has(id));
  const total = groups.reduce((n, x) => n + x.ids.length, 0);
  const shown = type === 'general' ? [{ k: 'general', label: nm(GENERAL), ids: general }] : groups.filter((x) => !type || x.k === type);
  return (
    <div className="space-y-1.5">
      <Filter label={T('Kind of test', 'نوع الاختبار')} value={type} onChange={setType} options={[['', T('All', 'الكل'), total], ...groups.map((x) => [x.k, T(...SHORT_TEST[x.k]), x.ids.length]), ['general', T(...SHORT_TEST.general), general.length]]} />
      <p className="text-caption muted">{T('Do the ones you need. Every result is saved in the sheet.', 'اعمل اللي محتاجه بس. أي نتيجة بتتسجل في الشيت.')}</p>
      {shown.map((x) => (
        <Group key={x.k} title={<span className="flex items-center justify-between gap-2">{x.label}{x.help && <button type="button" className="text-caption underline text-teal-strong" onClick={() => onHelp(x.help)}>{T('How to grade', 'الدرجات من 0 لـ5')}</button>}</span>}>
          {x.ids.map((id) => <TestRow key={id} id={id} sheet={sheet} onHelp={onHelp} />)}
        </Group>
      ))}
    </div>
  );
}

function PainTab({ pain, onPain }) {
  return (
    <div className="space-y-3 pt-1">
      {pain.struct && <Chips label={T('What is it', 'دي إيه')} options={PAIN_ROLES} value={pain.role} onChange={(v) => onPain({ role: v || pain.role })} />}
      <div><span className="label">{T('Type of pain', 'نوع الألم')}</span><Chips multi label={T('Type of pain', 'نوع الألم')} options={PAIN_TYPES} value={pain.types} onChange={(v) => onPain({ types: v })} /></div>
      <div><span className="label">{T('When', 'إمتى')}</span><Chips label={T('When', 'إمتى')} options={PAIN_PATTERNS} value={pain.pattern} onChange={(v) => onPain({ pattern: v })} /></div>
      <input className="field" dir="auto" placeholder={T('Spreads to… (optional)', 'بيسمّع في… (اختياري)')} aria-label={T('Spreads to', 'بيسمّع في')} value={pain.spread || ''} onChange={(e) => onPain({ spread: e.target.value })} />
    </div>
  );
}

/** place: { zone } أو { struct, en, ar } أو { region } · pain: سطر الألم لو المكان متعلّم */
export default function PlaceCard({ place, side, pain, guide, sheet, tab, setTab, onMark, onRemove, onPain, onHelp, onMap }) {
  const g = useMemo(() => guide.guideOf(place), [guide, place.zone, place.struct, place.region]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null;
  const tabs = [['problems', T('Problems', 'المشاكل'), g.problems.length], ['tests', T('Tests', 'الاختبارات'), countTests(g)], pain && ['pain', T('The pain', 'وصف الألم')]].filter(Boolean);
  const on = tabs.some((x) => x[0] === tab) ? tab : 'problems';
  return (
    <div className="flex flex-col flex-1 min-h-0 -mx-4 sm:mx-0 border-y sm:border sm:rounded-field line bg-surface dark:bg-night-bg" data-place>
      <div className="p-3 space-y-2.5 border-b line">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="text-title-3 title">{place.region ? T(`All of: ${guide.placeName(place)}`, `كل ${guide.placeName(place)}`) : [guide.placeName(place), sideName(side)].filter(Boolean).join(' · ')}</h3>
            {place.struct && <p className="text-caption muted"><bdi>{T(place.ar, place.en)}</bdi>{g.nerve && <> · {T(...g.nerve)}</>}</p>}
          </div>
          <button type="button" className="btn-ghost btn-sm lg:hidden shrink-0" onClick={onMap}><ArrowUp size={15} />{T('The body', 'الرسمة')}</button>
          {pain && <button type="button" className="btn-ghost btn-icon shrink-0" aria-label={`${t('remove')} ${guide.placeName(place)}`} title={t('remove')} onClick={onRemove}><Trash2 size={16} /></button>}
        </div>
        {pain ? (
          <label className="flex items-center gap-3 text-body-s"><span className="muted">{T('Intensity', 'الشدة')}</span>
            <input type="range" min="0" max="10" step="1" className="flex-1 min-w-0 accent-[#0b3954]" dir="ltr" value={pain.score ?? 0} onChange={(e) => onPain({ score: Number(e.target.value) })} /><b className="tabular w-12 text-end">{pain.score == null ? '—' : `${pain.score}/10`}</b></label>
        ) : onMark && <button type="button" className="btn-secondary btn-sm lg:hidden" onClick={onMark}><MapPin size={15} />{T('Mark the pain here', 'علّم الألم هنا')}</button>}
        <div className="flex gap-1 p-1 rounded-field bg-ink-100 dark:bg-night-elevated" role="tablist">
          {tabs.map((x) => <button key={x[0]} type="button" role="tab" aria-selected={on === x[0]} className={`tab flex-1 !px-2 ${on === x[0] ? 'tab-on' : ''}`} onClick={() => setTab(x[0])}>{x[1]}{x[2] != null && <span className="ms-1.5 subtle tabular">{x[2]}</span>}</button>)}
        </div>
      </div>
      <div className="p-3 pt-2 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain" role="tabpanel">
        {g.red && on !== 'pain' && <p className="flex items-start gap-1.5 text-caption text-bad-600 dark:text-[#f2726b] mb-2"><TriangleAlert size={14} className="shrink-0 mt-0.5" aria-hidden="true" />{T(g.red[0], g.red[1])}</p>}
        {on === 'problems' ? <ProblemsTab g={g} guide={guide} sheet={sheet} side={side} onHelp={onHelp} /> : on === 'tests' ? <TestsTab g={g} guide={guide} sheet={sheet} onHelp={onHelp} /> : <PainTab pain={pain} onPain={onPain} />}
      </div>
    </div>
  );
}
