// «شغلته إيه؟»: كروت بدل 23 صلاحية. كل كارت مكتوب عليه هيعمل إيه ومش هيشوف إيه.
import { Check, Lock } from 'lucide-react';
import { useApp, useSyncState } from '../../lib/app.jsx';
import { getLang } from '../../lib/i18n.js';
import { THERAPIST_ROLES } from '../../lib/people.js';
import { T } from '../catalog.js';

const ORDER = ['reception', 'physiotherapist', 'junior_physiotherapist', 'senior_physiotherapist', 'accountant', 'manager'];
const about = (k) => ({
  reception: [T('Books, collects and closes the drawer.', 'يحجز ويحصّل ويقفل الدرج.'), T('diagnosis, monthly income, salaries', 'التشخيص، دخل الشهر، المرتبات')],
  physiotherapist: [T('Assesses their patients, writes the notes and finishes the session.', 'يقيّم مرضاه ويكتب النوت ويخلّص الجلسة.'), T("other people's patients, money", 'مرضى غيره، الفلوس')],
  junior_physiotherapist: [T('Like a therapist, and a senior approves the notes.', 'زي الأخصائي، ونوتاته بتتراجع قبل ما تتقفل.'), T("other people's patients, money", 'مرضى غيره، الفلوس')],
  senior_physiotherapist: [T('Every patient, and approves the juniors\' notes.', 'كل المرضى، ويعتمد نوتات المبتدئين.'), T('money', 'الفلوس')],
  accountant: [T('Invoices, insurance, expenses and salaries.', 'الفواتير والتأمين والمصروفات والمرتبات.'), T('diagnosis and sessions', 'التشخيص والجلسات')],
  manager: [T('The whole day, the team and the settings.', 'كل شغل اليوم والموظفين والإعدادات.'), T('salaries and profit, unless you open them', 'المرتبات والأرباح، إلا لو فتحتهاله')],
}[k]);

/** لما يتغيّر الدور: الصلاحيات بتتجمع من كل شغل اختاره، والأول هو الأساسي. */
export function fromRoles(keys, roles) {
  const picked = keys.map((k) => roles.find((r) => r.key === k)).filter(Boolean); if (!picked.length) return null;
  return { role_key: picked[0].key, extra_roles: picked.slice(1).map((r) => r.key), permissions: [...new Set(picked.flatMap((r) => r.permissions))], needs_cosign: picked.some((r) => r.needs_cosign), home_route: picked[0].home_route };
}

export default function RoleCards({ value, disabled, onChange }) {
  const { me } = useApp(); const roles = useSyncState().static.role_templates || []; const ar = getLang() === 'ar'; const list = [...ORDER.map((k) => roles.find((r) => r.key === k)).filter(Boolean), ...roles.filter((r) => !ORDER.includes(r.key) && value.includes(r.key))];
  const cannot = (r) => !me?.is_owner && !value.includes(r.key) && r.permissions.some((p) => !(me?.permissions || []).includes(p));
  const pick = (k) => { if (value.includes(k)) return value.length > 1 && onChange(value.filter((x) => x !== k)); return onChange([...value.filter((x) => !(THERAPIST_ROLES.includes(k) && THERAPIST_ROLES.includes(x))), k]); };
  return (
    <div role="group" aria-label={T('What is their job?', 'شغلته إيه؟')} className="grid sm:grid-cols-2 gap-3">{list.map((r) => { const on = value.includes(r.key); const off = cannot(r); const [can, cant] = about(r.key) || ['', '']; return (
      <button key={r.key} type="button" aria-pressed={on} disabled={disabled || off} onClick={() => pick(r.key)} className={`panel p-4 text-start flex gap-3 ${on ? 'ring-2 ring-brand-600' : ''} ${off ? 'opacity-60' : ''}`}>
        <span className={`mt-0.5 h-6 w-6 shrink-0 rounded-[7px] border-2 flex items-center justify-center ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-ink-500'}`} aria-hidden="true">{on ? <Check size={16} strokeWidth={3} /> : off ? <Lock size={13} /> : null}</span>
        <span className="min-w-0"><span className="block text-title-3 title">{ar ? r.label_ar : r.label_en}</span>{can && <span className="block text-body-s mt-0.5">{can}</span>}{cant && <span className="block text-body-s muted mt-0.5">{off ? T('Only the owner can add one.', 'صاحب المركز بس اللي يضيفه.') : `${T("Won't see", 'مش هيشوف')}: ${cant}.`}</span>}</span>
      </button>); })}</div>
  );
}
