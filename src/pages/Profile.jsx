import { useState } from 'react';
import { useApp } from '../lib/app.jsx';
import { supabase } from '../lib/supabase.js';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { PageHead, Panel, Input, Select, useToast } from '../components/ui.jsx';

export default function Profile() {
  const { me, user, prefs, setPrefs } = useApp();
  const toast = useToast();
  const [names, setNames] = useState({ full_name_ar: me?.full_name_ar || '', full_name_en: me?.full_name_en || '', phone: me?.phone || '' });
  const [pw, setPw] = useState('');
  const [pwError, setPwError] = useState('');
  const saveNames = () => {
    const patch = { full_name_ar: names.full_name_ar.trim() || null, full_name_en: names.full_name_en.trim() || me.full_name_en, phone: names.phone.trim() || null };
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
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label={t('name_ar')} value={names.full_name_ar} onChange={(e) => setNames({ ...names, full_name_ar: e.target.value })} dir="rtl" />
          <Input label={t('name_en')} value={names.full_name_en} onChange={(e) => setNames({ ...names, full_name_en: e.target.value })} dir="ltr" />
          <Input label={t('phone')} value={names.phone} onChange={(e) => setNames({ ...names, phone: e.target.value })} dir="ltr" />
          <Select label={t('language')} value={prefs.lang} onChange={(e) => setPrefs({ lang: e.target.value })} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
          <Select label={t('theme_dark')} value={prefs.theme} onChange={(e) => setPrefs({ theme: e.target.value })}
            options={[{ value: 'light', label: t('theme_light') }, { value: 'dark', label: t('theme_dark') }, { value: 'system', label: 'Auto' }]} />
        </div>
        <div className="flex justify-end mt-4"><button type="button" className="btn-primary btn-md" onClick={saveNames}>{t('save')}</button></div>
      </Panel>
      <Panel title={t('new_password')}>
        <Input label={t('new_password')} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint={t('password_hint')} error={pwError} />
        <div className="flex justify-end mt-4"><button type="button" className="btn-secondary btn-md" onClick={changePw}>{t('set_password')}</button></div>
      </Panel>
    </div>
  );
}
