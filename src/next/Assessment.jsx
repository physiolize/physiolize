// شيت التقييم الجديد. بيحفظ في نفس جدول التقييمات: الأجزاء الجديدة مفاتيحها بتبدأ بـ x_ جوه answers،
// فالتقييمات القديمة بتتفتح هنا عادي، والتقييمات الجديدة بتتفتح في الشاشة القديمة من غير ما تقع.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Lock, Plus, Trash2, Wand2, History, AlertTriangle } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, getLang } from '../lib/i18n.js';
import { personName, fmtDate, localDateOf, today } from '../lib/format.js';
import { CONDITION_TYPES, conditionTypeLabel } from '../lib/labels.js';
import { PageHead, Empty, Input, Select, TextArea, PainScale, ConfirmButton, Modal, Rows, Checkbox, useToast, firstClick } from '../components/ui.jsx';
import { SafetyBanner, useAutosave, readAutosave, clearAutosave, ReviewComment, NoteHeader, CosignBar, TemplateFields, FUNCTIONAL_SCALES } from '../pages/Clinical.jsx';
import { Section, SectionNav, useSections, PhraseArea, CasePanel, Addenda, Chips, useSaveShortcut } from './parts.jsx';
import { HistoryFields, historyText, saveHistory } from './visit.jsx';
import { RomTable, StrengthTable, romSummary, strengthSummary } from './measuresTable.jsx';
import { REGIONS, regionName, SPINAL, TESTS, testOf, PAIN_TYPES, PAIN_PATTERNS, FUNCTIONS, FUNCTION_LEVELS, SPINE_LEVELS, SPINE_FINDINGS, GOAL_STATUS, PROFILES, zoneName, sideName, nm, T } from './catalog.js';

// لو الملف ما اتحمّلش (أول مرة من غير نت مثلًا) نرجع للخريطة السريعة بدل ما صفحة التقييم تقع.
const Body3D = lazy(() => import('./Body3D.jsx').catch(() => ({ default: NoModel })));
const BodyMap = lazy(() => import('./BodyMap.jsx'));
function NoModel({ onFail }) { useEffect(() => { onFail('load'); }, []); return null; } // eslint-disable-line react-hooks/exhaustive-deps
const GROUP_REGION = { Spine: 'back', Shoulder: 'shoulder', Knee: 'knee', Hip: 'hip', 'Foot and ankle': 'ankle', 'Elbow and hand': 'elbow' };
const groupOf = (r) => ({ neck: 'Spine', wrist: 'Elbow and hand' })[r] || Object.keys(GROUP_REGION).find((k) => GROUP_REGION[k] === r);
const guessType = (p) => {
  const g = (p?.condition_group || '').toLowerCase();
  if (g.includes('neuro')) return 'neurological';
  if (g.includes('sport')) return 'sports';
  if (g === 'paediatric') return 'pediatric';
  if (g.includes('women')) return 'womens_health';
  return 'musculoskeletal';
};
const ARROW = () => T(' → ', ' ← ');
const pick = (list, k) => nm(list.find((x) => x[0] === k));
export const latestAssessment = (rows, pid, except) => rows.filter((a) => a.patient_id === pid && a.id !== except && a.status !== 'draft')
  .sort((a, b) => (b.assessed_on || '').localeCompare(a.assessed_on || '') || String(b.created_at).localeCompare(String(a.created_at)))[0] || null;

/** الأهداف كنص، عشان الخطة والتقرير والشاشة القديمة تقراها. */
export const goalsText = (problems = []) => problems.flatMap((p) => (p.goals || []).filter((g) => g.text?.trim()).map((g) => `• ${g.text.trim()}${g.weeks ? T(` (within ${g.weeks} weeks)`, ` (خلال ${g.weeks} أسابيع)`) : ''}`)).join('\n');
export const painPlace = (p) => (p.struct ? T(p.en, p.ar) : zoneName(p.zone));
const PAIN_ROLES = [['felt', 'Where it hurts', 'مكان الألم'], ['source', 'Suspected source', 'مصدر مشتبه فيه']];
export const painText = (p) => [p.role === 'source' && T('Suspected source', 'مصدر مشتبه فيه'), [painPlace(p), sideName(p.side)].filter(Boolean).join(' '), p.score != null ? `${p.score}/10` : '', (p.types || []).map((x) => pick(PAIN_TYPES, x)).join('، '), pick(PAIN_PATTERNS, p.pattern), p.spread ? T(`spreads to ${p.spread}`, `بيسمّع في ${p.spread}`) : ''].filter(Boolean).join(' · ');
export const testText = (x) => {
  const def = testOf(x.region, x.key);
  const r = (v) => (v === '+' ? T('positive', 'موجب') : v === '-' ? T('negative', 'سالب') : v);
  return `${def ? def[1] : x.name}: ${[x.R && `${def?.[4] ? '' : `${sideName('R')} `}${r(x.R)}`, x.L && `${sideName('L')} ${r(x.L)}`].filter(Boolean).join('، ')}${x.note ? ` (${x.note})` : ''}`;
};

function Pains({ pains, setPains, disabled, region, side, sex, setSex, onRegion, regionGuess }) {
  // آخر طريقة اختارها الأخصائي على الجهاز ده بتفضل زي ما هي
  const [mode, setModeState] = useState(() => { try { return localStorage.getItem('physiolize:bodymode') || '3d'; } catch { return '3d'; } });
  const [failed, setFailed] = useState(false);
  const setMode = (m) => { setModeState(m); try { localStorage.setItem('physiolize:bodymode', m); } catch { /* وضع خاص */ } };
  const id = (p) => `${p.struct || p.zone}-${p.side || ''}`;
  const push = (row) => {
    if (pains.some((p) => id(p) === id(row))) document.getElementById(`pain-${id(row)}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    else setPains([...pains, { score: null, types: [], pattern: null, spread: '', ...row }]);
  };
  const set = (i, patch) => setPains(pains.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const three = mode === '3d' && !failed;
  const look = (
    <div className="flex flex-wrap items-center gap-2">
      <Chips label={T('Body view', 'شكل الجسم')} options={[['3d', '3D anatomy', 'نموذج 3D'], ['2d', 'Quick map', 'خريطة سريعة']]} value={three ? '3d' : '2d'} onChange={(v) => v && setMode(v)} />
      <Chips label={T('Figure', 'الجسم')} options={[['m', 'Male', 'ذكر'], ['f', 'Female', 'أنثى']]} value={sex} onChange={(v) => v && setSex(v)} />
      <span className="text-caption muted">{three ? T('Pick the exact muscle, bone or ligament.', 'اختار العضلة أو العظمة أو الرباط بالاسم.') : T('Tap the area where the patient points.', 'اضغط على المكان اللي المريض بيشاور عليه.')}</span>
    </div>
  );
  const list = (
    <div className={three && pains.length > 1 ? 'grid gap-3 md:grid-cols-2 items-start' : 'space-y-3'}>
      {pains.length === 0 && <Empty title={T('Nothing marked yet', 'لسه مفيش حاجة متعلّمة')} />}
      {pains.map((p, i) => (
        <div key={id(p)} id={`pain-${id(p)}`} className="rounded-field border line p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label title">{[painPlace(p), sideName(p.side)].filter(Boolean).join(' · ')}</span>
            {!disabled && <button type="button" className="btn-ghost btn-icon" aria-label={t('remove')} onClick={() => setPains(pains.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
          </div>
          {p.struct && <Chips label={T('What is it', 'دي إيه')} options={PAIN_ROLES} value={p.role} disabled={disabled} onChange={(v) => set(i, { role: v || p.role })} />}
          <label className="flex items-center gap-3 text-body-s">
            <span className="muted">{T('Intensity', 'الشدة')}</span>
            <input type="range" min="0" max="10" step="1" className="flex-1 accent-[#0b3954]" dir="ltr" value={p.score ?? 0} disabled={disabled} onChange={(e) => set(i, { score: Number(e.target.value) })} />
            <b className="tabular w-12 text-end">{p.score == null ? '—' : `${p.score}/10`}</b>
          </label>
          <Chips multi label={T('Type of pain', 'نوع الألم')} options={PAIN_TYPES} value={p.types} disabled={disabled} onChange={(v) => set(i, { types: v })} />
          <Chips label={T('When', 'إمتى')} options={PAIN_PATTERNS} value={p.pattern} disabled={disabled} onChange={(v) => set(i, { pattern: v })} />
          <input className="field" dir="auto" placeholder={T('Spreads to… (optional)', 'بيسمّع في… (اختياري)')} aria-label={T('Spreads to', 'بيسمّع في')} value={p.spread || ''} disabled={disabled} onChange={(e) => set(i, { spread: e.target.value })} />
        </div>
      ))}
    </div>
  );
  return (
    <div className="space-y-4">
      {!three && look}
      {failed && mode === '3d' && <p className="chip chip-warn whitespace-normal">{T('The 3D model could not open on this device, so here is the quick map.', 'النموذج ما اتفتحش على الجهاز ده، فدي الخريطة السريعة.')}</p>}
      <div className={`grid gap-5 items-start ${three ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]'}`}>
        {three ? (
          <Suspense fallback={<p className="muted text-body-s" role="status">{T('Loading the model…', 'النموذج بيتحمّل…')}</p>}>
            <Body3D sex={sex} pains={pains} onRegion={onRegion} regionGuess={regionGuess} region={region} side={side} disabled={disabled} onFail={() => setFailed(true)} onMark={(p) => push({ struct: p.k, en: p.en, ar: p.ar, kind: p.t, side: p.s, role: 'source' })} />
          </Suspense>
        ) : (
          <Suspense fallback={<p className="muted text-body-s" role="status">{T('Loading…', 'بيتحمّل…')}</p>}>
            <BodyMap sex={sex} pains={pains} onPick={(zone, sd) => push({ zone, side: sd })} disabled={disabled} />
          </Suspense>
        )}
        {three && look}
        {list}
      </div>
    </div>
  );
}

function SpecialTests({ tests, setTests, region, disabled, previous = [] }) {
  const [q, setQ] = useState('');
  const [other, setOther] = useState('');
  const all = [...tests.filter((x) => !testOf(region, x.key) || x.region !== region), ...(TESTS[region] || []).map((d) => tests.find((x) => x.region === region && x.key === d[0]) || { region, key: d[0] })];
  const shown = (disabled ? tests.filter((x) => x.R || x.L) : all).filter((x) => { const d = testOf(x.region, x.key); return !q || `${d?.[1] || x.name} ${d?.[2] || ''} ${d?.[3] || ''}`.toLowerCase().includes(q.toLowerCase()); });
  const same = (a, b) => a.region === b.region && a.key === b.key && a.name === b.name;
  const set = (x, patch) => { const cur = tests.find((y) => same(x, y)); setTests(cur ? tests.map((y) => (y === cur ? { ...y, ...patch } : y)) : [...tests, { ...x, ...patch }]); };
  const OPTS = [['+', T('Positive', 'موجب')], ['-', T('Negative', 'سالب')]];
  const result = (x, side, label) => (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      {side !== 'B' && <span className="text-caption muted w-9 shrink-0">{sideName(side)}</span>}
      {OPTS.map(([v, lb]) => {
        const fld = side === 'B' ? 'R' : side; const on = x[fld] === v;
        return <button key={v} type="button" disabled={disabled} aria-pressed={on} onClick={() => set(x, { [fld]: on ? null : v })}
          className={`chip h-9 px-2.5 border ${on ? (v === '+' ? 'chip-bad border-bad-600' : 'chip-ok border-ok-600') : 'line bg-white dark:bg-night-elevated title'}`}>{lb}</button>;
      })}
    </div>
  );
  return (
    <div className="space-y-2">
      {!disabled && (region ? <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Search the tests', 'ابحث في الاختبارات')} aria-label={T('Search the tests', 'ابحث في الاختبارات')} />
        : <p className="muted text-body-s">{T('Choose the body region first and its tests appear here.', 'اختار منطقة الجسم الأول، واختباراتها هتظهر هنا.')}</p>)}
      <ul className="divide-y line">
        {shown.map((x) => {
          const d = testOf(x.region, x.key); const name = d ? d[1] : x.name; const pv = previous.find((y) => same(x, y));
          return (
            <li key={`${x.region}${x.key || x.name}`} className="py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="min-w-[140px] flex-1"><div className="text-label title"><bdi>{name}</bdi></div>
                <div className="text-caption muted">{d ? T(d[2], d[3]) : ''}{pv && (pv.R || pv.L) ? ` · ${T('last time', 'المرة اللي فاتت')}: ${testText(pv).split(': ')[1]}` : ''}</div></div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">{d?.[4] ? result(x, 'B', name) : <>{result(x, 'R', `${name} ${sideName('R')}`)}{result(x, 'L', `${name} ${sideName('L')}`)}</>}</div>
            </li>
          );
        })}
      </ul>
      {!disabled && (
        <div className="flex gap-2 pt-1">
          <input className="field" value={other} placeholder={T('A test not in the list', 'اختبار مش في القايمة')} aria-label={T('A test not in the list', 'اختبار مش في القايمة')} onChange={(e) => setOther(e.target.value)} />
          <button type="button" className="btn-secondary btn-md" disabled={!other.trim()} onClick={() => { setTests([...tests, { region: 'other', name: other.trim() }]); setOther(''); setQ(''); }}>{t('add')}</button>
        </div>
      )}
    </div>
  );
}

function Problems({ problems, setProblems, disabled }) {
  const setP = (i, patch) => setProblems(problems.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const setG = (i, k, patch) => setP(i, { goals: problems[i].goals.map((g, j) => (j === k ? { ...g, ...patch } : g)) });
  return (
    <div className="space-y-3">
      {problems.map((p, i) => (
        <div key={i} className="rounded-field border line p-3 space-y-3">
          <div className="flex gap-2 items-end">
            <Input className="flex-1" label={T(`Problem ${i + 1}`, `المشكلة ${i + 1}`)} dir="auto" value={p.problem || ''} disabled={disabled} onChange={(e) => setP(i, { problem: e.target.value })} />
            {!disabled && <button type="button" className="btn-ghost btn-icon mb-1" aria-label={t('remove')} onClick={() => setProblems(problems.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
          </div>
          {(p.goals || []).map((g, k) => (
            <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_110px_150px_auto] gap-2 items-end ps-3 border-s-2 border-brand-400">
              <Input className="col-span-2 sm:col-span-1" label={T('Goal', 'الهدف')} dir="auto" value={g.text || ''} disabled={disabled} onChange={(e) => setG(i, k, { text: e.target.value })} />
              <Input label={T('Weeks', 'خلال (أسبوع)')} type="number" min="1" max="104" value={g.weeks ?? ''} disabled={disabled} onChange={(e) => setG(i, k, { weeks: e.target.value === '' ? null : Number(e.target.value) })} />
              <Select label={t('status')} value={g.status || 'open'} disabled={disabled} onChange={(e) => setG(i, k, { status: e.target.value })} options={GOAL_STATUS.map((s) => ({ value: s[0], label: nm(s) }))} />
              {!disabled && <button type="button" className="btn-ghost btn-icon mb-1" aria-label={t('remove')} onClick={() => setP(i, { goals: p.goals.filter((_, j) => j !== k) })}><Trash2 size={16} /></button>}
            </div>
          ))}
          {!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => setP(i, { goals: [...(p.goals || []), { text: '', weeks: null, status: 'open' }] })}><Plus size={16} />{T('Another goal', 'هدف تاني')}</button>}
        </div>
      ))}
      {!disabled && <button type="button" className="btn-secondary btn-sm" onClick={() => setProblems([...problems, { problem: '', goals: [{ text: '', weeks: null, status: 'open' }] }])}><Plus size={16} />{T('Add a problem', 'أضف مشكلة')}</button>}
    </div>
  );
}

function FunctionTable({ value, set, disabled, previous = {} }) {
  const lv = FUNCTION_LEVELS.map((l) => ({ value: l[0], label: nm(l) }));
  const rows = disabled ? FUNCTIONS.filter((f) => value[f[0]]) : FUNCTIONS;
  return (
    <div className="space-y-2.5">
      <div className="hidden sm:grid grid-cols-3 gap-3 text-caption muted"><span /><span>{T('Before the problem', 'قبل المشكلة')}</span><span>{T('Now', 'دلوقتي')}</span></div>
      {rows.map((f) => (
        <div key={f[0]} className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 items-center">
          <span className="text-label title col-span-2 sm:col-span-1">{nm(f)}{previous[f[0]]?.now != null && <span className="text-caption muted block">{T('last time', 'المرة اللي فاتت')}: {pick(FUNCTION_LEVELS, previous[f[0]].now)}</span>}</span>
          {['before', 'now'].map((k) => (
            <select key={k} className="field" disabled={disabled} aria-label={`${nm(f)} ${k === 'before' ? T('before', 'قبل') : T('now', 'دلوقتي')}`} value={value[f[0]]?.[k] ?? ''}
              onChange={(e) => set({ ...value, [f[0]]: { ...(value[f[0]] || {}), [k]: e.target.value || null } })}>
              <option value="">{k === 'before' ? T('Before: —', 'قبل: —') : T('Now: —', 'دلوقتي: —')}</option>{lv.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ))}
        </div>
      ))}
    </div>
  );
}

const VITALS = [['bp_sys', 'Systolic', 'الضغط العالي', 'mmHg', 60, 260], ['bp_dia', 'Diastolic', 'الضغط الواطي', 'mmHg', 30, 160], ['pulse', 'Pulse', 'النبض', 'bpm', 30, 220], ['spo2', 'Oxygen', 'الأكسجين', '%', 50, 100], ['weight', 'Weight', 'الوزن', 'kg', 2, 300], ['height', 'Height', 'الطول', 'cm', 40, 230]];
const bmi = (v) => (v.weight && v.height ? (v.weight / (v.height / 100) ** 2).toFixed(1) : null);
const outOfRange = (v) => VITALS.find((d) => v[d[0]] != null && (v[d[0]] < d[4] || v[d[0]] > d[5]));

function Spine({ region, value, set, disabled }) {
  const [f, setF] = useState('hypo');
  return (
    <div className="space-y-3">
      {!disabled && <Chips label={T('Finding', 'الملاحظة')} options={SPINE_FINDINGS} value={f} onChange={(v) => v && setF(v)} />}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 ltr">
        {(SPINE_LEVELS[region] || [...SPINE_LEVELS.neck, ...SPINE_LEVELS.back]).map((lv) => {
          const have = value[lv] || [];
          return (
            <button key={lv} type="button" disabled={disabled} aria-pressed={have.length > 0} className={`rounded-field border p-2 text-center min-h-[52px] ${have.length ? 'border-brand-600 bg-brand-50 dark:bg-night-elevated' : 'line'}`}
              onClick={() => set({ ...value, [lv]: have.includes(f) ? have.filter((x) => x !== f) : [...have, f] })}>
              <span className="text-label title block">{lv}</span><span className="text-caption muted block">{have.map((x) => pick(SPINE_FINDINGS, x)).join(' + ')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const BLOCKS = [['function', 'Daily function', 'الوظيفة اليومية'], ['vitals', 'Vital signs', 'العلامات الحيوية'], ['spine', 'Spine levels', 'مستويات العمود الفقري'], ['scores', 'Functional scales', 'المقاييس الوظيفية'], ['free', 'A section you name yourself', 'جزء باسم من عندك']];
// اللي ينفع يتنقل من التقييم اللي فات. فحص العلامات التحذيرية مش في القايمة عن قصد: لازم يتسأل من جديد.
const CARRY = [['history', 'Complaint and history', 'الشكوى والتاريخ'], ['pain', 'Pain places', 'أماكن الألم'], ['tests', 'Special tests', 'الاختبارات الخاصة'], ['problems', 'Problems and goals', 'المشاكل والأهداف'], ['plan', 'Plan', 'الخطة'], ['function', 'Daily function', 'الوظيفة اليومية']];

export default function Assessment() {
  const { id: patientParam, noteId } = useParams();
  const existing = useRow('assessments', noteId);
  const patient = useRow('patients', existing?.patient_id || patientParam);
  const history = useRow('medical_history', patient?.id);
  const appts = useTable('appointments');
  const params = new URLSearchParams(window.location.search);
  const templates = useTable('assessment_templates');
  const assessments = useTable('assessments');
  const care = useTable('care_templates');
  const { staffById } = useLookups();
  const { me, can } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  // الميعاد اللي الشيت ده بتاعه: من الرابط، أو ميعاد نفس اليوم
  const appt = appts.find((x) => x.id === params.get('appt'));
  // حالة تانية = مشكلة تانية: مسودتها لوحدها، ومنطقة وتشخيص الملف مش بتوعها
  const other = params.get('case') || appt?.case_id; const fresh = other ? null : patient;
  const draftKey = `${me?.id}:assessment:${noteId || `${patient?.id}${other ? `:${other}` : ''}`}`;
  const [f, setF] = useState(() => readAutosave(draftKey, existing?.updated_at) || (existing ? { ...existing } : {
    condition_type: guessType(patient), assessed_on: appt ? localDateOf(appt.starts_at) : today(), pain_score: null, rom: [], strength: [], functional_scores: [], goals: '', plan: '',
    answers: { x_region: GROUP_REGION[fresh?.condition_group] || null, x_medical_dx: fresh?.diagnosis || '' },
  }));
  const editable = !existing || (existing.status === 'draft' && existing.author_id === me?.id);
  const disabled = !editable || !can('clinical.edit');
  const [checked, setChecked] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [carry, setCarry] = useState(['history', 'pain', 'problems', 'function']);
  useAutosave(draftKey, f, !disabled);
  const a = f.answers || {};
  // الرسمة على حسب نوع المريض، والأخصائي يقدر يغيّرها
  const [bodyPick, setBody] = useState(null);
  const caseId = (existing ? existing.case_id : params.get('case') || appt?.case_id) || '';
  const sex = bodyPick || a.x_body || (patient?.gender === 'female' ? 'f' : 'm');
  // المنطقة اللي جاية من ملف المريض اقتراح بس، لحد ما الأخصائي يختار بنفسه
  const [regionPicked, setRegionPicked] = useState(!!existing || (!!a.x_region && a.x_region !== GROUP_REGION[patient?.condition_group]));
  const pickRegion = (r) => { setRegionPicked(true); setA({ x_region: r }); };
  const setA = (patch) => setF((s) => ({ ...s, answers: { ...(s.answers || {}), ...patch } }));

  // النوت القديمة بتفضل بالشيت اللي اتكتبت بيه، حتى لو المركز عدّل الشيت بعدها.
  const template = useMemo(() => {
    // خانة «الاختبارات الخاصة» الحرة بقى ليها قسم كامل، فبتظهر بس لو فيها كلام قديم
    const trim = (x) => x && ({ ...x, schema: { ...x.schema, sections: (x.schema?.sections || []).map((s) => ({ ...s, fields: s.fields.filter((q) => q.key !== 'special_tests' || existing?.answers?.special_tests) })).filter((s) => s.fields.length) } });
    const own = existing?.template_id && f.condition_type === existing.condition_type && templates.find((x) => x.id === existing.template_id);
    const typed = templates.filter((x) => x.condition_type === f.condition_type && x.active !== false);
    return trim(own || typed.find((x) => x.clinic_id) || typed[0]);
  }, [templates, f.condition_type, existing]);
  const prev = useMemo(() => latestAssessment(assessments.filter((x) => (x.case_id || '') === caseId), patient?.id, noteId), [assessments, patient?.id, noteId, caseId]);
  const pa = prev?.answers || {};
  const blocks = a.x_blocks || [];
  const has = (k) => blocks.includes(k);
  const frees = a.x_free || [];
  const legacyScores = (f.functional_scores || []).length > 0;
  const showGoalsText = !(a.x_problems || []).length && !!f.goals;

  const sections = [
    { id: 'basics', title: T('The basics', 'الأساسيات'), done: !!a.x_region, summary: [regionName(a.x_region) && `${T('Region', 'المنطقة')}: ${regionName(a.x_region)}${a.x_side ? ` · ${sideName(a.x_side)}` : ''}`, a.x_medical_dx && `${T('Medical diagnosis', 'التشخيص الطبي')}: ${a.x_medical_dx}`, a.x_treating_dx && `${T('Physiotherapy diagnosis', 'تشخيص العلاج الطبيعي')}: ${a.x_treating_dx}`, a.x_patient_goal && `${T('Patient\'s goal', 'هدف المريض')}: ${a.x_patient_goal}`] },
    !disabled && { id: 'history', title: T('Medical history', 'التاريخ المرضي'), done: historyText({ ...history, ...f.hist }).some(Boolean), summary: historyText({ ...history, ...f.hist }) },
    { id: 'pain', title: T('Pain and body map', 'الألم وخريطة الجسم (3D)'), done: f.pain_score != null || (a.x_pains || []).length > 0, summary: [f.pain_score != null && `${t('pain_score')}: ${f.pain_score}/10`, ...(a.x_pains || []).map(painText)] },
    { id: 'template', title: conditionTypeLabel(f.condition_type), done: (a.red_flags || []).length > 0, summary: templateSummary(template?.schema, a) },
    has('function') && { id: 'function', title: T('Daily function', 'الوظيفة اليومية'), done: Object.values(a.x_function || {}).some((v) => v?.now), summary: FUNCTIONS.filter((x) => a.x_function?.[x[0]]?.now || a.x_function?.[x[0]]?.before).map((x) => { const v = a.x_function[x[0]]; return `${nm(x)}: ${v.before ? `${pick(FUNCTION_LEVELS, v.before)}${ARROW()}` : ''}${pick(FUNCTION_LEVELS, v.now) || '—'}`; }) },
    has('vitals') && { id: 'vitals', title: T('Vital signs', 'العلامات الحيوية'), done: Object.values(a.x_vitals || {}).some((v) => v != null), summary: [vitalsText(a.x_vitals)] },
    { id: 'tests', title: T('Special tests', 'الاختبارات الخاصة'), done: (a.x_tests || []).some((x) => x.R || x.L), summary: (a.x_tests || []).filter((x) => x.R || x.L).map(testText) },
    has('spine') && { id: 'spine', title: T('Spine levels', 'مستويات العمود الفقري'), done: Object.values(a.x_spine || {}).some((v) => v.length), summary: Object.entries(a.x_spine || {}).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.map((x) => pick(SPINE_FINDINGS, x)).join(' + ')}`) },
    { id: 'rom', title: t('rom'), done: (f.rom || []).some((r) => r.active != null || r.passive != null), summary: romSummary(f.rom) },
    { id: 'strength', title: t('strength'), done: (f.strength || []).some((r) => r.grade != null), summary: strengthSummary(f.strength) },
    (has('scores') || legacyScores) && { id: 'scores', title: t('functional_scores'), done: legacyScores, summary: (f.functional_scores || []).filter((r) => r.scale).map((r) => `${r.scale}: ${r.score ?? '—'}${r.max ? `/${r.max}` : ''}`) },
    ...frees.map((x, i) => ({ id: `free${i}`, title: x.title, free: i, done: !!x.text?.trim(), summary: [x.text] })),
    { id: 'problems', title: T('Problems and goals', 'المشاكل والأهداف'), done: (a.x_problems || []).some((p) => p.problem?.trim()) || !!f.goals, summary: (a.x_problems || []).length ? (a.x_problems || []).filter((p) => p.problem).map((p) => `${p.problem}${ARROW()}${(p.goals || []).filter((g) => g.text).map((g) => `${g.text} (${pick(GOAL_STATUS, g.status || 'open')})`).join('، ')}`) : [f.goals] },
    { id: 'plan', title: t('plan'), done: !!f.plan?.trim(), summary: [f.plan] },
  ].filter(Boolean);
  // وانت شغّال: المجسم أول حاجة قدامك. وانت بتقرا: الترتيب العادي
  if (!disabled) sections.unshift(...sections.splice(sections.findIndex((s) => s.id === 'pain'), 1));
  const sec = useSections(disabled ? [] : ['basics', 'history', 'pain', 'template']);

  const save = (status) => {
    if (disabled || !firstClick('assessment')) return;
    clearAutosave(draftKey);
    const problems = (a.x_problems || []).map((p) => ({ ...p, goals: (p.goals || []).filter((g) => g.text?.trim()) })).filter((p) => p.problem?.trim() || p.goals.length);
    const answers = { ...a, x_problems: problems, x_tests: (a.x_tests || []).filter((x) => x.R || x.L || x.note) };
    const row = {
      patient_id: patient.id, template_id: template?.id || null, condition_type: f.condition_type, assessed_on: f.assessed_on, pain_score: f.pain_score, answers,
      rom: (f.rom || []).filter((r) => (r.joint || r.movement) && (r.active != null || r.passive != null)), strength: (f.strength || []).filter((r) => r.muscle && r.grade != null && r.grade !== ''),
      functional_scores: (f.functional_scores || []).filter((r) => r.scale), goals: goalsText(problems) || f.goals?.trim() || null, plan: f.plan?.trim() || null, status,
    };
    if (existing) sync.update('assessments', existing.id, row); else sync.insert('assessments', { ...row, author_id: me?.id, ...(caseId ? { case_id: caseId } : {}) });
    saveHistory(patient.id, history, f.hist);
    // التشخيص بييجي من هنا لملف المريض، مش من الاستقبال
    const dx = (a.x_medical_dx || a.x_treating_dx || '').trim(); const group = groupOf(a.x_region);
    // الفاضي بيتملي على طول. اللي مكتوب قبل كده ما بيتغيّرش غير بتوقيع، وعلى الحالة الأساسية بس. وتصنيف زي «أعصاب» أو «أطفال» مش منطقة، فما بيتلمسش
    const over = status === 'signed' && !caseId;
    const file = { ...(dx && dx !== patient.diagnosis && (!patient.diagnosis || over) ? { diagnosis: dx } : {}),
      ...(group && group !== patient.condition_group && (!patient.condition_group || (over && GROUP_REGION[patient.condition_group])) ? { condition_group: group } : {}) };
    if (can('patients.edit') && Object.keys(file).length) sync.update('patients', patient.id, file);
    const visit = appt || appts.find((x) => x.patient_id === patient.id && x.kind === 'assessment' && x.status === 'checked_in' && localDateOf(x.starts_at) === f.assessed_on);
    if (status === 'signed' && visit && ['scheduled', 'checked_in'].includes(visit.status) && can('schedule.edit')) sync.update('appointments', visit.id, { status: 'completed' });
    const flagged = (a.red_flags || []).some((x) => x !== 'none');
    if (status === 'signed' && flagged && patient.status === 'active' && can('patients.edit')) {
      sync.update('patients', patient.id, { status: 'on_hold' });
      toast(t('put_on_hold'), 'bad');
    } else toast(t('saved'));
    nav(`/patients/${patient.id}?tab=assessments`);
  };
  useSaveShortcut(() => !disabled && save('draft'));
  if (!patient) return <Empty art="assessment" title={t('not_found')} />;

  const problems = () => {
    const flags = a.red_flags || [];
    const m = [];
    if (!flags.length) m.push(['template', t('screening_required')]);
    else if (flags.some((x) => x !== 'none') && !a.red_flag_action?.trim()) m.push(['template', t('red_flag_action_required')]);
    if (outOfRange(a.x_vitals || {})) m.push(['vitals', T('A vital sign is outside the possible range', 'رقم في العلامات الحيوية بره المعقول')]);
    if ((f.rom || []).some((r) => [r.active, r.passive].some((v) => v != null && !(Number(v) >= -30 && Number(v) <= 200)))) m.push(['rom', T('A range of motion number is not possible', 'رقم في مدى الحركة مش ممكن')]);
    return m;
  };
  const missing = checked ? problems() : []; // بتختفي أول ما الناقص يتكمّل
  const check = () => { const m = problems(); setChecked(true); if (m.length) sec.go(m[0][0]); return !m.length; };
  const applyProfile = (p) => {
    const mine = p.data || null; // قالب من المركز
    const problems = mine ? mine.problems || [] : p.problems.map((x) => ({ problem: T(x[0], x[1]), goals: [{ text: T(x[2], x[3]), weeks: x[4], status: 'open' }] }));
    const have = new Set((a.x_problems || []).map((x) => x.problem));
    const planned = mine ? mine.plan : null;
    setF((s) => ({ ...s, plan: s.plan?.trim() ? s.plan : planned || s.plan, answers: { ...s.answers, x_region: p.region || s.answers?.x_region || null, x_treating_dx: s.answers?.x_treating_dx || p.name || T(p.en, p.ar), x_profile: p.key || p.id,
      x_problems: [...(s.answers?.x_problems || []).filter((x) => x.problem?.trim()), ...problems.filter((x) => !have.has(x.problem))] } }));
    sec.setOpen((o) => new Set([...o, 'problems', 'tests']));
    setDialog(null);
    toast(T('Added. Review every line and change what does not fit this patient.', 'اتضاف. راجع كل سطر وعدّل اللي مش مناسب للمريض ده.'));
  };
  const saveProfile = (name) => {
    sync.insert('care_templates', { kind: 'profile', name, region: a.x_region || null, author_id: me.id, data: { problems: (a.x_problems || []).map((p) => ({ problem: p.problem, goals: (p.goals || []).map((g) => ({ text: g.text, weeks: g.weeks, status: 'open' })) })), plan: f.plan || '' } });
    toast(t('saved')); setDialog(null);
  };
  const doCarry = () => {
    const tpl = Object.fromEntries((template?.schema?.sections || []).flatMap((s) => s.fields).filter((x) => !['red_flags', 'red_flag_action'].includes(x.key) && pa[x.key] != null).map((x) => [x.key, pa[x.key]]));
    const c = (k) => carry.includes(k);
    setRegionPicked(true);
    setF((s) => ({ ...s, condition_type: prev.condition_type || s.condition_type, plan: c('plan') ? prev.plan || '' : s.plan, answers: { ...s.answers, x_reassess_of: prev.id, x_region: pa.x_region || s.answers?.x_region, x_side: pa.x_side || null,
      ...(c('history') ? { ...tpl, x_medical_dx: pa.x_medical_dx || s.answers?.x_medical_dx, x_treating_dx: pa.x_treating_dx || '', x_patient_goal: pa.x_patient_goal || '' } : {}),
      ...(c('pain') ? { x_pains: (pa.x_pains || []).map((p) => ({ ...p, score: null })) } : {}), ...(c('tests') ? { x_tests: pa.x_tests || [] } : {}), ...(c('problems') ? { x_problems: pa.x_problems || [] } : {}),
      ...(c('function') && pa.x_function ? { x_function: Object.fromEntries(Object.entries(pa.x_function).map(([k, v]) => [k, { before: v.before }])) } : {}),
      x_blocks: [...new Set([...(s.answers?.x_blocks || []), ...(pa.x_blocks || [])])] } }));
    setDialog(null);
    toast(T('Copied. Numbers are left empty on purpose, with last time\'s next to them.', 'اتنقل. الأرقام سايبينها فاضية عن قصد، ورقم المرة اللي فاتت جنبها.'));
  };
  const addBlock = (k, title) => {
    if (k === 'free') setA({ x_free: [...frees, { title, text: '' }] }); else setA({ x_blocks: [...new Set([...blocks, k])] });
    setDialog(null);
    sec.go(k === 'free' ? `free${frees.length}` : k);
  };
  const removeBlock = (k) => { setA({ x_blocks: blocks.filter((x) => x !== k), [`x_${k}`]: undefined }); if (k === 'scores') setF((s) => ({ ...s, functional_scores: [] })); };
  const dropBtn = (k) => !disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => removeBlock(k)}><Trash2 size={14} />{T('Remove this section', 'شيل الجزء ده')}</button>;

  const body = {
    basics: () => (
      <>
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label={t('template')} value={f.condition_type} disabled={disabled} onChange={(e) => setF({ ...f, condition_type: e.target.value })} options={CONDITION_TYPES.map((c) => ({ value: c[0], label: conditionTypeLabel(c[0]) }))} />
          <Input label={t('date')} type="date" value={f.assessed_on} disabled={disabled} onChange={(e) => setF({ ...f, assessed_on: e.target.value })} />
        </div>
        <div><span className="label">{T('Body region', 'منطقة الجسم')}</span><Chips label={T('Body region', 'منطقة الجسم')} options={REGIONS} value={a.x_region} disabled={disabled} onChange={pickRegion} /></div>
        <div><span className="label">{T('Side', 'الجهة')}</span><Chips label={T('Side', 'الجهة')} options={[['R', 'Right', 'يمين'], ['L', 'Left', 'شمال'], ['B', 'Both', 'الجهتين']]} value={a.x_side} disabled={disabled} onChange={(v) => setA({ x_side: v })} /></div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label={T('Medical diagnosis (from the doctor)', 'التشخيص الطبي (من الدكتور)')} dir="auto" value={a.x_medical_dx || ''} disabled={disabled} onChange={(e) => setA({ x_medical_dx: e.target.value })} />
          <Input label={T('Physiotherapy diagnosis', 'تشخيص العلاج الطبيعي')} dir="auto" value={a.x_treating_dx || ''} disabled={disabled} onChange={(e) => setA({ x_treating_dx: e.target.value })} />
          <Input className="sm:col-span-2" label={T('What does the patient want to get back to? In their words', 'المريض عايز يرجع يعمل إيه؟ بكلامه')} dir="auto" value={a.x_patient_goal || ''} disabled={disabled} onChange={(e) => setA({ x_patient_goal: e.target.value })} />
        </div>
      </>
    ),
    history: () => <HistoryFields row={history} draft={f.hist} setDraft={(v) => setF({ ...f, hist: v })} disabled={disabled} />,
    pain: () => (
      <>
        <Pains pains={a.x_pains || []} setPains={(v) => setA({ x_pains: v, ...(!a.x_side && v.length > (a.x_pains || []).length && ['R', 'L'].includes(v.at(-1)?.side) ? { x_side: v.at(-1).side } : {}) })} onRegion={pickRegion} regionGuess={!regionPicked} disabled={disabled} region={a.x_region} side={a.x_side}
          sex={sex} setSex={(v) => { setBody(v); if (!disabled) setA({ x_body: v }); }} />
        <PainScale label={`${t('pain_score')}${prev?.pain_score != null ? ` — ${T('last time', 'المرة اللي فاتت')} ${prev.pain_score}/10` : ''}`} value={f.pain_score} onChange={(v) => !disabled && setF({ ...f, pain_score: v })} />
      </>
    ),
    template: () => <div className="next-template space-y-4"><TemplateFields schema={template?.schema} answers={a} setAnswers={(v) => setF({ ...f, answers: v })} disabled={disabled} /></div>,
    function: () => <>{dropBtn('function')}<FunctionTable value={a.x_function || {}} previous={pa.x_function} set={(v) => setA({ x_function: v })} disabled={disabled} /></>,
    vitals: () => (
      <>{dropBtn('vitals')}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {VITALS.map((d) => { const v = a.x_vitals?.[d[0]]; return <Input key={d[0]} label={`${T(d[1], d[2])} (${d[3]})`} type="number" value={v ?? ''} disabled={disabled} error={v != null && (v < d[4] || v > d[5]) ? t('between', { min: d[4], max: d[5] }) : ''} onChange={(e) => setA({ x_vitals: { ...(a.x_vitals || {}), [d[0]]: e.target.value === '' ? null : Number(e.target.value) } })} />; })}
        </div>
        {bmi(a.x_vitals || {}) && <p className="text-body-s">{T('Body mass index', 'مؤشر كتلة الجسم')}: <b className="tabular">{bmi(a.x_vitals)}</b></p>}</>
    ),
    tests: () => <SpecialTests tests={a.x_tests || []} setTests={(v) => setA({ x_tests: v })} region={a.x_region} previous={pa.x_tests} disabled={disabled} />,
    spine: () => <>{dropBtn('spine')}<Spine region={SPINAL.includes(a.x_region) ? a.x_region : null} value={a.x_spine || {}} set={(v) => setA({ x_spine: v })} disabled={disabled} /></>,
    rom: () => <RomTable rows={f.rom} setRows={(r) => setF({ ...f, rom: r })} region={a.x_region} previous={prev?.rom} disabled={disabled} />,
    strength: () => <StrengthTable rows={f.strength} setRows={(r) => setF({ ...f, strength: r })} region={a.x_region} previous={prev?.strength} disabled={disabled} />,
    scores: () => <><Rows title="" rows={f.functional_scores || []} setRows={(r) => setF({ ...f, functional_scores: r })} disabled={disabled} columns={[{ key: 'scale', label: t('scale'), options: FUNCTIONAL_SCALES }, { key: 'score', label: t('score'), type: 'number' }, { key: 'max', label: t('max_score'), type: 'number' }]} />
      {(prev?.functional_scores || []).length > 0 && <p className="text-caption muted">{T('last time', 'المرة اللي فاتت')}: {prev.functional_scores.map((r) => `${r.scale} ${r.score}`).join(' · ')}</p>}</>,
    problems: () => (
      <>
        {!disabled && <div className="flex flex-wrap gap-2"><button type="button" className="btn-secondary btn-sm" onClick={() => setDialog('profile')}><Wand2 size={16} />{T('Start from a ready profile', 'ابدأ من بروفايل جاهز')}</button>
          {(a.x_problems || []).some((p) => p.problem?.trim()) && <button type="button" className="btn-ghost btn-sm" onClick={() => setDialog('saveProfile')}>{T('Save as a clinic profile', 'احفظها كبروفايل للمركز')}</button>}</div>}
        <Problems problems={a.x_problems || []} setProblems={(v) => setA({ x_problems: v })} disabled={disabled} />
        {showGoalsText && <TextArea label={t('goals')} value={f.goals || ''} disabled={disabled} onChange={(e) => setF({ ...f, goals: e.target.value })} />}
      </>
    ),
    plan: () => <PhraseArea label={T('Treatment plan', 'خطة العلاج')} rows={4} value={f.plan} disabled={disabled} previous={prev?.plan} onChange={(v) => setF({ ...f, plan: v })} />,
  };

  return (
    <div className="rise">
      <PageHead title={existing ? t('assessment') : a.x_reassess_of ? T('Re-assessment', 'إعادة تقييم') : t('new_assessment')} back={`/patients/${patient.id}?tab=assessments`} />
      <NoteHeader patient={patient} status={existing?.status} author={existing && personName(staffById[existing.author_id])} date={existing?.assessed_on} />
      <SafetyBanner patientId={patient.id} />
      {existing && <CosignBar table="assessments" note={existing} />}
      <ReviewComment note={existing} />
      {!editable && <p className="chip chip-grey mb-4 whitespace-normal"><Lock size={14} />{t('signed_locked')}</p>}
      {existing && <Addenda table="assessments" note={existing} />}
      <div className="flex flex-col xl:flex-row-reverse gap-x-5 items-stretch xl:items-start">
        <CasePanel caseId={caseId} patient={patient} />
        <div className="flex-1 min-w-0 max-w-4xl">
          {!disabled && !existing && prev && !a.x_reassess_of && (
            <div className="panel panel-pad mb-3 flex flex-wrap items-center gap-3">
              <History size={18} className="text-teal-strong shrink-0" />
              <p className="text-body-s flex-1 min-w-[12rem]">{T(`The last assessment was on ${fmtDate(prev.assessed_on)}. Is this a re-assessment?`, `آخر تقييم كان يوم ${fmtDate(prev.assessed_on)}. دي إعادة تقييم؟`)}</p>
              <button type="button" className="btn-primary btn-sm" onClick={() => setDialog('carry')}>{T('Yes, bring the last one', 'أيوه، هات اللي فات')}</button>
            </div>
          )}
          <SectionNav items={sections} onGo={sec.go} />
          <div className="space-y-3">
            {sections.map((s) => (
              <Section key={s.id} {...s} open={sec.open.has(s.id)} onToggle={sec.toggle}>
                {s.free != null ? (
                  <><PhraseArea label={s.title} value={frees[s.free].text} disabled={disabled} onChange={(v) => setA({ x_free: frees.map((x, i) => (i === s.free ? { ...x, text: v } : x)) })} />
                    {!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => setA({ x_free: frees.filter((_, i) => i !== s.free) })}><Trash2 size={14} />{T('Remove this section', 'شيل الجزء ده')}</button>}</>
                ) : body[s.id]()}
              </Section>
            ))}
          </div>
          {!disabled && <button type="button" className="btn-secondary btn-md mt-3" onClick={() => setDialog('block')}><Plus size={16} />{T('Add a section', 'أضف جزء')}</button>}
          {missing.length > 0 && (
            <div className="panel panel-pad mt-3 border-bad-600" role="alert"><p className="text-label text-bad-600 flex items-center gap-2"><AlertTriangle size={16} />{T('Before signing', 'قبل التوقيع')}</p>
              <ul className="mt-2 space-y-1">{missing.map(([to, text]) => <li key={text}><button type="button" className="text-body-s underline text-start" onClick={() => sec.go(to)}>{text}</button></li>)}</ul></div>
          )}
          {!disabled && (
            <div className="flex flex-wrap items-center justify-end gap-2 sticky bottom-0 py-3 mt-2 bg-surface/95 dark:bg-night-bg/95 z-10">
              {me?.needs_cosign && <span className="text-caption muted me-auto">{t('will_need_cosign')}</span>}
              <button type="button" className="btn-secondary btn-md" title="Ctrl+S" onClick={() => save('draft')}>{t('save_draft')}</button>
              <ConfirmButton className="btn-primary btn-md" message={t('sign_confirm')} check={check} onConfirm={() => save('signed')}>{t('sign_note')}</ConfirmButton>
            </div>
          )}
        </div>
      </div>

      {dialog === 'carry' && (
        <Modal title={T('What should come along?', 'ننقل إيه معانا؟')} onClose={() => setDialog(null)} footer={<><button type="button" className="btn-secondary btn-md" onClick={() => setDialog(null)}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={doCarry}>{T('Copy', 'انقل')}</button></>}>
          <div className="space-y-2.5">{CARRY.map((c) => <Checkbox key={c[0]} label={nm(c)} checked={carry.includes(c[0])} onChange={(on) => setCarry(on ? [...carry, c[0]] : carry.filter((x) => x !== c[0]))} />)}</div>
          <p className="text-caption muted mt-3">{T('The safety screening is always asked again.', 'فحص العلامات التحذيرية بيتسأل من جديد كل مرة.')}</p>
        </Modal>
      )}
      {dialog === 'block' && <BlockDialog blocks={blocks} onAdd={addBlock} onClose={() => setDialog(null)} />}
      {dialog === 'profile' && (
        <Modal title={T('Ready profiles', 'بروفايلات جاهزة')} wide onClose={() => setDialog(null)}>
          <p className="text-body-s muted mb-3">{T('Adds suggested problems and goals. Nothing you wrote is removed.', 'بيضيف مشاكل وأهداف مقترحة، وما بيمسحش حاجة كتبتها.')}</p>
          <ul className="divide-y line">
            {[...care.filter((c) => c.kind === 'profile'), ...PROFILES].sort((x, y) => (y.region === a.x_region) - (x.region === a.x_region)).map((p) => (
              <li key={p.id || p.key}><button type="button" className="w-full text-start py-3 px-2 hover:bg-brand-50 dark:hover:bg-night-elevated rounded-field" onClick={() => applyProfile(p)}>
                <span className="text-label title">{p.name || (getLang() === 'ar' ? p.ar : p.en)}</span>{p.id && <span className="chip chip-brand ms-2">{T('Yours', 'بتاع المركز')}</span>}
                <span className="block text-caption muted">{(p.data?.problems || []).map((x) => x.problem).join('، ') || (p.problems || []).map((x) => T(x[0], x[1])).join('، ')}</span></button></li>
            ))}
          </ul>
        </Modal>
      )}
      {dialog === 'saveProfile' && <NameDialog title={T('Save as a clinic profile', 'احفظها كبروفايل للمركز')} initial={a.x_treating_dx} onSave={saveProfile} onClose={() => setDialog(null)} />}
    </div>
  );
}

export function NameDialog({ title, initial = '', onSave, onClose }) {
  const [v, setV] = useState(initial || '');
  return (
    <Modal title={title} onClose={onClose} footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" disabled={!v.trim()} onClick={() => onSave(v.trim().slice(0, 120))}>{t('save')}</button></>}>
      <Input label={T('Name', 'الاسم')} dir="auto" value={v} onChange={(e) => setV(e.target.value)} />
    </Modal>
  );
}
function BlockDialog({ blocks, onAdd, onClose }) {
  const [title, setTitle] = useState('');
  const left = BLOCKS.filter((b) => b[0] !== 'free' && !blocks.includes(b[0]));
  return (
    <Modal title={T('Add a section', 'أضف جزء')} onClose={onClose}>
      <div className="grid gap-2">{left.map((b) => <button key={b[0]} type="button" className="btn-secondary btn-md justify-start" onClick={() => onAdd(b[0])}><Plus size={16} />{nm(b)}</button>)}</div>
      <div className="flex gap-2 items-end mt-4"><Input className="flex-1" label={T('Or name your own section', 'أو سمّي جزء من عندك')} dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" className="btn-primary btn-md" disabled={!title.trim()} onClick={() => onAdd('free', title.trim())}>{t('add')}</button></div>
    </Modal>
  );
}

export function vitalsText(v = {}) {
  return [v.bp_sys && v.bp_dia && `${T('BP', 'الضغط')} ${v.bp_sys}/${v.bp_dia}`, v.pulse && `${T('pulse', 'النبض')} ${v.pulse}`, v.spo2 && `${T('oxygen', 'الأكسجين')} ${v.spo2}%`, v.weight && `${T('weight', 'الوزن')} ${v.weight} ${T('kg', 'كجم')}`, v.height && `${T('height', 'الطول')} ${v.height} ${T('cm', 'سم')}`, bmi(v) && `${T('BMI', 'كتلة الجسم')} ${bmi(v)}`].filter(Boolean).join(' · ');
}
export function templateSummary(schema, a) {
  const ar = getLang() === 'ar';
  return (schema?.sections || []).flatMap((s) => s.fields).map((f) => {
    const v = a[f.key];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null;
    const opt = (k) => { const o = (f.options || []).find((x) => x[0] === k); return o ? (ar ? o[2] : o[1]) : k; };
    return `${ar ? f.ar : f.en}: ${f.type === 'yesno' ? t(v ? 'yes' : 'no') : Array.isArray(v) ? v.map(opt).join('، ') : f.type === 'select' ? opt(v) : v}`;
  });
}
