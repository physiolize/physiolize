// من الميعاد للشيت الصح: زيارة التقييم بتفتح شيت التقييم، وزيارة العلاج بتفتح نوت الجلسة
import { useLookups, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { localDateOf } from '../lib/format.js';
import { Checkbox, TextArea } from '../components/ui.jsx';
import { kindOf } from './front.js';
import { T } from './catalog.js';

/** لكل ميعاد: الشيت اللي المفروض يتفتح دلوقتي، والشيت التاني لو الأخصائي محتاجه. */
export function useSheet() {
  const sessions = useTable('treatment_sessions'); const assessments = useTable('assessments');
  const { serviceById } = useLookups();
  return (a) => {
    const pid = a.patient_id; const day = localDateOf(a.starts_at); const same = (r) => r.patient_id === pid && (r.case_id || '') === (a.case_id || '');
    const note = sessions.find((s) => s.appointment_id === a.id); const sheet = assessments.find((x) => same(x) && x.assessed_on === day);
    const word = (r, fresh, go, open) => (!r ? fresh : r.status === 'draft' ? go : open);
    const assess = { kind: 'assessment', to: sheet ? `/assessments/${sheet.id}` : `/patients/${pid}/assessment/new?appt=${a.id}${a.case_id ? `&case=${a.case_id}` : ''}`,
      label: word(sheet, T('Start the assessment', 'ابدأ التقييم'), T('Continue the assessment', 'كمّل التقييم'), T('Open the assessment', 'افتح التقييم')) };
    const session = { kind: 'session', to: note ? `/sessions/${note.id}` : `/patients/${pid}/session/new?appt=${a.id}`,
      label: word(note, T('Write the session note', 'اكتب نوت الجلسة'), T('Continue the note', 'كمّل نوت الجلسة'), T('Open the note', 'افتح نوت الجلسة')) };
    // أول زيارة من غير أي تقييم = تقييم، حتى لو اتحجزت غلط على إنها علاج
    const first = !note && (a.kind === 'assessment' || kindOf(serviceById[a.service_id]) === 'assessment' || !!sheet || (!assessments.some(same) && !sessions.some(same)));
    return first ? { main: assess, other: session } : { main: session, other: assess };
  };
}

const PRECAUTIONS = ['pacemaker', 'pregnancy', 'metal_implant', 'anticoagulants', 'cancer', 'dvt', 'osteoporosis', 'epilepsy', 'skin'];
const FIELDS = ['present_history', 'chronic_conditions', 'past_surgeries', 'medications', 'allergies', 'personal_history', 'special_history', 'precautions'];
export const historyText = (h) => [...FIELDS.filter((k) => h?.[k]?.trim?.()).map((k) => `${t(k === 'precautions' ? 'precautions_other' : k)}: ${h[k]}`), h?.precaution_flags?.length ? `${t('precautions')}: ${h.precaution_flags.map((k) => t(`prec_${k}`)).join('، ')}` : ''];

/** التاريخ المرضي بتاع الملف كله. draft = اللي اتغيّر في الشيت ده بس. */
export function HistoryFields({ row, draft = {}, setDraft, disabled }) {
  const v = { ...(row || {}), ...draft }; const flags = v.precaution_flags || [];
  return (
    <><p className="text-body-s muted">{T('Kept in the patient file. Fill it once, then only change what is new.', 'بيتحفظ في ملف المريض. بيتكتب مرة واحدة، وبعد كده تغيّر الجديد بس.')}</p>
      <div className="grid sm:grid-cols-2 gap-4">{FIELDS.slice(0, 7).map((k) => <TextArea key={k} label={t(k)} rows={2} value={v[k] || ''} disabled={disabled} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />)}</div>
      <fieldset disabled={disabled}><legend className="label">{t('precautions')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{PRECAUTIONS.map((k) => <Checkbox key={k} label={t(`prec_${k}`)} checked={flags.includes(k)} onChange={(on) => setDraft({ ...draft, precaution_flags: on ? [...flags, k] : flags.filter((x) => x !== k) })} />)}</div></fieldset>
      <TextArea label={t('precautions_other')} rows={2} value={v.precautions || ''} disabled={disabled} onChange={(e) => setDraft({ ...draft, precautions: e.target.value })} /></>
  );
}
export function saveHistory(pid, row, draft) {
  const patch = {};
  for (const [k, v] of Object.entries(draft || {})) {
    const next = k === 'precaution_flags' ? v : v?.trim() || null; const old = k === 'precaution_flags' ? row?.[k] || [] : row?.[k] ?? null;
    if (JSON.stringify(next) !== JSON.stringify(old)) patch[k] = next;
  }
  if (!Object.keys(patch).length) return;
  if (row) sync.update('medical_history', pid, patch); else sync.insert('medical_history', { patient_id: pid, ...patch });
}
