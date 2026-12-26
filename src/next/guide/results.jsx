// أي اختبار في سطر واحد: اسمه، بيفحص إيه، نتيجته، وزرار الفيديو.
// رقم السطر: «منطقة.اختبار» أو «#عضلة» أو «rom:منطقة.حركة». نفس الخانات في دليل المكان، وقايمة الاختبارات، وشباك الشرح،
// وكلها بتكتب في نفس أماكن الشيت (الاختبارات، القوة، مدى الحركة).
import { CirclePlay } from 'lucide-react';
import { toLatinDigits } from '../../lib/format.js';
import { testOf, muscleOf, movementsOf, sideName, nm, UNITS, MAS, T } from '../catalog.js';

const got = (v) => v != null && v !== '';
export const hasResult = (x) => got(x?.R) || got(x?.L);
export const GRADE_STEPS = [0, 1, 2, 2.5, 3, 3.5, 4, 4.5, 5];
export const moveOf = (id) => { const [r, k] = id.slice(4).split('.'); return movementsOf(r).find((x) => x.m[0] === k); };
const unitOf = (def) => (def?.[6] ? T(...UNITS[def[6]]) : '');

const said = (def, v) => {
  if (v === '+') return T('positive', 'موجب');
  if (v === '-') return T('negative', 'سالب');
  const u = unitOf(def); return `\u2068${v}${!u || /^[/°]/.test(u) ? u : ` ${u}`}\u2069`;
};
/** «يمين موجب، شمال سالب» */
export const resultText = (def, x) => [got(x?.R) && `${def?.[4] ? '' : `${sideName('R')} `}${said(def, x.R)}`, got(x?.L) && `${sideName('L')} ${said(def, x.L)}`].filter(Boolean).join('، ');
const pairText = (rows, k, field, end) => rows.filter((r) => r.k === k && got(r[field])).map((r) => `${sideName(r.side)} \u2066${r[field]}${end}\u2069`.trim()).join('، ');

export function HelpButton({ name, onClick, small }) {
  const label = T(`How to do it, with a video: ${name}`, `الطريقة بالفيديو: ${name}`);
  return <button type="button" className={small ? 'btn-ghost btn-icon !h-8 !w-8 shrink-0' : 'btn-ghost btn-sm shrink-0 !px-2'} aria-label={label} title={label} onClick={onClick}><CirclePlay size={small ? 17 : 16} />{!small && T('Video', 'فيديو')}</button>;
}

function Num({ value, onChange, disabled, label, unit, min = -999, max = 2000 }) {
  const bad = got(value) && !(Number(value) >= min && Number(value) <= max);
  return (
    <span className="inline-flex items-center gap-1.5">
      <input className="field tabular text-center !w-[4.5rem] !px-1 lg:!min-h-0 lg:!h-9" inputMode="decimal" dir="ltr" aria-label={label} aria-invalid={bad || undefined} disabled={disabled} value={value ?? ''}
        onChange={(e) => { const v = toLatinDigits(e.target.value).trim(); onChange(v === '' ? null : /^-?\d*\.?\d*$/.test(v) ? (v === '-' || v.endsWith('.') ? v : Number(v)) : value); }} />
      {unit && <span className="text-caption muted">{unit}</span>}
    </span>
  );
}
const Pick = ({ value, onChange, disabled, label, options }) => (
  <select className="field tabular !w-[5.5rem] !py-0 lg:!min-h-0 lg:!h-9" aria-label={label} disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}>
    <option value="">—</option>{options.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}
  </select>
);
const PlusMinus = ({ value, onChange, disabled }) => [['+', T('Positive', 'موجب')], ['-', T('Negative', 'سالب')]].map(([v, text]) => (
  <button key={v} type="button" disabled={disabled} aria-pressed={value === v} onClick={() => onChange(value === v ? null : v)}
    className={`chip h-9 px-2.5 border ${value === v ? (v === '+' ? 'chip-bad border-bad-600' : 'chip-ok border-ok-600') : 'line bg-white dark:bg-night-elevated title'}`}>{text}</button>
));

function Sides({ axial, name, children }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {(axial ? [''] : ['R', 'L']).map((s) => {
        const label = [name, sideName(s)].filter(Boolean).join(' ');
        return <div key={s} className="flex items-center gap-1" role="group" aria-label={label}>{s && <span className="text-caption muted w-9 shrink-0">{sideName(s)}</span>}{children(s, label)}</div>;
      })}
    </div>
  );
}

/** خانات النتيجة لأي اختبار */
export function ResultFor({ id, sheet, own }) {
  const { disabled } = sheet;
  if (id?.[0] === '#') {
    const k = id.slice(1); const m = muscleOf(k); const rows = sheet.strength;
    return <Sides axial={!!m[3]} name={nm(m)}>{(s, label) => <Pick label={label} disabled={disabled} value={rows.find((r) => r.k === k && (r.side || '') === s)?.grade} options={GRADE_STEPS.map((g) => [g, `${g}/5`])} onChange={(v) => sheet.setGrade(k, s, v == null ? null : Number(v))} />}</Sides>;
  }
  if (id?.startsWith('rom:')) {
    const k = id.slice(4); const { m, axial } = moveOf(id);
    return <Sides axial={axial} name={nm(m)}>{(s, label) => <Num label={label} unit="°" min={-30} max={200} disabled={disabled} value={sheet.rom.find((r) => r.k === k && (r.side || '') === s)?.active} onChange={(v) => sheet.setMove(k, s, v)} />}</Sides>;
  }
  const [region, key] = own ? [own.region, own.key] : id.split('.'); const def = testOf(region, key); const row = own || sheet.tests.find((x) => x.region === region && x.key === key);
  const x = own || { region, key };
  return (
    <Sides axial={!!def?.[4]} name={def?.[1] || own?.name}>{(s, label) => {
      const f = s || 'R'; const set = (v) => sheet.setTest(x, { [f]: v });
      if (def?.[6] === 'mas') return <Pick label={label} disabled={disabled} value={row?.[f]} options={MAS.map((g) => [g, `${g}/4`])} onChange={set} />;
      return def?.[6] ? <Num label={label} unit={unitOf(def)} disabled={disabled} value={row?.[f]} onChange={set} /> : <PlusMinus disabled={disabled} value={row?.[f]} onChange={set} />;
    }}</Sides>
  );
}

/** الاسم، وبيفحص إيه، ونتيجة المرة اللي فاتت */
export function aboutTest(id, prev, own) {
  if (id?.[0] === '#') { const m = muscleOf(id.slice(1)); return { name: nm(m), sub: T('Strength 0 to 5', `القوة من 0 لـ5 · ${m[1]}`), last: pairText(prev?.strength || [], m[0], 'grade', '/5') }; }
  if (id?.startsWith('rom:')) { const { m } = moveOf(id); return { name: nm(m), sub: T(`Active range, normal ${m[3]}°`, `الحركة الإيجابية، الطبيعي ${m[3]}°`), last: pairText(prev?.rom || [], id.slice(4), 'active', '°') }; }
  const [region, key] = own ? [own.region, own.key] : id.split('.'); const d = testOf(region, key); const was = (prev?.tests || []).find((x) => x.region === region && x.key === key && x.name === own?.name);
  return { name: d ? d[1] : own?.name, sub: d ? T(d[2], d[3]) : '', last: resultText(d, was) };
}

export function TestRow({ id, sheet, onHelp, own, where }) {
  const { name, sub, last } = aboutTest(id, sheet.prev, own);
  return (
    <li className="py-2.5 space-y-1.5">
      <div className="flex items-start gap-1">
        <div className="flex-1 min-w-0"><div className="text-label title"><bdi>{name}</bdi></div>
          {(sub || last || where) && <div className="text-caption muted">{[sub, where, last && `${T('last time', 'المرة اللي فاتت')}: ${last}`].filter(Boolean).join(' · ')}</div>}</div>
        {id && onHelp && <HelpButton name={name} onClick={() => onHelp(id)} />}
      </div>
      <ResultFor id={id} sheet={sheet} own={own} />
    </li>
  );
}
