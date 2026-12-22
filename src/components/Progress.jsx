import { useMemo, useState } from 'react';
import { Plus, TrendingUp, TrendingDown, Minus, Lock } from 'lucide-react';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L, getLang } from '../lib/i18n.js';
import { fmtDate, today } from '../lib/format.js';
import { MEASURES, MEASURE_KINDS, measuresFor, isPending, scoreOf, readChange, seriesOf } from '../lib/measures.js';
import { Panel, Empty, Modal, Select, Input, LineChart, useToast } from './ui.jsx';

/** One measure's history: the line, both ends of it, and what the move means. */
function MeasureCard({ code, label, rows }) {
  const def = MEASURES[code];
  const points = rows.map((r) => ({ label: fmtDate(r.taken_on), value: Number(r.score) }));
  const first = points[0];
  const last = points[points.length - 1];
  const verdict = points.length >= 2 ? readChange(code, first.value, last.value) : null;
  const Icon = verdict === 'better' ? TrendingUp : verdict === 'worse' ? TrendingDown : Minus;
  const toneClass = verdict === 'better' ? 'chip-good' : verdict === 'worse' ? 'chip-bad' : '';
  const unit = L(def, 'unit');

  return (
    <Panel title={`${L(def)}${def.short ? ` · ${def.short}` : ''}`}>
      {label && <p className="text-label title mb-2">{label}</p>}
      {points.length >= 2 && <LineChart points={points} max={def.max} />}
      <div className="flex flex-wrap items-center gap-3 mt-2 text-body-s">
        <span className="muted">{t('first_reading')}: <b className="title">{first.value}</b></span>
        <span className="muted">{t('latest_reading')}: <b className="title">{last.value}</b></span>
        {unit && <span className="muted">{unit}</span>}
        {verdict && (
          <span className={`chip ${toneClass} inline-flex items-center gap-1`}>
            <Icon size={13} />
            {t(verdict === 'better' ? 'change_better' : verdict === 'worse' ? 'change_worse' : 'change_unclear')}
          </span>
        )}
      </div>
      {/* the instrument's own warning about how small a change it can detect */}
      {def.change && <p className="text-caption muted mt-2">{L(def.change, 'note')}</p>}
    </Panel>
  );
}

/** Taking one reading. The measure decides what the form looks like. */
function RecordMeasure({ patient, onClose }) {
  const { me } = useApp();
  const toast = useToast();
  const offered = useMemo(() => measuresFor(patient?.condition_type), [patient?.condition_type]);
  const [code, setCode] = useState(offered[0] || 'nprs');
  const [on, setOn] = useState(today());
  const [answers, setAnswers] = useState({});
  const [detail, setDetail] = useState({});
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const def = MEASURES[code];
  const pending = isPending(code);
  const quantity = def?.kind === MEASURE_KINDS.QUANTITY;

  const pick = (next) => {
    setCode(next);
    setAnswers({});
    setDetail({});
    setValue('');
    setError('');
  };

  const save = () => {
    if (pending) return;
    const score = quantity ? (value === '' ? null : Number(value)) : scoreOf(code, answers);
    if (score == null || Number.isNaN(score)) return setError(t('required'));
    if (score < def.min || score > def.max) return setError(t('required'));
    sync.insert('measurements', {
      id: crypto.randomUUID(),
      patient_id: patient.id,
      measure_code: code,
      taken_on: on,
      score,
      max_score: def.max,
      answers: quantity ? {} : answers,
      detail: quantity ? detail : {},
      note: note.trim() || null,
      author_id: me?.id || null,
    });
    toast(t('measure_saved'));
    onClose();
  };

  return (
    <Modal
      title={t('record_measure')}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" disabled={pending} onClick={save}>{t('save')}</button>
      </>}>
      <div className="space-y-3">
        <Select
          label={t('measure')}
          value={code}
          onChange={(e) => pick(e.target.value)}
          options={offered.map((c) => ({
            value: c,
            label: `${L(MEASURES[c])}${isPending(c) ? ` — ${t('measure_pending')}` : ''}`,
          }))} />

        {pending ? (
          <p className="text-body-s muted flex items-start gap-2">
            <Lock size={15} className="shrink-0 mt-0.5" />
            {t('measure_pending_note')}
          </p>
        ) : (
          <>
            <Input type="date" label={t('taken_on')} value={on} onChange={(e) => setOn(e.target.value)} />

            {quantity ? (
              <>
                {(def.fields || []).map((f) => (
                  <Input
                    key={f}
                    label={t(f)}
                    value={detail[f] || ''}
                    onChange={(e) => setDetail({ ...detail, [f]: e.target.value })}
                  />
                ))}
                <Input
                  type="number"
                  inputMode="decimal"
                  step={def.step || 1}
                  min={def.min}
                  max={def.max}
                  label={`${t('measure_value')} (${L(def, 'unit')})`}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </>
            ) : (
              (def.items || []).map((item) => (
                <Input
                  key={item.key}
                  type="number"
                  inputMode="numeric"
                  min={item.min}
                  max={item.max}
                  label={getLang() === 'ar' ? item.prompt_ar : item.prompt_en}
                  hint={getLang() === 'ar'
                    ? `${item.min} = ${item.anchor_low_ar} · ${item.max} = ${item.anchor_high_ar}`
                    : `${item.min} = ${item.anchor_low_en} · ${item.max} = ${item.anchor_high_en}`}
                  value={answers[item.key] ?? ''}
                  onChange={(e) => setAnswers({
                    ...answers,
                    [item.key]: e.target.value === '' ? undefined : Number(e.target.value),
                  })}
                />
              ))
            )}

            <Input label={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
          </>
        )}

        {error && <p className="text-body-s text-danger">{error}</p>}
      </div>
    </Modal>
  );
}

/** The patient's progress tab: one card per thing measured (joint, movement and side). */
export default function Progress({ patient, canEdit }) {
  const all = useTable('measurements');
  const [adding, setAdding] = useState(false);

  const bySeries = useMemo(() => {
    const mine = all
      .filter((m) => m.patient_id === patient?.id && !m.deleted_at && m.score != null)
      .sort((a, b) => String(a.taken_on).localeCompare(String(b.taken_on)));
    const groups = new Map();
    for (const m of mine) {
      if (!MEASURES[m.measure_code]) continue; // a measure we no longer ship
      const { key, label } = seriesOf(m);
      if (!groups.has(key)) groups.set(key, { code: m.measure_code, label, rows: [] });
      groups.get(key).rows.push(m);
    }
    return groups;
  }, [all, patient?.id]);

  return (
    <div className="space-y-4">
      {canEdit && (
        <button type="button" className="btn-primary btn-md inline-flex items-center gap-2" onClick={() => setAdding(true)}>
          <Plus size={16} />{t('record_measure')}
        </button>
      )}

      {bySeries.size === 0 ? (
        <Empty art="progress" title={t('no_measures')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[...bySeries.entries()].map(([key, g]) => (
            <MeasureCard key={key} code={g.code} label={g.label} rows={g.rows} />
          ))}
        </div>
      )}

      {adding && <RecordMeasure patient={patient} onClose={() => setAdding(false)} />}
    </div>
  );
}
