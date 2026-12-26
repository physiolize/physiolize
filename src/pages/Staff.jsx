import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { UserPlus, Mail, KeyRound, ShieldCheck, Save, Download, Lock } from 'lucide-react';
import { useApp, useTable, useRow, useSyncState } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { supabase } from '../lib/supabase.js';
import { t, getLang, serverMessage } from '../lib/i18n.js';
import { IS_LOCAL, SUPABASE_URL } from '../lib/config.js';
import { personName, money, monthStart, addMonths, today, dropNameCopies } from '../lib/format.js';
import { useExport } from '../lib/exporting.js';
import { HOME_ROUTES } from '../lib/labels.js';
import { PageHead, Panel, Empty, StaffAvatar, Input, DateField, Select, Checkbox, useToast, StatusChip, showFirstError, Modal, ConfirmButton, firstClick } from '../components/ui.jsx';
import { appUrl } from './Auth.jsx';
import { useClosed, ReopenButton, directError } from '../components/Closing.jsx';
import { PayReview, SalaryExpenses } from '../components/PayReview.jsx';
import { round2, priorBalance, entryNet } from '../lib/ledger.js';
import { monthName } from '../components/DateField.jsx';
import { GiveAdvanceButton } from '../components/Advance.jsx';
import { PaidFrom, outOfDrawer } from '../components/PaidFrom.jsx';
import { StaffHours } from '../components/Hours.jsx';
import WorkDays from '../components/WorkDays.jsx';
import { nextOn } from '../lib/flags.js';
import { THERAPIST_ROLES, isTherapist, rolesOf } from '../lib/people.js';
import RoleCards, { fromRoles } from '../next/home/RoleCards.jsx';
import { T } from '../next/catalog.js';
import { useOpenWeekdays } from '../lib/useWorkdays.js';

const AREA_LABELS = {
  patients: ['Patients', 'المرضى'], clinical: ['Clinical notes', 'النوتات والتقييم'], schedule: ['Schedule', 'المواعيد'],
  billing: ['Billing', 'الفواتير'], reports: ['Reports', 'التقارير'], inventory: ['Inventory', 'المخزن'],
  expenses: ['Expenses', 'المصروفات'], staff: ['Staff', 'الموظفين'], settings: ['Settings', 'الإعدادات'],
};

// The invite function answers in English; say what the manager can do about it.
function inviteError(msg) {
  if (/already a member/i.test(msg)) return t('invite_already_member');
  if (/rate limit/i.test(msg)) return t('invite_rate_limited');
  if (/not found/i.test(msg)) return t('invite_not_synced');
  if (/inactive/i.test(msg)) return t('invite_inactive');
  return serverMessage(msg);
}

const Attendance = lazy(() => import('../next/staff.jsx').then((m) => ({ default: m.AttendancePanel })));
const ServiceRates = lazy(() => import('../next/staff.jsx').then((m) => ({ default: m.ServiceRates })));

export function Staff() {
  const { can } = useApp();
  const staff = useTable('memberships');
  const staffHours = useTable('staff_hours');
  const open = useOpenWeekdays();
  const s = useSyncState();
  const roles = s.static.role_templates;
  const ar = getLang() === 'ar';
  const roleLabel = (k) => { const r = roles.find((x) => x.key === k); return r ? (ar ? r.label_ar : r.label_en) : k; };
  const nav = useNavigate();
  const rows = [...staff].sort((a, b) => Number(b.active) - Number(a.active) || personName(a).localeCompare(personName(b)));
  return (
    <div className="rise">
      <PageHead title={t('staff')} actions={<>
        <GiveAdvanceButton />
        {can('staff.manage') && <Link to="/staff/new" className="btn-primary btn-md"><UserPlus size={18} />{t('add_staff')}</Link>}
      </>} />
      <div className="panel overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('role')}</th><th>{t('works_days')}</th><th className="hidden md:table-cell">{t('email')}</th><th>{t('has_login')}</th><th>{t('status')}</th></tr></thead>
          <tbody>{rows.map((m) => (
            <tr key={m.id} className="row-link" onClick={() => nav(`/staff/${m.id}`)}>
              <td><div className="flex items-center gap-2.5"><StaffAvatar name={personName(m)} path={m.photo_path} size={32} /><span className="text-label title">{personName(m)}</span>{m.is_owner && <span className="chip chip-accent">{t('owner')}</span>}</div></td>
              <td>{roleLabel(m.role_key)}{m.needs_cosign && <span className="chip chip-warn ms-2">{t('needs_cosign')}</span>}</td>
              <td>{m.active ? <WorkDays membershipId={m.id} staffHours={staffHours} open={open} /> : <span className="text-caption muted">—</span>}</td>
              <td className="hidden md:table-cell ltr text-start">{m.email || '—'}</td>
              <td>{m.user_id ? <StatusChip tone="ok">{t('has_login')}</StatusChip> : <StatusChip tone="grey">{t('no_login')}</StatusChip>}</td>
              <td>{m.active ? <StatusChip tone="ok">{t('active')}</StatusChip> : <StatusChip tone="grey">{t('inactive')}</StatusChip>}</td>
            </tr>))}
          </tbody>
        </table>
        {!rows.length && <Empty art="staff" />}
      </div>
      {nextOn() && (can('staff.manage') || can('payroll.view')) && <Suspense fallback={null}><Attendance /></Suspense>}
    </div>
  );
}

function PermissionList({ areas, f, ar, disabled, onToggle }) {
  return (
    <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
      {Object.entries(areas).map(([area, perms]) => (
        <fieldset key={area}>
          <legend className="text-label-s muted mb-1.5">{AREA_LABELS[area] ? AREA_LABELS[area][ar ? 1 : 0] : area}</legend>
          <div className="space-y-1.5">
            {perms.map((p) => <Checkbox key={p.key} label={ar ? p.label_ar : p.label_en} checked={f.permissions.includes(p.key)} disabled={disabled} onChange={() => onToggle(p.key)} />)}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
function PayFields({ f, setF, disabled }) {
  return (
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
  const next = nextOn();
  const manage = can('staff.manage') && !(existing?.is_owner && !me?.is_owner);
  const self = existing && existing.user_id && existing.id === me?.id;
  const [f, setF] = useState(() => existing ? dropNameCopies(existing, ['full_name']) : {
    full_name_ar: '', full_name_en: '', email: '', phone: '', role_key: nextOn() ? '' : 'physiotherapist', extra_roles: [], permissions: nextOn() ? [] : roles.find((r) => r.key === 'physiotherapist')?.permissions || [],
    needs_cosign: false, home_route: '/today', commission_percent: 0, commission_kind: 'percent_session', commission_value: 0, monthly_salary: 0, active: true,
  });
  const [errors, setErrors] = useState({});
  const [inviting, setInviting] = useState(false);
  useEffect(() => { if (existing && !f.id) setF((x) => ({ ...dropNameCopies(existing, ['full_name']), monthly_salary: x.monthly_salary, commission_percent: x.commission_percent, commission_kind: x.commission_kind, commission_value: x.commission_value })); }, [existing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pay is private: load it from the server only for people allowed to see it.
  const [pay, setPay] = useState(null);
  useEffect(() => {
    if (!existing || !can('payroll.view')) return;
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
    if (r) setF({ ...f, role_key: key, extra_roles: [], permissions: [...r.permissions], needs_cosign: r.needs_cosign, home_route: r.home_route });
  };
  const jobs = [f.role_key, ...(f.extra_roles || [])].filter(Boolean);
  // موظف موجود ودوره الأساسي لسه معاه: اللي المركز فتحهوله بيفضل زي ما هو. شغلة زيادة بتضيف صلاحياتها، وشغلة اتشالت بتاخد اللي جه منها بس.
  const setJobs = (keys, usual = false) => {
    const row = fromRoles(keys, roles); if (!row) return;
    if (!usual && existing && keys.includes(existing.role_key)) {
      const had = rolesOf(existing); const of = (ks) => fromRoles(ks, roles) || { permissions: [], needs_cosign: false };
      const [gone, kept, more] = [had.filter((r) => !keys.includes(r)), had.filter((r) => keys.includes(r)), keys.filter((k) => !had.includes(k))].map(of);
      const own = (existing.permissions || []).filter((p) => !gone.permissions.includes(p) || kept.permissions.includes(p));
      Object.assign(row, { permissions: [...new Set([...own, ...more.permissions])], needs_cosign: more.needs_cosign || (!!existing.needs_cosign && (!gone.needs_cosign || kept.needs_cosign)), home_route: existing.home_route });
    }
    setF({ ...f, ...row }); setErrors({ ...errors, role: '' });
  };
  // مدير أو ريسبشن بيعالج مرضى كمان: يظهر في الحجز زي أي أخصائي
  const treats = isTherapist(f);
  const setTreats = (on) => setF({ ...f, extra_roles: on ? [...(f.extra_roles || []), 'physiotherapist'] : (f.extra_roles || []).filter((r) => !THERAPIST_ROLES.includes(r)),
    permissions: on ? [...new Set([...f.permissions, ...(roles.find((r) => r.key === 'physiotherapist')?.permissions || [])])] : f.permissions });
  const togglePerm = (k) => setF({ ...f, permissions: f.permissions.includes(k) ? f.permissions.filter((x) => x !== k) : [...f.permissions, k] });

  const save = () => {
    const er = {};
    if (!f.full_name_en?.trim() && !f.full_name_ar?.trim()) er.name = t('required');
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) er.email = t('enter_valid_email');
    if (!f.role_key) er.role = T('Choose their job', 'اختار شغلته إيه');
    setErrors(er);
    if (Object.keys(er).length) { showFirstError(); return; }
    const row = {
      full_name_en: f.full_name_en?.trim() || f.full_name_ar.trim(), full_name_ar: f.full_name_ar?.trim() || null,
      email: f.email?.trim().toLowerCase() || null, phone: f.phone?.trim() || null, role_key: f.role_key, extra_roles: f.extra_roles || [], permissions: f.permissions,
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
  const seesPay = can('payroll.view');
  if (next) return (
    <div className="rise max-w-4xl">
      <PageHead title={existing ? personName(existing) : T('New employee', 'موظف جديد')} back="/staff" actions={existing && manage && !existing.is_owner && <Checkbox label={t('active')} checked={f.active} disabled={disabled} onChange={(v) => setF({ ...f, active: v })} />} />
      <div className="space-y-5">
        <Panel>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={T('Name', 'الاسم')} value={f.full_name_ar || (existing ? f.full_name_en : '') || ''} onChange={(e) => setF({ ...f, full_name_ar: e.target.value })} disabled={!manage} error={errors.name} />
            <Input label={T('Mobile', 'الموبايل')} type="tel" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" disabled={!manage} />
            {!IS_LOCAL && <Input label={T('Email, to sign in', 'الإيميل، عشان يدخل بيه')} type="email" value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" disabled={!manage || !!existing?.user_id} error={errors.email} hint={existing?.user_id ? T('Already signs in with it.', 'بيدخل بيه بالفعل.') : T('Add it now or later.', 'ينفع تكتبه دلوقتي أو بعدين.')} />}
            <Input label={T('Name in English (for printed papers)', 'الاسم بالإنجليزي (للورق المطبوع)')} value={f.full_name_en || ''} onChange={(e) => setF({ ...f, full_name_en: e.target.value })} dir="ltr" disabled={!manage} />
          </div>
          {manage && existing && !existing.user_id && (IS_LOCAL ? <button type="button" className="btn-secondary btn-md mt-4" onClick={() => { const id = save(); if (id) setPassFor(id); }}><KeyRound size={16} />{t('give_login')}</button>
            : <button type="button" className="btn-secondary btn-md mt-4" onClick={invite} disabled={inviting}><Mail size={16} />{inviting ? t('loading') : T('Send the sign-in invitation', 'ابعتله دعوة الدخول')}</button>)}
          {manage && IS_LOCAL && existing?.user_id && <button type="button" className="btn-secondary btn-md mt-4" onClick={() => { const id = save(); if (id) setPassFor(id); }}><KeyRound size={16} />{t('change_login')}</button>}
        </Panel>
        {passFor && <StaffLoginModal membershipId={passFor} email={f.email} onClose={() => setPassFor(null)} />}
        <section>
          <h2 className="text-title-2 title">{T('What is their job?', 'شغلته إيه؟')}</h2>
          <p className="text-body-s muted mb-3">{T('If they do two jobs, tick both and they switch between the two screens.', 'لو بيعمل شغلتين، علّم على الاتنين وهيبدّل بين الشاشتين.')}</p>
          {errors.role && <p className="error-text mb-2" role="alert">{errors.role}</p>}
          <RoleCards value={jobs} disabled={disabled} onChange={(keys) => setJobs(keys)} />
          {existing?.is_owner && <p className="text-body-s muted mt-3">{T('The owner sees everything. These cards only choose the screens they work from.', 'صاحب المركز شايف كل حاجة. الكروت دي بتختار الشاشات اللي بيشتغل منها بس.')}</p>}
        </section>
        {seesPay && f.role_key && <Panel title={T('Salary', 'المرتب')}><PayFields f={f} setF={setF} disabled={disabled} /></Panel>}
        {!seesPay && !existing && <p className="text-body-s muted">{T('The owner writes the salary.', 'المرتب بيكتبه صاحب المركز.')}</p>}
        {existing && <StaffHours membershipId={existing.id} />}
        {existing && seesPay && <Suspense fallback={null}><ServiceRates memberId={existing.id} kind={f.commission_kind} /></Suspense>}
        {f.role_key && !existing?.is_owner && (
          <details className="panel p-5"><summary className="cursor-pointer text-label title">{T('Change what they can do', 'خصّص الصلاحيات')} <span className="muted font-normal">{T(`${f.permissions.length} of ${catalog.length} on`, `مفتوح ${f.permissions.length} من ${catalog.length}`)}</span></summary>
            <div className="mt-4 space-y-4"><Checkbox label={T('A senior approves their notes', 'نوتاته بيراجعها أخصائي أول')} checked={f.needs_cosign} disabled={disabled} onChange={(v) => setF({ ...f, needs_cosign: v })} /><PermissionList areas={areas} f={f} ar={ar} disabled={disabled} onToggle={togglePerm} />
              {!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => setJobs(jobs, true)}>{T('Back to the usual for this job', 'رجّعها زي ما الشغلانة محتاجة')}</button>}</div></details>)}
        {manage && (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary btn-lg" onClick={() => nav('/staff')}>{t('cancel')}</button>
            {!existing && !IS_LOCAL && f.email && <button type="button" className="btn-secondary btn-lg" disabled={inviting} onClick={invite}><Mail size={16} />{inviting ? t('loading') : T('Add and send the invitation', 'أضفه وابعتله الدعوة')}</button>}
            <button type="button" className="btn-primary btn-lg" disabled={inviting} onClick={() => { if (busy.current) return; busy.current = true; if (save()) nav('/staff'); else busy.current = false; }}>{existing ? t('save') : T('Add the employee', 'أضف الموظف')}</button>
          </div>)}
      </div>
    </div>
  );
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
              options={roles.filter((r) => !r.hidden || r.key === f.role_key).map((r) => ({ value: r.key, label: ar ? r.label_ar : r.label_en }))} />
            <Select label={t('home_screen')} value={f.home_route} disabled={disabled} onChange={(e) => setF({ ...f, home_route: e.target.value })}
              options={HOME_ROUTES.map(([v, k]) => ({ value: v, label: t(k) }))} />
            <Checkbox label={t('needs_cosign')} checked={f.needs_cosign} disabled={disabled} onChange={(v) => setF({ ...f, needs_cosign: v })} />
            {!THERAPIST_ROLES.includes(f.role_key) && <Checkbox label={t('treats_patients')} hint={t('treats_patients_hint')} checked={treats} disabled={disabled} onChange={setTreats} />}
            <Checkbox label={t('active')} checked={f.active} disabled={disabled || existing?.is_owner} onChange={(v) => setF({ ...f, active: v })} />
          </div>
        </Panel>
        <Panel title={<span className="inline-flex items-center gap-2"><ShieldCheck size={18} />{t('permissions')}</span>}
          actions={!disabled && <button type="button" className="btn-ghost btn-sm" onClick={() => applyRole(f.role_key)}>{t('apply_role')}</button>}>
          {existing?.is_owner ? <p className="muted">{t('owner')}</p> : (
            <PermissionList areas={areas} f={f} ar={ar} disabled={disabled} onToggle={togglePerm} />
          )}
        </Panel>
        {existing && <StaffHours membershipId={existing.id} />}
        {seesPay && <Panel title={t('payroll')}><PayFields f={f} setF={setF} disabled={disabled} /></Panel>}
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

/**
 * The month in money: what was invoiced, what came in, and what is still out.
 * Profit counts what was earned: a package earns as its sessions are given. So a partner
 * paid on it should also see what was collected and what is sold but not given yet.
 */
function MonthMoney({ row, cur, debts, onShowDebts }) {
  if (!row) return null;
  const collected = Number(row.clinic_collected || 0);
  const out = Number(row.clinic_uncollected || 0);
  const share = collected + out > 0 ? Math.round((collected / (collected + out)) * 100) : 100;
  const Cell = ({ label, value, tone }) => (
    <div className="min-w-0">
      <div className="text-caption muted truncate">{label}</div>
      <div className={`text-title-3 tabular ${tone || 'title'}`}>{money(value, cur)}</div>
    </div>
  );
  return (
    <div className="panel panel-pad mb-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Cell label={t('earned')} value={Number(row.clinic_revenue || 0)} />
        <Cell label={t('expenses')} value={Number(row.clinic_expenses || 0)} />
        <Cell label={t('team_pay')} value={Number(row.clinic_staff_cost || 0)} />
        <Cell label={t('net_profit')} value={Number(row.clinic_profit || 0)}
          tone={Number(row.clinic_profit) < 0 ? 'text-bad-600' : 'title'} />
      </div>
      <p className="text-caption muted mt-3">{t('earned_hint')}</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3 pt-3 border-t line">
        <Cell label={t('collected_of_month')} value={collected} tone="text-ok-600" />
        <Cell label={t('uncollected')} value={out} tone={out > 0 ? 'text-warn-600' : ''} />
        <Cell label={t('not_given_yet')} value={Number(row.clinic_deferred || 0)} />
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

// قبل ما أي مرتب يتسجّل إنه اتصرف: كل واحد باسمه وصافيه، والمجموع، ومقارنة بالشهر اللي فات.
export function PayDialog({ rows, month, cur, entries, onClose, onPay }) {
  const ar = getLang() === 'ar';
  const [on, setOn] = useState(() => new Set(rows.filter((x) => x.net > 0).map((x) => x.r.membership_id)));
  // آخر مرة اتدفعت منين بتتختار لوحدها
  const [from, setFrom] = useState(() => [...entries].filter((e) => e.paid_from).sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)))[0]?.paid_from || 'cash_outside');
  const picked = rows.filter((x) => on.has(x.r.membership_id));
  const total = round2(picked.reduce((s, x) => s + x.net, 0));
  const last = (id) => { const e = entries.find((x) => x.membership_id === id && x.period_month === addMonths(month, -1) && x.paid_on); return e ? entryNet(e) : null; };
  const toggle = (id) => setOn((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Modal wide title={t('pay_review_title', { month: `${monthName(Number(month.slice(5, 7)) - 1)} ${month.slice(0, 4)}` })} onClose={onClose}
      footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{t('back')}</button>
        <button type="button" className="btn-primary btn-md" disabled={!picked.length} onClick={() => firstClick('pay', 3000) && onPay(on, nextOn() ? from : null)}>{t('pay_confirm', { amount: money(total, cur), n: picked.length })}</button></>}>
      <p className="text-body-s muted mb-3">{t('pay_review_hint')}</p>
      <ul className="divide-y line">{rows.map((x) => { const before = last(x.r.membership_id); const diff = before == null ? 0 : round2(x.net - before); return (
        <li key={x.r.membership_id}><label className="flex items-center gap-3 py-2.5 cursor-pointer">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={on.has(x.r.membership_id)} onChange={() => toggle(x.r.membership_id)} />
          <span className="flex-1 min-w-0"><span className="block text-label title truncate">{ar ? x.r.full_name_ar || x.r.full_name_en : x.r.full_name_en}</span>
            <span className="block text-caption muted">{[money(x.base, cur), x.commission > 0 && `${t('commission')} ${money(x.commission, cur)}`, x.bonus > 0 && `${t('bonus')} ${money(x.bonus, cur)}`, x.deductions > 0 && `${t('deductions')} ${money(x.deductions, cur)}`, x.advance > 0 && `${t('advance')} ${money(x.advance, cur)}`].filter(Boolean).join(' · ')}</span></span>
          <span className="text-end shrink-0"><span className="block text-label title tabular">{money(x.net, cur)}</span>
            {Math.abs(diff) > 0 && before > 0 && Math.abs(diff) / before >= 0.1 && <span className="block text-caption text-warn-700">{t(diff > 0 ? 'pay_more_than' : 'pay_less_than', { amount: money(Math.abs(diff), cur) })}</span>}</span>
        </label></li>); })}</ul>
      <p className="flex justify-between text-title-3 title border-t line pt-3 mt-1"><span>{t('total')}</span><span className="tabular">{money(total, cur)}</span></p>
      {nextOn() && <div className="mt-4"><PaidFrom value={from} onChange={setFrom} /></div>}
    </Modal>
  );
}

/** مرتبات شهر: كل واحد أساسيه وعمولته وصافيه، والصرف. نفس الحسبة في صفحة المرتبات وشاشة المحاسب وصاحب المركز. */
export function usePayroll(month) {
  const { clinicId, can } = useApp();
  const entries = useTable('payroll_entries');
  const staff = useTable('memberships');
  const expenses = useTable('expenses');
  const toast = useToast();
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [edits, setEdits] = useState({});
  const [review, setReview] = useState([]);
  const locked = useClosed().month(month);
  // The owner, and the accountant (payroll view plus expenses), may record payroll.
  const canPay = can('staff.manage') || (can('payroll.view') && can('expenses.edit'));

  useEffect(() => { setReport(null); setEdits({}); }, [clinicId, month]);
  // An expense or a salary changes the month's profit, so the figures are read again after either.
  useEffect(() => {
    let live = true;
    setError('');
    supabase.rpc('payroll_report', { p_clinic: clinicId, p_month: month }).then(({ data, error: e }) => {
      if (!live) return;
      if (e) setError(navigator.onLine ? e.message : t('online_only')); else setReport(data);
    });
    return () => { live = false; };
  }, [clinicId, month, expenses, entries]);

  // Partners paid in earlier months: paid against due. Read again whenever pay or expenses change.
  useEffect(() => {
    let live = true;
    supabase.rpc('payroll_review', { p_clinic: clinicId }).then(({ data }) => { if (live) setReview(data || []); });
    return () => { live = false; };
  }, [clinicId, entries, expenses]);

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
    const correction = Number(ed.correction ?? e?.correction ?? 0);
    const paid = !!e?.paid_on;
    const beforeFix = round2(base + commission + bonus - deductions - advance);
    // The difference from earlier months. A deduction stops at this month's pay and the rest waits.
    const owedBefore = priorBalance(review, entries, r.membership_id, e?.id);
    const fits = round2(Math.max(owedBefore, -Math.max(0, beforeFix)));
    return { r, e, paid, base, commission, bonus, deductions, advance, correction, owedBefore, fits, net: round2(beforeFix + correction) };
  }), [report, entries, edits, month, staff, review]);

  const setEdit = (id, k, v) => setEdits({ ...edits, [id]: { ...(edits[id] || {}), [k]: v } });
  // only = اللي اتعلّم عليهم بس، والباقي بيتحفظ من غير صرف.
  const saveAll = (only, from) => {
    for (const x of rows.filter((y) => !y.paid)) {
      const row = { base_salary: x.base, commission: x.commission, bonus: x.bonus, deductions: x.deductions, advance_deduction: x.advance, correction: x.correction, ...(only?.has(x.r.membership_id) ? { paid_on: today(), ...(from ? { paid_from: from } : {}) } : {}) };
      if (x.e) sync.update('payroll_entries', x.e.id, row);
      else sync.insert('payroll_entries', { membership_id: x.r.membership_id, period_month: month, ...row });
    }
    if (from === 'cash') outOfDrawer('salary', round2(rows.filter((x) => !x.paid && only.has(x.r.membership_id)).reduce((s, x) => s + x.net, 0)), `${monthName(Number(month.slice(5, 7)) - 1)} ${month.slice(0, 4)}`);
    setEdits({});
    toast(only ? t('pay_done', { n: only.size }) : t('saved'));
  };
  return { rows, report, error, review, entries, locked, canPay, setEdit, saveAll };
}

export function Payroll() {
  const saveFile = useExport();
  const { clinicId, clinic, can } = useApp();
  const toast = useToast();
  const [params] = useSearchParams();
  const [month, setMonth] = useState(/^\d{4}-\d\d$/.test(params.get('month') || '') ? `${params.get('month')}-01` : addMonths(monthStart(), -1));
  const { rows, report, error, review, entries, locked, canPay, setEdit, saveAll } = usePayroll(month);
  const [debtors, setDebtors] = useState(false);
  const [debtCount, setDebtCount] = useState(0);
  const cur = clinic?.currency || 'EGP';
  // الصرف بيتراجع الأول: مين هياخد كام، والمجموع.
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    if (!can('billing.view')) return undefined;
    let live = true;
    supabase.rpc('collections_report', { p_clinic: clinicId })
      .then(({ data }) => { if (live && data) setDebtCount(data.length); });
    return () => { live = false; };
  }, [clinicId, can]);

  const closeMonth = async () => {
    try {
      await sync.direct('close_month', { p_clinic: clinicId, p_month: month });
      toast(t('saved'));
    } catch (e) { toast(directError(e), 'bad'); }
  };

  const ar = getLang() === 'ar';
  return (
    <div className="rise">
      <PageHead title={t('payroll')} actions={<>
        <DateField type="month" className="field w-auto" value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} aria-label={t('month')} />
        <GiveAdvanceButton />
        <button type="button" className="btn-secondary btn-md" onClick={() => saveFile('payroll', `payroll-${month.slice(0, 7)}.csv`, [
          ['Name', 'Sessions', 'Billed', 'Commission basis', 'Base', 'Commission', 'Bonus', 'Deductions', 'Advance', 'Earlier months', 'Net'],
          ...rows.map((x) => [x.r.full_name_en, x.r.sessions, x.r.billed, commissionLabel(x.r), x.base, x.commission, x.bonus, x.deductions, x.advance, x.correction, x.net])])}><Download size={16} />{t('export_csv')}</button>
      </>} />
      {error && <p className="chip chip-warn mb-3">{error}</p>}
      {debtors && <Debtors clinicId={clinicId} cur={cur} onClose={() => setDebtors(false)} />}
      {can('billing.view') && <MonthMoney row={rows[0]?.r} cur={cur} debts={debtCount} onShowDebts={() => setDebtors(true)} />}
      <PayReview review={review} rows={rows} cur={cur} canPay={canPay} locked={locked} onApply={(id, v) => setEdit(id, 'correction', v)} />
      <SalaryExpenses month={month} cur={cur} />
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
                  return <td key={k}><input className="field min-h-9 h-9 w-24 tabular" type="number" min="0" value={x[k]} disabled={!canPay || x.paid || locked} aria-label={t(field)}
                    onChange={(e) => setEdit(x.r.membership_id, field, e.target.value)} />
                    {k === 'commission' && !x.paid && !locked && canPay && x.e && round2(x.commission) !== round2(x.r.commission) && (
                      <button type="button" className="block text-caption text-teal-strong hover:underline" onClick={() => setEdit(x.r.membership_id, field, Number(x.r.commission))}>{t('use_calculated', { amount: money(x.r.commission, cur) })}</button>)}
                  </td>;
                })}
                {/* Read only: the deduction follows the plan agreed when the advance
                    was given, so it cannot be quietly changed on payday. */}
                <td className="tabular">
                  {x.advance > 0 ? money(x.advance, cur) : '—'}
                  {Number(x.r.advance_outstanding) > 0 && (
                    <div className="text-caption muted">{t('advance_left', { amount: money(x.r.advance_outstanding, cur) })}</div>
                  )}
                </td>
                <td className="tabular text-label title net-sticky">{money(x.net, cur)}
                  {x.correction !== 0 && <div className="text-caption muted font-normal">{t('correction_in', { amount: money(x.correction, cur) })}</div>}</td>
                <td>{x.e?.paid_on ? <span className="inline-flex items-center gap-1"><span className="chip chip-ok">{x.e.paid_on}</span>
                  {can('staff.manage') && !locked && <ReopenButton title={t('reopen_salary')} fn="reopen_payroll" args={{ p_entry: x.e.id }} />}</span> : '—'}</td>
              </tr>))}
            </tbody>
            <tfoot><tr><td colSpan={8} className="text-end text-label">{t('total')}</td><td className="tabular text-label title">{money(rows.reduce((s, x) => s + x.net, 0), cur)}</td><td /></tr></tfoot>
          </table>
        ) : <Empty />}
      </div>
      {canPay && (locked || addMonths(month, 1) <= today()) && (
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 panel panel-pad">
          <span className="text-body-s muted">{t(locked ? 'month_is_closed' : 'close_month_hint')}</span>
          {locked ? can('staff.manage') && <ReopenButton title={t('reopen_month')} fn="reopen_month" args={{ p_clinic: clinicId, p_month: month }} />
            : <ConfirmButton className="btn-secondary btn-md" message={t(rows.some((x) => !x.paid) ? 'close_month_unpaid' : 'close_month_confirm')} onConfirm={closeMonth}><Lock size={16} />{t('close_month')}</ConfirmButton>}
        </div>
      )}
      {canPay && !locked && rows.some((x) => !x.paid) && (
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="btn-secondary btn-md" onClick={() => saveAll(null)}><Save size={16} />{t('save_payroll')}</button>
          <button type="button" className="btn-primary btn-md" onClick={() => setPaying(true)}>{t('pay_check')}</button>
        </div>
      )}
      {paying && <PayDialog rows={rows.filter((x) => !x.paid)} month={month} cur={cur} entries={entries} onClose={() => setPaying(false)} onPay={(only, from) => { saveAll(only, from); setPaying(false); }} />}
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
