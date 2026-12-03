// Screens around getting into a clinic: choosing one, answering invitations, paying the
// subscription, opening the demo, and (for Physiolize staff) reviewing payments.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Check, CheckCircle2, Clock, Copy, ExternalLink, LogOut, MailOpen, Upload, X } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { t, getLang, serverMessage } from '../lib/i18n.js';
import { fmtDate, fmtDateTime } from '../lib/format.js';
import { PLANS, ANNUAL_MONTHS, subscriptionState, useSubscription, redeemPromo } from '../lib/subscription.js';
import { AuthFrame } from './Auth.jsx';
import { Input, Modal, Select, useToast } from '../components/ui.jsx';

export const PAY_NUMBER = '01090120598';
const WHATSAPP = '201090120598';

const ROLES = {
  manager: ['Clinic manager', 'مدير العيادة'], operations: ['Operations', 'التشغيل'], physiotherapist: ['Physiotherapist', 'أخصائي علاج طبيعي'],
  senior_physiotherapist: ['Senior physiotherapist', 'أخصائي أول'], junior_physiotherapist: ['Junior physiotherapist', 'أخصائي مبتدئ'],
  reception: ['Reception', 'الاستقبال'], accountant: ['Accountant', 'المحاسب'],
};
const roleName = (k) => (ROLES[k] ? ROLES[k][getLang() === 'ar' ? 1 : 0] : k || '');
const clinicName = (c) => (getLang() === 'ar' ? c?.name_ar || c?.name_en : c?.name_en || c?.name_ar) || '';

// ---------------------------------------------------------------------------
// Someone who works in several clinics picks where to work now.
// ---------------------------------------------------------------------------
export function ClinicChooser() {
  const { memberships, setClinic, signOut } = useApp();
  const toast = useToast();
  return (
    <AuthFrame>
      <h2 className="text-title-3 title">{t('choose_clinic')}</h2>
      <p className="muted text-body-s mt-1 mb-4">{t('choose_clinic_body')}</p>
      <ul className="space-y-2">
        {memberships.map((m) => (
          <li key={m.clinic_id}>
            <button type="button" className="w-full panel p-4 flex items-center gap-3 text-start hover:border-brand-600"
              onClick={() => { setClinic(m.clinic_id); toast(t('now_in_clinic', { name: clinicName(m.clinics) })); }}>
              <Building2 className="text-brand-600 dark:text-brand-300 shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-label title truncate">{clinicName(m.clinics)}</span>
                <span className="block text-caption muted">{m.is_owner ? t('owner') : roleName(m.role_key)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-ghost btn-sm mt-4" onClick={() => signOut()}><LogOut size={16} />{t('sign_out')}</button>
    </AuthFrame>
  );
}

// ---------------------------------------------------------------------------
// Invitations to this account. Nobody joins a clinic without saying yes here.
// ---------------------------------------------------------------------------
export function InvitePrompt({ inline = false }) {
  const { invites, loadInvites, loadMemberships, setClinic } = useApp();
  const [busy, setBusy] = useState(null);
  const [hidden, setHidden] = useState(false);
  const toast = useToast();
  if (!invites.length || hidden) return null;
  const answer = async (inv, accept) => {
    setBusy(inv.membership_id);
    const { error } = await supabase.rpc('answer_invite', { p_membership: inv.membership_id, p_accept: accept });
    setBusy(null);
    if (error) return toast(serverMessage(error.message), 'bad');
    await loadInvites();
    if (accept) {
      await loadMemberships();
      setClinic(inv.clinic_id);
      toast(t('now_in_clinic', { name: clinicName({ name_ar: inv.clinic_name_ar, name_en: inv.clinic_name_en }) }));
    } else toast(t('invite_declined'));
  };
  const list = (
    <ul className="space-y-3">
      {invites.map((inv) => (
        <li key={inv.membership_id} className="panel p-4">
          <div className="flex items-start gap-3">
            <MailOpen className="text-brand-600 dark:text-brand-300 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-label title">{t('invite_from', { name: clinicName({ name_ar: inv.clinic_name_ar, name_en: inv.clinic_name_en }) })}</div>
              <div className="text-caption muted">{roleName(inv.role_key)} · {fmtDate(inv.invited_at)}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 justify-end mt-3">
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => answer(inv, false)}><X size={16} />{t('decline')}</button>
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => answer(inv, true)}><Check size={16} />{t('accept_join')}</button>
          </div>
        </li>
      ))}
    </ul>
  );
  if (inline) return <div className="mb-5"><h3 className="text-label title mb-2">{t('invites_waiting')}</h3>{list}</div>;
  return (
    <Modal title={t('invites_waiting')} onClose={() => setHidden(true)}>
      <p className="text-body-s muted mb-3">{t('invites_body')}</p>
      {list}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Payment: transfer, upload the screenshot, book the introduction visit, then WhatsApp.
// ---------------------------------------------------------------------------
function nextDays(n) {
  const out = [];
  const d = new Date();
  for (let i = 1; out.length < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    if (x.getDay() !== 5) out.push(x); // no visits on Friday
  }
  return out;
}
const HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

export function PaymentForm({ clinicId, clinic, sub, onSent }) {
  const toast = useToast();
  const [plan, setPlan] = useState(sub?.plan || 'clinic');
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState('vodafone_cash');
  const [sender, setSender] = useState('');
  const [phone, setPhone] = useState(clinic?.phone || '');
  const [file, setFile] = useState(null);
  const days = useMemo(() => nextDays(14), []);
  const [day, setDay] = useState('');
  const [hour, setHour] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const price = PLANS.find((p) => p.id === plan)?.price || 0;
  const amount = months === 12 ? price * ANNUAL_MONTHS : price;
  const ar = getLang() === 'ar';
  const dayLabel = (d) => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  const hourLabel = (h) => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date(2026, 0, 1, h));
  const copy = async () => {
    try { await navigator.clipboard.writeText(PAY_NUMBER); toast(t('copied')); } catch { /* not allowed */ }
  };
  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (sender.trim().length < 3) er.sender = t('pay_sender_required');
    if (!file) er.file = t('pay_proof_required');
    else if (file.size > 8 * 1024 * 1024) er.file = t('proof_too_big');
    if (!day) er.day = t('required');
    if (!hour) er.hour = t('required');
    if (phone.replace(/\D/g, '').length < 8) er.phone = t('enter_phone');
    setErrors(er);
    if (Object.keys(er).length) return;
    if (!navigator.onLine) return toast(t('online_only'), 'bad');
    setBusy(true);
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png';
    const path = `${clinicId}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from('payment-proofs').upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (up.error) { setBusy(false); return toast(serverMessage(up.error.message), 'bad'); }
    const d = new Date(day); d.setHours(Number(hour), 0, 0, 0);
    const { data, error } = await supabase.from('payment_requests').insert({
      clinic_id: clinicId, plan, months, amount, method, sender: sender.trim(), proof_path: path, visit_at: d.toISOString(), contact_phone: phone.trim(),
    }).select().single();
    setBusy(false);
    if (error) return toast(serverMessage(error.message), 'bad');
    const msg = [
      t('wa_hello'),
      `${t('clinic')}: ${clinicName(clinic)}`,
      `${t('plan')}: ${t(`plan_${plan}`)} · ${months === 12 ? t('yearly') : t('monthly')}`,
      `${t('amount')}: ${Number(data.amount).toLocaleString('en')} ${t('egp')}`,
      `${t('pay_method')}: ${t(`pay_${method}`)} · ${t('pay_sender')}: ${sender.trim()}`,
      `${t('intro_visit')}: ${dayLabel(d)} ${hourLabel(Number(hour))}`,
      `${t('ref')}: ${data.id.slice(0, 8).toUpperCase()}`,
    ].join('\n');
    onSent?.(data);
    window.location.assign(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`);
  };
  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <section>
        <h3 className="text-label title mb-2">1. {t('choose_plan')}</h3>
        <div className="grid sm:grid-cols-3 gap-3" role="radiogroup" aria-label={t('choose_plan')}>
          {PLANS.map((p) => {
            const on = plan === p.id;
            return (
              <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(p.id)}
                className={`text-start rounded-panel border p-4 transition-colors ${on ? 'border-brand-600 bg-brand-50 dark:bg-night-elevated' : 'line hover:border-brand-400'}`}>
                <div className="text-title-3 title">{t(`plan_${p.id}`)}</div>
                <div className="text-body-s muted">{t(`plan_${p.id}_desc`)}</div>
                <div className="mt-2"><span className="text-title-3 title ltr tabular">{p.price.toLocaleString('en')}</span> <span className="text-body-s muted">{t('egp_month')}</span></div>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2 mt-3" role="radiogroup" aria-label={t('billing_period')}>
          {[1, 12].map((m) => (
            <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)}
              className={`chip ${months === m ? 'chip-brand' : 'chip-grey'} cursor-pointer`}>{m === 12 ? t('yearly_save') : t('monthly')}</button>
          ))}
        </div>
        <p className="text-body mt-3">{t('to_pay')} <b className="title"><span className="ltr tabular">{amount.toLocaleString('en')}</span> {t('egp')}</b></p>
      </section>

      <section>
        <h3 className="text-label title mb-2">2. {t('pay_transfer')}</h3>
        <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label={t('pay_method')}>
          {['vodafone_cash', 'instapay'].map((m) => (
            <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
              className={`text-start rounded-panel border p-4 ${method === m ? 'border-brand-600 bg-brand-50 dark:bg-night-elevated' : 'line hover:border-brand-400'}`}>
              <div className="text-label title">{t(`pay_${m}`)}</div>
              <div className="text-body-s muted mt-1">{t(`pay_${m}_how`)}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 mt-3">
          <span className="text-body">{t('pay_to_number')}</span>
          <b className="ltr tabular text-title-3 title">{PAY_NUMBER}</b>
          <button type="button" className="btn-ghost btn-sm" onClick={copy} aria-label={t('copy')}><Copy size={16} /></button>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 mt-3">
          <Input label={method === 'instapay' ? t('pay_sender_instapay') : t('pay_sender_wallet')} value={sender} dir="ltr" onChange={(e) => setSender(e.target.value)} error={errors.sender} required />
          <Input label={t('whatsapp_number')} value={phone} type="tel" dir="ltr" onChange={(e) => setPhone(e.target.value)} error={errors.phone} required />
        </div>
      </section>

      <section>
        <h3 className="text-label title mb-2">3. {t('pay_proof')}</h3>
        <label className={`flex items-center gap-3 rounded-panel border border-dashed p-4 cursor-pointer ${errors.file ? 'border-bad-600' : 'line hover:border-brand-400'}`}>
          <Upload className="text-brand-600 dark:text-brand-300 shrink-0" />
          <span className="flex-1 min-w-0 text-body-s">{file ? <span className="title break-all">{file.name}</span> : t('pay_proof_pick')}</span>
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] || null); setErrors((x) => ({ ...x, file: undefined })); }} />
        </label>
        {errors.file && <div className="error-text mt-1" role="alert">{errors.file}</div>}
      </section>

      <section>
        <h3 className="text-label title mb-1">4. {t('intro_visit')}</h3>
        <p className="text-body-s muted mb-3">{t('intro_visit_body')}</p>
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label={t('date')} value={day} onChange={(e) => setDay(e.target.value)} error={errors.day} required
            options={[{ value: '', label: t('choose') }, ...days.map((d) => ({ value: d.toDateString(), label: dayLabel(d) }))]} />
          <Select label={t('time')} value={hour} onChange={(e) => setHour(e.target.value)} error={errors.hour} required
            options={[{ value: '', label: t('choose') }, ...HOURS.map((h) => ({ value: String(h), label: hourLabel(h) }))]} />
        </div>
      </section>

      <div className="flex justify-end">
        <button type="submit" className="btn-primary btn-lg" disabled={busy}>{busy ? t('sending') : t('pay_submit')}</button>
      </div>
      <p className="text-caption muted">{t('pay_after')}</p>
    </form>
  );
}

function PromoForm({ clinicId, onDone }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const apply = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    if (!navigator.onLine) return setErr(t('promo_offline'));
    setBusy(true); setErr('');
    const r = await redeemPromo(clinicId, code);
    setBusy(false);
    if (!r.ok) return setErr(t(r.error));
    onDone(r.subscription);
  };
  return (
    <form onSubmit={apply} noValidate>
      <label className="text-label title block mb-2" htmlFor="promo-lock">{t('have_promo')}</label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input id="promo-lock" dir="ltr" className="field sm:max-w-xs uppercase tracking-wider" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" aria-invalid={err ? 'true' : undefined} />
        <button type="submit" className="btn-secondary btn-md" disabled={busy || !code.trim()}>{t('promo_apply')}</button>
      </div>
      {err && <div className="error-text mt-2" role="alert">{err}</div>}
    </form>
  );
}

export function useLastPaymentRequest(clinicId) {
  const [req, setReq] = useState(undefined);
  useEffect(() => {
    if (!clinicId || !navigator.onLine) return;
    supabase.from('payment_requests').select('*').eq('clinic_id', clinicId).order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setReq(data?.[0] || null));
  }, [clinicId]);
  return [req, setReq];
}

export function PaymentStatus({ req }) {
  if (!req) return null;
  if (req.status === 'pending') {
    return (
      <div className="flex items-start gap-3 rounded-field p-4 bg-warn-50 text-warn-700" role="status">
        <Clock size={20} className="shrink-0 mt-0.5" />
        <div>
          <div className="text-label">{t('pay_pending')}</div>
          <p className="text-body-s mt-1">{t('pay_pending_body', { date: fmtDateTime(req.visit_at) })}</p>
          <a className="btn-secondary btn-sm mt-3" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer"><ExternalLink size={16} />{t('open_whatsapp')}</a>
        </div>
      </div>
    );
  }
  if (req.status === 'rejected') {
    return (
      <div className="flex items-start gap-3 rounded-field p-4 bg-bad-50 text-bad-700" role="alert">
        <X size={20} className="shrink-0 mt-0.5" />
        <div>
          <div className="text-label">{t('pay_rejected')}</div>
          {req.review_note && <p className="text-body-s mt-1">{req.review_note}</p>}
        </div>
      </div>
    );
  }
  return null;
}

// The whole app for a clinic whose subscription is not active.
export function Locked() {
  const { clinicId, memberships, setClinic, signOut, prefs, setPrefs } = useApp();
  const m = memberships.find((x) => x.clinic_id === clinicId);
  const clinic = m?.clinics;
  const manager = m?.is_owner || (m?.permissions || []).includes('settings.manage');
  const [sub, reload, setSub] = useSubscription(clinicId);
  const [req, setReq] = useLastPaymentRequest(clinicId);
  const toast = useToast();
  // Check again when the person comes back to the tab, so an approval opens the clinic at once.
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', f);
    const id = setInterval(reload, 60000);
    return () => { document.removeEventListener('visibilitychange', f); clearInterval(id); };
  }, [reload]);
  const others = memberships.filter((x) => x.clinic_id !== clinicId);
  return (
    <div className="min-h-screen">
      <header className="bg-white dark:bg-night-surface border-b line">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-3">
          <Building2 className="text-brand-600 dark:text-brand-300 shrink-0" />
          <span className="text-label title truncate flex-1">{clinicName(clinic)}</span>
          {others.length > 0 && (
            <select aria-label={t('switch_clinic')} className="field h-9 w-auto max-w-[45%]" value="" onChange={(e) => {
              const o = others.find((x) => x.clinic_id === e.target.value);
              setClinic(e.target.value); toast(t('now_in_clinic', { name: clinicName(o?.clinics) }));
            }}>
              <option value="">{t('switch_clinic')}</option>
              {others.map((o) => <option key={o.clinic_id} value={o.clinic_id}>{clinicName(o.clinics)}</option>)}
            </select>
          )}
          <button type="button" className="btn-ghost btn-sm" onClick={() => setPrefs({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })}>{t('switch_language')}</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => signOut()} aria-label={t('sign_out')}><LogOut size={16} /></button>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-title-2 title">{t('sub_locked_title')}</h1>
          <p className="text-body muted mt-1">{manager ? t('sub_locked_body') : t('sub_locked_staff')}</p>
        </div>
        <InvitePrompt inline />
        {manager && (
          <>
            <PaymentStatus req={req} />
            <div className="panel panel-pad"><PromoForm clinicId={clinicId} onDone={(s) => { setSub(s); toast(t('promo_done')); }} /></div>
            {req?.status !== 'pending' && (
              <div className="panel panel-pad">
                <h2 className="text-title-3 title mb-4">{t('pay_subscribe')}</h2>
                <PaymentForm clinicId={clinicId} clinic={clinic} sub={sub} onSent={setReq} />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export function useClinicLocked() {
  const { clinicId, memberships, isDemo } = useApp();
  const [sub] = useSubscription(clinicId);
  const m = memberships.find((x) => x.clinic_id === clinicId);
  if (!clinicId || isDemo || m?.clinics?.is_demo) return false;
  return subscriptionState(sub).kind === 'inactive';
}

// ---------------------------------------------------------------------------
// The demo link: a private copy of the sample clinic for this visitor only.
// ---------------------------------------------------------------------------
export function DemoStart() {
  const { session, isDemo, signOut } = useApp();
  const nav = useNavigate();
  const [state, setState] = useState('idle');
  const start = async () => {
    setState('busy');
    if (session) await signOut({ discard: isDemo });
    const { data, error } = await supabase.functions.invoke('demo-session', { body: {} });
    if (error || !data?.access_token) return setState(data?.error === 'busy' ? 'busy_limit' : 'failed');
    await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    nav('/', { replace: true });
  };
  useEffect(() => {
    if (session === undefined) return;
    if (!session || isDemo) start();
  }, [session === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <AuthFrame>
      <h2 className="text-title-3 title">{t('demo_title')}</h2>
      {state === 'idle' && session && !isDemo ? (
        <div className="space-y-4 mt-2">
          <p className="text-body">{t('demo_signs_out')}</p>
          <div className="flex gap-2 justify-end">
            <Link to="/" className="btn-secondary btn-md">{t('cancel')}</Link>
            <button type="button" className="btn-primary btn-md" onClick={start}>{t('demo_open')}</button>
          </div>
        </div>
      ) : state === 'failed' || state === 'busy_limit' ? (
        <div className="space-y-4 mt-2" role="alert">
          <p className="text-body">{state === 'busy_limit' ? t('demo_busy') : t('demo_failed')}</p>
          <button type="button" className="btn-primary btn-md" onClick={start}>{t('try_again')}</button>
        </div>
      ) : <p className="muted mt-2" role="status">{t('demo_preparing')}</p>}
    </AuthFrame>
  );
}

// ---------------------------------------------------------------------------
// Physiolize staff: payments waiting for review.
// ---------------------------------------------------------------------------
export function AdminPayments() {
  const { session, isAdmin } = useApp();
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [reject, setReject] = useState(null);
  const [note, setNote] = useState('');
  const load = async () => {
    const { data, error } = await supabase.rpc('admin_payment_requests');
    if (error) return toast(serverMessage(error.message), 'bad');
    setRows(data || []);
  };
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  if (session === undefined) return null;
  if (!session) return <AuthFrame><p className="text-body">{t('sign_in_first')}</p><Link className="btn-primary btn-md mt-4" to="/login">{t('sign_in')}</Link></AuthFrame>;
  if (!isAdmin) return <AuthFrame><p className="text-body">{t('not_allowed')}</p><Link className="btn-secondary btn-md mt-4" to="/">{t('back')}</Link></AuthFrame>;
  const view = async (r) => {
    const w = window.open('', '_blank');
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(r.proof_path, 600);
    if (error || !data?.signedUrl) { w?.close(); return toast(serverMessage(error?.message || 'Not found'), 'bad'); }
    if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  };
  const review = async (r, approve, why) => {
    const { error } = await supabase.rpc('review_payment', { p_id: r.id, p_approve: approve, p_note: why || null });
    if (error) return toast(serverMessage(error.message), 'bad');
    toast(approve ? t('pay_approved_done') : t('pay_rejected_done'));
    setReject(null); setNote('');
    load();
  };
  const tone = { pending: 'chip-warn', approved: 'chip-ok', rejected: 'chip-bad' };
  return (
    <div className="min-h-screen">
      <header className="bg-white dark:bg-night-surface border-b line">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center gap-3">
          <h1 className="text-title-3 title flex-1">{t('admin_payments')}</h1>
          <button type="button" className="btn-secondary btn-sm" onClick={load}>{t('refresh')}</button>
          <Link to="/" className="btn-ghost btn-sm">{t('back')}</Link>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-6">
        {rows === null ? <p className="muted">{t('loading')}</p> : !rows.length ? <p className="muted">{t('no_payments_yet')}</p> : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} className="panel panel-pad">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-label title">{r.clinic_name}</span>
                      <span className={`chip ${tone[r.status]}`}>{t(`pay_status_${r.status}`)}</span>
                      <span className="text-caption muted ltr">{r.id.slice(0, 8).toUpperCase()}</span>
                    </div>
                    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-body-s mt-2">
                      <div><dt className="inline muted">{t('email')}: </dt><dd className="inline ltr">{r.owner_email}</dd></div>
                      <div><dt className="inline muted">{t('plan')}: </dt><dd className="inline">{t(`plan_${r.plan}`)} · {r.months === 12 ? t('yearly') : t('monthly')}</dd></div>
                      <div><dt className="inline muted">{t('amount')}: </dt><dd className="inline ltr tabular">{Number(r.amount).toLocaleString('en')} {t('egp')}</dd></div>
                      <div><dt className="inline muted">{t('pay_method')}: </dt><dd className="inline">{t(`pay_${r.method}`)} · <span className="ltr">{r.sender}</span></dd></div>
                      <div><dt className="inline muted">{t('whatsapp_number')}: </dt><dd className="inline ltr">{r.contact_phone}</dd></div>
                      <div><dt className="inline muted">{t('intro_visit')}: </dt><dd className="inline">{fmtDateTime(r.visit_at)}</dd></div>
                      <div><dt className="inline muted">{t('sent_at')}: </dt><dd className="inline">{fmtDateTime(r.created_at)}</dd></div>
                      {r.paid_until && <div><dt className="inline muted">{t('paid_until')}: </dt><dd className="inline">{fmtDate(r.paid_until)}</dd></div>}
                      {r.review_note && <div className="sm:col-span-2"><dt className="inline muted">{t('note')}: </dt><dd className="inline">{r.review_note}</dd></div>}
                    </dl>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-secondary btn-sm" onClick={() => view(r)}><ExternalLink size={16} />{t('pay_view_proof')}</button>
                    {r.status === 'pending' && <>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setReject(r)}><X size={16} />{t('reject')}</button>
                      <button type="button" className="btn-primary btn-sm" onClick={() => review(r, true)}><CheckCircle2 size={16} />{t('approve')}</button>
                    </>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      {reject && (
        <Modal title={t('reject')} onClose={() => setReject(null)}
          footer={<><button type="button" className="btn-secondary btn-md" onClick={() => setReject(null)}>{t('cancel')}</button>
            <button type="button" className="btn-danger btn-md" disabled={!note.trim()} onClick={() => review(reject, false, note.trim())}>{t('reject')}</button></>}>
          <Input label={t('reject_reason')} value={note} onChange={(e) => setNote(e.target.value)} hint={t('reject_reason_hint')} />
        </Modal>
      )}
    </div>
  );
}
