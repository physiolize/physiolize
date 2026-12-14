import { useEffect, useState } from 'react';
import { Share, Plus, X } from 'lucide-react';
import { t } from '../lib/i18n.js';

const DISMISSED = 'physiolize:ios-install-dismissed';

/**
 * iPhone and Android do not install the same way, and on iPhone the difference
 * costs data: a clinic that only ever opens the site in Safari has its offline
 * records cleared after a week of not using it, while a home-screen install
 * keeps them. Android shows its own install prompt; Safari shows nothing at
 * all, so this is the only place the person is told.
 */
export default function IosInstallHint() {
  const [show, setShow] = useState(false);
  const [safari, setSafari] = useState(true);

  useEffect(() => {
    const ua = navigator.userAgent || '';
    // iPadOS reports itself as a Mac, so a touch Mac is an iPad.
    const ios = /iPad|iPhone|iPod/.test(ua)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios) return;
    // Already on the home screen: nothing to ask for.
    const standalone = window.navigator.standalone === true
      || window.matchMedia('(display-mode: standalone)').matches;
    if (standalone) return;
    let hidden = false;
    try { hidden = localStorage.getItem(DISMISSED) === '1'; } catch { /* private mode */ }
    if (hidden) return;
    // Chrome and Firefox on iOS can add to the home screen, but not from the
    // share sheet these steps describe.
    setSafari(!/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua));
    setShow(true);
  }, []);

  const dismiss = () => {
    setShow(false);
    try { localStorage.setItem(DISMISSED, '1'); } catch { /* private mode */ }
  };

  if (!show) return null;

  return (
    <div className="panel panel-pad mb-4 border-s-4 border-accent-600 no-print">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-label title mb-1">{t('ios_install_title')}</p>
          <p className="text-body-s muted mb-3">{t('ios_install_why')}</p>

          {safari ? (
            <ol className="text-body-s space-y-1.5">
              <li className="flex items-center gap-2">
                <span className="chip chip-grey shrink-0">1</span>
                <span className="flex items-center gap-1.5">
                  {t('ios_step_share')}<Share size={15} className="shrink-0" />
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="chip chip-grey shrink-0">2</span>
                <span className="flex items-center gap-1.5">
                  {t('ios_step_add')}<Plus size={15} className="shrink-0" />
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="chip chip-grey shrink-0">3</span>
                <span>{t('ios_step_confirm')}</span>
              </li>
            </ol>
          ) : (
            <p className="text-body-s">{t('ios_open_in_safari')}</p>
          )}
        </div>

        <button type="button" className="btn-ghost btn-icon shrink-0" onClick={dismiss}
          aria-label={t('dismiss')}>
          <X size={18} />
        </button>
      </div>
    </div>
  );
}
