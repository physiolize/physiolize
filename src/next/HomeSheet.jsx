// ورقة تمارين البيت بالصور
import { useApp, useRow, useTable } from '../lib/app.jsx';
import { fmtDate, patientName, today } from '../lib/format.js';
import { activePlan } from './parts.jsx';
import { ExerciseFigure } from './figures.jsx';
import { exerciseName, T } from './catalog.js';

export default function HomeSheet({ id, Sheet }) {
  const p = useRow('patients', id);
  const plans = useTable('treatment_plans');
  const { clinic } = useApp();
  if (!p) return null;
  const rows = (activePlan(plans, id)?.exercises || []).filter((x) => x.home);
  const part = (r) => [r.sets && T(`${r.sets} sets`, `${r.sets} مجموعات`), r.reps && T(`${r.reps} times`, `${r.reps} مرات`), r.hold_s && T(`hold ${r.hold_s} seconds`, `ثبات ${r.hold_s} ثانية`), r.load, r.frequency].filter(Boolean);
  return (
    <Sheet title={T('Home exercises', 'التمارين المنزلية')}>
      <p className="mb-5 text-body"><b>{patientName(p)}</b> · {fmtDate(today())}</p>
      <ol className="space-y-3">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-5 border border-ink-300 rounded-lg p-3" style={{ breakInside: 'avoid' }}>
            <span className="text-title-3 tabular">{i + 1}</span><ExerciseFigure k={r.k} size={84} />
            <div className="flex-1"><div className="text-title-3">{exerciseName(r)}</div><div className="text-body mt-1">{part(r).join(' · ')}</div></div>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-body">{T('A light outline shows where to start and the dark figure shows where to stop. If the pain gets clearly worse, stop and call the clinic.', 'الشكل الباهت هو بداية الحركة، والداكن هو نهايتها. إذا زاد الألم زيادة واضحة فتوقف واتصل بالمركز.')} {clinic?.phone && <span className="ltr">{clinic.phone}</span>}</p>
    </Sheet>
  );
}
