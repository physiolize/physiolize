import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { PaymentForm, PaymentStatus, useLastPaymentRequest } from './Access.jsx';
import { IS_LOCAL, SUPABASE_URL } from '../lib/config.js';
import { Plus, RefreshCw, Smartphone, BadgeCheck, AlertCircle, Download } from 'lucide-react';
import { subscriptionState, useSubscription, redeemPromo } from '../lib/subscription.js';
import { useApp, useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { supabase } from '../lib/supabase.js';
import { t, getLang } from '../lib/i18n.js';
import { money, fmtDate, dropNameCopies } from '../lib/format.js';
import { COUNTRIES, CURRENCIES } from '../lib/labels.js';
import { PageHead, Panel, Input, Select, Checkbox, Tabs, Modal, Empty, useToast, PicturePicker, clinicLogoUrl } from '../components/ui.jsx';
import { ClinicHours, ClinicHolidays } from '../components/Hours.jsx';
import { uploadPicture, forgetPicture } from '../lib/images.js';
import { nextOn } from '../lib/flags.js';
import { T } from '../next/catalog.js';

const FrontSettings = lazy(() => import('../next/FrontSettings.jsx'));
const SheetBuilder = lazy(() => import('../next/SheetBuilder.jsx'));

// A small editor for the simple lists a clinic keeps: services, packages, insurers...
function CatalogEditor({ table, columns, title }) {
  const rows = useTable(table);
  const toast = useToast();
  const [edit, setEdit] = useState(null);
  const blank = Object.fromEntries(columns.map((c) => [c.key, c.default ?? '']));
  const [errors, setErrors] = useState({});
  // Check each field here, with the message next to it, instead of a refusal later in the sync badge.
  const save = () => {
    const row = {};
    const er = {};
    for (const c of columns) {
      const v = edit[c.key];
      row[c.key] = c.type === 'number' ? (v === '' || v == null ? null : Number(v)) : c.type === 'bool' ? !!v : (typeof v === 'string' ? v.trim() || null : v);
      const n = row[c.key];
      if (c.required && (n === null || n === '')) er[c.key] = t('required');
      else if (c.type === 'number' && n !== null && (Number.isNaN(n) || (c.min != null && n < c.min) || (c.max != null && n > c.max))) {
        er[c.key] = t('between', { min: c.min ?? 0, max: c.max ?? '∞' });
      } else if (c.unique && n && rows.some((r) => r.id !== edit.id && String(r[c.key] || '').toLowerCase() === String(n).toLowerCase())) {
        er[c.key] = t('already_exists');
      }
    }
    if (row.name_en === null && row.name_ar) row.name_en = row.name_ar;
    if ('name_en' in row && !row.name_en) er.name_ar = t('name_required');
    if (row.kind === 'percent' && row.value > 100) er.value = t('between', { min: 0, max: 100 });
    setErrors(er);
    if (Object.keys(er).length) return;
    if (edit.id) sync.update(table, edit.id, row); else sync.insert(table, row);
    toast(t('saved'));
    setEdit(null);
  };
  const close = () => { setEdit(null); setErrors({}); };
  return (
    <Panel title={title} pad={false} actions={<button type="button" className="btn-primary btn-sm" onClick={() => setEdit(blank)}><Plus size={16} />{t('add')}</button>}>
      <div className="overflow-x-auto mt-2">
        {rows.length ? (
          <table className="table">
            <thead><tr>{columns.filter((c) => !c.hidden).map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="row-link" onClick={() => setEdit(dropNameCopies(r))}>
                {columns.filter((c) => !c.hidden).map((c) => <td key={c.key} className={c.type === 'number' ? 'tabular' : ''}>{c.render ? c.render(r) : c.type === 'bool' ? (r[c.key] ? t('yes') : t('no')) : (r[c.key] ?? '—')}</td>)}
              </tr>))}
            </tbody>
          </table>
        ) : <Empty />}
      </div>
      {edit && (
        <Modal title={edit.id ? t('edit') : t('add')} onClose={close}
          footer={<><button type="button" className="btn-secondary btn-md" onClick={close}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
          <div className="grid grid-cols-2 gap-3">
            {columns.map((c) => c.type === 'bool'
              ? <div key={c.key} className="col-span-2"><Checkbox label={c.label} checked={!!edit[c.key]} onChange={(v) => setEdit({ ...edit, [c.key]: v })} /></div>
              : c.options
                ? <Select key={c.key} label={c.label} value={edit[c.key] || ''} onChange={(e) => setEdit({ ...edit, [c.key]: e.target.value })} options={c.options} />
                : <Input key={c.key} label={c.label} type={c.type || 'text'} value={edit[c.key] ?? ''} dir={c.dir} error={errors[c.key]} required={c.required}
                  onChange={(e) => setEdit({ ...edit, [c.key]: e.target.value })} />)}
          </div>
        </Modal>
      )}
    </Panel>
  );
}

function ClinicProfile() {
  const { clinic } = useApp();
  const toast = useToast();
  const [f, setF] = useState(() => dropNameCopies(clinic));
  const [logoBusy, setLogoBusy] = useState(false);
  const ar = getLang() === 'ar';
  const logo = clinicLogoUrl(clinic.logo_path);

  // The logo saves the moment it is chosen, not with the rest of the form: nobody expects to press
  // Save after picking a picture, and an unsaved logo on an invoice preview would be a lie.
  const pickLogo = async (file) => {
    if (!navigator.onLine) return toast(t('online_only'), 'bad');
    setLogoBusy(true);
    const old = clinic.logo_path;
    try {
      const path = await uploadPicture({ bucket: 'clinic-logos', dir: clinic.id, file, max: 512 });
      sync.update('clinics', clinic.id, { logo_path: path });
      await forgetPicture('clinic-logos', old);
      toast(t('saved'));
    } catch (err) {
      const key = err?.message || 'picture_failed';
      toast(t(key) === key ? t('picture_failed') : t(key), 'bad');
    }
    setLogoBusy(false);
  };
  const removeLogo = async () => {
    const old = clinic.logo_path;
    sync.update('clinics', clinic.id, { logo_path: null });
    await forgetPicture('clinic-logos', old);
    toast(t('saved'));
  };
  const save = () => {
    const keys = ['name_en', 'name_ar', 'country', 'currency', 'phone', 'email', 'address', 'tax_registration_number', 'vat_enabled', 'vat_rate', 'e_invoicing_enabled', 'default_session_minutes', 'cosign_enabled', 'timezone', 'default_locale', 'overuse_threshold', 'package_income_on'];
    // اسم واحد يكفي: لو الإنجليزي فاضي، العربي بيتحط مكانه (الخانة دي لازم تتملى).
    const nameAr = (f.name_ar || '').trim();
    const nameEn = (f.name_en || '').trim() || nameAr;
    if (!nameEn) { toast(t('name_required'), 'bad'); return; }
    const g = { ...f, name_en: nameEn, name_ar: nameAr };
    const patch = {};
    for (const k of keys) if (JSON.stringify(g[k] ?? null) !== JSON.stringify(clinic[k] ?? null)) patch[k] = typeof g[k] === 'string' ? g[k].trim() || null : g[k];
    if ('vat_rate' in patch) patch.vat_rate = Number(patch.vat_rate || 0);
    if ('overuse_threshold' in patch) {
      const v = Number(patch.overuse_threshold);
      if (Number.isFinite(v) && v >= 0 && v <= 500) patch.overuse_threshold = v; else delete patch.overuse_threshold;
    }
    if ('default_session_minutes' in patch) patch.default_session_minutes = Number(patch.default_session_minutes || 45);
    if (Object.keys(patch).length) sync.update('clinics', clinic.id, patch);
    toast(t('saved'));
  };
  return (
    <div className="space-y-4">
      <Panel title={t('clinic_profile')}>
        <PicturePicker label={t('clinic_logo')} hint={t('clinic_logo_hint')} url={logo}
          busy={logoBusy} onPick={pickLogo} onRemove={clinic.logo_path ? removeLogo : undefined} />
        <div className="grid sm:grid-cols-2 gap-4 mt-4">
          <Input label={t('clinic_name_ar')} value={f.name_ar || ''} onChange={(e) => setF({ ...f, name_ar: e.target.value })} dir="rtl" />
          <Input label={t('clinic_name_en')} value={f.name_en || ''} onChange={(e) => setF({ ...f, name_en: e.target.value })} dir="ltr" />
          <Select label={t('country')} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} options={COUNTRIES.map((c) => ({ value: c[0], label: ar ? c[2] : c[1] }))} />
          <Select label={t('currency')} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          <Input label={t('phone')} value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" />
          <Input label={t('email')} value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" />
          <Input label={t('address')} value={f.address || ''} onChange={(e) => setF({ ...f, address: e.target.value })} className="sm:col-span-2" />
          <Select label={t('language')} value={f.default_locale} onChange={(e) => setF({ ...f, default_locale: e.target.value })} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
          <Input label={t('timezone')} value={f.timezone || ''} onChange={(e) => setF({ ...f, timezone: e.target.value })} dir="ltr" />
        </div>
      </Panel>
      <Panel title={t('tax_settings')}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label={t('tax_registration')} value={f.tax_registration_number || ''} onChange={(e) => setF({ ...f, tax_registration_number: e.target.value })} dir="ltr" />
          <Input label={t('vat_rate')} type="number" min="0" max="100" value={f.vat_rate} onChange={(e) => setF({ ...f, vat_rate: e.target.value })} disabled={!f.vat_enabled} />
          <Checkbox label={t('vat_enabled')} checked={f.vat_enabled} onChange={(v) => setF({ ...f, vat_enabled: v })} />
          <Checkbox label={t('e_invoicing')} hint={t('e_invoicing_hint')} checked={f.e_invoicing_enabled} onChange={(v) => setF({ ...f, e_invoicing_enabled: v })} />
        </div>
      </Panel>
      <Panel title={t('accounts_settings')}>
        <Select label={t('package_income_on')} value={f.package_income_on || 'session'} onChange={(e) => setF({ ...f, package_income_on: e.target.value })} hint={t('package_income_hint')}
          options={['session', 'sale'].map((v) => ({ value: v, label: t(`package_income_${v}`) }))} />
      </Panel>
      <Panel title={t('clinical_settings')}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label={t('default_session_minutes')} type="number" min="5" max="480" value={f.default_session_minutes} onChange={(e) => setF({ ...f, default_session_minutes: e.target.value })} />
          <Checkbox label={t('cosign_enabled')} checked={f.cosign_enabled} onChange={(v) => setF({ ...f, cosign_enabled: v })} />
        </div>
      </Panel>
      <Panel title={t('inventory')}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label={`${t('overuse_threshold')} (%)`} type="number" min="0" max="500" value={f.overuse_threshold ?? 20}
            onChange={(e) => setF({ ...f, overuse_threshold: e.target.value === '' ? '' : Number(e.target.value) })} hint={t('overuse_threshold_hint')} />
        </div>
      </Panel>
      <div className="flex justify-end"><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></div>
    </div>
  );
}

function DeviceData() {
  const [busy, setBusy] = useState(false);
  return (
    <Panel title={t('data_on_device')}>
      <p className="text-body mb-4"><Smartphone size={18} className="inline me-1" />{t('data_on_device_body')}</p>
      <button type="button" className="btn-secondary btn-md" disabled={busy} onClick={async () => { setBusy(true); await sync.refreshAll(); setBusy(false); }}>
        <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />{t('refresh_all')}
      </button>
    </Panel>
  );
}

function SubscriptionPanel() {
  const { clinicId, clinic } = useApp();
  const [sub, , setSub] = useSubscription(clinicId);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();
  const [req, setReq] = useLastPaymentRequest(clinicId);
  const st = subscriptionState(sub);
  const ok = ['free_life', 'free_until', 'paid_until'].includes(st.kind);
  const apply = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    if (!navigator.onLine) return setErr(t('promo_offline'));
    setBusy(true); setErr('');
    const r = await redeemPromo(clinicId, code);
    setBusy(false);
    if (!r.ok) return setErr(t(r.error));
    setSub(r.subscription); setCode(''); toast(t('promo_done'));
  };

  if (clinic?.is_demo) return <Panel title={t('subscription')}><p className="text-body">{t('sub_demo')}</p></Panel>;
  return (
    <div className="space-y-4">
      <Panel title={t('subscription')}>
        <div className={`flex items-start gap-3 rounded-field p-4 ${ok ? 'bg-ok-50 text-ok-700' : 'bg-warn-50 text-warn-700'}`} role="status">
          {ok ? <BadgeCheck size={20} className="shrink-0 mt-0.5" /> : <AlertCircle size={20} className="shrink-0 mt-0.5" />}
          <div>
            <div className="text-label">
              {st.kind === 'free_life' && t('sub_free_life')}
              {st.kind === 'free_until' && t('sub_free_until', { date: fmtDate(st.until) })}
              {st.kind === 'paid_until' && t('sub_paid_until', { date: fmtDate(st.until) })}
              {st.kind === 'inactive' && t('sub_inactive')}
              {st.kind === 'unknown' && t('sub_unavailable')}
            </div>
            {st.kind === 'inactive' && <p className="text-body-s mt-1">{t('sub_inactive_body')}</p>}
          </div>
        </div>
      </Panel>
      <PaymentStatus req={req} />
      {req?.status !== 'pending' && (
        <Panel title={t('renew_subscription')}>
          <PaymentForm clinicId={clinicId} clinic={clinic} sub={sub} onSent={setReq} />
        </Panel>
      )}
      <Panel title={t('promo_code')}>
        <form onSubmit={apply} className="flex flex-col sm:flex-row gap-2" noValidate>
          <label className="sr-only" htmlFor="promo">{t('promo_code')}</label>
          <input id="promo" dir="ltr" className="field sm:max-w-xs uppercase tracking-wider" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" aria-invalid={err ? 'true' : undefined} />
          <button type="submit" className="btn-primary btn-md" disabled={busy || !code.trim()}>{t('promo_apply')}</button>
        </form>
        {err && <div className="error-text mt-2" role="alert">{err}</div>}
      </Panel>
    </div>
  );
}

export default function Settings() {
  const { clinic } = useApp();
  const loc = useLocation();
  const [tab, setTab] = useState(loc.state?.tab || (nextOn() && new URLSearchParams(loc.search).get('tab')) || 'clinic');
  const cur = clinic?.currency || 'EGP';
  const nameCols = [{ key: 'name_ar', label: t('name_ar'), dir: 'rtl' }, { key: 'name_en', label: t('name_en'), dir: 'ltr' }];
  return (
    <div className="rise">
      <PageHead title={t('settings')} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'clinic', label: t('clinic_profile') }, { value: 'subscription', label: IS_LOCAL ? t('clinic_server') : t('subscription') }, { value: 'services', label: t('services') }, { value: 'packages', label: t('packages') },
        { value: 'modalities', label: t('modalities') }, { value: 'insurers', label: t('insurers') }, { value: 'coupons', label: t('coupons') },
        { value: 'hours', label: t('clinic_hours') },
        { value: 'branches', label: t('branches') }, { value: 'expense_categories', label: t('expense_categories') }, { value: 'device', label: t('data_on_device') },
        ...(nextOn() ? [{ value: 'front', label: T('Front desk', 'الاستقبال') }, { value: 'sheets', label: t('assessment_sheets') }] : []),
      ]} />
      {tab === 'clinic' && <ClinicProfile key={clinic?.updated_at} />}
      {tab === 'hours' && (
        <div className="space-y-4">
          <ClinicHours />
          <ClinicHolidays />
        </div>
      )}
      {tab === 'subscription' && (IS_LOCAL ? <ServerPanel /> : <SubscriptionPanel />)}
      {tab === 'services' && <CatalogEditor table="services" title={t('services')} columns={[...nameCols,
        { key: 'price', label: t('price'), type: 'number', required: true, min: 0, render: (r) => money(r.price, cur) }, { key: 'default_minutes', label: t('default_minutes'), type: 'number', min: 5, max: 480 },
        { key: 'taxable', label: t('taxable'), type: 'bool', default: false }, { key: 'active', label: t('active'), type: 'bool', default: true }]} />}
      {tab === 'packages' && <CatalogEditor table="packages" title={t('packages')} columns={[...nameCols,
        { key: 'sessions_count', label: t('sessions_count'), type: 'number', required: true, min: 1, max: 200 }, { key: 'price', label: t('price'), type: 'number', required: true, min: 0, render: (r) => money(r.price, cur) },
        { key: 'valid_days', label: t('valid_days'), type: 'number', min: 1 }, { key: 'taxable', label: t('taxable'), type: 'bool', default: false }, { key: 'active', label: t('active'), type: 'bool', default: true }]} />}
      {tab === 'modalities' && <CatalogEditor table="modalities" title={t('modalities')} columns={[...nameCols, { key: 'active', label: t('active'), type: 'bool', default: true }]} />}
      {tab === 'insurers' && <CatalogEditor table="insurers" title={t('insurers')} columns={[...nameCols,
        { key: 'coverage_percent', label: t('coverage_percent'), type: 'number', min: 0, max: 100 }, { key: 'contact_email', label: t('email'), dir: 'ltr' },
        { key: 'contact_phone', label: t('phone'), dir: 'ltr', hidden: true }, { key: 'active', label: t('active'), type: 'bool', default: true }]} />}
      {tab === 'coupons' && <CatalogEditor table="coupons" title={t('coupons')} columns={[
        { key: 'code', label: t('coupon'), dir: 'ltr', required: true, unique: true }, { key: 'kind', label: t('discount'), options: [{ value: 'percent', label: t('discount_percent') }, { value: 'amount', label: t('discount_amount') }], default: 'percent', render: (r) => t(r.kind === 'percent' ? 'discount_percent' : 'discount_amount') },
        { key: 'value', label: t('amount'), type: 'number', required: true, min: 0 }, { key: 'valid_to', label: t('valid_to'), type: 'date', render: (r) => fmtDate(r.valid_to) },
        { key: 'max_uses', label: t('max_uses'), type: 'number', min: 1 }, { key: 'active', label: t('active'), type: 'bool', default: true }]} />}
      {tab === 'branches' && <CatalogEditor table="branches" title={t('branches')} columns={[...nameCols,
        { key: 'city', label: t('city') }, { key: 'address', label: t('address'), hidden: true }, { key: 'phone', label: t('phone'), dir: 'ltr' }, { key: 'active', label: t('active'), type: 'bool', default: true }]} />}
      {tab === 'expense_categories' && <CatalogEditor table="expense_categories" title={t('expense_categories')} columns={nameCols} />}
      {tab === 'device' && <DeviceData />}
      {tab === 'front' && nextOn() && <Suspense fallback={null}><FrontSettings CatalogEditor={CatalogEditor} nameCols={nameCols} /></Suspense>}
      {tab === 'sheets' && nextOn() && <Suspense fallback={null}><SheetBuilder /></Suspense>}
    </div>
  );
}

// The clinic edition runs on the clinic's own computer: this panel is where the manager sees that
// the backups are happening and can take one before anything risky.
function ServerPanel() {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState('');
  const load = () => fetch(`${SUPABASE_URL}/local/v1/status`).then((r) => r.json()).then(setInfo).catch(() => setInfo(null));
  useEffect(() => { load(); }, []);
  const call = async (path, what) => {
    setBusy(what);
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
    const body = await r.json().catch(() => ({}));
    setBusy('');
    if (!r.ok) return toast(body.message || t('not_saved'), 'bad');
    if (what === 'backup') toast(t('backup_done'));
    else toast(body.updating ? t('updating_now') : t('up_to_date'));
    load();
  };
  if (!info) return <Panel title={t('clinic_server')}><p className="muted">{t('loading')}</p></Panel>;
  const update = info.update || {};
  return (
    <div className="space-y-4">
      <Panel title={t('clinic_server')}>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-body-s">
          <div><dt className="muted">{t('version')}</dt><dd className="title ltr">{info.version}</dd></div>
          <div><dt className="muted">{t('device_number')}</dt><dd className="title ltr tabular">{info.fingerprint}</dd></div>
          <div><dt className="muted">{t('licence')}</dt><dd className="title">{info.licence?.clinic || '—'}</dd></div>
          <div><dt className="muted">{t('drive_folder')}</dt><dd className="title ltr break-all">{info.drive_dir || '—'}</dd></div>
          <div className="sm:col-span-2">
            <dt className="muted">{t('server_addresses')}</dt>
            <dd className="title ltr break-all">{(info.addresses || []).filter((u) => !u.includes('localhost')).join('  ·  ') || '—'}</dd>
          </div>
        </dl>
      </Panel>
      <Panel title={t('backups')}>
        <p className="text-body">{info.last_backup && !info.last_backup.startsWith('0001')
          ? `${t('last_backup')}: ${fmtDate(info.last_backup)}` : t('no_backup_yet')}</p>
        <button type="button" className="btn-secondary btn-md mt-3" disabled={!!busy} onClick={() => call('/local/v1/backup', 'backup')}>
          <RefreshCw size={16} />{busy === 'backup' ? t('loading') : t('backup_now')}
        </button>
      </Panel>
      <Panel title={t('updates')}>
        <p className="text-body">{update.available ? t('update_available', { v: update.available }) : t('up_to_date')}</p>
        <button type="button" className="btn-secondary btn-md mt-3" disabled={!!busy} onClick={() => call('/local/v1/update', 'update')}>
          <Download size={16} />{busy === 'update' ? t('loading') : update.available ? t('install_update') : t('check_updates')}
        </button>
      </Panel>
    </div>
  );
}
