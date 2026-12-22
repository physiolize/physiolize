import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { Panel, Empty, Modal, Input, TextArea, Checkbox, useToast } from '../components/ui.jsx';
import { useSnippets } from './parts.jsx';
import { T } from './catalog.js';

export default function Phrases() {
  const { me, can } = useApp();
  const rows = useSnippets();
  const toast = useToast();
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  if (!can('clinical.edit')) return null;
  const mine = (r) => r.membership_id === me.id || (!r.membership_id && can('settings.manage'));
  const save = () => {
    const shortcut = (e.shortcut || '').trim().replace(/^\//, '').replace(/\s+/g, '-').slice(0, 30); const body = (e.body || '').trim();
    if (!shortcut || !body) return setError(t('required'));
    if (rows.some((r) => r.id !== e.id && r.shortcut.toLowerCase() === shortcut.toLowerCase())) return setError(t('already_exists'));
    if (e.id) sync.update('text_snippets', e.id, { shortcut, body }); else sync.insert('text_snippets', { shortcut, body, membership_id: e.shared ? null : me.id });
    toast(t('saved')); setE(null); setError('');
  };
  return (
    <Panel title={T('Saved phrases', 'العبارات المحفوظة')} actions={<button type="button" className="btn-primary btn-sm" onClick={() => { setE({ shortcut: '', body: '' }); setError(''); }}><Plus size={16} />{t('add')}</button>}>
      <p className="text-body-s muted mb-3">{T('In any note, type / then the shortcut and a space, and the full text appears.', 'في أي نوت اكتب / وبعدها الاختصار ومسافة، والنص الكامل يظهر.')}</p>
      {rows.length ? <ul className="divide-y line">{rows.map((r) => (
        <li key={r.id} className="py-2.5 flex items-start gap-3"><span className="chip chip-grey shrink-0">/{r.shortcut}</span><span className="text-body-s flex-1" dir="auto">{r.body}</span>
          {!r.membership_id && <span className="chip chip-brand shrink-0">{T('Whole clinic', 'للمركز كله')}</span>}
          {mine(r) && <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => { setE({ ...r }); setError(''); }}>{t('edit')}</button>}</li>))}</ul> : <Empty />}
      {e && (
        <Modal title={T('Saved phrase', 'عبارة محفوظة')} onClose={() => setE(null)} footer={<>{e.id && <button type="button" className="btn-ghost btn-md me-auto" onClick={() => { sync.softDelete('text_snippets', e.id); setE(null); }}>{t('remove')}</button>}<button type="button" className="btn-secondary btn-md" onClick={() => setE(null)}>{t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
          <div className="space-y-4"><Input label={T('Shortcut', 'الاختصار')} dir="auto" value={e.shortcut} onChange={(x) => setE({ ...e, shortcut: x.target.value })} hint={T('Short, no spaces', 'قصير ومن غير مسافات')} />
            <TextArea label={T('Text', 'النص')} rows={4} maxLength={2000} value={e.body} onChange={(x) => setE({ ...e, body: x.target.value })} />
            {!e.id && can('settings.manage') && <Checkbox label={T('For everyone in the clinic', 'لكل الأخصائيين في المركز')} checked={e.shared} onChange={(v) => setE({ ...e, shared: v })} />}
            {error && <p className="error-text" role="alert">{error}</p>}</div>
        </Modal>
      )}
    </Panel>
  );
}
