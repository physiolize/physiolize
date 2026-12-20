import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Sun as SunIcon, Users, CalendarDays, BarChart3, Receipt, Package, UserCog, Wallet,
  Settings, History, PanelLeftClose, PanelLeftOpen, Search, Cloud, CloudOff, RefreshCw, AlertTriangle,
  Moon, Languages, ClipboardCheck, Menu, X, Building2, User, Banknote, CalendarRange,
} from 'lucide-react';
import { useApp, useSyncState, useTable } from '../lib/app.jsx';
import { SignOutButton } from './SignOut.jsx';
import { sync } from '../lib/sync.js';
import { t, L, serverMessage } from '../lib/i18n.js';
import { fmtDateTime, patientName, patientOtherName, personName, searchKey } from '../lib/format.js';
import { asset, Modal, Avatar, useToast, clinicLogoUrl, useStaffPhoto } from './ui.jsx';
import IosInstallHint from './IosInstall.jsx';
import IdleGuard from './IdleGuard.jsx';
import { erpDesign } from '../lib/flags.js';
import { useAlertList } from '../lib/useAlerts.js';
import { InvitePrompt } from '../pages/Access.jsx';

export function useNav() {
  const { can, me } = useApp();
  return useMemo(() => [
    { to: '/dashboard', label: t('nav_dashboard'), icon: LayoutDashboard, show: can('reports.view') || can('reports.financial') || me?.is_owner },
    { to: '/today', label: t('nav_today'), icon: SunIcon, show: can('clinical.edit') },
    { to: '/patients', label: t('nav_patients'), icon: Users, show: can('patients.view') },
    { to: '/schedule', label: t('nav_schedule'), icon: CalendarDays, show: can('schedule.view') },
    { to: '/shifts', label: t('shift_schedule'), icon: CalendarRange, show: can('schedule.view') },
    { to: '/cosign', label: t('nav_cosign'), icon: ClipboardCheck, show: can('sessions.cosign') },
    { to: '/billing', label: t('nav_billing'), icon: Receipt, show: can('billing.view') },
    { to: '/reports', label: t('nav_reports'), icon: BarChart3, show: can('reports.view') || can('reports.financial') },
    { to: '/inventory', label: t('nav_inventory'), icon: Package, show: can('inventory.view') },
    { to: '/expenses', label: t('nav_expenses'), icon: Wallet, show: can('expenses.view') },
    { to: '/staff', label: t('nav_staff'), icon: UserCog, show: can('staff.view') || can('staff.manage') },
    { to: '/payroll', label: t('nav_payroll'), icon: Banknote, show: can('payroll.view') },
    { to: '/settings', label: t('nav_settings'), icon: Settings, show: can('settings.manage') },
    { to: '/activity', label: t('nav_activity'), icon: History, show: can('audit.view') },
  ].filter((i) => i.show), [can, me]);
}

// النقطة الخامسة بتظهر في التصميم الجديد بس: دي لونه الأصلي أبيض وأسود،
// وهي الافتراضي لما العيادة ما تختارش لون.
const THEME_DOTS = [['blue', '#1565a3'], ['green', '#1a6e4a'], ['pink', '#a8386e'], ['violet', '#5a4bab']];
const MONO_DOT = ['erp', '#0b0b0c'];

/** The four colours, in the bar, where anyone can reach them. Dark stays in the menu. */
function ThemeDots() {
  const { prefs, setPrefs } = useApp();
  const mono = erpDesign();
  // من غير لون محفوظ: الأزرق هو الافتراضي في التصميم القديم، والأبيض والأسود في الجديد.
  const fallback = mono ? 'erp' : 'blue';
  const now = prefs.theme === 'light' || !prefs.theme ? fallback : prefs.theme;
  const dots = mono ? [...THEME_DOTS, MONO_DOT] : THEME_DOTS;
  return (
    <div className="hidden sm:flex items-center gap-1.5 px-2 h-9 rounded-field" role="group" aria-label={t('theme')}>
      {dots.map(([id, colour]) => (
        <button key={id} type="button" onClick={() => setPrefs({ theme: id })} aria-pressed={now === id}
          aria-label={t(`theme_${id}`)} title={t(`theme_${id}`)}
          className="w-[18px] h-[18px] rounded-full block transition-transform hover:scale-110"
          style={{ background: colour, outline: now === id ? '2px solid var(--primary-text)' : 'none', outlineOffset: 2 }} />
      ))}
    </div>
  );
}

function SyncBadge() {
  const s = useSyncState();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  // A change the server refused must not pass quietly: the screen already shows it undone.
  useEffect(() => sync.onFailure((op) => toast(`${t('not_saved')}: ${serverMessage(op.error)}`, 'bad')), [toast]);
  const failed = s.failed.length;
  // Everything saved and online needs no words. The badge appears only when
  // something is waiting, failing or offline -- the moments that matter.
  const quiet = !failed && s.online && s.status !== 'offline' && s.status !== 'syncing' && !s.pending;
  let icon = Cloud; let text = t('sync_online'); let cls = 'text-ok-600';
  if (failed) { icon = AlertTriangle; text = t('sync_failed', { n: failed }); cls = 'text-bad-600'; }
  else if (!s.online || s.status === 'offline') { icon = CloudOff; text = s.pending ? t('sync_pending', { n: s.pending }) : t('sync_offline'); cls = 'text-warn-600'; }
  else if (s.status === 'syncing') { icon = RefreshCw; text = t('sync_syncing'); cls = 'muted'; }
  else if (s.pending) { icon = RefreshCw; text = t('sync_pending', { n: s.pending }); cls = 'text-warn-600'; }
  const Icon = icon;
  if (quiet && !open) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-field hover:bg-ink-100 dark:hover:bg-night-elevated text-label-s ${cls}`}
        title={s.lastSync ? t('sync_last', { time: fmtDateTime(s.lastSync) }) : ''}>
        <Icon size={16} className={s.status === 'syncing' ? 'animate-spin' : ''} aria-hidden="true" />
        <span className="hidden md:inline">{text}</span>
      </button>
      {open && (
        <Modal title={failed ? t('sync_failed_title') : text} onClose={() => setOpen(false)} wide={!!failed}
          footer={<button type="button" className="btn-primary btn-md" onClick={() => sync.syncNow()}><RefreshCw size={16} />{t('sync_now')}</button>}>
          {s.lastSync && <p className="text-body-s muted mb-3">{t('sync_last', { time: fmtDateTime(s.lastSync) })}</p>}
          {!s.online && <p className="text-body mb-3">{t('sync_offline')}</p>}
          {failed > 0 && (
            <>
              <p className="text-body mb-3">{t('sync_failed_body')}</p>
              <ul className="space-y-2">
                {s.failed.map((op) => (
                  <li key={op.seq} className="panel p-3">
                    <div className="text-label-s title">{op.table || op.fn} · {op.op}</div>
                    <div className="text-caption text-bad-600 mt-0.5 break-words">{serverMessage(op.error)}</div>
                    <div className="flex gap-2 mt-2">
                      <button type="button" className="btn-secondary btn-sm" onClick={() => sync.retry(op.seq)}>{t('sync_retry')}</button>
                      <button type="button" className="btn-danger btn-sm" onClick={() => sync.discard(op.seq)}>{t('sync_discard')}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

function PatientSearch({ onClose }) {
  const patients = useTable('patients');
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    const s = searchKey(q).trim();
    if (!s) return patients.slice(0, 8);
    return patients.filter((p) => [p.first_name_en, p.last_name_en, p.first_name_ar, p.last_name_ar, `${p.first_name_en || ''} ${p.last_name_en || ''}`, `${p.first_name_ar || ''} ${p.last_name_ar || ''}`, p.file_number, p.phone, p.national_id]
      .some((v) => v && searchKey(v).includes(s))).slice(0, 12);
  }, [q, patients]);
  return (
    <Modal title={t('find_patient')} onClose={onClose}>
      <input autoFocus className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('find_patient')} aria-label={t('search')} />
      <ul className="mt-3 divide-y line">
        {hits.map((p) => (
          <li key={p.id}>
            <button type="button" className="w-full text-start py-2.5 px-1 hover:bg-brand-50 dark:hover:bg-night-elevated rounded-field flex items-center gap-3"
              onClick={() => { nav(`/patients/${p.id}`); onClose(); }}>
              <Avatar name={patientName(p)} size={32} />
              <span className="min-w-0">
                <span className="block text-label title truncate">{patientName(p)}</span>
                <span className="block text-caption muted truncate"><span className="ltr">{p.file_number}</span>{patientOtherName(p) ? ` · ${patientOtherName(p)}` : ''}</span>
              </span>
            </button>
          </li>
        ))}
        {!hits.length && <li className="py-6 text-center muted">{t('no_results')}</li>}
      </ul>
    </Modal>
  );
}

function UserMenu() {
  const { me, user, prefs, setPrefs, memberships, setClinic, clinicId, isAdmin } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();
  const box = useRef(null);
  // Close on a click anywhere outside the menu, on Escape, and when the page changes.
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  const name = personName(me) || user?.email;
  const myPhoto = useStaffPhoto(me?.photo_path);
  return (
    <div className="relative" ref={box}>
      <button type="button" className="flex items-center gap-2 h-10 ps-1 pe-2 rounded-field hover:bg-ink-100 dark:hover:bg-night-elevated" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Avatar name={name} size={32} src={myPhoto} />
        <span className="hidden sm:block text-label title max-w-[160px] truncate">{name}</span>
      </button>
      {open && (
        <>
          <div className="absolute end-0 mt-2 w-64 z-50 panel shadow-lifted p-1.5 rise">
            <div className="px-3 py-2 text-caption muted truncate ltr text-start">{user?.email}</div>
            <button type="button" className="navlink w-full" onClick={() => { setOpen(false); nav('/profile'); }}><User size={16} />{t('my_profile')}</button>
            <button type="button" className="navlink w-full" onClick={() => setPrefs({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })}><Languages size={16} />{t('switch_language')}</button>
            <button type="button" className="navlink w-full"
              onClick={() => setPrefs(prefs.theme === 'dark'
                ? { theme: prefs.lastLight || 'blue' }
                : { theme: 'dark', lastLight: prefs.theme === 'light' ? 'blue' : prefs.theme })}>
              {prefs.theme === 'dark' ? <SunIcon size={16} /> : <Moon size={16} />}{prefs.theme === 'dark' ? t('theme_light') : t('theme_dark')}
            </button>
            {memberships.length > 1 && (
              <div className="border-t line mt-1.5 pt-1.5">
                <div className="px-3 py-1 text-caption muted">{t('switch_clinic')}</div>
                {memberships.map((m) => (
                  <button key={m.id} type="button" className={`navlink w-full ${m.clinic_id === clinicId ? 'navlink-on' : ''}`}
                    onClick={() => {
                      setOpen(false);
                      if (m.clinic_id === clinicId) return;
                      setClinic(m.clinic_id); nav('/');
                      toast(t('now_in_clinic', { name: L(m.clinics) }));
                    }}>
                    <Building2 size={16} /><span className="truncate">{L(m.clinics)}</span>
                  </button>
                ))}
              </div>
            )}
            {isAdmin && (
              <button type="button" className="navlink w-full" onClick={() => { setOpen(false); nav('/admin/payments'); }}><Wallet size={16} />{t('admin_payments')}</button>
            )}
            <div className="border-t line mt-1.5 pt-1.5">
              <SignOutButton className="navlink w-full" onDone={() => setOpen(false)} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function Shell() {
  const { clinic, prefs, setPrefs, memberships, isDemo, signOut } = useApp();
  const items = useNav();
  const alertCount = useAlertList().list.length;
  const loc = useLocation();
  const [search, setSearch] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const collapsed = !!prefs.sidebarCollapsed;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !/input|textarea|select/i.test(e.target.tagName)) { e.preventDefault(); setSearch(true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { setMobileOpen(false); }, [loc.pathname]);

  const isActive = (to) => loc.pathname === to || loc.pathname.startsWith(`${to}/`);
  // Inside the app the clinic's own mark comes first; ours keeps a small place at the foot of the
  // menu. A clinic that has not put a logo up keeps its name in text, exactly as before.
  const clinicLogo = clinicLogoUrl(clinic?.logo_path);
  const clinicMark = (h) => (clinicLogo
    ? <img src={clinicLogo} alt={L(clinic)} className="object-contain" style={{ maxHeight: h, maxWidth: 180 }} />
    : <span className="text-label title truncate max-w-[180px]">{L(clinic)}</span>);

  const logo = (h) => (
    <>
      <img src={asset('brand/physiolize-horizontal-crimson-navy.svg')} alt={t('app_name')} className="dark:hidden" style={{ height: h }} />
      <img src={asset('brand/physiolize-horizontal-ivory.svg')} alt={t('app_name')} className="hidden dark:block" style={{ height: h }} />
    </>
  );

  const nav = (
    <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto" aria-label={t('app_name')}>
      {items.map(({ to, label: lb, icon: Icon }) => {
        // عدد التنبيهات على لوحة التحكم — من نفس المصدر اللي الشريط بيقرا منه،
        // فلما تدوس «تمام» الرقم بينزل في نفس اللحظة.
        const badge = to === '/dashboard' ? alertCount : 0;
        return (
          <NavLink key={to} to={to} title={collapsed ? lb : undefined}
            className={`navlink relative ${isActive(to) ? 'navlink-on' : ''} ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}>
            <Icon size={18} className="flex-shrink-0" aria-hidden="true" />
            <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{lb}</span>
            {badge > 0 && (
              <span className={`ms-auto min-w-5 h-5 px-1.5 rounded-full bg-warn-400 text-black text-[11px] font-bold leading-5 text-center tabular
                ${collapsed ? 'lg:absolute lg:top-1 lg:end-1 lg:ms-0 lg:min-w-4 lg:h-4 lg:leading-4 lg:px-1 lg:text-[10px]' : ''}`}
                aria-label={t('alerts_badge', { n: badge })}>{badge}</span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 btn-primary btn-sm">{t('skip_to_content')}</a>
      {/* Desktop sidebar */}
      {/* app-sidebar: نقطة تعليق لثيم ERP (شريط أسود مدوّر) — src/index.css */}
      <aside className={`app-sidebar hidden lg:flex flex-col bg-surface border-e line flex-shrink-0 sticky top-0 h-screen transition-[width] duration-200 no-print ${collapsed ? 'w-16' : 'w-64'}`}>
        <div className="h-16 flex items-center justify-between px-3 border-b line">
          {!collapsed && (
            <Link to="/" className="flex items-center overflow-hidden" aria-label={t('app_name')}>
              {clinic ? clinicMark(34) : logo(30)}
            </Link>
          )}
          <button type="button" onClick={() => setPrefs({ sidebarCollapsed: !collapsed })} className="btn-ghost btn-icon ms-auto"
            aria-label={collapsed ? t('menu_expand') : t('menu_collapse')}>
            {collapsed ? <PanelLeftOpen size={18} className="rtl:-scale-x-100" /> : <PanelLeftClose size={18} className="rtl:-scale-x-100" />}
          </button>
        </div>
        {nav}
        {!collapsed && clinic && (
          <div className="p-3 border-t line">
            <div className="rounded-field bg-brand-50 dark:bg-night-elevated px-3 py-2.5">
              <div className="text-label-s text-brand-600 dark:text-brand-300 truncate">{L(clinic)}</div>
              {clinic.is_demo && <div className="text-caption text-accent-600 dark:text-accent-300">{t('demo_badge')}</div>}
            </div>
          </div>
        )}
        <div className={`px-3 pb-3 flex items-center gap-1.5 text-caption muted ${collapsed ? 'justify-center' : ''}`}>
          <img src={asset('brand/physiolize-icon-crimson.svg')} alt="" className="dark:hidden" style={{ height: 14 }} />
          <img src={asset('brand/physiolize-icon-ivory.svg')} alt="" className="hidden dark:block" style={{ height: 14 }} />
          {!collapsed && <span>Physiolize</span>}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] h-full bg-surface flex flex-col rise">
            <div className="h-16 flex items-center justify-between px-3 border-b line">
              {clinic ? clinicMark(32) : logo(28)}
              <button type="button" className="btn-ghost btn-icon" onClick={() => setMobileOpen(false)} aria-label={t('close')}><X size={18} /></button>
            </div>
            {nav}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-surface border-b line flex items-center justify-between gap-2 px-3 lg:px-6 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <button type="button" className="lg:hidden btn-ghost btn-icon" onClick={() => setMobileOpen(true)} aria-label={t('more')}><Menu size={20} /></button>
            <Link to="/" className="lg:hidden flex items-center" aria-label={t('app_name')}>{clinic ? clinicMark(28) : logo(26)}</Link>
            <button type="button" onClick={() => setSearch(true)} className="hidden sm:flex items-center gap-2 h-10 ps-3 pe-2 rounded-field border line subtle hover:border-ink-300 w-64 lg:w-80">
              <Search size={16} aria-hidden="true" />
              <span className="text-body-s flex-1 text-start">{t('find_patient')}</span>
              <kbd className="text-caption border line rounded px-1.5">/</kbd>
            </button>
          </div>
          <div className="flex items-center gap-1">
            {memberships.length > 1 && (
              <span className="hidden md:inline-flex chip chip-brand max-w-[200px] truncate" title={t('switch_clinic')}><Building2 size={14} className="shrink-0" />{L(clinic)}</span>
            )}
            <button type="button" onClick={() => setSearch(true)} className="sm:hidden btn-ghost btn-icon" aria-label={t('find_patient')}><Search size={18} /></button>
            <SyncBadge />
            <ThemeDots />
            <button type="button" className="btn-ghost btn-sm hidden sm:inline-flex font-semibold tracking-wide"
              onClick={() => setPrefs({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })} aria-label={t('switch_language')} title={t('switch_language')}>
              {t('lang_short')}
            </button>
            <UserMenu />
          </div>
        </header>
        {clinic?.is_demo && (
          <div className="bg-accent-50 text-accent-600 dark:bg-[#3b0112] dark:text-accent-300 text-body-s px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 no-print">
            <span>{isDemo ? t('demo_banner') : t('demo_note')}</span>
            {isDemo && <button type="button" className="underline font-medium" onClick={async () => { await signOut({ discard: true }); window.location.assign(import.meta.env.BASE_URL + 'welcome'); }}>{t('demo_exit')}</button>}
          </div>
        )}
        <InvitePrompt />
        <main id="main" className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto">
          <IosInstallHint />
          <Outlet />
        </main>
      </div>
      {search && <PatientSearch onClose={() => setSearch(false)} />}
      <IdleGuard />
    </div>
  );
}
