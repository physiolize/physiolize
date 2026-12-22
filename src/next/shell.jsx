// اختصارات الكيبورد وزرار إخفاء الأسماء
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { nextOn } from '../lib/flags.js';
import { Modal } from '../components/ui.jsx';
import { T } from './catalog.js';

// بنقرا مكان الزرار (code) مش الحرف، فالاختصار شغال والكيبورد عربي.
const KEYS = [
  ['KeyN', 'N', 'New booking', 'حجز جديد', '/schedule/new', 'schedule.edit'], ['KeyP', 'P', 'New patient', 'مريض جديد', '/patients/new', 'patients.edit'],
  ['KeyD', 'D', 'Today\'s schedule', 'مواعيد النهارده', '/schedule', 'schedule.view'], ['KeyY', 'Y', 'My day', 'يومي', '/today', 'clinical.edit'], ['KeyB', 'B', 'Billing', 'الفواتير', '/billing', 'billing.view'],
];
export function useShortcuts() {
  const nav = useNavigate();
  const { can } = useApp();
  const [help, setHelp] = useState(false);
  useEffect(() => {
    if (!nextOn()) return undefined;
    const on = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable || document.querySelector('[role="dialog"]')) return;
      if (e.key === '?' || e.key === '؟') { e.preventDefault(); setHelp(true); return; }
      if (e.shiftKey) return;
      const k = KEYS.find((x) => x[0] === e.code);
      if (k && can(k[5])) { e.preventDefault(); nav(k[4]); }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [nav, can]);
  return [help, setHelp];
}
export function ShortcutHelp({ onClose }) {
  const { can } = useApp();
  const rows = [['/', T('Find a patient', 'ابحث عن مريض')], ...KEYS.filter((k) => can(k[5])).map((k) => [k[1], T(k[2], k[3])]), ['Ctrl + S', T('Save the note as a draft', 'احفظ النوت كمسودة')], ['?', T('This list', 'القايمة دي')]];
  return <Modal title={T('Keyboard shortcuts', 'اختصارات الكيبورد')} onClose={onClose}><dl className="divide-y line">{rows.map(([k, v]) => <div key={k} className="flex justify-between py-2.5"><dt className="text-body">{v}</dt><dd><kbd className="border line rounded px-2 py-0.5 text-label ltr">{k}</kbd></dd></div>)}</dl></Modal>;
}
export function PrivacyButton() {
  const { prefs, setPrefs } = useApp();
  const on = !!prefs.hideNames;
  const label = on ? T('Show patient names', 'اظهر أسماء المرضى') : T('Hide patient names', 'اخفي أسماء المرضى');
  return <button type="button" className={`btn-ghost btn-icon ${on ? 'text-warn-600' : ''}`} aria-pressed={on} aria-label={label} title={label} onClick={() => setPrefs({ hideNames: !on })}>{on ? <EyeOff size={18} /> : <Eye size={18} />}</button>;
}
