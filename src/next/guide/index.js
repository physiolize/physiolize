// دليل المكان: من منطقة في الخريطة، أو قطعة في الـ3D، أو منطقة كاملة، لمشاكلها واختباراتها.
// الملف ده ومعاه المحتوى بيتحمّل لوحده وقت ما الأخصائي يختار مكان، وبيفضل محفوظ على الجهاز فبيشتغل من غير نت (الفيديو بس اللي محتاج نت).
import { TESTS, TEST_TYPES, testOf, muscleOf, movementsOf, regionName, zoneName, nm, T } from '../catalog.js';
import { HOW, ROM_VIDEO } from './tests.js';
import { MMT_HOW, GRADES, GRADE_VIDEO } from './muscles.js';
import { PROBLEMS, PROBLEM_TYPES, RED } from './problems.js';
import { ZONE_GUIDE, REGION_ZONES, PART_MUSCLE, PART_GUIDE, NOT_MUSCLE } from './places.js';
import { CHANNEL } from './videos.js';

export { PROBLEM_TYPES, GRADES };
const uniq = (list) => [...new Set(list)];
const KINDS = PROBLEM_TYPES.map((t) => t[0]);
const known = (k) => { const p = PROBLEMS[k]; return { k, type: p[0], en: p[1], ar: p[2], sign: [p[3], p[4]], tests: p[5], refer: !!p[6] }; };
// المشاكل اللي أي عضلة ممكن يبقى عندها، باسم القطعة نفسها
const COMMON = [
  ['weak', 'Weak', 'ضعف', 'Below 5/5, or weaker than the other side.', 'أقل من 5/5، أو أضعف من الناحية التانية.'],
  ['tight', 'Tight', 'شد أو قصر', 'Pulls at the end of the movement, shorter than the other side.', 'بتشد في آخر الحركة، وأقصر من الناحية التانية.'],
  ['strain', 'Strain:', 'تمزق أو إجهاد', 'Sudden pain; hurts to press, to work and to stretch.', 'ألم مفاجئ، وبيوجع بالضغط ومع الشغل ومع الشد.'],
  ['trig', 'Trigger points:', 'نقط شد مؤلمة في', 'A tight band; pressing it sends pain somewhere else.', 'حزمة مشدودة، والضغط عليها بيسمّع في مكان تاني.'],
];
const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const byKind = (list) => list.slice().sort((a, b) => KINDS.indexOf(a.type) - KINDS.indexOf(b.type));
const testsFrom = (problems, extra = [], muscles = []) => {
  const all = uniq([...problems.flatMap((p) => p.tests), ...extra, ...muscles.map((m) => `#${m}`)]);
  return { tests: all.filter((x) => x[0] !== '#'), muscles: all.filter((x) => x[0] === '#').map((x) => x.slice(1)) };
};

function muscleGuide(part, key) {
  const how = MMT_HOW[key]; const m = muscleOf(key); const name = [part.en || m[1], part.ar || m[2]];
  const length = how[5]; const skip = how[7].split(' '); const real = !NOT_MUSCLE.includes(part.struct);
  const common = !real ? [] : COMMON.filter((c) => !skip.includes(c[0])).map((c) => ({
    k: `${c[0]}@${part.struct || key}`, type: 'm', en: `${c[1]} ${lower(name[0])}`, ar: `${c[2]} ${name[1]}`, sign: [c[3], c[4]], refer: false,
    tests: c[0] === 'weak' ? [`#${key}`] : c[0] === 'tight' ? [length].filter(Boolean) : c[0] === 'strain' ? [`#${key}`, length].filter(Boolean) : [`#${key}`],
  }));
  const problems = [...common, ...byKind(how[6].map(known))];
  return { region: m[4], red: RED[redOf(m[4])], nerve: [how[0], how[1]], problems, ...testsFrom(problems, [length].filter(Boolean), [key]) };
}
const redOf = (r) => (r === 'wrist' || r === 'elbow' || RED[r] ? r : 'back');

/** place: { zone } أو { struct, en, ar } أو { region } */
export function guideOf(place) {
  if (!place) return null;
  if (place.struct) {
    const mus = PART_MUSCLE[place.struct]; if (mus) return muscleGuide(place, mus);
    const g = PART_GUIDE[place.struct]; if (!g) return null;
    const problems = byKind(g.p.map(known));
    return { region: g.r, red: RED[redOf(g.r)], problems, ...testsFrom(problems, g.t) };
  }
  const zones = place.zone ? [place.zone] : REGION_ZONES[place.region] || [];
  const gs = zones.map((z) => ZONE_GUIDE[z]).filter(Boolean); if (!gs.length) return null;
  const problems = byKind(uniq(gs.flatMap((g) => g.p)).map(known));
  return { region: place.region || gs[0].r, red: RED[gs[0].red], problems, ...testsFrom(problems, gs.flatMap((g) => g.t), gs.flatMap((g) => g.m)) };
}

export const problemName = (p) => T(p.en, p.ar);
/** المكان بالاسم، لأي نوع */
export const placeName = (p) => (p.struct ? T(p.en, p.ar) : p.zone ? zoneName(p.zone) : regionName(p.region));

/** اختبارات مرتبة في مجموعات: [{ type, label, items }] */
export function groupTests(refs, here) {
  const rows = refs.map((ref) => { const [region, key] = ref.split('.'); return { ref, region, key, def: testOf(region, key) }; }).filter((x) => x.def);
  // اختبارات المنطقة نفسها الأول وبترتيبها (الأشهر فوق)، وبعدها اللي من مناطق جنبها
  const at = (x) => (x.region === here ? 0 : x.region === 'general' ? 2000 : 1000) + TESTS[x.region].indexOf(x.def);
  rows.sort((a, b) => at(a) - at(b));
  return TEST_TYPES.map((t) => ({ type: t[0], label: nm(t), items: rows.filter((x) => x.def[5] === t[0]) })).filter((g) => g.items.length);
}

const video = (v) => { const ar = v.startsWith('ar:'); const id = ar ? v.slice(3) : v; return { id, ar, by: CHANNEL[id] || 'YouTube' }; };
/** كل اللي محتاجه شباك الشرح: ref = «منطقة.اختبار» أو «#عضلة» أو «rom:منطقة.حركة» أو «grades» */
export function helpOf(ref) {
  if (ref === 'grades') return { name: T('Muscle grades 0 to 5', 'درجات قوة العضلة من 0 لـ5'), grades: true, videos: GRADE_VIDEO.map(video) };
  if (ref.startsWith('rom:')) {
    const k = ref.slice(4); const [r, mv] = k.split('.'); const m = movementsOf(r).find((x) => x.m[0] === mv)?.m; if (!m || !ROM_VIDEO[k]) return null;
    return { name: `${regionName(r)}: ${nm(m)}`, what: T(`Normal ${m[3]}°`, `الطبيعي ${m[3]}°`), videos: [video(ROM_VIDEO[k])] };
  }
  if (ref[0] === '#') {
    const k = ref.slice(1); const h = MMT_HOW[k]; const m = muscleOf(k); if (!h || !m) return null;
    return { name: nm(m), other: T(m[2], m[1]), what: T(h[0], h[1]), how: T(h[2], h[3]), grades: true, videos: h[4].map(video) };
  }
  const [region, key] = ref.split('.'); const d = testOf(region, key); const h = HOW[region]?.[key]; if (!d || !h) return null;
  return { name: d[1], what: T(d[2], d[3]), how: T(h[0], h[1]), positive: T(h[2], h[3]), videos: h[4].map(video) };
}
export const hasRomVideo = (k) => !!ROM_VIDEO[k];
export const allTests = TESTS;
