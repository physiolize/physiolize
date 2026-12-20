import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, MailCheck, Languages, Building2 } from 'lucide-react';
import { supabase, linkClient, linkTokens } from '../lib/supabase.js';
import { IS_LOCAL } from '../lib/config.js';
import { InvitePrompt } from './Access.jsx';
import { useApp } from '../lib/app.jsx';
import { SignOutButton } from '../components/SignOut.jsx';
import { t, getLang } from '../lib/i18n.js';
import { asset, Input, Select } from '../components/ui.jsx';
import IosInstallHint from '../components/IosInstall.jsx';
import { COUNTRIES } from '../lib/labels.js';
import { redeemPromo } from '../lib/subscription.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const appUrl = (path = '') => `${window.location.origin}${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;

export function AuthFrame({ children, after, wide }) {
  const { prefs, setPrefs } = useApp();
  return (
    <div className="min-h-screen bg-brand-600 flex items-center justify-center p-4">
      <button type="button" onClick={() => setPrefs({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })}
        className="absolute top-4 end-4 inline-flex items-center gap-1.5 text-label-s text-brand-200 hover:text-white">
        <Languages size={16} />{t('switch_language')}
      </button>
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="text-center mb-7 flex flex-col items-center">
          <h1 className="sr-only">{t('app_name')}</h1>
          <Link to="/welcome" aria-label={t('app_name')}><img src={asset('brand/physiolize-lockup-ivory.svg')} alt="" style={{ height: 96 }} /></Link>
          <p className="text-brand-300 text-body mt-3">{t('tagline')}</p>
        </div>
        <div className="bg-white dark:bg-night-surface rounded-xl2 shadow-lifted p-6 sm:p-8">{children}</div>
        {after}
        <p className="text-center text-caption text-brand-300 mt-6" dir="ltr">© {new Date().getFullYear()} Physiolize</p>
      </div>
    </div>
  );
}

function PasswordInput({ label, value, onChange, autoComplete, error, hint }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="label" htmlFor={`pw-${autoComplete}`}>{label}</label>
      <div className="relative">
        <input id={`pw-${autoComplete}`} dir="ltr" type={show ? 'text' : 'password'} className="field pe-11" value={value} onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete} aria-invalid={error ? 'true' : undefined} />
        <button type="button" className="absolute inset-y-0 end-0 px-3 muted" onClick={() => setShow(!show)} aria-label={show ? 'Hide' : 'Show'}>
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error ? <div className="error-text">{error}</div> : hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // الخطوة التانية: بتظهر بس للحسابات اللي مفعّلة عليها الخطوتين.
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError(t('enter_valid_email'));
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setBusy(false);
      setError(/network|fetch/i.test(err.message) ? t('online_only') : t('bad_login'));
      return;
    }
    // الحساب من غير خطوتين بيعدّي زي ما هو؛ مفيش أي تغيير عليه.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === 'aal2' && aal.nextLevel !== aal.currentLevel) {
      const { data: list } = await supabase.auth.mfa.listFactors();
      const totp = (list?.totp || []).find((f) => f.status === 'verified');
      if (totp) {
        const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: totp.id });
        if (!chErr) setChallenge({ factorId: totp.id, challengeId: ch.id });
      }
    }
    setBusy(false);
  };

  const confirmCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.mfa.verify({
      factorId: challenge.factorId, challengeId: challenge.challengeId, code: code.trim(),
    });
    setBusy(false);
    if (err) setError(t('two_step_bad_code'));
  };

  if (challenge) {
    return (
      <AuthFrame>
        <h2 className="text-title-3 title mb-2">{t('two_step')}</h2>
        <p className="muted text-body mb-5">{t('two_step_prompt')}</p>
        <form onSubmit={confirmCode} className="space-y-4" noValidate>
          <Input
            label={t('two_step_code')} inputMode="numeric" autoComplete="one-time-code"
            dir="ltr" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          {error && <div className="error-text" role="alert">{error}</div>}
          <button type="submit" className="btn-primary btn-lg w-full" disabled={busy || code.length < 6}>
            {busy ? t('loading') : t('two_step_verify')}
          </button>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame after={<p className="text-center text-body text-brand-200 mt-5">{t('no_account')} <Link to="/subscribe" className="text-white underline">{t('subscribe_open_clinic')}</Link></p>}>
      <h2 className="text-title-3 title mb-5">{t('sign_in_title')}</h2>
      <IosInstallHint />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Input label={t('email')} type="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput label={t('password')} value={password} onChange={setPassword} autoComplete="current-password" />
        <div className="text-end -mt-2"><Link to="/forgot-password" className="text-label-s text-teal-strong hover:underline">{t('forgot_password')}</Link></div>
        {error && <div className="error-text" role="alert">{error}</div>}
        <button type="submit" className="btn-primary btn-lg w-full" disabled={busy}>{busy ? t('loading') : t('sign_in')}</button>
        <p className="text-caption muted text-center">{t('terms_note')}</p>
      </form>
    </AuthFrame>
  );
}

export function SignUp() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!EMAIL_RE.test(email.trim())) er.email = t('enter_valid_email');
    if (password.length < 10) er.password = t('password_short');
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: appUrl('') } });
    setBusy(false);
    if (error) return setErrors({ form: error.message });
    if (!data.session) setSent(true);
  };
  if (sent) {
    return (
      <AuthFrame>
        <div className="text-center">
          <MailCheck size={36} className="mx-auto text-teal-strong" />
          <h2 className="text-title-3 title mt-3">{t('check_email')}</h2>
          <p className="muted mt-2">{t('check_email_body', { email })}</p>
          <Link to="/login" className="btn-secondary btn-md mt-5">{t('back_to_sign_in')}</Link>
        </div>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame after={<p className="text-center text-body text-brand-200 mt-5">{t('have_account')} <Link to="/login" className="text-white underline">{t('sign_in')}</Link></p>}>
      <h2 className="text-title-3 title mb-5">{t('sign_up_title')}</h2>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Input label={t('email')} type="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <PasswordInput label={t('password')} value={password} onChange={setPassword} autoComplete="new-password" error={errors.password} hint={t('password_hint')} />
        {errors.form && <div className="error-text" role="alert">{errors.form}</div>}
        <button type="submit" className="btn-primary btn-lg w-full" disabled={busy}>{busy ? t('creating') : t('sign_up')}</button>
      </form>
    </AuthFrame>
  );
}

export function ForgotPassword() {
  if (IS_LOCAL) {
    return (
      <AuthFrame>
        <h2 className="text-title-3 title mb-3">{t('forgot_password')}</h2>
        <p className="text-body">{t('ask_manager_password')}</p>
        <Link to="/login" className="btn-secondary btn-md mt-5">{t('back_to_sign_in')}</Link>
      </AuthFrame>
    );
  }
  return <ForgotPasswordByEmail />;
}

function ForgotPasswordByEmail() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError(t('enter_valid_email'));
    await linkClient.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl('reset-password') });
    setSent(true);
  };
  return (
    <AuthFrame after={<p className="text-center mt-5"><Link to="/login" className="text-body text-brand-200 hover:text-white">{t('back_to_sign_in')}</Link></p>}>
      <h2 className="text-title-3 title mb-4">{t('reset_title')}</h2>
      {sent ? <p className="text-body">{t('reset_sent', { email })}</p> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Input label={t('email')} type="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          <button type="submit" className="btn-primary btn-lg w-full">{t('reset_send')}</button>
        </form>
      )}
    </AuthFrame>
  );
}

// Reached from the reset email, or from a staff invitation.
export function ResetPassword() {
  const { session, recovery, setRecovery } = useApp();
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // 'checking' while a link is being opened, 'ready' to show the form, 'expired' when the link is no good.
  const [state, setState] = useState(linkTokens ? (linkTokens.error ? 'expired' : 'checking') : 'waiting');
  const [invited] = useState(linkTokens?.type === 'invite' || !!session?.user?.app_metadata?.must_set_password);
  useEffect(() => {
    if (!linkTokens || linkTokens.error || linkTokens.used) return;
    linkTokens.used = true;
    (async () => {
      // A link opened in a browser where someone else is signed in must act for the link's owner only.
      await supabase.auth.signOut({ scope: 'local' });
      const { error: err } = await supabase.auth.setSession({ access_token: linkTokens.access_token, refresh_token: linkTokens.refresh_token });
      if (err) return setState('expired');
      setRecovery(true);
      setState('ready');
    })();
  }, [setRecovery]);
  useEffect(() => {
    if (state !== 'waiting') return undefined;
    if (session && recovery) { setState('ready'); return undefined; }
    const id = setTimeout(() => setState('expired'), 4000);
    return () => clearTimeout(id);
  }, [state, session, recovery]);
  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 10) return setError(t('password_short'));
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) { setBusy(false); return setError(err.message); }
    // Setting the password is what clears "must set a password": the database does it on the
    // account itself, so there is nothing to ask it for. Refreshing picks up the new state.
    if (session?.user?.app_metadata?.must_set_password) await supabase.auth.refreshSession();
    setBusy(false);
    setRecovery(false);
    nav('/', { replace: true });
  };
  return (
    <AuthFrame>
      <h2 className="text-title-3 title mb-4">{invited ? t('invited_title') : t('set_password')}</h2>
      {state === 'expired' ? (
        <div className="space-y-4" role="alert">
          <p className="text-body">{t('link_expired')}</p>
          <Link to="/forgot-password" className="btn-primary btn-lg w-full">{t('send_new_link')}</Link>
        </div>
      ) : state !== 'ready' ? <p className="muted">{t('loading')}</p> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {session?.user?.email && <p className="text-body muted">{t('setting_password_for')} <span className="ltr font-medium title">{session.user.email}</span></p>}
          <PasswordInput label={t('new_password')} value={password} onChange={setPassword} autoComplete="new-password" error={error} hint={t('password_hint')} />
          <button type="submit" className="btn-primary btn-lg w-full" disabled={busy}>{t('set_password')}</button>
        </form>
      )}
    </AuthFrame>
  );
}

export function Onboarding() {
  const { loadMemberships, setClinic, memberships, user, session } = useApp();
  const [mode, setMode] = useState(null);
  const [form, setForm] = useState({ name_en: '', name_ar: '', country: 'EG', currency: 'EGP', me_en: '', me_ar: '', promo: '' });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nav = useNavigate();
  const set = (k) => (e) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, [k]: v, ...(k === 'country' ? { currency: COUNTRIES.find((c) => c[0] === v)?.[3] || f.currency } : {}) }));
  };
  const finish = async (id) => {
    await loadMemberships();
    setClinic(id);
    nav('/', { replace: true });
  };
  const create = async (e) => {
    e.preventDefault();
    if (!form.name_en.trim() && !form.name_ar.trim()) return setError(t('clinic_name_required'));
    if (!form.me_en.trim() && !form.me_ar.trim()) return setError(t('your_name_required'));
    setBusy(true); setError('');
    const { data, error: err } = await supabase.rpc('create_clinic', {
      p_name_en: form.name_en.trim() || form.name_ar.trim(), p_name_ar: form.name_ar.trim(), p_currency: form.currency,
      p_country: form.country, p_full_name_en: form.me_en.trim() || form.me_ar.trim(), p_full_name_ar: form.me_ar.trim(),
    });
    if (err) { setBusy(false); return setError(err.message); }
    if (form.promo.trim()) {
      const r = await redeemPromo(data, form.promo);
      if (!r.ok) { setBusy(false); setCreated(data); return setError(t('promo_after_create', { why: t(r.error) })); }
    }
    setBusy(false);
    finish(data);
  };
  if (session === null) return <Navigate to="/login" replace />;
  const ar = getLang() === 'ar';
  return (
    <AuthFrame wide>
      <h2 className="text-title-2 title">{t('onboarding_title')}</h2>
      <p className="muted mt-1 mb-5">{memberships.length ? t('onboarding_body') : t('no_clinic_yet')}</p>
      <InvitePrompt inline />
      {!mode && (
        <button type="button" className="w-full panel p-5 text-start hover:border-brand-600" onClick={() => nav('/subscribe')}>
          <Building2 className="text-brand-600 dark:text-brand-300" />
          <div className="text-title-3 title mt-2">{t('subscribe_open_clinic')}</div>
        </button>
      )}
      {mode === 'create' && (
        <form onSubmit={create} className="grid sm:grid-cols-2 gap-4" noValidate>
          <Input label={t('clinic_name_ar')} value={form.name_ar} onChange={set('name_ar')} dir="rtl" />
          <Input label={t('clinic_name_en')} value={form.name_en} onChange={set('name_en')} dir="ltr" />
          <Select label={t('country')} value={form.country} onChange={set('country')} options={COUNTRIES.map((c) => ({ value: c[0], label: ar ? c[2] : c[1] }))} />
          <Select label={t('currency')} value={form.currency} onChange={set('currency')} options={['EGP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'USD'].map((c) => ({ value: c, label: c }))} />
          <Input label={t('your_name_ar')} value={form.me_ar} onChange={set('me_ar')} dir="rtl" />
          <Input label={t('your_name_en')} value={form.me_en} onChange={set('me_en')} dir="ltr" />
          <Input label={t('promo_optional')} value={form.promo} onChange={set('promo')} dir="ltr" autoComplete="off" />
          <div className="sm:col-span-2 flex flex-wrap gap-2 justify-end">
            {created
              ? <button type="button" className="btn-primary btn-md" onClick={() => finish(created)}>{t('continue')}</button>
              : <>
                <button type="button" className="btn-secondary btn-md" onClick={() => setMode(null)}>{t('back')}</button>
                <button type="submit" className="btn-primary btn-md" disabled={busy}>{busy ? t('creating') : t('create_clinic')}</button>
              </>}
          </div>
        </form>
      )}
      {error && <div className="error-text mt-3" role="alert">{error}</div>}
      <div className="mt-6 pt-4 border-t line flex items-center justify-between text-caption muted">
        <span className="ltr">{user?.email}</span>
        <SignOutButton className="hover:underline" icon={false} />
      </div>
    </AuthFrame>
  );
}
