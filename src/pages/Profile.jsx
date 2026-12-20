import { useState } from 'react';
import { useApp } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { PageHead, Panel, Input, Select, useToast, PicturePicker, useStaffPhoto } from '../components/ui.jsx';
import { uploadPicture, forgetPicture } from '../lib/images.js';
import { TwoStep } from '../components/TwoStep.jsx';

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
          <Select label={t('theme')} value={prefs.theme === 'light' ? 'blue' : prefs.theme} onChange={(e) => setPrefs({ theme: e.target.value })}
            options={[{ value: 'blue', label: t('theme_blue') }, { value: 'green', label: t('theme_green') },
              { value: 'pink', label: t('theme_pink') }, { value: 'violet', label: t('theme_violet') },
              { value: 'dark', label: t('theme_dark') }, { value: 'system', label: 'Auto' }]} />
        </div>
        <div className="flex justify-end mt-4"><button type="button" className="btn-primary btn-md" onClick={saveNames}>{t('save')}</button></div>
      </Panel>
      <Panel title={t('new_password')}>
        <Input label={t('new_password')} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint={t('password_hint')} error={pwError} />
        <div className="flex justify-end mt-4"><button type="button" className="btn-secondary btn-md" onClick={changePw}>{t('set_password')}</button></div>
      </Panel>
      <TwoStep />
    </div>
  );
}
