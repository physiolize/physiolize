// أول شاشة بعد الدخول: شاشة شغل الموظف نفسه. والمزيد فيه باقي الصفحات.
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../lib/app.jsx';
import { L } from '../../lib/i18n.js';
import { PageHead } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { Clock } from './parts.jsx';
import { HatList } from './Shell.jsx';
import { useHat, useMenu } from './nav.js';

const Reception = lazy(() => import('./Reception.jsx')); const Therapist = lazy(() => import('./Therapist.jsx')); const Accountant = lazy(() => import('./Accountant.jsx'));
const Manager = lazy(() => import('./Boss.jsx').then((m) => ({ default: m.Manager }))); const Owner = lazy(() => import('./Boss.jsx').then((m) => ({ default: m.Owner })));
const SCREEN = { owner: Owner, manager: Manager, reception: Reception, therapist: Therapist, senior: Therapist, accountant: Accountant };

export default function HomeScreen() { const { hat } = useHat(); const Screen = SCREEN[hat] || Reception; return <Suspense fallback={null}><div className="rise"><Screen /></div></Suspense>; }

export function More() {
  const { clinic } = useApp(); const { rest } = useMenu(); const { hats } = useHat();
  return (
    <div className="rise max-w-3xl"><PageHead title={T('More', 'المزيد')} subtitle={L(clinic)} actions={<Clock />} />
      {rest.length > 0 && <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">{rest.map((x) => { const Icon = x.icon; return <li key={x.key}><Link to={x.to} className="panel p-4 flex items-center gap-3 min-h-16 hover:text-teal-strong"><Icon size={22} className="shrink-0" aria-hidden="true" /><span className="text-label title flex-1">{x.label}</span>{x.badge > 0 && <span className="chip chip-warn">{x.badge}</span>}</Link></li>; })}</ul>}
      {hats.length > 1 && <section className="panel p-3 max-w-sm [&>div]:!border-0 [&>div]:!mb-0"><HatList /></section>}
    </div>
  );
}
