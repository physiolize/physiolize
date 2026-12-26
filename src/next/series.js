// نفس المقياس بالعربي والإنجليزي لازم يبقى خط واحد: «الركبة · ثني · يمين» هي «Knee · Flexion · Right».
import { searchKey } from '../lib/format.js';
import { seriesOf } from '../lib/measures.js';
import { REGIONS, MUSCLES, MMT, movementsOf, nm } from './catalog.js';

const NAMES = new Map();
const add = (row) => [row[1], row[2]].forEach((x) => { if (!NAMES.has(searchKey(x))) NAMES.set(searchKey(x), row); });
[['R', 'Right', 'يمين'], ['L', 'Left', 'شمال'], ...REGIONS, ...REGIONS.flatMap((r) => movementsOf(r[0]).map((x) => x.m)), ...Object.values(MUSCLES).flat(), ...MMT].forEach(add);
NAMES.set('يسار', NAMES.get('شمال'));
const row = (v) => NAMES.get(searchKey(String(v ?? '')).trim());

export function series(m) {
  const map = (fn) => ({ ...m, detail: Object.fromEntries(Object.entries(m.detail || {}).map(([k, v]) => [k, row(v) ? fn(row(v)) : v])) });
  return { key: seriesOf(map((r) => r[1])).key, label: seriesOf(map(nm)).label };
}
