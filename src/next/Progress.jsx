// التقدم: خط الهدف والطبيعي على الرسم، وقياس سريع من القوائم، وتنبيه ميعاد إعادة القياس.
import { useMemo, useState } from 'react';
import { Plus, Target } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L } from '../lib/i18n.js';
import { fmtDate, today, searchKey } from '../lib/format.js';
import { MEASURES, readChange } from '../lib/measures.js';
import { series } from './series.js';
import { Panel, Empty, Modal, Select, Input, useToast } from '../components/ui.jsx';
import { activePlan, Chips } from './parts.jsx';
import { REGIONS, ROM, MUSCLES, movementsOf, regionName, nm, sideName, T } from './catalog.js';

export const REMEASURE_EVERY = 6;
/** null لو لسه بدري. الأساس: عدد الجلسات الموقعة بعد آخر قياس. */
export function remeasureDue({ plan, measurements, sessions }) {
  const every = plan?.remeasure_every || REMEASURE_EVERY;
  const last = measurements.map((m) => m.taken_on).sort().pop();
  const since = sessions.filter((s) => s.note_type !== 'progress' && (!last || s.session_date > last)).length;
  return since >= every ? { since, last } : null;
}

/** الطبيعي للحركة دي، لو معروفة عندنا */
function normalOf(m) {
  if (m?.measure_code !== 'rom') return null;
  for (const [reg] of Object.entries(ROM)) {
    const r = REGIONS.find((x) => x[0] === reg);
    if (![r[1], r[2]].some((n) => searchKey(n) === searchKey(m.detail?.joint || ''))) continue;
    const hit = movementsOf(reg).find(({ m: mv }) => [mv[1], mv[2]].some((n) => searchKey(n) === searchKey(m.detail?.movement || '')));
    if (hit) return hit.m[3];
  }
  return null;
}

export function GoalChart({ points, goal, normal, unit }) {
  const vals = [...points.map((p) => p.value), goal, normal].filter((v) => v != null);
  let lo = Math.min(...vals); let hi = Math.max(...vals);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.15; lo = Math.max(0, lo - pad); hi += pad;
  const W = 320; const H = 130; const x = (i) => (points.length === 1 ? W / 2 : 14 + (i * (W - 28)) / (points.length - 1)); const y = (v) => H - 8 - ((v - lo) / (hi - lo)) * (H - 22);
  const line = (v, color, dash, text) => v != null && <g key={text}><line x1="0" x2={W} y1={y(v)} y2={y(v)} stroke={color} strokeWidth="1.3" strokeDasharray={dash} /><text x={W - 2} y={y(v) - 3} textAnchor="end" fontSize="9" fill={color}>{text}</text></g>;
  const label = points.map((p) => `${p.label}: ${p.value}`).join('، ');
  return (
    <div className="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto title" role="img" aria-label={`${label}${goal != null ? ` · ${T('goal', 'الهدف')} ${goal}` : ''}`}>
        {line(normal, '#7d8f9b', '2 4', T(`normal ${normal}`, `الطبيعي ${normal}`))}{line(goal, '#2f7a55', '6 4', T(`goal ${goal}`, `الهدف ${goal}`))}
        <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('')} fill="none" style={{ stroke: 'var(--chart-line, #0b3954)' }} strokeWidth="2.2" />
        {points.map((p, i) => <g key={i}><circle cx={x(i)} cy={y(p.value)} r="3.6" fill="rgb(var(--surface))" style={{ stroke: 'var(--chart-line, #0b3954)' }} strokeWidth="2"><title>{`${p.label}: ${p.value} ${unit || ''}`}</title></circle>
          {(i === 0 || i === points.length - 1) && <text x={x(i)} y={y(p.value) - 8} textAnchor="middle" fontSize="10" fontWeight="600" fill="currentColor">{p.value}</text>}</g>)}
      </svg>
      <div className="flex justify-between text-caption muted"><span>{points[0].label}</span>{points.length > 1 && <span>{points[points.length - 1].label}</span>}</div>
    </div>
  );
}

function Card({ g, goal, onGoal }) {
  const def = MEASURES[g.code]; const unit = L(def, 'unit');
  const points = g.rows.map((r) => ({ label: fmtDate(r.taken_on, 'short'), value: Number(r.score) }));
  const last = points[points.length - 1].value;
  const met = goal != null && (def.higherIsBetter ? last >= goal : last <= goal);
  const v = points.length > 1 && def.change ? readChange(g.code, points[0].value, last) : null;
  return (
    <Panel title={L(def)} actions={onGoal && <button type="button" className="btn-ghost btn-sm" onClick={onGoal}><Target size={15} />{goal == null ? T('Set a goal', 'حدد هدف') : T('Change goal', 'غيّر الهدف')}</button>}>
      {g.label && <p className="text-label title mb-2">{g.label}</p>}
      <GoalChart points={points} goal={goal} normal={normalOf(g.rows[0])} unit={unit} />
      <div className="flex flex-wrap items-center gap-2 mt-2 text-body-s"><span className="muted">{t('latest_reading')}: <b className="title">{last}</b> {unit}</span>
        {goal != null && <span className={`chip ${met ? 'chip-ok' : 'chip-grey'}`}>{met ? T('Goal reached', 'وصل للهدف') : T(`${Math.round(Math.abs(goal - last) * 10) / 10} to go`, `باقي ${Math.round(Math.abs(goal - last) * 10) / 10}`)}</span>}
        {v && <span className={`chip ${v === 'better' ? 'chip-ok' : v === 'worse' ? 'chip-bad' : 'chip-grey'}`}>{t(`change_${v}`)}</span>}</div>
      {def.change && <p className="text-caption muted mt-2">{L(def.change, 'note')}</p>}
    </Panel>
  );
}

/** قياس في كام ضغطة، ونتيجة آخر مرة قدامك وانت بتكتب. */
export function QuickMeasure({ patient, region, onClose }) {
  const { me } = useApp();
  const toast = useToast();
  const all = useTable('measurements');
  const CODES = ['rom', 'mmt', 'nprs', 'tug', 'chair_stand_30', 'walk_6min', 'single_leg_stance', 'walk_distance', 'reps'].filter((c) => MEASURES[c]);
  const [code, setCode] = useState('rom');
  const [wanted, setReg] = useState(region || 'knee');
  const [item, setItem] = useState('');
  const [vals, setVals] = useState({});
  const [extra, setExtra] = useState('');
  const [on, setOn] = useState(today());
  const [error, setError] = useState('');
  const def = MEASURES[code];
  // الراس مالوش زوايا حركة، فالقياس بيبدأ من الرقبة
  const regions = REGIONS.filter((r) => (code === 'mmt' ? MUSCLES[r[0]] : movementsOf(r[0]).length)); const reg = regions.some((r) => r[0] === wanted) ? wanted : 'neck';
  const items = code === 'rom' ? movementsOf(reg).map(({ m, axial }) => ({ row: m, axial })) : code === 'mmt' ? (MUSCLES[reg] || []).map((m) => ({ row: m, axial: !!m[3] })) : [];
  const chosen = items.find((x) => x.row[0] === item);
  const sided = code === 'single_leg_stance' || ((code === 'rom' || code === 'mmt') && chosen && !chosen.axial);
  const detail = (s) => ({ ...(code === 'rom' && chosen ? { joint: regionName(reg), movement: nm(chosen.row) } : {}), ...(code === 'mmt' && chosen ? { muscle: nm(chosen.row) } : {}), ...(s ? { side: sideName(s) } : {}),
    ...(['walk_distance', 'walk_6min'].includes(code) && extra.trim() ? { aid: extra.trim() } : {}), ...(code === 'reps' && extra.trim() ? { exercise: extra.trim() } : {}) });
  const last = (s) => { const k = series({ measure_code: code, detail: detail(s) }).key; return all.filter((m) => m.patient_id === patient.id && m.score != null && series(m).key === k).sort((a, b) => b.taken_on.localeCompare(a.taken_on))[0]; };
  const slots = sided ? ['R', 'L'] : [''];
  const ready = !['rom', 'mmt'].includes(code) || chosen;
  const reset = (p) => { setItem(''); setVals({}); setError(''); setExtra(''); p(); };
  const save = () => {
    const got = slots.filter((s) => vals[s] !== '' && vals[s] != null);
    if (!got.length || !ready) return setError(t('required'));
    if (got.some((s) => Number.isNaN(Number(vals[s])) || vals[s] < def.min || vals[s] > def.max)) return setError(t('between', { min: def.min, max: def.max }));
    for (const s of got) sync.insert('measurements', { patient_id: patient.id, measure_code: code, taken_on: on, score: Number(vals[s]), max_score: def.max, answers: code === 'nprs' ? { pain: Number(vals[s]) } : {}, detail: detail(s), author_id: me?.id || null });
    toast(t('measure_saved'));
    onClose();
  };
  return (
    <Modal title={T('Quick measurement', 'قياس سريع')} onClose={onClose} footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="space-y-4">
        <Select label={t('measure')} value={code} onChange={(e) => reset(() => setCode(e.target.value))} options={CODES.map((c) => ({ value: c, label: L(MEASURES[c]) }))} />
        {['rom', 'mmt'].includes(code) && (
          <><Select label={T('Body region', 'منطقة الجسم')} value={reg} onChange={(e) => reset(() => setReg(e.target.value))} options={regions.map((r) => ({ value: r[0], label: nm(r) }))} />
            <Chips label={t('rom_movement')} options={items.map((x) => x.row)} value={item} onChange={(v) => { setItem(v || ''); setVals({}); }} /></>
        )}
        {['walk_distance', 'walk_6min'].includes(code) && <Input label={t('aid')} dir="auto" value={extra} onChange={(e) => setExtra(e.target.value)} />}
        {code === 'reps' && <Input label={t('exercise')} dir="auto" value={extra} onChange={(e) => setExtra(e.target.value)} />}
        {ready && (
          <div className={`grid gap-3 ${sided ? 'grid-cols-2' : ''}`}>
            {slots.map((s) => { const l = last(s); return <Input key={s} type="number" min={def.min} max={def.max} label={[sideName(s), L(def, 'unit')].filter(Boolean).join(' · ') || t('measure_value')} value={vals[s] ?? ''} onChange={(e) => setVals({ ...vals, [s]: e.target.value === '' ? '' : Number(e.target.value) })}
              hint={[l && T(`Last: ${l.score} on ${fmtDate(l.taken_on, 'short')}`, `آخر مرة: ${l.score} يوم ${fmtDate(l.taken_on, 'short')}`), code === 'rom' && chosen && T(`Normal ${chosen.row[3]}`, `الطبيعي ${chosen.row[3]}`)].filter(Boolean).join(' · ')} />; })}
          </div>
        )}
        <Input type="date" label={t('taken_on')} value={on} max={today()} onChange={(e) => setOn(e.target.value)} />
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

function GoalDialog({ g, value, onSave, onClose }) {
  const def = MEASURES[g.code]; const [v, setV] = useState(value ?? '');
  const bad = v !== '' && (v < def.min || v > def.max);
  return (
    <Modal title={T('Goal for this measure', 'هدف المقياس ده')} onClose={onClose} footer={<>{value != null && <button type="button" className="btn-ghost btn-md me-auto" onClick={() => onSave(null)}>{t('remove')}</button>}<button type="button" className="btn-primary btn-md" disabled={v === '' || bad} onClick={() => onSave(Number(v))}>{t('save')}</button></>}>
      <Input type="number" label={[L(def), g.label, L(def, 'unit')].filter(Boolean).join(' · ')} value={v} error={bad ? t('between', { min: def.min, max: def.max }) : ''} onChange={(e) => setV(e.target.value === '' ? '' : Number(e.target.value))} />
    </Modal>
  );
}

export default function ProgressNext({ patient, canEdit }) {
  const all = useTable('measurements'); const plans = useTable('treatment_plans'); const sessions = useTable('treatment_sessions'); const assessments = useTable('assessments');
  const [adding, setAdding] = useState(false); const [goalFor, setGoalFor] = useState(null);
  const plan = activePlan(plans, patient.id);
  const mine = useMemo(() => all.filter((m) => m.patient_id === patient.id && m.score != null).sort((a, b) => a.taken_on.localeCompare(b.taken_on)), [all, patient.id]);
  const groups = useMemo(() => { const g = new Map(); for (const m of mine) { if (!MEASURES[m.measure_code]) continue; const s = series(m); if (!g.has(s.key)) g.set(s.key, { key: s.key, code: m.measure_code, label: s.label, rows: [] }); g.get(s.key).rows.push(m); } return [...g.values()]; }, [mine]);
  const due = remeasureDue({ plan, measurements: mine, sessions: sessions.filter((s) => s.patient_id === patient.id && s.status !== 'draft') });
  const region = assessments.filter((a) => a.patient_id === patient.id && a.answers?.x_region).sort((a, b) => b.assessed_on.localeCompare(a.assessed_on))[0]?.answers.x_region;
  const saveGoal = (v) => { const next = { ...(plan.measure_goals || {}) }; if (v == null) delete next[goalFor.key]; else next[goalFor.key] = v; sync.update('treatment_plans', plan.id, { measure_goals: next }); setGoalFor(null); };
  return (
    <div className="space-y-4">
      {canEdit && <button type="button" className="btn-primary btn-md" onClick={() => setAdding(true)}><Plus size={16} />{t('record_measure')}</button>}
      {due && <p className="chip chip-warn whitespace-normal">{T(`${due.since} sessions since the last measurement. Time to measure again.`, `فات ${due.since} جلسات من آخر قياس. وقت قياس جديد.`)}</p>}
      {canEdit && groups.length > 0 && !plan && <p className="text-body-s muted">{T('Make a treatment plan first and you can set a goal on each chart.', 'اعمل خطة علاج الأول، وبعدها تقدر تحدد هدف على كل رسم.')}</p>}
      {groups.length ? <div className="grid gap-4 lg:grid-cols-2">{groups.map((g) => <Card key={g.key} g={g} goal={plan?.measure_goals?.[g.key] ?? null} onGoal={canEdit && plan ? () => setGoalFor(g) : null} />)}</div> : <Empty art="progress" title={t('no_measures')} />}
      {adding && <QuickMeasure patient={patient} region={region} onClose={() => setAdding(false)} />}
      {goalFor && <GoalDialog g={goalFor} value={plan?.measure_goals?.[goalFor.key] ?? null} onSave={saveGoal} onClose={() => setGoalFor(null)} />}
    </div>
  );
}

