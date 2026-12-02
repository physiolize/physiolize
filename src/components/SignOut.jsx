import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { Modal } from './ui.jsx';

// Sign-out that never silently deletes changes still waiting to upload.
export function SignOutButton({ className, icon = true, onDone }) {
  const { signOut } = useApp();
  const nav = useNavigate();
  const [blocked, setBlocked] = useState(0);
  const [busy, setBusy] = useState(false);
  const attempt = async (opts) => {
    setBusy(true);
    const ok = await signOut(opts);
    setBusy(false);
    if (ok) { setBlocked(0); onDone?.(); nav('/login', { replace: true }); } else setBlocked(sync.unsentCount);
  };
  const uploadThenSignOut = async () => {
    setBusy(true);
    await sync.syncNow();
    setBusy(false);
    if (!sync.unsentCount) attempt(); else setBlocked(sync.unsentCount);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => attempt()} disabled={busy}>
        {icon && <LogOut size={16} />}{t('sign_out')}
      </button>
      {blocked > 0 && (
        <Modal title={t('unsent_title')} onClose={() => setBlocked(0)}
          footer={<>
            <button type="button" className="btn-danger btn-md" disabled={busy} onClick={() => attempt({ discard: true })}>{t('discard_and_sign_out')}</button>
            <button type="button" className="btn-primary btn-md" disabled={busy} onClick={uploadThenSignOut}>{t('sync_then_sign_out')}</button>
          </>}>
          <p className="text-body">{t('unsent_body', { n: blocked })}</p>
        </Modal>
      )}
    </>
  );
}
