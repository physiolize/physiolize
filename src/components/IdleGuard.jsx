import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useApp, useSyncState } from '../lib/app.jsx';
import { idleDecision } from '../lib/idle.js';
import { t } from '../lib/i18n.js';

const TICK_MS = 5000;

// بنقارن وقت بوقت مش بنعتمد على setTimeout، عشان المؤقتات بتتأخّر أو بتتخنق
// لما التاب يبقى ورا. ولا بنسمع لحركة الماوس: مكتب يتخبط بالغلط مينفعش
// يخلي الجلسة مفتوحة طول اليوم. ضغطة أو كتابة بس هي اللي تتحسب.
const EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel'];

export default function IdleGuard() {
  const { session, signOut } = useApp();
  const { pending } = useSyncState();
  const last = useRef(Date.now());
  const leaving = useRef(false);
  const [secs, setSecs] = useState(null);   // ثواني فاضلة، أو null يعني مفيش تنبيه
  const [held, setHeld] = useState(false);  // الخروج اتمنع عشان فيه تعديلات معلّقة

  const wake = useCallback(() => {
    last.current = Date.now();
    setSecs(null);
    setHeld(false);
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    const onVisible = () => { if (document.visibilityState === 'visible') wake(); };
    EVENTS.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, wake));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [session, wake]);

  useEffect(() => {
    if (!session) return undefined;
    const id = setInterval(async () => {
      const { action, secs: left } = idleDecision(Date.now() - last.current, pending);
      if (action === 'none') { setSecs(null); setHeld(false); return; }
      if (action === 'warn') { setSecs(left); setHeld(false); return; }
      if (action === 'hold') { setSecs(0); setHeld(true); return; }
      if (leaving.current) return;
      leaving.current = true;
      try {
        // لو الـ sync لسه شايف حاجة معلّقة، signOut بيرجّع false ومش بنلح عليه.
        if (!(await signOut())) { setSecs(0); setHeld(true); }
      } finally {
        leaving.current = false;
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [session, signOut, pending]);

  if (!session || secs === null) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="alertdialog" aria-modal="true">
      <div className="panel panel-pad max-w-sm w-full text-center">
        <ShieldAlert size={28} className="mx-auto text-warn-700" aria-hidden="true" />
        <div className="text-title-3 title mt-3">{t('idle_title')}</div>
        <p className="text-body-s muted mt-2">
          {held ? t('idle_stuck_body') : t('idle_body', { n: secs })}
        </p>
        <button type="button" className="btn-primary btn-md mt-4 w-full" onClick={wake}>
          {t('idle_stay')}
        </button>
      </div>
    </div>
  );
}
