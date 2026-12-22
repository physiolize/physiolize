import { searchKey } from './format.js';
import { nextOn } from './flags.js';

// Standardised outcome measures.
//
// A measure earns its place here only if its wording may be reproduced freely.
// An instrument whose author requires permission is absent, and nothing of ours
// stands in for it: a reworded lookalike would carry none of the published
// evidence that gives a score its meaning, while looking as if it did.
//
// `items: null` marks a measure whose licence is clear but whose official
// wording is not yet transcribed. The app lists it as pending rather than
// offering an approximation.

export const MEASURE_KINDS = { QUESTIONNAIRE: 'questionnaire', QUANTITY: 'quantity' };

// Lower score is better unless `higherIsBetter`.
export const MEASURES = {
  // --- Questionnaires -------------------------------------------------------

  nprs: {
    kind: MEASURE_KINDS.QUESTIONNAIRE,
    name_en: 'Numeric Pain Rating Scale',
    name_ar: 'مقياس الألم الرقمي',
    short: 'NPRS',
    min: 0,
    max: 10,
    // a single 0-10 rating, so there is no item wording to license
    items: [{ key: 'pain', min: 0, max: 10,
      prompt_en: 'Rate your pain over the past 24 hours',
      prompt_ar: 'قيّم ألمك خلال آخر ٢٤ ساعة',
      anchor_low_en: 'No pain', anchor_low_ar: 'لا ألم',
      anchor_high_en: 'Worst pain imaginable', anchor_high_ar: 'أسوأ ألم يمكن تخيله' }],
    score: (a) => a.pain ?? null,
    change: { meaningful: 2, note_en: 'A change of about 2 points is usually meaningful.',
      note_ar: 'تغيّر حوالي درجتين يُعتبر عادةً ذا دلالة.' },
    conditions: ['*'],
    licence: 'free',
  },

  rmdq: {
    kind: MEASURE_KINDS.QUESTIONNAIRE,
    name_en: 'Roland-Morris Disability Questionnaire',
    name_ar: 'استبيان رولاند-موريس للإعاقة',
    short: 'RMDQ',
    min: 0,
    max: 24,
    items: null, // awaiting the official wording from rmdq.org (EN + validated AR)
    // one point per statement ticked
    score: (a) => Object.values(a).filter(Boolean).length,
    change: { meaningful: 5, percent: 30,
      note_en: 'Improvement of 5 points, or 30% from baseline, is considered meaningful.',
      note_ar: 'تحسّن ٥ درجات، أو ٣٠٪ من القياس الأول، يُعتبر ذا دلالة.' },
    conditions: ['low_back'],
    licence: 'public-domain',
    source: 'rmdq.org',
  },

  spadi: {
    kind: MEASURE_KINDS.QUESTIONNAIRE,
    name_en: 'Shoulder Pain and Disability Index',
    name_ar: 'مؤشر ألم وإعاقة الكتف',
    short: 'SPADI',
    min: 0,
    max: 100,
    items: null, // awaiting the official wording (5 pain + 8 disability, each 0-10)
    subscales: ['pain', 'disability'],
    // each subscale is averaged to a percentage, then the two are averaged
    score: (a, def) => {
      if (!def.items) return null;
      const part = (name) => {
        const rows = def.items.filter((i) => i.subscale === name)
          .map((i) => a[i.key]).filter((v) => v != null);
        return rows.length ? (rows.reduce((s, v) => s + v, 0) / (rows.length * 10)) * 100 : null;
      };
      const p = part('pain'), d = part('disability');
      const got = [p, d].filter((v) => v != null);
      return got.length ? got.reduce((s, v) => s + v, 0) / got.length : null;
    },
    change: { meaningful: 13,
      note_en: 'A change under about 13 points may be measurement error.',
      note_ar: 'التغيّر الأقل من حوالي ١٣ درجة قد يكون خطأ قياس.' },
    conditions: ['shoulder'],
    licence: 'free',
  },

  // --- Measured quantities --------------------------------------------------
  // Ours, not anyone's instrument: ordinary clinical readings a therapist takes.

  rom: {
    kind: MEASURE_KINDS.QUANTITY,
    name_en: 'Range of motion', name_ar: 'مدى الحركة',
    short: 'ROM', unit_en: 'degrees', unit_ar: 'درجة',
    higherIsBetter: true,
    fields: ['joint', 'movement', 'side'],
    min: 0, max: 180,
    conditions: ['*'],
    licence: 'free',
  },

  mmt: {
    kind: MEASURE_KINDS.QUANTITY,
    name_en: 'Manual muscle strength', name_ar: 'قوة العضلة اليدوية',
    short: 'MMT', unit_en: 'grade 0-5', unit_ar: 'درجة ٠-٥',
    higherIsBetter: true,
    fields: ['muscle', 'side'],
    min: 0, max: 5, step: 0.5,
    conditions: ['*'],
    licence: 'free',
  },

  walk_distance: {
    kind: MEASURE_KINDS.QUANTITY,
    name_en: 'Walking distance', name_ar: 'مسافة المشي',
    short: 'Walk', unit_en: 'metres', unit_ar: 'متر',
    higherIsBetter: true,
    fields: ['aid'],
    min: 0, max: 5000,
    conditions: ['*'],
    licence: 'free',
  },

  reps: {
    kind: MEASURE_KINDS.QUANTITY,
    name_en: 'Repetitions to fatigue', name_ar: 'عدد التكرارات حتى التعب',
    short: 'Reps', unit_en: 'repetitions', unit_ar: 'تكرار',
    higherIsBetter: true,
    fields: ['exercise'],
    min: 0, max: 200,
    conditions: ['*'],
    licence: 'free',
  },
};

// اختبارات أداء بالساعة أو العدّ. بتظهر مع مساحة الشغل الجديدة بس.
// مفيش هنا «حد التغير المهم» لأنه بيختلف من حالة لحالة، فالشاشة بتعرض الرقم من غير حكم من عندنا.
const PERFORMANCE = {
  tug: { name_en: 'Timed Up and Go', name_ar: 'القيام والمشي 3 متر والرجوع', short: 'TUG', unit_en: 'seconds', unit_ar: 'ثانية', max: 300, step: 0.1 },
  chair_stand_30: { name_en: '30-second chair stand', name_ar: 'القيام من الكرسي في 30 ثانية', short: '30s CST', unit_en: 'times', unit_ar: 'مرة', max: 60, higherIsBetter: true },
  walk_6min: { name_en: '6-minute walk', name_ar: 'المشي 6 دقايق', short: '6MWT', unit_en: 'metres', unit_ar: 'متر', max: 1200, higherIsBetter: true, fields: ['aid'] },
  single_leg_stance: { name_en: 'Single leg stance', name_ar: 'الوقوف على رجل واحدة', short: 'SLS', unit_en: 'seconds', unit_ar: 'ثانية', max: 180, higherIsBetter: true, fields: ['side'] },
};
if (nextOn()) {
  for (const [code, def] of Object.entries(PERFORMANCE)) MEASURES[code] = { kind: MEASURE_KINDS.QUANTITY, min: 0, conditions: ['*'], licence: 'free', ...def };
}

/** The measures worth offering for a condition, best match first. */
export function measuresFor(conditionType) {
  const specific = [], general = [];
  for (const [code, def] of Object.entries(MEASURES)) {
    if (def.conditions.includes(conditionType)) specific.push(code);
    else if (def.conditions.includes('*')) general.push(code);
  }
  return [...specific, ...general];
}

/** True when the measure is licensed but its official wording is not in yet. */
export function isPending(code) {
  const def = MEASURES[code];
  return def?.kind === MEASURE_KINDS.QUESTIONNAIRE && def.items === null;
}

/** Score one taking, or null when it cannot be scored. */
export function scoreOf(code, answers) {
  const def = MEASURES[code];
  if (!def || typeof def.score !== 'function') return null;
  try { return def.score(answers || {}, def); } catch { return null; }
}

/**
 * Whether a change between two takings is big enough to mean something.
 * Returns 'better', 'worse' or 'unclear' — never a bare arrow, because a
 * movement smaller than the instrument's own error is not improvement.
 */
export function readChange(code, from, to) {
  const def = MEASURES[code];
  if (!def || from == null || to == null) return 'unclear';
  const diff = to - from;
  const gain = def.higherIsBetter ? diff : -diff;
  const bar = def.change?.meaningful;
  if (bar == null) return gain > 0 ? 'better' : gain < 0 ? 'worse' : 'unclear';
  const pct = def.change?.percent;
  const byPercent = pct && from !== 0 && (Math.abs(diff) / Math.abs(from)) * 100 >= pct;
  if (Math.abs(gain) < bar && !byPercent) return 'unclear';
  return gain > 0 ? 'better' : 'worse';
}

// اللي بيميّز قياس عن قياس من نفس النوع: ثني الركبة اليمين غير الكتف الشمال،
// ولو اتجمعوا في خط واحد هيبان تحسّن أو تدهور ما حصلش.
// المقارنة بتتجاهل فروق كتابة العربي (همزات، تاء مربوطة، مسافات).
export function seriesOf(m) {
  const def = MEASURES[m.measure_code];
  const parts = (def?.fields || []).map((f) => String(m.detail?.[f] ?? '').trim().replace(/\s+/g, ' '));
  return { key: [m.measure_code, ...parts.map(searchKey)].join('|'), label: parts.filter(Boolean).join(' · ') };
}

