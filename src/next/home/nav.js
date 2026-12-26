// قايمة كل شاشة: 3 لـ 5 حاجات بس، والباقي في «المزيد»
import { useMemo } from 'react';
import { Banknote, BarChart3, CalendarDays, CalendarRange, ClipboardCheck, Ellipsis, FileCheck2, History, LayoutDashboard, MessageSquareReply, Package, PhoneCall, Receipt, Settings, Sun, UserCog, Users, Wallet } from 'lucide-react';
import { useApp, useTable } from '../../lib/app.jsx';
import { t } from '../../lib/i18n.js';
import { useRequests } from '../../components/Approvals.jsx';
import { T } from '../catalog.js';
import { currentHat, hatsOf, ownHats, topHats } from './hats.js';
import { useToApprove } from './Approve.jsx';

/** كل صفحات البرنامج مرة واحدة: مين يفتحها، واسمها. */
export function usePages() {
  const { can, me } = useApp(); const { pending } = useRequests(); const approve = useToApprove().length;
  return useMemo(() => {
    const P = {
      patients: ['/patients', t('nav_patients'), Users, can('patients.view')], schedule: ['/schedule', t('nav_schedule'), CalendarDays, can('schedule.view')], follow: ['/follow-up', t('nav_followup'), PhoneCall, can('patients.view') && can('schedule.view')],
      cosign: ['/cosign', T('Approve', 'الاعتماد'), ClipboardCheck, can('sessions.cosign'), approve], requests: ['/approvals', T('Requests', 'طلبات الموافقة'), MessageSquareReply, me?.is_owner || can('staff.manage'), pending.length],
      billing: ['/billing', T('Invoices', 'الفواتير'), Receipt, can('billing.view')], insurance: ['/insurance', T('Insurance', 'التأمين'), FileCheck2, can('billing.view') && can('insurance.manage')], expenses: ['/expenses', t('nav_expenses'), Wallet, can('expenses.view')], payroll: ['/payroll', t('nav_payroll'), Banknote, can('payroll.view')],
      money: ['/money', T('Money', 'الفلوس'), Banknote, can('billing.view') && can('reports.financial')], team: ['/staff', T('Team', 'الفريق'), UserCog, can('staff.view') || can('staff.manage')], shifts: ['/shifts', t('shift_schedule'), CalendarRange, can('schedule.view')], reports: ['/reports', t('nav_reports'), BarChart3, can('reports.view') || can('reports.financial')],
      board: ['/dashboard', T('All figures', 'لوحة الأرقام'), LayoutDashboard, can('reports.view') || can('reports.financial') || me?.is_owner], stock: ['/inventory', t('nav_inventory'), Package, can('inventory.view')], settings: ['/settings', t('nav_settings'), Settings, can('settings.manage')], activity: ['/activity', t('nav_activity'), History, can('audit.view')],
    };
    return Object.fromEntries(Object.entries(P).filter(([, x]) => x[3]).map(([k, [to, label, icon, , badge]]) => [k, { key: k, to, label, icon, badge: badge || 0 }]));
  }, [can, me, pending.length, approve]);
}
const MENU = { reception: ['patients', 'follow', 'billing'], therapist: ['patients', 'schedule'], senior: ['patients', 'schedule', 'cosign'], accountant: ['billing', 'expenses', 'payroll', 'reports'], manager: ['schedule', 'patients', 'team'], owner: ['money', 'reports', 'team'] };
export function useHat() {
  const { me, can, prefs, setPrefs, clinicId } = useApp(); const staff = useTable('memberships');
  return useMemo(() => ({ hat: currentHat(me, can, prefs, clinicId), hats: hatsOf(me, can), own: ownHats(me), top: topHats(me, can, staff), wear: (h) => setPrefs({ hat: { ...prefs.hat, [clinicId]: h } }) }), [me, can, prefs, setPrefs, clinicId, staff]);
}
export function useMenu() {
  const pages = usePages(); const { hat } = useHat();
  return useMemo(() => {
    const mine = MENU[hat].map((k) => pages[k]).filter(Boolean).map((x) => (hat === 'therapist' && x.key === 'patients' ? { ...x, to: '/patients?mine=1', label: T('My patients', 'مرضاي') } : hat === 'therapist' && x.key === 'schedule' ? { ...x, label: T('My visits', 'مواعيدي') } : x));
    const home = { key: 'home', to: '/home', icon: Sun, label: { reception: T('Today', 'اليوم'), manager: T('Today', 'اليوم'), accountant: T('Today', 'اليوم'), owner: T('My centre', 'مركزي') }[hat] || T('My day', 'يومي'), badge: ['owner', 'manager'].includes(hat) ? pages.requests?.badge || 0 : 0 };
    const inMenu = new Set(mine.map((x) => x.key)); const rest = Object.values(pages).filter((x) => !inMenu.has(x.key) && !(x.key === 'requests' && home.badge === undefined)); const moreBadge = rest.filter((x) => x.key === 'cosign').reduce((s, x) => s + x.badge, 0);
    return { items: [home, ...mine, { key: 'more', to: '/more', icon: Ellipsis, label: t('more'), badge: moreBadge }], rest };
  }, [pages, hat]);
}
