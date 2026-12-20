// Subscribing to Physiolize: the only way to open a clinic. Account, clinic, promo code and payment
// on one page. The clinic opens after a 100% code, or after Physiolize approves the transfer.
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, CheckCircle2, Copy, Eye, EyeOff, MailCheck, Upload } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { t, getLang, serverMessage } from '../lib/i18n.js';
import { PLANS, ANNUAL_MONTHS } from '../lib/subscription.js';
import { AuthFrame, AuthAfter, GoogleButton } from './Auth.jsx';
import { PAY_NUMBER } from './Access.jsx';
import { Input, Select, useToast } from '../components/ui.jsx';

const WHATSAPP = '201090120598';
const HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

// The price always comes from the server. A promo code is a different question: answered freely it
// would tell anybody which codes are real, and a launch code is worth a lifetime subscription, so
// the database no longer answers it to the browser at all. The code goes to a function that counts
// the tries first and replies with the same shape as the plain price.
async function askQuote(plan, months, code) {
  if (!code) {
    const { data } = await supabase.rpc('quote_price', { p_plan: plan, p_months: months });
    return data || null;
  }
  const { data, error } = await supabase.functions.invoke('quote', { body: { plan, months, code } });
  if (data && !data.error) return data;
  const why = data?.error || (await error?.context?.json?.().catch(() => null))?.error || '';
  return why ? { code: why.replace(/^promo_/, '') } : null;
}
function nextDays(n) {
  const out = [];
  const d = new Date();
  for (let i = 1; out.length < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    if (x.getDay() !== 5) out.push(x);
  }
  return out;
}
const fmt = (n) => Number(n || 0).toLocaleString('en', { maximumFractionDigits: 2 });

const ERRORS = {
  email_exists: 'checkout_email_exists', too_many: 'checkout_too_many', proof_bad: 'proof_too_big',
  promo_invalid: 'promo_invalid', promo_limit_reached: 'promo_limit_reached', promo_already_used: 'promo_already_used',
  promo_has_better: 'promo_has_better', promo_too_many: 'promo_too_many',
  enter_valid_email: 'enter_valid_email', password_short: 'password_short',
  clinic_name_required: 'clinic_name_required', your_name_required: 'your_name_required',
};

export default function Checkout() {
  const { session, memberships, membershipsLoaded, loadMemberships } = useApp();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const ar = getLang() === 'ar';
  const [plan, setPlan] = useState(PLANS.some((p) => p.id === params.get('plan')) ? params.get('plan') : 'clinic');
  const [months, setMonths] = useState(params.get('period') === 'year' ? 12 : 1);
  const [f, setF] = useState({ clinic_ar: '', clinic_en: '', name_ar: '', name_en: '', phone: '', email: '', password: '', sender: '' });
  const [show, setShow] = useState(false);
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState('');
  const [quote, setQuote] = useState(null);
  const [method, setMethod] = useState('vodafone_cash');
  const [file, setFile] = useState(null);
  const days = useMemo(() => nextDays(14), []);
  const [day, setDay] = useState('');
  const [hour, setHour] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  // The price comes from the server, with the promo code if one was applied.
  useEffect(() => {
    let live = true;
    askQuote(plan, months, applied || '').then((q) => { if (live && q) setQuote(q); });
    return () => { live = false; };
  }, [plan, months, applied]);

  if (session && !membershipsLoaded) return null;
  // Someone who already has a clinic pays or renews from inside it.
  if (session && memberships.length && !done) return <Navigate to="/" replace />;

  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); };
  const amount = quote ? Number(quote.amount) : null;
  const paying = amount === null || amount > 0;
  const dayLabel = (d) => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  const hourLabel = (h) => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date(2026, 0, 1, h));

  const applyCode = async () => {
    const c = code.trim();
    if (!c) { setApplied(''); return; }
    const data = await askQuote(plan, months, c);
    if (data?.code === 'ok') { setApplied(c); setQuote(data); setErrors((x) => ({ ...x, code: undefined })); }
    else setErrors((x) => ({ ...x, code: t(data?.code === 'limit_reached' ? 'promo_limit_reached' : data?.code === 'too_many' ? 'promo_too_many' : 'promo_invalid') }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!f.clinic_ar.trim() && !f.clinic_en.trim()) er.clinic_ar = t('clinic_name_required');
    if (!f.name_ar.trim() && !f.name_en.trim()) er.name_ar = t('your_name_required');
    if (f.phone.replace(/\D/g, '').length < 8) er.phone = t('enter_phone');
    if (!session) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) er.email = t('enter_valid_email');
      if (f.password.length < 10) er.password = t('password_short');
    }
    if (code.trim() && code.trim() !== applied) er.code = t('checkout_apply_code_first');
    if (paying) {
      if (f.sender.trim().length < 3) er.sender = t('pay_sender_required');
      if (!file) er.file = t('pay_proof_required');
      else if (file.size > 8 * 1024 * 1024) er.file = t('proof_too_big');
      if (!day) er.day = t('required');
      if (!hour) er.hour = t('required');
    }
    setErrors(er);
    if (Object.keys(er).length) {
      document.querySelector('[aria-invalid="true"], .error-text')?.scrollIntoView({ block: 'center' });
      return;
    }
    if (!navigator.onLine) return toast(t('online_only'), 'bad');
    setBusy(true);
    const body = new FormData();
    const fields = { ...f, plan, months: String(months), code: applied, method, country: 'EG', currency: 'EGP' };
    delete fields.password;
    if (session) { delete fields.email; } else body.append('password', f.password);
    for (const [k, v] of Object.entries(fields)) body.append(k, typeof v === 'string' ? v.trim() : v);
    if (paying) {
      const d = new Date(day); d.setHours(Number(hour), 0, 0, 0);
      body.append('visit_at', d.toISOString());
      body.append('proof', file, file.name);
    }
    const { data, error } = await supabase.functions.invoke('checkout', { body });
    let why = data?.error;
    if (error && !why) why = (await error.context?.json?.().catch(() => null))?.error || error.message;
    setBusy(false);
    if (why) {
      const key = ERRORS[why];
      if (why === 'email_exists') setErrors({ email: t('checkout_email_exists') });
      return toast(key ? t(key) : serverMessage(why), 'bad');
    }
    // Where no email confirmation is needed, the new owner is signed in straight away.
    if (!session && !data.needs_confirm) await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
    if (session) await loadMemberships();
    if (Number(data.amount) > 0) {
      const d = new Date(day); d.setHours(Number(hour), 0, 0, 0);
      const msg = [
        t('wa_hello'),
        `${t('clinic')}: ${f.clinic_ar.trim() || f.clinic_en.trim()}`,
        `${t('plan')}: ${t(`plan_${plan}`)} · ${months === 12 ? t('yearly') : t('monthly')}`,
        `${t('amount')}: ${fmt(data.amount)} ${t('egp')}${applied ? ` (${t('promo_code')}: ${applied.toUpperCase()})` : ''}`,
        `${t('pay_method')}: ${t(`pay_${method}`)} · ${t('pay_sender')}: ${f.sender.trim()}`,
        `${t('intro_visit')}: ${dayLabel(d)} ${hourLabel(Number(hour))}`,
        `${t('email')}: ${session?.user?.email || f.email.trim()}`,
        `${t('ref')}: ${String(data.request_id).slice(0, 8).toUpperCase()}`,
      ].join('\n');
      try { sessionStorage.setItem('physiolize:checkout', JSON.stringify({ needs_confirm: data.needs_confirm, paid: true })); } catch { /* ignore */ }
      window.location.assign(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`);
      return;
    }
    if (session || !data.needs_confirm) { nav('/', { replace: true }); return; }
    setDone({ needs_confirm: data.needs_confirm });
  };

  if (done) {
    return (
      <AuthFrame>
        <div className="text-center space-y-3">
          <MailCheck size={40} className="mx-auto text-brand-600 dark:text-brand-300" />
          <h2 className="text-title-3 title">{done.needs_confirm ? t('checkout_confirm_email') : t('checkout_ready')}</h2>
          <p className="text-body muted">{done.needs_confirm ? t('checkout_confirm_email_body') : t('checkout_ready_body')}</p>
          <Link to="/login" className="btn-primary btn-md">{t('sign_in')}</Link>
        </div>
      </AuthFrame>
    );
  }

  const copy = async () => { try { await navigator.clipboard.writeText(PAY_NUMBER); toast(t('copied')); } catch { /* ignore */ } };
  const step = (n, title, children, note) => (
    <section className="space-y-3">
      <h3 className="text-label title"><bdi className="tabular">{n}.</bdi> {title}</h3>
      {note && <p className="text-body-s muted -mt-1">{note}</p>}
      {children}
    </section>
  );
  let n = 0;
  return (
    <AuthFrame wide after={!session && <AuthAfter text={t('have_account')} to="/login" link={t('sign_in')} />}>
      <h2 className="text-title-2 title">{t('checkout_title')}</h2>
      <p className="muted mt-1 mb-6">{t('checkout_sub')}</p>
      {/* بجوجل: بيرجع هنا وهو داخل، فمش هيحتاج يكتب إيميل وباسورد. */}
      {!session && <GoogleButton next="subscribe" label={t('sign_up_with_google')} />}
      <form onSubmit={submit} className="space-y-8" noValidate>
        {step(++n, t('choose_plan'), (
          <>
            {/* The period comes first: it changes every price below it, so choosing it
                afterwards means reading the prices twice. */}
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('billing_period')}>
              {[1, 12].map((m) => (
                <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)}
                  className={`chip ${months === m ? 'chip-brand' : 'chip-grey'} cursor-pointer`}>{m === 12 ? t('yearly_save') : t('monthly')}</button>
              ))}
            </div>
            <div className="grid sm:grid-cols-3 gap-3" role="radiogroup" aria-label={t('choose_plan')}>
              {PLANS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={plan === p.id} onClick={() => setPlan(p.id)}
                  className={`text-start rounded-panel border p-3 sm:p-4 transition-colors flex sm:block items-center gap-3 ${plan === p.id ? 'border-brand-600 bg-brand-50 dark:bg-night-elevated' : 'line hover:border-brand-400'}`}>
                  {/* On a phone the card is a row, so three plans fit in a glance
                      instead of three tall cards each half empty. */}
                  <span className={`shrink-0 sm:hidden inline-flex items-center justify-center w-5 h-5 rounded-full border-2 ${plan === p.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300'}`}>
                    {plan === p.id && <Check size={13} strokeWidth={3} />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-title-3 title">{t(`plan_${p.id}`)}</span>
                    <span className="block text-body-s muted">{t(`plan_${p.id}_desc`)}</span>
                  </span>
                  <span className="text-end sm:text-start sm:mt-2 sm:block">
                    <span className="text-title-3 title ltr tabular">{fmt(p.price)}</span>{' '}
                    <span className="text-body-s muted">{t('egp_month')}</span>
                    {months === 12 && (
                      <span className="block text-caption muted">
                        {t('billed_yearly', { total: fmt(p.price * ANNUAL_MONTHS) })}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </>
        ))}

        {step(++n, t('checkout_clinic_you'), (
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={t('clinic_name_ar')} value={f.clinic_ar} onChange={set('clinic_ar')} dir="rtl" error={errors.clinic_ar} />
            <Input label={t('clinic_name_en')} value={f.clinic_en} onChange={set('clinic_en')} dir="ltr" />
            <Input label={t('your_name_ar')} value={f.name_ar} onChange={set('name_ar')} dir="rtl" error={errors.name_ar} />
            <Input label={t('your_name_en')} value={f.name_en} onChange={set('name_en')} dir="ltr" />
            <Input label={t('whatsapp_number')} type="tel" dir="ltr" value={f.phone} onChange={set('phone')} error={errors.phone} required />
            {session ? (
              <div className="text-body-s muted self-end pb-3">{t('checkout_signed_in_as')} <span className="ltr title">{session.user.email}</span></div>
            ) : (
              <>
                <Input label={t('email')} type="email" dir="ltr" autoComplete="email" value={f.email} onChange={set('email')} error={errors.email} required />
                <div className="relative sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
                  <Input label={t('password')} type={show ? 'text' : 'password'} dir="ltr" autoComplete="new-password" value={f.password} onChange={set('password')} error={errors.password} hint={t('password_hint')} required />
                  <button type="button" className="absolute end-2 top-9 btn-ghost btn-icon" onClick={() => setShow(!show)} aria-label={show ? t('hide_password') : t('show_password')}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                </div>
              </>
            )}
          </div>
        ))}

        {step(++n, t('have_promo'), (
          <div>
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="sr-only" htmlFor="co-code">{t('promo_code')}</label>
              <input id="co-code" dir="ltr" className="field sm:max-w-xs uppercase tracking-wider" value={code} autoComplete="off"
                onChange={(e) => { setCode(e.target.value); if (applied) setApplied(''); setErrors((x) => ({ ...x, code: undefined })); }} aria-invalid={errors.code ? 'true' : undefined} />
              <button type="button" className="btn-secondary btn-md" onClick={applyCode} disabled={!code.trim()}>{t('promo_apply')}</button>
            </div>
            {errors.code && <div className="error-text mt-2" role="alert">{errors.code}</div>}
            {applied && quote?.code === 'ok' && (
              <p className="text-body-s text-ok-600 mt-2 flex items-center gap-1.5"><CheckCircle2 size={16} />
                {t('checkout_code_ok', { pct: quote.percent_off })} {quote.code_lifetime ? t('checkout_code_life') : t('checkout_code_months', { n: quote.code_months })}
              </p>
            )}
          </div>
        ))}

        <div className="rounded-panel bg-brand-50 dark:bg-night-elevated p-4 flex flex-wrap items-baseline justify-between gap-2" role="status" aria-live="polite">
          <span className="text-label title">{t('to_pay')}</span>
          <span>
            {quote && Number(quote.percent_off) > 0 && <s className="muted me-2 ltr tabular">{fmt(quote.base)}</s>}
            <b className="text-title-2 title"><span className="ltr tabular">{amount === null ? '…' : fmt(amount)}</span> {t('egp')}</b>
          </span>
        </div>

        {paying && step(++n, t('pay_transfer'), (
          <>
            <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label={t('pay_method')}>
              {['vodafone_cash', 'instapay'].map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
                  className={`text-start rounded-panel border p-4 ${method === m ? 'border-brand-600 bg-brand-50 dark:bg-night-elevated' : 'line hover:border-brand-400'}`}>
                  <div className="text-label title">{t(`pay_${m}`)}</div>
                  <div className="text-body-s muted mt-1">{t(`pay_${m}_how`)}</div>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-body">{t('pay_to_number')}</span>
              <b className="ltr tabular text-title-3 title">{PAY_NUMBER}</b>
              <button type="button" className="btn-ghost btn-sm" onClick={copy} aria-label={t('copy')}><Copy size={16} /></button>
            </div>
            <Input label={method === 'instapay' ? t('pay_sender_instapay') : t('pay_sender_wallet')} dir="ltr" value={f.sender} onChange={set('sender')} error={errors.sender} required />
          </>
        ))}

        {paying && step(++n, t('pay_proof'), (
          <div>
            <label className={`flex items-center gap-3 rounded-panel border border-dashed p-4 cursor-pointer ${errors.file ? 'border-bad-600' : 'line hover:border-brand-400'}`}>
              <Upload className="text-brand-600 dark:text-brand-300 shrink-0" />
              <span className="flex-1 min-w-0 text-body-s">{file ? <span className="title break-all">{file.name}</span> : t('pay_proof_pick')}</span>
              <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] || null); setErrors((x) => ({ ...x, file: undefined })); }} />
            </label>
            {errors.file && <div className="error-text mt-1" role="alert">{errors.file}</div>}
          </div>
        ))}

        {paying && step(++n, t('intro_visit'), (
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label={t('date')} value={day} onChange={(e) => setDay(e.target.value)} error={errors.day} required
              options={[{ value: '', label: t('choose') }, ...days.map((d) => ({ value: d.toDateString(), label: dayLabel(d) }))]} />
            <Select label={t('time')} value={hour} onChange={(e) => setHour(e.target.value)} error={errors.hour} required
              options={[{ value: '', label: t('choose') }, ...HOURS.map((h) => ({ value: String(h), label: hourLabel(h) }))]} />
          </div>
        ), t('intro_visit_body'))}

        <div className="space-y-2">
          <button type="submit" className="btn-primary btn-lg w-full" disabled={busy}>
            {busy ? t('sending') : paying ? t('pay_submit') : t('checkout_open_clinic')}
          </button>
          <p className="text-caption muted text-center">{paying ? t('checkout_after_pay') : t('checkout_after_free')}</p>
        </div>
      </form>
    </AuthFrame>
  );
}
