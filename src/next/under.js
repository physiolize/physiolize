// قوايم بتتحسب من بيانات مش كل الأدوار شايفاها: لو الجهاز عنده البيانات بيحسبها، ولو لأ السيرفر بيبعت الناتج بس.
// اللي حجز أقل من خطته. اللي بيقرا الملف الطبي بيحسبها من الخطة، وغيره بييجيله العدد بس من السيرفر.
import { useEffect, useMemo, useState } from 'react';
import { useApp, useLookups, useTable } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { addDays, localDateOf, today } from '../lib/format.js';
import { unbilledVisits } from '../lib/billing.js';
import { inBranch } from '../lib/branch.js';
import { underPlan } from './front.js';

export function useUnderbooked() {
  const { can, clinicId } = useApp(); const { patients, patientById } = useLookups(); const plans = useTable('treatment_plans'); const appts = useTable('appointments');
  const local = can('clinical.view'); const ask = !local && can('schedule.edit'); const [rows, setRows] = useState([]);
  useEffect(() => {
    if (!ask) return undefined;
    let live = true; const id = setTimeout(() => supabase.rpc('underbooked', { p_clinic: clinicId }).then(({ data }) => { if (live && data) setRows(data); }), 600);
    return () => { live = false; clearTimeout(id); };
  }, [ask, clinicId, appts]);
  return useMemo(() => (local ? underPlan({ patients, plans, appts }) : rows.map((r) => ({ ...r, patient: patientById[r.patient_id] })).filter((r) => r.patient)), [local, patients, plans, appts, rows, patientById]);
}

/** زيارات قبل النهارده خلصت ومحدش حاسبها. المحاسب مش بيشوف المواعيد فبتييجيله من السيرفر. */
export function useUnbilled() {
  const { can, clinicId, prefs } = useApp(); const appts = useTable('appointments'); const invoices = useTable('invoices'); const usages = useTable('package_usages');
  const ask = !can('schedule.view') && can('billing.edit'); const [rows, setRows] = useState([]);
  useEffect(() => {
    if (!ask) return undefined;
    let live = true; const id = setTimeout(() => supabase.rpc('unbilled_visits', { p_clinic: clinicId }).then(({ data }) => { if (live && data) setRows(data); }), 400);
    return () => { live = false; clearTimeout(id); };
  }, [ask, clinicId, invoices]);
  return useMemo(() => (can('billing.view') ? unbilledVisits((ask ? rows : appts).filter(inBranch), invoices, usages, addDays(today(), -30)).filter((a) => localDateOf(a.starts_at) < today()) : []), [can, ask, rows, appts, invoices, usages, prefs.branch]); // eslint-disable-line react-hooks/exhaustive-deps
}
