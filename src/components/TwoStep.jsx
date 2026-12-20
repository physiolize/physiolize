// الدخول بخطوتين (TOTP) للحساب الشخصي.
//
// بيشتغل مع Supabase Auth مباشرة. تفعيله لوحده **ما بيقفلش** أي حاجة:
// الجلسة بتفضل شغالة عادي، والفرق إن الدخول بقى بيطلب كود كمان.
// العيادة اللي تطلب الخطوتين (clinics.mfa_required) هي اللي بتخلّيه إجباري.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';
import { Panel, Input, useToast } from './ui.jsx';

export function TwoStep() {
  const toast = useToast();
  const [factor, setFactor] = useState(null);   // العامل المؤكَّد الحالي
  const [setup, setSetup] = useState(null);     // { id, qr, secret } أثناء التفعيل
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactor((data?.totp || []).find((f) => f.status === 'verified') || null);
  }, []);

  useEffect(() => { load(); }, [load]);

  // يشيل أي محاولات تفعيل ما اكتملتش، عشان ما تتكدّسش على الحساب.
  const clearUnverified = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.totp || []) {
      if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  };

  const start = async () => {
    setBusy(true);
    setError('');
    await clearUnverified();
    const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
    setBusy(false);
    if (err) return setError(err.message);
    setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    setCode('');
  };

  const confirm = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: setup.id });
    if (chErr) { setBusy(false); return setError(chErr.message); }
    const { error: vErr } = await supabase.auth.mfa.verify({
      factorId: setup.id, challengeId: ch.id, code: code.trim(),
    });
    setBusy(false);
    if (vErr) return setError(t('two_step_bad_code'));
    setSetup(null);
    setCode('');
    await load();
    toast(t('two_step_added'));
  };

  const turnOff = async () => {
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (err) return setError(err.message);
    await load();
    toast(t('two_step_removed'));
  };

  return (
    <Panel title={t('two_step')}>
      <p className="muted text-body-s">{t('two_step_desc')}</p>

      {!setup && (
        <div className="flex items-center gap-3 mt-4 flex-wrap">
          <span className={`chip ${factor ? 'chip-ok' : ''}`}>
            {factor ? t('two_step_on') : t('two_step_off')}
          </span>
          {factor
            ? <button type="button" className="btn-secondary btn-md" onClick={turnOff} disabled={busy}>{t('two_step_turn_off')}</button>
            : <button type="button" className="btn-primary btn-md" onClick={start} disabled={busy}>{t('two_step_turn_on')}</button>}
        </div>
      )}

      {setup && (
        <form onSubmit={confirm} className="mt-4 space-y-4">
          <p className="text-body-s">{t('two_step_scan')}</p>
          {/* الـQR بيجي من Supabase كـdata URI، مفيش أي طلب خارجي */}
          <img src={setup.qr} alt="" width="180" height="180"
               className="block mx-auto rounded-field bg-white p-2" />
          <div>
            <div className="text-caption muted mb-1">{t('two_step_manual')}</div>
            <code className="block ltr text-center tabular select-all break-all
                             text-label bg-surface-soft rounded-field p-2">{setup.secret}</code>
          </div>
          <Input
            label={t('two_step_code')} inputMode="numeric" autoComplete="one-time-code"
            dir="ltr" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <p className="text-caption muted">{t('two_step_keep_device')}</p>
          {error && <div className="error-text" role="alert">{error}</div>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-md" disabled={busy || code.length < 6}>
              {t('two_step_verify')}
            </button>
            <button type="button" className="btn-secondary btn-md"
                    onClick={async () => { await clearUnverified(); setSetup(null); setError(''); }} disabled={busy}>
              {t('cancel')}
            </button>
          </div>
        </form>
      )}

      {error && !setup && <div className="error-text mt-3" role="alert">{error}</div>}
    </Panel>
  );
}
