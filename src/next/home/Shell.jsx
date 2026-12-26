// الهيكل الجديد: عمود أيقونات على الكمبيوتر، وشريط تحت على الموبايل، ومفيش قايمة 16 بند
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, Search, Timer, TimerOff } from 'lucide-react';
import { useApp } from '../../lib/app.jsx';
import { L, t } from '../../lib/i18n.js';
import { fmtTime } from '../../lib/format.js';
import { PatientSearch, SyncBadge, UserMenu } from '../../components/Shell.jsx';
import IosInstallHint from '../../components/IosInstall.jsx';
import IdleGuard from '../../components/IdleGuard.jsx';
import { asset, clinicLogoUrl } from '../../components/ui.jsx';
import { InvitePrompt } from '../../pages/Access.jsx';
import { BranchPicker } from '../staff.jsx';
import { ShortcutHelp, useShortcuts } from '../shell.jsx';
import { T } from '../catalog.js';
import { hatName } from './hats.js';
import { useHat, useMenu } from './nav.js';
import { useClock } from './parts.jsx';

/** موظف بشغلتين: زرارين فوق يبدّل بينهم. وصاحب المركز والمدير: شاشة أي شغل مفيش موظف ماسكه، في أول صفحة بس. */
export function HatSwitch({ className = '' }) {
  const { hat, own, top, wear } = useHat(); const nav = useNavigate(); const { pathname } = useLocation(); const list = own.length > 1 || pathname === '/home' ? top : own; if (list.length < 2) return null;
  return <div role="group" aria-label={T('My screens', 'شاشاتي')} className={`inline-flex max-w-full overflow-x-auto rounded-field border border-ink-300 p-1 gap-1 ${className}`}>{list.map((h) => <button key={h} type="button" aria-pressed={hat === h} className={`h-9 px-2.5 sm:px-3.5 shrink-0 whitespace-nowrap rounded-[10px] text-label-s ${hat === h ? 'bg-brand-600 text-white' : 'hover:bg-ink-100 dark:hover:bg-night-elevated'}`} onClick={() => { wear(h); nav('/home'); }}>{hatName(h)}</button>)}</div>;
}
/** صاحب المركز والمدير: افتح شاشة أي شغل. */
export function HatList({ onPick }) {
  const { hat, hats, wear } = useHat(); const nav = useNavigate(); if (hats.length < 2) return null;
  return <div className="border-b line mb-1.5 pb-1.5"><div className="px-3 py-1 text-caption muted">{T('Open the screen of', 'افتح شاشة')}</div>{hats.map((h) => <button key={h} type="button" className={`navlink w-full ${hat === h ? 'navlink-on' : ''}`} onClick={() => { wear(h); onPick?.(); nav('/home'); }}>{hat === h ? <Check size={16} /> : <span className="w-4" />}{hatName(h)}</button>)}</div>;
}
function HideNames() {
  const { prefs, setPrefs } = useApp(); const on = !!prefs.hideNames;
  return <button type="button" className="navlink w-full" aria-pressed={on} onClick={() => setPrefs({ hideNames: !on })}>{on ? <EyeOff size={16} /> : <Eye size={16} />}{on ? T('Show patient names', 'اظهر أسماء المرضى') : T('Hide patient names', 'اخفي أسماء المرضى')}</button>;
}
function ClockItem() {
  const { me, open, busy, go } = useClock(); if (!me) return null;
  return <button type="button" className="navlink w-full" disabled={busy} onClick={go}>{open ? <TimerOff size={16} /> : <Timer size={16} />}{open ? <>{T('Clock out', 'سجّل انصراف')} <span className="text-caption muted ms-auto">{T('in since', 'حاضر من')} <span className="time">{fmtTime(open.in_at)}</span></span></> : T('Clock in', 'سجّل حضورك')}</button>;
}
const Badge = ({ n, className = '' }) => (n > 0 ? <span className={`absolute min-w-5 h-5 px-1.5 rounded-full bg-warn-400 text-black text-[11px] font-bold leading-5 text-center tabular ${className}`}>{n}</span> : null);

export default function NextShell() {
  const { clinic, can, isDemo, signOut } = useApp(); const { items } = useMenu(); const loc = useLocation(); const [search, setSearch] = useState(false); const [help, setHelp] = useShortcuts(); const logo = clinicLogoUrl(clinic?.logo_path);
  useEffect(() => { const on = (e) => { if (e.key === '/' && can('patients.view') && !/input|textarea|select/i.test(e.target.tagName)) { e.preventDefault(); setSearch(true); } }; document.addEventListener('keydown', on); return () => document.removeEventListener('keydown', on); }, [can]);
  useEffect(() => { document.documentElement.dataset.nav = 'bottom'; return () => { delete document.documentElement.dataset.nav; }; }, []);
  const paths = items.map((i) => i.to.split('?')[0]); const inside = (p) => loc.pathname === p || loc.pathname.startsWith(`${p}/`) || (p === '/billing' && loc.pathname.startsWith('/invoices')) || (p === '/patients' && /^\/(sessions|assessments)\//.test(loc.pathname)); const on = (i) => (i.key === 'more' ? !paths.some((p) => p !== '/more' && inside(p)) : inside(i.to.split('?')[0]));
  const mark = logo ? <img src={logo} alt={L(clinic)} className="max-h-10 max-w-full object-contain" /> : <><img src={asset('brand/physiolize-icon-crimson.svg')} alt={L(clinic) || t('app_name')} className="h-8 dark:hidden" /><img src={asset('brand/physiolize-icon-ivory.svg')} alt={L(clinic) || t('app_name')} className="h-8 hidden dark:block" /></>;
  const find = (cls) => can('patients.view') && <button type="button" className={cls} onClick={() => setSearch(true)} aria-label={t('find_patient')} title={t('find_patient')}><Search size={20} /></button>;
  const menuExtra = <><HatList /><ClockItem /><HideNames /></>;
  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 btn-primary btn-sm">{t('skip_to_content')}</a>
      <aside className="hidden lg:flex flex-col items-center w-[92px] shrink-0 sticky top-0 h-screen border-e line py-4 px-2 gap-1 no-print">
        <Link to="/home" className="h-11 w-full flex items-center justify-center mb-3" title={L(clinic)}>{mark}</Link>
        <nav aria-label={T('Main menu', 'القايمة')} className="w-full space-y-1">{items.map((i) => { const Icon = i.icon; const sel = on(i); return (
          <NavLink key={i.key} to={i.to} aria-current={sel ? 'page' : undefined} className={`relative flex flex-col items-center gap-1.5 py-2.5 rounded-panel text-label-s ${sel ? 'panel !rounded-panel text-brand-600 dark:text-brand-300' : 'muted hover:text-ink-900 dark:hover:text-white'}`}><Icon size={22} aria-hidden="true" /><span className="text-center leading-tight">{i.label}</span><Badge n={i.badge} className="top-1 end-2" /></NavLink>); })}</nav>
        <div className="mt-auto flex flex-col items-center gap-2">{find('btn-ghost btn-icon')}<SyncBadge /><UserMenu small place="start-full ms-3 bottom-0" extra={menuExtra} /></div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden flex items-center gap-1 h-14 px-4 no-print"><Link to="/home" className="flex items-center min-w-0">{mark}</Link><span className="ms-auto" /><SyncBadge />{find('btn-ghost btn-icon')}<UserMenu small extra={menuExtra} /></header>
        {clinic?.is_demo && <div className="bg-accent-50 text-accent-600 dark:bg-[#3b0112] dark:text-accent-300 text-body-s px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 no-print"><span>{isDemo ? t('demo_banner') : t('demo_note')}</span>{isDemo && <button type="button" className="underline font-medium" onClick={async () => { await signOut({ discard: true }); window.location.assign(`${import.meta.env.BASE_URL}welcome`); }}>{t('demo_exit')}</button>}</div>}
        <InvitePrompt />
        <main id="main" className="flex-1 px-4 pt-2 pb-28 lg:p-7 lg:pb-10 max-w-[1500px] w-full mx-auto">
          <IosInstallHint />
          <div className="flex flex-wrap items-center gap-3 empty:hidden mb-4"><HatSwitch /><BranchPicker /></div>
          <Outlet />
        </main>
      </div>
      <nav aria-label={T('Main menu', 'القايمة')} className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t line flex no-print pb-[env(safe-area-inset-bottom)]">{items.map((i) => { const Icon = i.icon; const sel = on(i); return (
        <NavLink key={i.key} to={i.to} aria-current={sel ? 'page' : undefined} className={`relative flex-1 min-w-0 flex flex-col items-center gap-1 py-2.5 text-label-s ${sel ? 'text-brand-600 dark:text-brand-300' : 'muted'}`}><Icon size={22} aria-hidden="true" /><span className="truncate max-w-full px-0.5">{i.label}</span><Badge n={i.badge} className="top-1 start-1/2 ms-1.5" /></NavLink>); })}</nav>
      {search && <PatientSearch onClose={() => setSearch(false)} />}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      <IdleGuard />
    </div>
  );
}
