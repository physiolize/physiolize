import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UserPlus, Mail, KeyRound, ShieldCheck, Save, Download, HandCoins } from 'lucide-react';
import { useApp, useTable, useRow, useSyncState } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { supabase } from '../lib/supabase.js';
import { t, getLang, serverMessage } from '../lib/i18n.js';
import { IS_LOCAL, SUPABASE_URL } from '../lib/config.js';
import { personName, money, monthStart, addMonths, downloadCsv } from '../lib/format.js';
import { HOME_ROUTES } from '../lib/labels.js';
import { PageHead, Panel, Empty, StaffAvatar, Input, Select, Checkbox, useToast, StatusChip, showFirstError, Modal } from '../components/ui.jsx';
import { appUrl } from './Auth.jsx';

const AREA_LABELS = {
  patients: ['Patients', 'المرضى'], clinical: ['Clinical notes', 'الملاحظات الطبية'], schedule: ['Schedule', 'المواعيد'],
  billing: ['Billing', 'الحسابات'], reports: ['Reports', 'التقارير'], inventory: ['Inventory', 'المخزن'],
  expenses: ['Expenses', 'المصروفات'], staff: ['Staff', 'الموظفون'], settings: ['Settings', 'الإعدادات'],
};

// The invite function answers in English; say what the manager can do about it.
function inviteError(msg) {
  if (/already a member/i.test(msg)) return t('invite_already_member');
  if (/rate limit/i.test(msg)) return t('invite_rate_limited');
  if (/not found/i.test(msg)) return t('invite_not_synced');
  if (/inactive/i.test(msg)) return t('invite_inactive');
  return serverMessage(msg);
}

export function Staff() {
  const { can } = useApp();
  const staff = useTable('memberships');
  const s = useSyncState();
  const roles = s.static.role_templates;
  const ar = getLang() === 'ar';
  const roleLabel = (k) => { const r = roles.find((x) => x.key === k); return r ? (ar ? r.label_ar : r.label_en) : k; };
  const nav = useNavigate();
  const rows = [...staff].sort((a, b) => Number(b.active) - Number(a.active) || personName(a).localeCompare(personName(b)));
  return (
    <div className="rise">
      <PageHead title={t('staff')} actions={can('staff.manage') && <Link to="/staff/new" className="btn-primary btn-md"><UserPlus size={18} />{t('add_staff')}</Link>} />
      <div className="panel overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('role')}</th><th className="hidden md:table-cell">{t('email')}</th><th>{t('has_login')}</th><th>{t('status')}</th></tr></thead>
          <tbody>{rows.map((m) => (
            <tr key={m.id} className="row-link" onClick={() => nav(`/staff/${m.id}`)}>
              <td><div className="flex items-center gap-2.5"><StaffAvatar name={personName(m)} path={m.photo_path} size={32} /><span className="text-label title">{personName(m)}</span>{m.is_owner && <span className="chip chip-accent">{t('owner')}</span>}</div></td>
              <td>{roleLabel(m.role_key)}{m.needs_cosign && <span className="chip chip-warn ms-2">{t('needs_cosign')}</span>}</td>
              <td className="hidden md:table-cell ltr text-start">{m.email || '—'}</td>
              <td>{m.user_id ? <StatusChip tone="ok">{t('has_login')}</StatusChip> : <StatusChip tone="grey">{t('no_login')}</StatusChip>}</td>
              <td>{m.active ? <StatusChip tone="ok">{t('active')}</StatusChip> : <StatusChip tone="grey">{t('inactive')}</StatusChip>}</td>
            </tr>))}
          </tbody>
        </table>
        {!rows.length && <Empty />}
      </div>
    </div>
  );
}

export function StaffForm() {
  const { staffId } = useParams();
  const existing = useRow('memberships', staffId);
  const { can, me, clinicId } = useApp();
  const s = useSyncState();
  const roles = s.static.role_templates;
  const catalog = s.static.permission_catalog;
  const ar = getLang() === 'ar';
  const nav = useNavigate();
  const toast = useToast();
  const manage = can('staff.manage') && !(existing?.is_owner && !me?.is_owner);
  const self = existing && existing.user_id && existing.id === me?.id;
  const [f, setF] = useState(() => existing ? { ...existing } : {
    full_name_ar: '', full_name_en: '', email: '', phone: '', role_key: 'physiotherapist', permissions: roles.find((r) => r.key === 'physiotherapist')?.permissions || [],
    needs_cosign: false, home_route: '/today', commission_percent: 0, commission_kind: 'percent_session', commission_value: 0, monthly_salary: 0, active: true,
  });
  const [errors, setErrors] = useState({});
  const [inviting, setInviting] = useState(false);
  useEffect(() => { if (existing && !f.id) setF((x) => ({ ...existing, monthly_salary: x.monthly_salary, commission_percent: x.commission_percent, commission_kind: x.commission_kind, commission_value: x.commission_value })); }, [existing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pay is private: load it from the server only for people allowed to see it.
  const [pay, setPay] = useState(null);
  useEffect(() => {
    if (!existing || !(can('payroll.view') || can('staff.manage'))) return;
    supabase.rpc('staff_pay', { p_clinic: clinicId }).then(({ data }) => {
      const row = (data || []).find((r) => r.membership_id === existing.id);
      if (row) { setPay(row); setF((x) => ({ ...x, monthly_salary: row.monthly_salary, commission_percent: row.commission_percent, commission_kind: row.commission_kind || 'percent_session', commission_value: row.commission_value ?? 0 })); }
    });
  }, [existing?.id, clinicId]); // eslint-disable-line react-hooks/exhaustive-deps

  const areas = useMemo(() => {
    const g = {};
    for (const p of catalog) (g[p.area] ||= []).push(p);
    return g;
  }, [catalog]);

  const applyRole = (key) => {
    const r = roles.find((x) => x.key === key);
    if (r) setF({ ...f, role_key: key, permissions: [...r.permissions], needs_cosign: r.needs_cosign, home_route: r.home_route });
  };
  const togglePerm = (k) => setF({ ...f, permissions: f.permissions.includes(k) ? f.permissions.filter((x) => x !== k) : [...f.permissions, k] });

  const save = () => {
    const er = {};
    if (!f.full_name_en?.trim() && !f.full_name_ar?.trim()) er.name = t('required');
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) er.email = t('enter_valid_email');
    setErrors(er);
    if (Object.keys(er).length) { showFirstError(); return; }
    const row = {
      full_name_en: f.full_name_en?.trim() || f.full_name_ar.trim(), full_name_ar: f.full_name_ar?.trim() || null,
      email: f.email?.trim().toLowerCase() || null, phone: f.phone?.trim() || null, role_key: f.role_key, permissions: f.permissions,
      needs_cosign: !!f.needs_cosign, home_route: f.home_route, commission_percent: Number(f.commission_percent || 0), commission_kind: f.commission_kind || 'percent_session', commission_value: Number(f.commission_value || 0), monthly_salary: Number(f.monthly_salary || 0), active: !!f.active,
    };
    if (existing) {
      const before = { ...existing, monthly_salary: pay ? Number(pay.monthly_salary) : undefined, commission_percent: pay ? Number(pay.commission_percent) : undefined, commission_kind: pay ? pay.commission_kind : undefined, commission_value: pay ? Number(pay.commission_value) : undefined };
      const patch = Object.fromEntries(Object.entries(row).filter(([k, v]) => {
        if (['monthly_salary', 'commission_percent', 'commission_kind', 'commission_value'].includes(k) && !pay) return false; // never overwrite pay we could not read
        return JSON.stringify(before[k] ?? null) !== JSON.stringify(v);
      }));
      if (Object.keys(patch).length) sync.update('memberships', existing.id, patch);
      toast(t('saved'));
      return existing.id;
    }
    const created = sync.insert('memberships', row);
    toast(t('saved'));
    return created.id;
  };

  const [passFor, setPassFor] = useState(null);
  const busy = useRef(false);
  const invite = async () => {
    if (busy.current) return;
    if (!f.email) return setErrors({ email: t('enter_valid_email') });
    if (!navigator.onLine) return toast(t('online_only'), 'bad');
    const id = save();
    if (!id) return;
    busy.current = true;
    setInviting(true);
    try {
      // From now on this page edits the saved person, so another click can never add a second row.
      if (!existing) nav(`/staff/${id}`, { replace: true });
      const sent = await sync.waitSent('memberships', id);
      if (!sent.ok) return toast(sent.error === 'timeout' ? t('invite_not_synced') : serverMessage(sent.error), 'bad');
      const { data, error } = await supabase.functions.invoke('staff-invite', { body: { clinic_id: clinicId, membership_id: id, redirect_to: appUrl('reset-password') } });
      let why = data?.error;
      if (error && !why) why = (await error.context?.json?.().catch(() => null))?.error || error.message;
      if (why) return toast(inviteError(why), 'bad');
      toast(data?.pending ? t('invite_pending_sent', { email: f.email }) : t('invite_sent', { email: f.email }));
      await sync.syncNow();
    } finally {
      busy.current = false;
      setInviting(false);
    }
  };

  const disabled = !manage || (self && !me?.is_owner);
  return (
    <div className="rise max-w-4xl">
      <PageHead title={existing ? personName(existing) : t('add_staff')} back="/staff" />
      <div className="space-y-4">
        <Panel>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={t('name_ar')} value={f.full_name_ar || ''} onChange={(e) => setF({ ...f, full_name_ar: e.target.value })} dir="rtl" disabled={!manage} error={errors.name} />
            <Input label={t('name_en')} value={f.full_name_en || ''} onChange={(e) => setF({ ...f, full_name_en: e.target.value })} dir="ltr" disabled={!manage} />
            <Input label={t('email')} type="email" value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" disabled={!manage || !!existing?.user_id} error={errors.email} />
            <Input label={t('phone')} type="tel" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" disabled={!manage} />
          </div>
          {manage && IS_LOCAL && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-secondary btn-md" onClick={() => { const id = save(); if (id) setPassFor(id); }}><KeyRound size={16} />{existing?.user_id ? t('change_login') : t('give_login')}</button>
              <span className="hint">{t('local_login_hint')}</span>
            </div>
          )}
          {manage && !IS_LOCAL && !existing?.user_id && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-secondary btn-md" onClick={invite} disabled={inviting}><Mail size={16} />{inviting ? t('loading') : t('send_invite')}</button>
              <span className="hint">{t('online_only')}</span>
            </div>
          )}
        </Panel>
        {passFor && <StaffLoginModal membershipId={passFor} email={f.email} onClose={() => setPassFor(null)} />}
        <Panel title={t('role')}>
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label={t('role')} value={f.role_key} disabled={disabled} onChange={(e) => applyRole(e.target.value)}
              options={roles.map((r) => ({ value: r.key, label: ar ? r.label_ar : r.label_en }))} />
            <Select label={t('home_screen')} value={f.home_route} disabled={disabled} onChange={(e) => setF({ ...f, home_route: e.target.value })}
              options={HOME_ROUTES.map(([v, k]) => ({ value: v, label: t(k) }))} />
            <Checkbox label={t('needs_cosign')} checked={f.needs_cosign} disabled={disabled} onChange={(v) => setF({ ...f, needs_cosign: v })} />
            <Checkbox label={t('active')} checked={f.active} disabled={disabled || existing?.is_owner} onChange={(v) => setF({ ...f, active: v })} />
          </div>
        </Panel>
        <Panel title={<span className="inline-flex items-center gap-2"><ShieldCheck size={18} />{t('permissions')}</span>}
          actions={!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => applyRole(f.role_key)}>{t('apply_role')}</button>}>
          {existing?.is_owner ? <p className="muted">{t('owner')}</p> : (
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
              {Object.entries(areas).map(([area, perms]) => (
                <fieldset key={area}>
                  <legend className="text-label-s muted mb-1.5">{AREA_LABELS[area] ? AREA_LABELS[area][ar ? 1 : 0] : area}</legend>
                  <div className="space-y-1.5">
                    {perms.map((p) => <Checkbox key={p.key} label={ar ? p.label_ar : p.label_en} checked={f.permissions.includes(p.key)} disabled={disabled} onChange={() => togglePerm(p.key)} />)}
                  </div>
                </fieldset>
              ))}
            </div>
          )}
        </Panel>
        {(can('payroll.view') || can('staff.manage')) && (
          <Panel title={t('payroll')}>
            <div className="grid sm:grid-cols-2 gap-4">
              <Input label={t('monthly_salary')} type="number" min="0" value={f.monthly_salary} disabled={disabled} onChange={(e) => setF({ ...f, monthly_salary: e.target.value })} />
              <Select label={t('commission_kind')} value={f.commission_kind || 'percent_session'} disabled={disabled}
                onChange={(e) => setF({ ...f, commission_kind: e.target.value })}
                options={[
                  { value: 'none', label: t('commission_none') },
                  { value: 'percent_session', label: t('commission_percent_session') },
                  { value: 'fixed_session', label: t('commission_fixed_session') },
                  { value: 'percent_profit', label: t('commission_percent_profit') },
                ]} />
              {f.commission_kind !== 'none' && (
                <Input
                  label={f.commission_kind === 'fixed_session' ? t('commission_amount') : t('commission_rate')}
                  type="number" min="0" max={f.commission_kind === 'fixed_session' ? undefined : 100}
                  hint={f.commission_kind === 'percent_profit' ? t('commission_profit_hint') : undefined}
                  value={f.commission_value} disabled={disabled}
                  onChange={(e) => setF({ ...f, commission_value: e.target.value })} />
              )}
            </div>
          </Panel>
        )}
        {manage && (
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary btn-md" onClick={() => nav('/staff')}>{t('cancel')}</button>
            <button type="button" className="btn-primary btn-md" disabled={inviting} onClick={() => { if (busy.current) return; busy.current = true; if (save()) nav('/staff'); else busy.current = false; }}>{t('save')}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** How this person's commission is worked out, in a few words. */
function commissionLabel(r) {
  const v = Number(r.commission_value || 0);
  if (r.commission_kind === 'percent_session') return `${v}% ${t('of_sessions')}`;
  if (r.commission_kind === 'fixed_session') return t('per_session_amount', { amount: v });
  if (r.commission_kind === 'percent_profit') return `${v}% ${t('of_profit')}`;
  return '\u2014';
}

/** Handing out an advance, and saying up front how it comes back. */
function GiveAdvance({ staff, clinicId, onClose }) {
  const toast = useToast();
  const [memberId, setMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [repayKind, setRepayKind] = useState('instalments');
  const [instalment, setInstalment] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const save = () => {
    const amt = Number(amount);
    const inst = Number(instalment);
    if (!memberId || !(amt > 0)) return setError(t('required'));
    if (repayKind === 'instalments' && !(inst > 0)) return setError(t('advance_needs_instalment'));
    if (repayKind === 'instalments' && inst > amt) return setError(t('advance_instalment_too_big'));
    sync.insert('staff_advances', {
      id: crypto.randomUUID(), clinic_id: clinicId, membership_id: memberId,
      amount: amt, repay_kind: repayKind,
      instalment_amount: repayKind === 'instalments' ? inst : 0,
      note: note.trim() || null,
    });
    toast(t('advance_given'));
    onClose();
  };

  return (
    <Modal title={t('give_advance')} onClose={onClose}
      footer={<>
        <button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button>
      </>}>
      <div className="space-y-4">
        <Select label={t('staff_member')} value={memberId} onChange={(e) => setMemberId(e.target.value)}
          placeholder="\u2014"
          options={staff.filter((m) => m.active).map((m) => ({ value: m.id, label: personName(m) }))} />
        <Input label={t('amount')} type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Select label={t('advance_repay')} value={repayKind} onChange={(e) => setRepayKind(e.target.value)}
          options={[
            { value: 'instalments', label: t('advance_instalments') },
            { value: 'full_next', label: t('advance_full_next') },
          ]} />
        {repayKind === 'instalments' && (
          <Input label={t('advance_instalment')} type="number" min="1" value={instalment}
            hint={t('advance_instalment_hint')}
            onChange={(e) => setInstalment(e.target.value)} />
        )}
        <Input label={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
        {error && <p className="text-body-s text-danger">{error}</p>}
      </div>
    </Modal>
  );
}

/**
 * The month in money: what was invoiced, what came in, and what is still out.
 * Profit is worked out from the invoices, so a partner paid on it should see
 * how much of that is cash and how much is still a promise.
 */
function MonthMoney({ row, cur, debts, onShowDebts }) {
  if (!row) return null;
  const invoiced = Number(row.clinic_revenue || 0);
  const collected = Number(row.clinic_collected || 0);
  const out = Number(row.clinic_uncollected || 0);
  const share = invoiced > 0 ? Math.round((collected / invoiced) * 100) : 100;
  const Cell = ({ label, value, tone }) => (
    <div className="min-w-0">
      <div className="text-caption muted truncate">{label}</div>
      <div className={`text-title-3 tabular ${tone || 'title'}`}>{money(value, cur)}</div>
    </div>
  );
  return (
    <div className="panel panel-pad mb-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <Cell label={t('invoiced')} value={invoiced} />
        <Cell label={t('collected')} value={collected} tone="text-ok-600" />
        <Cell label={t('uncollected')} value={out} tone={out > 0 ? 'text-warn-600' : ''} />
        <Cell label={t('expenses')} value={Number(row.clinic_expenses || 0)} />
        <Cell label={t('net_profit')} value={Number(row.clinic_profit || 0)}
          tone={Number(row.clinic_profit) < 0 ? 'text-danger' : 'title'} />
      </div>
      <div className="flex flex-wrap items-center gap-3 mt-3 pt-3 border-t line">
        <span className="text-body-s muted">{t('collected_share', { percent: share })}</span>
        {debts > 0 && (
          <button type="button" className="btn-ghost btn-sm" onClick={onShowDebts}>
            {t('who_owes', { count: debts })}
          </button>
        )}
      </div>
    </div>
  );
}

/** Who still owes, how much, and whether it is the patient or the insurer. */
function Debtors({ clinicId, cur, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const ar = getLang() === 'ar';
  useEffect(() => {
    let live = true;
    supabase.rpc('collections_report', { p_clinic: clinicId }).then(({ data, error: e }) => {
      if (!live) return;
      if (e) setError(navigator.onLine ? e.message : t('online_only')); else setRows(data);
    });
    return () => { live = false; };
  }, [clinicId]);

  return (
    <Modal title={t('who_owes_title')} onClose={onClose} wide
      footer={<button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('close')}</button>}>
      {error && <p className="chip chip-warn mb-3">{error}</p>}
      {!rows && !error ? <p className="muted">{t('loading')}</p> : rows && rows.length ? (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr>
              <th>{t('invoice')}</th><th>{t('patient')}</th><th>{t('total')}</th>
              <th>{t('collected')}</th><th>{t('on_patient')}</th><th>{t('on_insurer')}</th><th>{t('invoice_age')}</th>
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.invoice_id}>
                <td className="tabular">{r.number}</td>
                <td>{ar ? r.patient_name_ar || r.patient_name_en : r.patient_name_en}
                  {r.patient_phone && <div className="text-caption muted ltr">{r.patient_phone}</div>}</td>
                <td className="tabular">{money(r.total, cur)}</td>
                <td className="tabular">{money(r.collected, cur)}</td>
                <td className="tabular">{Number(r.owed_by_patient) > 0 ? money(r.owed_by_patient, cur) : '\u2014'}</td>
                <td className="tabular">
                  {Number(r.owed_by_insurer) > 0 ? money(r.owed_by_insurer, cur) : '\u2014'}
                  {Number(r.owed_by_insurer) > 0 && (
                    <div className="text-caption muted">
                      {(ar ? r.insurer_name_ar : r.insurer_name_en) || '\u2014'}
                      {r.claim_status ? ` \u00b7 ${t(`claim_${r.claim_status}`)}` : ''}
                    </div>
                  )}
                </td>
                <td className="tabular">{t('days_old', { days: r.days_old })}</td>
              </tr>))}
            </tbody>
            <tfoot><tr>
              <td colSpan={4} className="text-end text-label">{t('total')}</td>
              <td className="tabular text-label title">{money(rows.reduce((a, r) => a + Number(r.owed_by_patient), 0), cur)}</td>
              <td className="tabular text-label title">{money(rows.reduce((a, r) => a + Number(r.owed_by_insurer), 0), cur)}</td>
              <td />
            </tr></tfoot>
          </table>
        </div>
      ) : <Empty title={t('nothing_owed')} />}
    </Modal>
  );
}

export function Payroll() {
  const { clinicId, clinic, can } = useApp();
  const entries = useTable('payroll_entries');
  // The owner, and the accountant (payroll view plus expenses), may record payroll.
  const canPay = can('staff.manage') || (can('payroll.view') && can('expenses.edit'));
  const staff = useTable('memberships');
  const toast = useToast();
  const [month, setMonth] = useState(addMonths(monthStart(), -1));
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [edits, setEdits] = useState({});
  const [advancing, setAdvancing] = useState(false);
  const [debtors, setDebtors] = useState(false);
  const [debtCount, setDebtCount] = useState(0);
  const cur = clinic?.currency || 'EGP';

  useEffect(() => {
    let live = true;
    setReport(null); setError('');
    supabase.rpc('payroll_report', { p_clinic: clinicId, p_month: month }).then(({ data, error: e }) => {
      if (!live) return;
      if (e) setError(navigator.onLine ? e.message : t('online_only')); else setReport(data);
    });
    return () => { live = false; };
  }, [clinicId, month]);

  useEffect(() => {
    if (!can('billing.view')) return undefined;
    let live = true;
    supabase.rpc('collections_report', { p_clinic: clinicId })
      .then(({ data }) => { if (live && data) setDebtCount(data.length); });
    return () => { live = false; };
  }, [clinicId, can]);

  const rows = useMemo(() => (report || []).filter((r) => staff.find((s) => s.id === r.membership_id)?.active).map((r) => {
    const e = entries.find((x) => x.membership_id === r.membership_id && x.period_month === month);
    const ed = edits[r.membership_id] || {};
    const base = Number(ed.base_salary ?? e?.base_salary ?? r.monthly_salary);
    const commission = Number(ed.commission ?? e?.commission ?? r.commission);
    const bonus = Number(ed.bonus ?? e?.bonus ?? 0);
    const deductions = Number(ed.deductions ?? e?.deductions ?? 0);
    // What this month takes back of an advance: whatever the plan asks, unless
    // less is still owed. Editable, because a month can be a hard one.
    const advance = Number(ed.advance_deduction ?? e?.advance_deduction ?? r.advance_due ?? 0);
    return { r, e, base, commission, bonus, deductions, advance,
             net: base + commission + bonus - deductions - advance };
  }), [report, entries, edits, month, staff]);

  const setEdit = (id, k, v) => setEdits({ ...edits, [id]: { ...(edits[id] || {}), [k]: v } });
  const saveAll = (markPaid) => {
    for (const x of rows) {
      const row = { base_salary: x.base, commission: x.commission, bonus: x.bonus, deductions: x.deductions, advance_deduction: x.advance, ...(markPaid ? { paid_on: new Date().toISOString().slice(0, 10) } : {}) };
      if (x.e) sync.update('payroll_entries', x.e.id, row);
      else sync.insert('payroll_entries', { membership_id: x.r.membership_id, period_month: month, ...row });
    }
    setEdits({});
    toast(t('saved'));
  };

  const ar = getLang() === 'ar';
  return (
    <div className="rise">
      <PageHead title={t('payroll')} actions={<>
        <input type="month" className="field w-auto" value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} aria-label={t('month')} />
        {canPay && <button type="button" className="btn-secondary btn-md" onClick={() => setAdvancing(true)}><HandCoins size={16} />{t('give_advance')}</button>}
        <button type="button" className="btn-secondary btn-md" onClick={() => downloadCsv(`payroll-${month.slice(0, 7)}.csv`, [
          ['Name', 'Sessions', 'Billed', 'Commission basis', 'Base', 'Commission', 'Bonus', 'Deductions', 'Advance', 'Net'],
          ...rows.map((x) => [x.r.full_name_en, x.r.sessions, x.r.billed, commissionLabel(x.r), x.base, x.commission, x.bonus, x.deductions, x.advance, x.net])])}><Download size={16} />{t('export_csv')}</button>
      </>} />
      {error && <p className="chip chip-warn mb-3">{error}</p>}
      {advancing && <GiveAdvance staff={staff} clinicId={clinicId} onClose={() => setAdvancing(false)} />}
      {debtors && <Debtors clinicId={clinicId} cur={cur} onClose={() => setDebtors(false)} />}
      {can('billing.view') && <MonthMoney row={rows[0]?.r} cur={cur} debts={debtCount} onShowDebts={() => setDebtors(true)} />}
      <div className="panel overflow-x-auto">
        {!report && !error ? <p className="p-6 muted">{t('loading')}</p> : rows.length ? (
          <table className="table">
            <thead><tr><th>{t('name')}</th><th>{t('sessions')}</th><th>{t('billed')}</th><th>{t('base_salary')}</th><th>{t('commission')}</th><th>{t('bonus')}</th><th>{t('deductions')}</th><th>{t('advance')}</th><th className="net-sticky">{t('net_pay')}</th><th>{t('paid_on')}</th></tr></thead>
            <tbody>{rows.map((x) => (
              <tr key={x.r.membership_id}>
                <td>{ar ? x.r.full_name_ar || x.r.full_name_en : x.r.full_name_en}</td>
                <td className="tabular">{x.r.sessions}</td>
                <td className="tabular">{money(x.r.billed, cur)}<div className="text-caption muted">{commissionLabel(x.r)}</div></td>
                {['base', 'commission', 'bonus', 'deductions'].map((k) => {
                  const field = k === 'base' ? 'base_salary' : k;
                  return <td key={k}><input className="field min-h-9 h-9 w-24 tabular" type="number" min="0" value={x[k]} disabled={!canPay} aria-label={t(field)}
                    onChange={(e) => setEdit(x.r.membership_id, field, e.target.value)} /></td>;
                })}
                <td>
                  <input className="field min-h-9 h-9 w-24 tabular" type="number" min="0" value={x.advance} disabled={!canPay}
                    aria-label={t('advance')} onChange={(e) => setEdit(x.r.membership_id, 'advance_deduction', e.target.value)} />
                  {Number(x.r.advance_outstanding) > 0 && (
                    <div className="text-caption muted">{t('advance_left', { amount: money(x.r.advance_outstanding, cur) })}</div>
                  )}
                </td>
                <td className="tabular text-label title net-sticky">{money(x.net, cur)}</td>
                <td>{x.e?.paid_on ? <span className="chip chip-ok">{x.e.paid_on}</span> : '—'}</td>
              </tr>))}
            </tbody>
            <tfoot><tr><td colSpan={8} className="text-end text-label">{t('total')}</td><td className="tabular text-label title">{money(rows.reduce((s, x) => s + x.net, 0), cur)}</td><td /></tr></tfoot>
          </table>
        ) : <Empty />}
      </div>
      {canPay && rows.length > 0 && (
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="btn-secondary btn-md" onClick={() => saveAll(false)}><Save size={16} />{t('save_payroll')}</button>
          <button type="button" className="btn-primary btn-md" onClick={() => saveAll(true)}>{t('mark_paid')}</button>
        </div>
      )}
    </div>
  );
}

// In the clinic edition there is no email service, so the manager hands the staff member their
// first password here and they choose their own the first time they sign in.
function StaffLoginModal({ membershipId, email, onClose }) {
  const toast = useToast();
  const [mail, setMail] = useState(email || '');
  const [pw, setPw] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const er = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.trim())) er.mail = t('enter_valid_email');
    if (pw.length < 10) er.pw = t('password_short');
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/local/v1/staff-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ membership_id: membershipId, email: mail.trim(), password: pw }),
    });
    const body = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return toast(body.message || t('not_saved'), 'bad');
    toast(t('login_ready', { email: mail.trim() }));
    await sync.syncNow();
    onClose();
  };
  return (
    <Modal title={t('give_login')} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn-primary btn-md" disabled={busy} onClick={save}>{t('save')}</button></>}>
      <div className="space-y-4">
        <p className="text-body-s muted">{t('give_login_body')}</p>
        <Input label={t('email')} type="email" dir="ltr" value={mail} onChange={(e) => setMail(e.target.value)} error={errors.mail} required />
        <Input label={t('first_password')} dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} error={errors.pw} hint={t('password_hint')} required />
      </div>
    </Modal>
  );
}
