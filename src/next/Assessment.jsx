// شيت التقييم الجديد. بيحفظ في نفس جدول التقييمات: الأجزاء الجديدة مفاتيحها بتبدأ بـ x_ جوه answers،
// فالتقييمات القديمة بتتفتح هنا عادي، والتقييمات الجديدة بتتفتح في الشاشة القديمة من غير ما تقع.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Lock, Plus, Trash2, Wand2, History, AlertTriangle } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { showVisitDone, visitOfNote } from '../lib/visits.js';
import { t, getLang } from '../lib/i18n.js';
import { personName, fmtDate, localDateOf, today, searchKey } from '../lib/format.js';
import { CONDITION_TYPES, conditionTypeLabel } from '../lib/labels.js';
import { PageHead, Empty, Input, Select, TextArea, PainScale, ConfirmButton, Modal, Rows, Checkbox, useToast, firstClick } from '../components/ui.jsx';
import { SafetyBanner, useAutosave, readAutosave, clearAutosave, ReviewComment, NoteHeader, CosignBar, TemplateFields, FUNCTIONAL_SCALES } from '../pages/Clinical.jsx';
import { Section, SectionNav, useSections, PhraseArea, CasePanel, Addenda, Chips, useSaveShortcut } from './parts.jsx';
import { HistoryFields, historyText, saveHistory } from './visit.jsx';
import { RomTable, StrengthTable, romSummary, strengthSummary } from './measuresTable.jsx';
import { hasResult, resultText, TestRow } from './guide/results.jsx';
import { useGuide, loadGuide } from './guide/use.js';
import PlaceCard, { countTests } from './guide/PlaceCard.jsx';
import TestHelp from './guide/Help.jsx';
import { REGIONS, GENERAL, regionName, SPINAL, TESTS, TEST_TYPES, testsOf, testOf, muscleOf, movementsOf, PAIN_TYPES, PAIN_PATTERNS, FUNCTIONS, FUNCTION_LEVELS, SPINE_LEVELS, SPINE_FINDINGS, GOAL_STATUS, PROFILES, zoneName, sideName, nm, T } from './catalog.js';

// لو الملف ما اتحمّلش (أول مرة من غير نت مثلًا) نرجع للخريطة السريعة بدل ما صفحة التقييم تقع.
const Body3D = lazy(() => import('./Body3D.jsx').catch(() => ({ default: NoModel })));
const BodyMap = lazy(() => import('./BodyMap.jsx'));
function NoModel({ onFail }) { useEffect(() => { onFail('load'); }, []); return null; } // eslint-disable-line react-hooks/exhaustive-deps
const GROUP_REGION = { Spine: 'back', Shoulder: 'shoulder', Knee: 'knee', Hip: 'hip', 'Foot and ankle': 'ankle', 'Elbow and hand': 'elbow' };
const groupOf = (r) => ({ neck: 'Spine', chest: 'Spine', wrist: 'Elbow and hand' })[r] || Object.keys(GROUP_REGION).find((k) => GROUP_REGION[k] === r);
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
export const painText = (p) => [p.role === 'source' && T('Suspected source', 'مصدر مشتبه فيه'), [painPlace(p), sideName(p.side)].filter(Boolean).join(' '), p.score != null ? `${p.score}/10` : '', (p.types || []).map((x) => pick(PAIN_TYPES, x)).join('، '), pick(PAIN_PATTERNS, p.pattern), p.spread ? T(`spreads to ${p.spread}`, `بيسمّع في ${p.spread}`) : ''].filter(Boolean).join(' · ');
export const testText = (x) => `${testName(x)}: ${resultText(testOf(x.region, x.key), x)}${x.note ? ` (${x.note})` : ''}`;

function Credits({ sex }) {
  return (
    <p className="text-caption muted">{T('Drag to turn, scroll or pinch to zoom, tap to choose.', 'اسحب عشان تلف، وقرّب بالعجلة أو بصباعين، واضغط عشان تختار.')} {T('Joint ligaments and menisci are schematic. Model: ', 'أربطة المفاصل والغضاريف الهلالية رسم تخطيطي. النموذج: ')}<a className="underline" href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noopener noreferrer"><bdi>BodyParts3D, © The Database Center for Life Science, CC BY 4.0</bdi></a>
      {sex === 'f' && <>{T('. Shaped on a female skeleton from ', '. ومضبوط على هيكل أنثى من ')}<a className="underline" href="https://humanatlas.io/3d-reference-library" target="_blank" rel="noopener noreferrer"><bdi>Human Reference Atlas, HuBMAP, CC BY 4.0</bdi></a>{T('; muscle size is estimated.', '، وحجم العضلات تقديري.')}</>}</p>
  );
}
const idOf = (p) => `${p.struct || p.zone}-${p.side || ''}`;
const painChip = (on) => `chip h-9 px-3 border max-w-full ${on ? 'chip-brand border-brand-600' : 'bg-white dark:bg-night-elevated line title'}`;
const isWide = () => window.matchMedia('(min-width: 1024px)').matches;

function Pains({ sheet, pains, setPains, region, side, sex, setSex, onRegion, regionGuess, claim, onHelp }) {
  const { disabled } = sheet;
  // آخر طريقة اختارها الأخصائي على الجهاز ده بتفضل زي ما هي
  const [mode, setModeState] = useState(() => { try { return localStorage.getItem('physiolize:bodymode') || '3d'; } catch { return '3d'; } });
  const [failed, setFailed] = useState(false);
  const setMode = (m) => { setModeState(m); try { localStorage.setItem('physiolize:bodymode', m); } catch { /* وضع خاص */ } };
  const three = mode === '3d' && !failed;
  // المكان المفتوح: ألم متعلّم، أو قطعة متختارة في الـ3D، أو منطقة كاملة. ومن غير اختيار: المنطقة اللي قدامه
  const [at, setAt] = useState(() => (pains.length ? { pain: idOf(pains.at(-1)) } : null));
  const [tab, setTab] = useState('problems');
  const [focus, setFocus] = useState(region || ''); const [view, setView] = useState(region ? { region } : null);
  const { guide, failed: noGuide, retry } = useGuide(!disabled);
  const body = useRef(null); const card = useRef(null); const both = useRef(null);
  const show = (el, block = 'start') => requestAnimationFrame(() => requestAnimationFrame(() => el.current?.scrollIntoView({ behavior: 'smooth', block })));
  // بعد الاختيار: على الشاشة الكبيرة الرسمة والكارت يبانوا كاملين جنب بعض، وعلى الموبايل ننزل للكارت
  const reveal = () => (isWide() ? show(both, 'nearest') : show(card));
  const pain = pains.find((p) => idOf(p) === at?.pain);
  const part = at?.part || (pain?.struct ? { k: pain.struct, s: pain.side || '', en: pain.en, ar: pain.ar, t: pain.kind } : null);
  const base = at?.region || (three && focus) || region;
  const place = part ? { struct: part.k, en: part.en, ar: part.ar } : pain ? { zone: pain.zone } : base ? { region: base } : null;
  const g = guide && place ? guide.guideOf(place) : null;
  // المنطقة اتغيّرت من بره (الأساسيات، أو نقل من تقييم قديم، أو أول مكان اتعلّم): الكاميرا تروح لها إلا لو في قطعة قدام الأخصائي
  const [seen, setSeen] = useState(region);
  if (region !== seen) { setSeen(region); if (region && region !== focus) { setFocus(region); if (!part) setView({ region }); } }
  const mark = (row) => {
    const next = { score: null, types: [], pattern: null, spread: '', ...row };
    if (!pains.some((p) => idOf(p) === idOf(next))) {
      setPains([...pains, next]);
      loadGuide().then((m) => row.zone !== 'abdomen' && claim(m.guideOf(row.zone ? { zone: row.zone } : { struct: row.struct })?.region)).catch(() => {});
    }
    setAt({ pain: idOf(next) });
  };
  const markPart = (p) => mark({ struct: p.k, en: p.en, ar: p.ar, kind: p.t, side: p.s, role: 'source' });
  const select = (p) => { setAt(!p ? null : pains.some((x) => idOf(x) === `${p.k}-${p.s || ''}`) ? { pain: `${p.k}-${p.s || ''}` } : { part: p }); if (p && isWide()) reveal(); };
  const open = (p) => { setAt({ pain: idOf(p) }); if (p.struct) setView({ part: { k: p.struct, s: p.side || '' } }); };
  const remove = () => { const left = pains.filter((p) => p !== pain); setPains(left); setAt(left.length ? { pain: idOf(left.at(-1)) } : null); };
  // أول منطقة الأخصائي يختارها بتتسجل لوحدها، حتى لو الملف كان مقترح غيرها. بعد كده التنقل فرجة بس، والتغيير بضغطة مقصودة
  const toRegion = (r) => { setFocus(r); setAt(r ? { region: r } : null); setView(r ? { region: r } : { whole: true }); if (r && !disabled && (!region || regionGuess)) onRegion(r); if (r) show(both, isWide() ? 'nearest' : 'start'); };
  // أول نتيجة أو مشكلة بتتسجل من مكان، والأخصائي لسه ما اختارش منطقة: منطقة المكان هي منطقة التقييم
  const first = (fn) => (...args) => { if (place?.zone !== 'abdomen') claim(g?.region); fn(...args); };
  const cardSheet = { ...sheet, setTest: first(sheet.setTest), setGrade: first(sheet.setGrade), setMove: first(sheet.setMove), toggleProblem: first(sheet.toggleProblem) };
  const alone = pains.length === 1 && pain === pains[0]; // اسمه مكتوب على الكارت أصلًا
  return (
    <div className="space-y-3">
      {failed && mode === '3d' && <p className="chip chip-warn whitespace-normal">{T('The 3D model could not open on this device, so here is the quick map.', 'النموذج ما اتفتحش على الجهاز ده، فدي الخريطة السريعة.')}</p>}
      <div ref={body} className="flex flex-wrap items-center gap-2 scroll-mt-16">
        <Chips label={T('Body view', 'شكل الجسم')} options={[['3d', '3D anatomy', 'نموذج 3D'], ['2d', 'Quick map', 'خريطة سريعة']]} value={three ? '3d' : '2d'} onChange={(v) => v && setMode(v)} />
        <Chips label={T('Figure', 'الجسم')} options={[['m', 'Male', 'ذكر'], ['f', 'Female', 'أنثى']]} value={sex} onChange={(v) => v && setSex(v)} />
        {!disabled && <span className="text-caption muted">{three ? T('Choose a region, or tap the exact muscle, bone or ligament.', 'اختار منطقة، أو اضغط على العضلة أو العظمة أو الرباط نفسه.') : T('Tap the area where the patient points.', 'اضغط على المكان اللي المريض بيشاور عليه.')}</span>}
      </div>
      <div ref={both} className="flex flex-col gap-3 lg:h-[calc(100vh-9.5rem)] lg:min-h-[32rem] lg:max-h-[50rem] scroll-mt-16 lg:scroll-mb-20">
        {three && <div className="tabs-scroll flex gap-1.5 overflow-x-auto" role="group" aria-label={T('Body region', 'منطقة الجسم')}>
          {[['', 'Whole body', 'الجسم كله'], ...REGIONS].map((r) => <button key={r[0]} type="button" className={`${painChip(focus === r[0])} shrink-0 lg:!px-2`} aria-pressed={focus === r[0]} onClick={() => toRegion(r[0])}>{nm(r)}</button>)}</div>}
        {!disabled && three && region && focus && focus !== region && <p role="note" className="rounded-field bg-warn-50 text-warn-700 dark:bg-[#3a2e12] dark:text-warn-100 px-3 py-2 text-body-s">{T(`This assessment is for: ${regionName(region)}.`, `التقييم متسجل على: ${regionName(region)}.`)} <button type="button" className="btn-secondary btn-sm ms-1" onClick={() => onRegion(focus)}>{T(`Make it ${regionName(focus)}`, `خليه ${regionName(focus)}`)}</button></p>}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:flex-1 lg:min-h-0">
        <div className="min-w-0 min-h-0 flex flex-col">
          <Suspense fallback={<p className="muted text-body-s" role="status">{three ? T('Loading the model…', 'النموذج بيتحمّل…') : T('Loading…', 'بيتحمّل…')}</p>}>
            {three ? <Body3D sex={sex} pains={pains} sel={part} onSel={select} view={view} focus={focus} side={side} disabled={disabled} onFail={() => setFailed(true)} onMark={markPart}
              info={!disabled && g ? `${T('Problems', 'المشاكل')} ${g.problems.length} · ${T('Tests', 'الاختبارات')} ${countTests(g)}` : ''} onInfo={() => show(card)} />
              : <BodyMap sex={sex} pains={pains} open={pain ? idOf(pain) : ''} onPick={(zone, sd) => { mark({ zone, side: sd }); reveal(); }} disabled={disabled} />}
          </Suspense>
        </div>
        {disabled ? (
          <ul className="space-y-2 min-w-0 lg:overflow-y-auto">{pains.length ? pains.map((p) => <li key={idOf(p)} className="rounded-field border line px-3 py-2 text-body-s">{painText(p)}</li>) : <li className="muted text-body-s">{T('Nothing marked', 'مفيش حاجة متعلّمة')}</li>}</ul>
        ) : (
          <div ref={card} className="min-w-0 min-h-0 flex flex-col gap-2.5 scroll-mt-16">
            {pains.length > 0 && !alone && <div className="tabs-scroll flex gap-1.5 overflow-x-auto shrink-0" role="group" aria-label={T('Marked places', 'الأماكن المتعلّمة')}>
              {pains.map((p) => <button key={idOf(p)} type="button" aria-pressed={p === pain} className={`${painChip(p === pain)} shrink-0`} onClick={() => open(p)}>{[painPlace(p), sideName(p.side)].filter(Boolean).join(' · ')}{p.score != null && <b className="tabular">{p.score}/10</b>}</button>)}</div>}
            {g ? <PlaceCard key={place.struct || place.zone || place.region} place={place} side={part ? part.s : pain?.side} pain={pain} guide={guide} sheet={cardSheet} tab={tab} setTab={setTab} onHelp={onHelp} onMap={() => show(body)} onRemove={remove}
              onMark={part ? () => markPart(part) : null} onPain={(patch) => setPains(pains.map((p) => (p === pain ? { ...p, ...patch } : p)))} />
              : noGuide ? <div className="rounded-field border line p-4 space-y-3"><p className="text-body-s">{T('The problems and tests need a connection the first time.', 'المشاكل والاختبارات محتاجة نت أول مرة.')}</p><button type="button" className="btn-secondary btn-sm" onClick={retry}>{T('Try again', 'جرّب تاني')}</button></div>
                : <div className="rounded-field border border-dashed line p-5 text-center text-body-s muted flex-1 lg:pt-14">{place ? T('Loading…', 'بيتحمّل…') : T('Choose a place on the body. Its problems and tests appear here.', 'اختار مكان من الرسمة، وهتظهر هنا كل مشاكله واختباراته.')}</div>}
          </div>
        )}
      </div>
      </div>
      {three && <Credits sex={sex} />}
    </div>
  );
}

// الأرقام بتتحفظ أرقام، واللي اتكتب منه نصه («-» أو «12.») بيتظبط أو بيتشال
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const tidy = (x) => { const u = testOf(x.region, x.key)?.[6]; return u && u !== 'mas' ? { ...x, R: num(x.R), L: num(x.L) } : x; };
const testName = (x) => { const d = testOf(x.region, x.key); return d ? d[1] : x.name; };
function SpecialTests({ sheet, region, onHelp }) {
  const { disabled, tests } = sheet;
  const [q, setQ] = useState(''); const [type, setType] = useState('');
  const [other, setOther] = useState('');
  const line = (x) => { const d = testOf(x.region, x.key); return { key: `${x.region}.${x.key || x.name}`, id: d ? `${x.region}.${x.key}` : null, own: d ? null : x, type: d?.[5], region: x.region, text: d ? `${d[1]} ${d[2]} ${d[3]}` : x.name }; };
  const here = [...tests.filter((x) => (x.region !== region && x.region !== 'general') || !testOf(x.region, x.key)).map(line), ...testsOf(region).map((d) => line({ region, key: d[0] }))];
  const general = testsOf('general').map((d) => line({ region: 'general', key: d[0] }));
  // البحث بالاسم بيدوّر في اختبارات الجسم كله، والمنطقة دي الأول
  const s = searchKey(q).trim(); const seen = new Set(here.map((x) => x.key));
  const all = s ? [...here, ...Object.keys(TESTS).flatMap((r) => TESTS[r].map((d) => line({ region: r, key: d[0] }))).filter((x) => !seen.has(x.key))].filter((x) => searchKey(x.text).includes(s)).slice(0, 40)
    : type === 'general' ? general : [...here, ...general.filter((x) => tests.some((y) => y.region === 'general' && `general.${y.key}` === x.key && hasResult(y)))].filter((x) => !type || x.type === type);
  const shown = disabled ? tests.filter(hasResult).map(line) : all;
  const kinds = TEST_TYPES.map((k) => [k[0], nm(k), here.filter((x) => x.type === k[0]).length]).filter((k) => k[2]);
  return (
    <div className="space-y-2">
      {!disabled && <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Search any test by name', 'ابحث عن أي اختبار بالاسم')} aria-label={T('Search any test by name', 'ابحث عن أي اختبار بالاسم')} />}
      {!disabled && !s && <div className="flex flex-wrap gap-1.5" role="group" aria-label={T('Kind of test', 'نوع الاختبار')}>
        {[...(region ? [['', T('All', 'الكل'), here.length], ...kinds] : []), ['general', nm(GENERAL), general.length]].map((k) => <button key={k[0]} type="button" aria-pressed={type === k[0]} className={painChip(type === k[0])} onClick={() => setType(k[0])}>{k[1]}<span className="tabular opacity-70">{k[2]}</span></button>)}</div>}
      {!disabled && !region && !s && type !== 'general' && <p className="muted text-body-s">{T('Choose the body region first and its tests appear here.', 'اختار منطقة الجسم الأول، واختباراتها هتظهر هنا.')}</p>}
      <ul className="divide-y line sm:grid sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
        {shown.map((x) => <TestRow key={x.key} id={x.id} own={x.own} sheet={sheet} onHelp={disabled ? null : onHelp} where={x.id && x.region !== region ? regionName(x.region) : ''} />)}
      </ul>
      {s && !shown.length && <p className="muted text-body-s">{t('no_results')}</p>}
      {!disabled && (
        <div className="flex gap-2 pt-1">
          <input className="field" value={other} placeholder={T('A test not in the list', 'اختبار مش في القايمة')} aria-label={T('A test not in the list', 'اختبار مش في القايمة')} onChange={(e) => setOther(e.target.value)} />
          <button type="button" className="btn-secondary btn-md" disabled={!other.trim() || tests.some((x) => x.region === 'other' && x.name === other.trim())} onClick={() => { sheet.setTest({ region: 'other', name: other.trim() }, {}); setOther(''); setQ(''); setType(''); }}>{t('add')}</button>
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
      {!disabled && <Chips label={T('Finding', 'اللي لقيته')} options={SPINE_FINDINGS} value={f} onChange={(v) => v && setF(v)} />}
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
const CARRY = [['history', 'Complaint and history', 'الشكوى والتاريخ'], ['pain', 'Pain places', 'أماكن الألم'], ['tests', 'Tests', 'الاختبارات'], ['problems', 'Problems and goals', 'المشاكل والأهداف'], ['plan', 'Plan', 'الخطة'], ['function', 'Daily function', 'الوظيفة اليومية']];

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
  const [dialog, setDialog] = useState(null); const [help, setHelp] = useState(null);
  const [carry, setCarry] = useState(['history', 'pain', 'problems', 'function']);
  useAutosave(draftKey, f, !disabled);
  const a = f.answers || {};
  // الرسمة على حسب نوع المريض، والأخصائي يقدر يغيّرها
  const [bodyPick, setBody] = useState(null);
  const caseId = (existing ? existing.case_id : params.get('case') || appt?.case_id) || '';
  const sex = bodyPick || a.x_body || (patient?.gender === 'female' ? 'f' : 'm');
  // المنطقة اللي جاية من ملف المريض اقتراح بس، لحد ما الأخصائي يختار بنفسه
  const [regionPicked, setRegionPicked] = useState(!!existing || (!!a.x_region && a.x_region !== GROUP_REGION[patient?.condition_group]));
  const setA = (patch) => setF((s) => ({ ...s, answers: { ...(s.answers || {}), ...(typeof patch === 'function' ? patch(s.answers || {}) : patch) } }));
  const picked = useRef(regionPicked);
  const pickRegion = (r) => { picked.current = true; setRegionPicked(true); setA({ x_region: r }); };
  // المكان اللي اتعلّم بيحدد المنطقة لوحده، لو الأخصائي لسه ما اختارهاش
  const claim = (r) => { if (r && !picked.current && REGIONS.some((x) => x[0] === r)) pickRegion(r); };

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
  // نفس النتايج بتتكتب من كارت المكان، ومن الجداول اللي تحت، ومن شباك الفيديو
  const sheet = {
    disabled, tests: a.x_tests || [], strength: f.strength || [], rom: f.rom || [], problems: a.x_problems || [], dx: (a.x_treating_dx || '').split(' + '),
    prev: { tests: pa.x_tests || [], strength: prev?.strength || [], rom: prev?.rom || [] }, go: (id) => sec.go(id),
    setTest: (x, patch) => setA((s) => { const list = s.x_tests || []; const cur = list.find((y) => y.region === x.region && y.key === x.key && y.name === x.name); return { x_tests: cur ? list.map((y) => (y === cur ? { ...y, ...patch } : y)) : [...list, { ...x, ...patch }] }; }),
    setGrade: (k, side, grade) => setF((s) => { const rows = s.strength || []; const hit = (r) => r.k === k && (r.side || '') === side; return { ...s, strength: rows.some(hit) ? rows.map((r) => (hit(r) ? { ...r, grade } : r)) : [...rows, { k, muscle: nm(muscleOf(k)), side, grade }] }; }),
    setMove: (k, side, active) => setF((s) => {
      const rows = s.rom || []; const hit = (r) => r.k === k && (r.side || '') === side; const [reg, mv] = k.split('.'); const { m } = movementsOf(reg).find((x) => x.m[0] === mv);
      return { ...s, rom: rows.some(hit) ? rows.map((r) => (hit(r) ? { ...r, active } : r)) : [...rows, { k, joint: regionName(reg), movement: nm(m), side, normal: m[3], active }] };
    }),
    toggleProblem: (k, problem, side) => {
      const list = a.x_problems || []; const hit = list.filter((x) => x.k === k && (!side || !x.side || x.side === side)); const goal = (x) => (x.goals || []).some((y) => y.text?.trim());
      if (hit.some(goal)) { toast(T('It has a goal written. Remove it from Problems and goals.', 'ليها هدف مكتوب. شيلها من «المشاكل والأهداف».'), 'bad'); return; }
      setA({ x_problems: hit.length ? list.filter((x) => !hit.includes(x)) : [...list.filter((x) => x.problem?.trim() || goal(x)), { k, ...(side ? { side } : {}), problem, goals: [{ text: '', weeks: null, status: 'open' }] }] });
    },
    toggleDx: (text) => setA((s) => { const have = (s.x_treating_dx || '').split(' + ').map((x) => x.trim()).filter(Boolean); return { x_treating_dx: (have.includes(text) ? have.filter((x) => x !== text) : [...have, text]).join(' + ') }; }),
  };
  const legacyScores = (f.functional_scores || []).length > 0;
  const showGoalsText = !(a.x_problems || []).length && !!f.goals;

  const sections = [
    { id: 'basics', title: T('The basics', 'الأساسيات'), done: !!a.x_region, summary: [regionName(a.x_region) && `${T('Region', 'المنطقة')}: ${regionName(a.x_region)}${a.x_side ? ` · ${sideName(a.x_side)}` : ''}`, a.x_medical_dx && `${T('Medical diagnosis', 'التشخيص الطبي')}: ${a.x_medical_dx}`, a.x_treating_dx && `${T('Physiotherapy diagnosis', 'تشخيص العلاج الطبيعي')}: ${a.x_treating_dx}`, a.x_patient_goal && `${T('Patient\'s goal', 'هدف المريض')}: ${a.x_patient_goal}`] },
    !disabled && { id: 'history', title: T('Medical history', 'التاريخ المرضي'), done: historyText({ ...history, ...f.hist }).some(Boolean), summary: historyText({ ...history, ...f.hist }) },
    { id: 'pain', title: T('Pain and body map', 'الألم وخريطة الجسم (3D)'), done: f.pain_score != null || (a.x_pains || []).length > 0, summary: [f.pain_score != null && `${t('pain_score')}: ${f.pain_score}/10`, ...(a.x_pains || []).map(painText)] },
    { id: 'template', title: conditionTypeLabel(f.condition_type), done: (a.red_flags || []).length > 0, summary: templateSummary(template?.schema, a) },
    has('function') && { id: 'function', title: T('Daily function', 'الوظيفة اليومية'), done: Object.values(a.x_function || {}).some((v) => v?.now), summary: FUNCTIONS.filter((x) => a.x_function?.[x[0]]?.now || a.x_function?.[x[0]]?.before).map((x) => { const v = a.x_function[x[0]]; return `${nm(x)}: ${v.before ? `${pick(FUNCTION_LEVELS, v.before)}${ARROW()}` : ''}${pick(FUNCTION_LEVELS, v.now) || '—'}`; }) },
    has('vitals') && { id: 'vitals', title: T('Vital signs', 'العلامات الحيوية'), done: Object.values(a.x_vitals || {}).some((v) => v != null), summary: [vitalsText(a.x_vitals)] },
    { id: 'tests', title: T('Tests', 'الاختبارات'), done: (a.x_tests || []).some(hasResult), summary: (a.x_tests || []).filter(hasResult).map(testText) },
    has('spine') && { id: 'spine', title: T('Spine levels', 'مستويات العمود الفقري'), done: Object.values(a.x_spine || {}).some((v) => v.length), summary: Object.entries(a.x_spine || {}).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.map((x) => pick(SPINE_FINDINGS, x)).join(' + ')}`) },
    { id: 'rom', title: t('rom'), done: (f.rom || []).some((r) => r.active != null || r.passive != null), summary: romSummary(f.rom) },
    { id: 'strength', title: t('strength'), done: (f.strength || []).some((r) => r.grade != null), summary: strengthSummary(f.strength) },
    (has('scores') || legacyScores) && { id: 'scores', title: t('functional_scores'), done: legacyScores, summary: (f.functional_scores || []).filter((r) => r.scale).map((r) => `${r.scale}: ${r.score ?? '—'}${r.max ? `/${r.max}` : ''}`) },
    ...frees.map((x, i) => ({ id: `free${i}`, title: x.title, free: i, done: !!x.text?.trim(), summary: [x.text] })),
    { id: 'problems', title: T('Problems and goals', 'المشاكل والأهداف'), done: (a.x_problems || []).some((p) => p.problem?.trim()) || !!f.goals, summary: (a.x_problems || []).length ? (a.x_problems || []).filter((p) => p.problem).map((p) => [p.problem, (p.goals || []).filter((g) => g.text).map((g) => `${g.text} (${pick(GOAL_STATUS, g.status || 'open')})`).join('، ')].filter(Boolean).join(ARROW())) : [f.goals] },
    { id: 'plan', title: t('plan'), done: !!f.plan?.trim(), summary: [f.plan] },
  ].filter(Boolean);
  // وانت شغّال: المجسم أول حاجة قدامك. وانت بتقرا: الترتيب العادي
  if (!disabled) sections.unshift(...sections.splice(sections.findIndex((s) => s.id === 'pain'), 1));
  const sec = useSections(disabled ? [] : ['basics', 'history', 'pain', 'template']);

  const save = (status) => {
    if (disabled || !firstClick('assessment')) return;
    clearAutosave(draftKey);
    const problems = (a.x_problems || []).map((p) => ({ ...p, goals: (p.goals || []).filter((g) => g.text?.trim()) })).filter((p) => p.problem?.trim() || p.goals.length);
    const answers = { ...a, x_problems: problems, x_tests: (a.x_tests || []).map(tidy).filter((x) => hasResult(x) || x.note) };
    const row = {
      patient_id: patient.id, template_id: template?.id || null, condition_type: f.condition_type, assessed_on: f.assessed_on, pain_score: f.pain_score, answers,
      rom: (f.rom || []).map((r) => ({ ...r, active: num(r.active), passive: num(r.passive) })).filter((r) => (r.joint || r.movement) && (r.active != null || r.passive != null)), strength: (f.strength || []).filter((r) => r.muscle && r.grade != null && r.grade !== ''),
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
    if (status === 'signed') {
      // التقييم مالوش خانة ميعاد، فالميعاد اللي اتفتح منه بيتقفل بالاسم. غير كده السيرفر بيلاقيه باليوم.
      if (visit && ['scheduled', 'checked_in'].includes(visit.status) && (visit.therapist_id === me?.id || can('schedule.edit'))) sync.rpc('my_visit', { p_id: visit.id, p_step: 'finish' }, { table: 'appointments', id: visit.id, local: { status: 'completed' } });
      else showVisitDone(visitOfNote({ patientId: patient.id, authorId: me?.id, day: f.assessed_on }));
    }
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
    picked.current = true; setRegionPicked(true);
    setF((s) => ({ ...s, condition_type: prev.condition_type || s.condition_type, plan: c('plan') ? prev.plan || '' : s.plan, answers: { ...s.answers, x_reassess_of: prev.id, x_region: pa.x_region || s.answers?.x_region, x_side: pa.x_side || null,
      ...(c('history') ? { ...tpl, x_medical_dx: pa.x_medical_dx || s.answers?.x_medical_dx, x_treating_dx: pa.x_treating_dx || '', x_patient_goal: pa.x_patient_goal || '' } : {}),
      ...(c('pain') ? { x_pains: (pa.x_pains || []).map((p) => ({ ...p, score: null })) } : {}), ...(c('tests') ? { x_tests: (pa.x_tests || []).filter((x) => !testOf(x.region, x.key)?.[6]) } : {}), ...(c('problems') ? { x_problems: pa.x_problems || [] } : {}),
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
        <Pains pains={a.x_pains || []} setPains={(v) => setA({ x_pains: v, ...(!a.x_side && v.length > (a.x_pains || []).length && ['R', 'L'].includes(v.at(-1)?.side) ? { x_side: v.at(-1).side } : {}) })} onRegion={pickRegion} regionGuess={!regionPicked} claim={claim} sheet={sheet} onHelp={setHelp} region={a.x_region} side={a.x_side}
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
    tests: () => <SpecialTests sheet={sheet} region={a.x_region} onHelp={setHelp} />,
    spine: () => <>{dropBtn('spine')}<Spine region={SPINAL.includes(a.x_region) ? a.x_region : null} value={a.x_spine || {}} set={(v) => setA({ x_spine: v })} disabled={disabled} /></>,
    rom: () => <RomTable rows={f.rom} setRows={(r) => setF({ ...f, rom: r })} region={a.x_region} previous={prev?.rom} disabled={disabled} onHelp={setHelp} />,
    strength: () => <StrengthTable rows={f.strength} setRows={(r) => setF({ ...f, strength: r })} region={a.x_region} previous={prev?.strength} disabled={disabled} onHelp={setHelp} />,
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
      {!editable && <p className="chip chip-grey mb-4 whitespace-normal"><Lock size={14} />{t('signed_locked_add')}</p>}
      {existing && <Addenda table="assessments" note={existing} />}
      <div className="flex flex-col xl:flex-row-reverse gap-x-5 items-stretch xl:items-start">
        <CasePanel caseId={caseId} patient={patient} />
        <div className="flex-1 min-w-0 max-w-5xl">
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
            <div className="flex flex-wrap items-center justify-end gap-2 sticky bar-bottom py-3 mt-2 bg-surface/95 dark:bg-night-bg/95 z-10">
              {me?.needs_cosign && <span className="text-caption muted me-auto">{t('will_need_cosign')}</span>}
              <button type="button" className="btn-secondary btn-md" title="Ctrl+S" onClick={() => save('draft')}>{t('save_draft')}</button>
              <ConfirmButton className="btn-primary btn-md" message={t('sign_confirm')} check={check} onConfirm={() => save('signed')}>{t('sign_note')}</ConfirmButton>
            </div>
          )}
        </div>
      </div>

      {help && <TestHelp key={help} id={help} sheet={sheet} onClose={() => setHelp(null)} />}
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
