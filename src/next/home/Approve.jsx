// الاعتماد: نوت واحدة قدامك، اعتماد والتالي، أو رجّعها بسبب جاهز.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { L, t } from '../../lib/i18n.js';
import { arCount, fmtDate, fmtTime, localDateOf, patientName, personName, relDay } from '../../lib/format.js';
import { Empty, TextArea, firstClick, useToast } from '../../components/ui.jsx';
import { SafetyBanner } from '../../pages/Clinical.jsx';
import { SOAP } from '../Session.jsx';
import { exerciseName, T } from '../catalog.js';
import { Card, HomeHead } from './parts.jsx';

const TABLE = { session: 'treatment_sessions', assessment: 'assessments', discharge: 'discharges' };
const WHY = () => [T('Write the range of motion', 'اكتب مدى الحركة'), T('Say what comes next', 'وضّح الخطوة الجاية'), T('The pain is missing', 'الألم مش مكتوب'), T('Not clear, write it again', 'مش واضحة، اكتبها تاني')];

export function useToApprove() {
  const { me, can } = useApp(); const sessions = useTable('treatment_sessions'); const assessments = useTable('assessments'); const discharges = useTable('discharges');
  return useMemo(() => {
    if (!can('sessions.cosign')) return [];
    const ok = (s) => s.status === 'awaiting_cosign' && s.author_id !== me?.id;
    return [...discharges.filter(ok).map((r) => ({ r, kind: 'discharge', at: r.created_at || r.discharged_on })), ...sessions.filter(ok).map((r) => ({ r, kind: 'session', at: r.signed_at || r.created_at || r.session_date })), ...assessments.filter(ok).map((r) => ({ r, kind: 'assessment', at: r.signed_at || r.created_at || r.assessed_on }))].sort((a, b) => a.at.localeCompare(b.at));
  }, [me, can, sessions, assessments, discharges]);
}
const Part = ({ label, children }) => (children ? <div><div className="text-body-s muted">{label}</div><div className="text-body whitespace-pre-line" dir="auto">{children}</div></div> : null);

export default function Approve() {
  const { me } = useApp(); const { patientById, staffById, modalityById } = useLookups(); const list = useToApprove(); const sessions = useTable('treatment_sessions'); const toast = useToast();
  const [picked, setPicked] = useState(null); const [back, setBack] = useState(false); const [why, setWhy] = useState('');
  const cur = list.find((x) => x.r.id === picked) || list[0]; const rest = list.filter((x) => x !== cur); const word = { session: T('Session note', 'نوت جلسة'), assessment: T('Assessment', 'تقييم'), discharge: T('End of treatment', 'إنهاء علاج') };
  if (!cur) return <div><HomeHead title={T('Approve', 'الاعتماد')} /><div className="panel max-w-xl"><Empty title={T('Nothing is waiting for you', 'مفيش حاجة مستنية اعتمادك')} /></div></div>;
  const { r, kind } = cur; const p = patientById[r.patient_id]; const who = personName(staffById[r.author_id]);
  const before = kind === 'session' ? sessions.filter((s) => s.patient_id === r.patient_id && s.id !== r.id && s.status !== 'draft' && s.session_date <= r.session_date && (s.created_at || '') < (r.created_at || '9')).sort((a, b) => b.session_date.localeCompare(a.session_date) || String(b.created_at).localeCompare(String(a.created_at)))[0] : null;
  const when = (at) => (String(at).length > 10 ? `${relDay(localDateOf(at))} ${fmtTime(at)}` : fmtDate(at)); const done = (text) => { toast(text); setPicked(null); setBack(false); setWhy(''); };
  const approve = () => {
    if (!firstClick('approve', 500)) return;
    sync.rpc('cosign_note', { p_table: TABLE[kind], p_id: r.id }, { table: TABLE[kind], id: r.id, local: { status: 'cosigned', cosigned_by: me?.id, cosigned_at: new Date().toISOString() } });
    if (kind === 'discharge' && p) { sync.maps.patients[p.id] = { ...p, status: 'discharged' }; sync.emit(['patients']); }
    done(T('Approved', 'اتعتمدت'));
  };
  const send = () => { sync.rpc('return_note', { p_table: TABLE[kind], p_id: r.id, p_comment: why.trim() }, { table: TABLE[kind], id: r.id, local: { status: kind === 'discharge' ? 'returned' : 'draft', review_comment: why.trim(), signed_at: null } }); done(T(`Sent back to ${who}`, `رجعت لـ ${who}`)); };
  const pain = r.pain_before ?? r.pain_score; const was = before ? before.pain_after ?? before.pain_before : null; const did = kind === 'session' ? [...(r.modality_ids || []).map((id) => L(modalityById[id])), ...(r.exercises || []).map(exerciseName)].filter(Boolean).join('، ') : '';
  const full = kind === 'session' ? `/sessions/${r.id}` : kind === 'assessment' ? `/assessments/${r.id}` : null;
  return (
    <div className="max-w-2xl mx-auto lg:mx-0 lg:max-w-5xl">
      <HomeHead title={T('Approve', 'الاعتماد')} subtitle={T(`${list.length} waiting for you`, `${arCount(list.length, 'نوت واحدة', 'نوتتين', 'نوتات', 'نوت')} ${list.length === 1 ? 'مستنياك' : 'مستنيينك'}`)} />
      <div className="grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-5 items-start">
        <Card key={r.id}>
          <div className="flex items-start justify-between gap-3"><div><Link to={`/patients/${r.patient_id}`} className="text-title-2 title hover:underline">{patientName(p)}</Link><p className="text-body-s muted">{T(`${word[kind]} by ${who}, ${when(cur.at)}`, `${word[kind]}، كتبها ${who}، ${when(cur.at)}`)}</p></div></div>
          <div className="mt-3 [&>*]:!mb-3"><SafetyBanner patientId={r.patient_id} /></div>
          <div className="space-y-4 mt-2">
            {pain != null && <p className="flex items-baseline gap-2"><span className="muted">{T('Pain', 'الألم')}</span><b className="text-title-2 title tabular">{pain}</b>{r.pain_after != null && <span className="muted">← {r.pain_after} {T('after', 'بعد الجلسة')}</span>}{was != null && <span className="muted">{T(`was ${was}`, `كان ${was}`)}</span>}</p>}
            <Part label={T('Done', 'اتعمل')}>{did}</Part>
            {kind === 'session' && (r.note_format === 'free' ? <Part label={T('Note', 'ملاحظة')}>{r.free_text}</Part> : SOAP.map(([k, lb]) => <Part key={k} label={t(lb)}>{r[k]}</Part>))}
            {kind === 'assessment' && <><Part label={T('Complaint', 'الشكوى')}>{r.answers?.complaint}</Part><Part label={T('Physiotherapy diagnosis', 'تشخيص العلاج الطبيعي')}>{r.answers?.x_treating_dx}</Part><Part label={t('goals')}>{r.goals}</Part><Part label={t('plan')}>{r.plan}</Part></>}
            {kind === 'discharge' && <><Part label={t('discharge_reason')}>{r.reason}</Part><Part label={t('outcome_summary')}>{r.outcome_summary}</Part><Part label={t('recommendations')}>{r.recommendations}</Part></>}
            {full && <Link className="btn-ghost btn-sm" to={full}>{T('Open all of it', 'افتحها كلها')}</Link>}
          </div>
          {back ? <div className="mt-4 space-y-3 border-t line pt-4"><div className="flex flex-wrap gap-2">{WHY().map((x) => <button key={x} type="button" aria-pressed={why === x} className={`min-h-10 px-3.5 rounded-full border text-label-s ${why === x ? 'bg-brand-600 border-brand-600 text-white' : 'border-ink-300'}`} onClick={() => setWhy(x)}>{x}</button>)}</div>
            <TextArea label={T(`What should ${who} change?`, `${who} يعدّل إيه؟`)} rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />
            <div className="flex gap-2"><button type="button" className="btn-secondary btn-lg" onClick={() => setBack(false)}>{t('back')}</button><button type="button" className="btn-primary btn-lg flex-1" disabled={!why.trim()} onClick={send}>{T('Send it back', 'رجّعها')}</button></div></div>
            : <div className="mt-5 space-y-2.5"><button type="button" className="btn-primary btn-lg w-full" onClick={approve}>{rest.length ? T('Approve, next', 'اعتماد والتالي') : T('Approve', 'اعتماد')}</button><button type="button" className="btn-secondary btn-lg w-full" onClick={() => setBack(true)}>{T(`Send back to ${who}`, `رجّعها لـ ${who}`)}</button></div>}
        </Card>
        {rest.length > 0 && <Card title={T('After it', 'اللي بعدها')} tight><ul>{rest.slice(0, 20).map((x) => <li key={x.r.id} className="border-t line first:border-t-0"><button type="button" className="w-full flex items-center justify-between gap-3 min-h-12 py-2 text-start hover:text-teal-strong" onClick={() => { setPicked(x.r.id); setBack(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><span className="min-w-0"><span className="block text-label title truncate">{patientName(patientById[x.r.patient_id])}</span><span className="block text-caption muted">{word[x.kind]} · {personName(staffById[x.r.author_id])}</span></span><span className="text-caption muted whitespace-nowrap">{when(x.at)}</span></button></li>)}</ul></Card>}
      </div>
    </div>
  );
}
