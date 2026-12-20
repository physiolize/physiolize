import { useMemo, useState } from 'react';
import { ClipboardCheck, Printer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { personName, fmtDate } from '../lib/format.js';
import { Panel, Empty, Select, TextArea, Rows, StatusChip, useToast } from './ui.jsx';

const EXERCISE_COLUMNS = () => [
  { key: 'name', label: t('exercise_name') },
  { key: 'sets', label: t('sets'), type: 'number', min: 0, max: 20 },
  { key: 'reps', label: t('reps'), type: 'number', min: 0, max: 100 },
  { key: 'hold_s', label: t('hold_s'), type: 'number', min: 0, max: 300 },
  { key: 'frequency', label: t('frequency') },
];

/**
 * What one therapist left for the next. The plan is editable by whoever treats,
 * because the person in the room is the one who finds out the plan was wrong.
 */
export default function Plan({ patient, canEdit }) {
  const { me } = useApp();
  const staff = useTable('memberships');
  const plans = useTable('treatment_plans');
  const toast = useToast();

  const plan = useMemo(() => plans
    .filter((p) => p.patient_id === patient?.id && !p.deleted_at && p.status === 'active')
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null,
  [plans, patient?.id]);

  const [draft, setDraft] = useState(null); // non-null while editing
  const f = draft || plan;

  const therapists = useMemo(
    () => staff.filter((m) => m.active).map((m) => ({ value: m.id, label: personName(m) })),
    [staff]);

  const start = () => setDraft({
    patient_id: patient.id, therapist_id: patient.primary_therapist_id || me?.id || null,
    exercises: [], goals: '', precautions: '', status: 'active',
  });

  const save = () => {
    const clean = {
      therapist_id: draft.therapist_id || null,
      exercises: (draft.exercises || []).filter((e) => e.name),
      goals: draft.goals?.trim() || null,
      precautions: draft.precautions?.trim() || null,
    };
    if (plan && draft.id === plan.id) sync.update('treatment_plans', plan.id, clean);
    else sync.insert('treatment_plans', { id: crypto.randomUUID(), patient_id: patient.id, author_id: me?.id || null, ...clean });
    setDraft(null);
    toast(t('plan_saved'));
  };

  // The handoff is only worth putting in somebody's way until they have read it.
  const mine = plan && plan.therapist_id === me?.id;
  const unread = mine && !plan.acknowledged_at;
  const acknowledge = () => sync.update('treatment_plans', plan.id, {
    acknowledged_at: new Date().toISOString(), acknowledged_by: me?.id || null,
  });

  if (!plan && !draft) {
    return (
      <div className="space-y-4">
        <Empty art="plan" title={t('no_plan')} />
        {canEdit && <button type="button" className="btn-primary btn-md" onClick={start}>{t('new_plan')}</button>}
      </div>
    );
  }

  const editing = !!draft;
  const readOnly = !editing;

  return (
    <div className="space-y-4">
      {unread && (
        <div className="panel panel-pad flex flex-wrap items-center gap-3 border-s-4 border-accent-600">
          <ClipboardCheck size={18} className="text-accent-600 shrink-0" />
          <div className="flex-1 min-w-[12rem]">
            <p className="text-label title">{t('handoff_waiting')}</p>
            <p className="text-body-s muted">{t('handoff_waiting_note')}</p>
          </div>
          <button type="button" className="btn-primary btn-sm" onClick={acknowledge}>{t('mark_read')}</button>
        </div>
      )}

      <Panel
        title={t('treatment_plan')}
        actions={<>
          <Link className="btn-ghost btn-sm inline-flex items-center gap-1.5" to={`/print/handoff/${patient.id}`}>
            <Printer size={15} />{t('print_handoff')}
          </Link>
          {canEdit && !editing && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setDraft({ ...plan })}>{t('edit')}</button>
          )}
        </>}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Select
            label={t('treating_therapist')}
            value={f.therapist_id || ''}
            disabled={readOnly}
            onChange={(e) => setDraft({ ...draft, therapist_id: e.target.value || null })}
            placeholder="—"
            options={therapists} />
          <div className="flex items-end gap-2">
            <StatusChip tone={plan?.status === 'ended' ? 'muted' : 'good'}>
              {t(plan?.status === 'ended' ? 'plan_ended' : 'plan_active')}
            </StatusChip>
            {plan?.acknowledged_at && (
              <span className="text-caption muted">
                {t('acknowledged_by_at', {
                  name: personName(staff.find((m) => m.id === plan.acknowledged_by)) || '—',
                  date: fmtDate(plan.acknowledged_at),
                })}
              </span>
            )}
          </div>
        </div>

        <TextArea className="mt-4" label={t('goals')} rows={2} value={f.goals || ''} disabled={readOnly}
          onChange={(e) => setDraft({ ...draft, goals: e.target.value })} />
        <TextArea className="mt-4" label={t('precautions_plan')} rows={2} value={f.precautions || ''} disabled={readOnly}
          onChange={(e) => setDraft({ ...draft, precautions: e.target.value })} />
      </Panel>

      <Rows
        title={t('exercises')}
        rows={f.exercises || []}
        setRows={(r) => setDraft({ ...(draft || plan), exercises: r })}
        columns={EXERCISE_COLUMNS()}
        disabled={readOnly} />

      {editing && (
        <div className="flex gap-2">
          <button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button>
          <button type="button" className="btn-secondary btn-md" onClick={() => setDraft(null)}>{t('cancel')}</button>
        </div>
      )}
    </div>
  );
}
