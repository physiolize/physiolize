import { lazy, Suspense, useState } from 'react';
import { nextOn } from '../lib/flags.js';
import { useApp } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { PageHead, Panel, Input, Select, useToast, PicturePicker, useStaffPhoto } from '../components/ui.jsx';
import { uploadPicture, forgetPicture } from '../lib/images.js';
import { TwoStep } from '../components/TwoStep.jsx';

// نفس ألوان الصفحة الرئيسية بالظبط. كل موظف بيختار لونه، والاختيار
// بيتحفظ على جهازه وبيتطبق على طول من غير زرار حفظ.
const SWATCHES = [['blue', '#1565a3'], ['green', '#1a6e4a'], ['pink', '#a8386e'], ['violet', '#5a4bab']];

function ThemePicker({ prefs, setPrefs }) {
  const raw = prefs.theme === 'light' || !prefs.theme ? 'blue' : prefs.theme;
  const dark = raw === 'dark';
  const colour = dark ? (prefs.lastLight || 'blue') : (SWATCHES.some(([k]) => k === raw) ? raw : 'blue');
  const pick = (k) => setPrefs(dark ? { lastLight: k } : { theme: k });
  return (
    <Panel title={t('theme')}>
      <div className="flex flex-wrap gap-3" role="radiogroup" aria-label={t('theme')}>
        {SWATCHES.map(([k, hex]) => (
          <button key={k} type="button" role="radio" aria-checked={colour === k} onClick={() => pick(k)}
            className={`flex items-center gap-2.5 px-3 h-12 rounded-field ${colour === k ? 'btn-secondary' : 'hover:bg-brand-50 dark:hover:bg-night-elevated'}`}
            style={colour === k ? { boxShadow: 'var(--press)' } : undefined}>
            <span className="w-6 h-6 rounded-full block shrink-0" style={{ background: hex, outline: colour === k ? '2px solid var(--primary-text)' : 'none', outlineOffset: 2 }} />
            <span className="text-label">{t(`theme_${k}`)}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label={t('theme_mode')}>
        {[['light', t('theme_light')], ['dark', t('theme_dark')]].map(([m, label]) => {
          const on = m === 'dark' ? dark : !dark;
          return (
            <button key={m} type="button" role="radio" aria-checked={on}
              onClick={() => setPrefs(m === 'dark' ? { theme: 'dark', lastLight: colour } : { theme: colour })}
              className={`btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`}>{label}</button>
          );
        })}
      </div>
    </Panel>
  );
}

const Phrases = lazy(() => import('../next/Phrases.jsx'));

export default function Profile() {
  const { me, user, prefs, setPrefs } = useApp();
  const toast = useToast();
  const [names, setNames] = useState({ full_name_ar: me?.full_name_ar || '', full_name_en: me?.full_name_en && me.full_name_en !== me.full_name_ar ? me.full_name_en : '', phone: me?.phone || '' });
  const [pw, setPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [picBusy, setPicBusy] = useState(false);
  const photo = useStaffPhoto(me?.photo_path);

  // The picture goes up first and the row points at it after, so a failed upload leaves the old
  // picture where it was rather than an empty frame.
  const pickPicture = async (file) => {
    if (!navigator.onLine) return toast(t('online_only'), 'bad');
    setPicBusy(true);
    const old = me.photo_path;
    try {
      const path = await uploadPicture({ bucket: 'staff-photos', dir: `${me.clinic_id}/${me.id}`, file, max: 384 });
      sync.update('memberships', me.id, { photo_path: path });
      await forgetPicture('staff-photos', old);
      toast(t('saved'));
    } catch (err) {
      const key = err?.message || 'picture_failed';
      toast(t(key) === key ? t('picture_failed') : t(key), 'bad');
    }
    setPicBusy(false);
  };
  const removePicture = async () => {
    const old = me.photo_path;
    sync.update('memberships', me.id, { photo_path: null });
    await forgetPicture('staff-photos', old);
    toast(t('saved'));
  };
  const saveNames = () => {
    const patch = { full_name_ar: names.full_name_ar.trim() || null, full_name_en: names.full_name_en.trim() || names.full_name_ar.trim() || me.full_name_en, phone: names.phone.trim() || null };
    sync.update('memberships', me.id, patch);
    toast(t('saved'));
  };
  const changePw = async () => {
    if (pw.length < 10) return setPwError(t('password_short'));
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return setPwError(navigator.onLine ? error.message : t('online_only'));
    setPw(''); setPwError('');
    toast(t('password_updated'));
  };
  return (
    <div className="rise max-w-2xl space-y-4">
      <PageHead title={t('my_profile')} subtitle={<span className="ltr">{user?.email}</span>} />
      <Panel>
        <PicturePicker label={t('my_picture')} hint={t('my_picture_hint')} url={photo} round
          busy={picBusy} onPick={pickPicture} onRemove={me?.photo_path ? removePicture : undefined} />
        <div className="grid sm:grid-cols-2 gap-4 mt-4">
          <Input label={t('name_ar')} value={names.full_name_ar} onChange={(e) => setNames({ ...names, full_name_ar: e.target.value })} dir="rtl" />
          <Input label={t('name_en')} value={names.full_name_en} onChange={(e) => setNames({ ...names, full_name_en: e.target.value })} dir="ltr" />
          <Input label={t('phone')} value={names.phone} onChange={(e) => setNames({ ...names, phone: e.target.value })} dir="ltr" />
          <Select label={t('language')} value={prefs.lang} onChange={(e) => setPrefs({ lang: e.target.value })} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
        </div>
        <div className="flex justify-end mt-4"><button type="button" className="btn-primary btn-md" onClick={saveNames}>{t('save')}</button></div>
      </Panel>
      <ThemePicker prefs={prefs} setPrefs={setPrefs} />
      <Panel title={t('new_password')}>
        <Input label={t('new_password')} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint={t('password_hint')} error={pwError} />
        <div className="flex justify-end mt-4"><button type="button" className="btn-secondary btn-md" onClick={changePw}>{t('set_password')}</button></div>
      </Panel>
      {nextOn() && <Suspense fallback={null}><Phrases /></Suspense>}
      <TwoStep />
    </div>
  );
}
