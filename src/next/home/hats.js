// «الشاشة» اللي كل واحد بيشتغل منها. موظف بشغلتين بيبدّل بينهم، وصاحب المركز والمدير يقدروا يفتحوا شاشة أي شغل بيعملوه بإيدهم.
import { rolesOf } from '../../lib/people.js';
import { T } from '../catalog.js';

const BY_ROLE = { manager: 'manager', operations: 'reception', reception: 'reception', accountant: 'accountant', senior_physiotherapist: 'senior', physiotherapist: 'therapist', junior_physiotherapist: 'therapist' };
export const hatName = (h) => ({ owner: T('Owner', 'صاحب المركز'), manager: T('Manager', 'المدير'), reception: T('Reception', 'الريسبشن'), therapist: T('Therapist', 'الأخصائي'), senior: T('Senior therapist', 'الأخصائي الأول'), accountant: T('Accountant', 'المحاسب') }[h]);

export function hatsOf(me, can) {
  if (!me) return [];
  const own = [...(me.is_owner ? ['owner'] : []), ...rolesOf(me).filter((r) => !(me.is_owner && r === 'manager')).map((r) => BY_ROLE[r])].filter(Boolean);
  const boss = me.is_owner || own.includes('manager');
  const more = boss ? [me.is_owner && 'manager', can('schedule.edit') && 'reception', can('clinical.edit') && (can('sessions.cosign') ? 'senior' : 'therapist'), can('billing.view') && can('payroll.view') && 'accountant'].filter(Boolean) : [];
  const all = [...new Set([...own, ...more])];
  // صلاحيات متظبطة بالإيد من غير دور معروف: أقرب شاشة لشغله
  return all.length ? all : [can('schedule.edit') ? 'reception' : can('clinical.edit') ? 'therapist' : can('billing.view') ? 'accountant' : 'manager'];
}
/** الشاشات بتاعته هو (مش اللي بيقدر يفتحها كمدير): دي اللي بتظهر كزرارين فوق. */
export const ownHats = (me) => [...new Set([...(me?.is_owner ? ['owner'] : []), ...rolesOf(me).filter((r) => !(me?.is_owner && r === 'manager')).map((r) => BY_ROLE[r]).filter(Boolean)])];
export function currentHat(me, can, prefs, clinicId) {
  const list = hatsOf(me, can); const picked = prefs.hat?.[clinicId];
  return list.includes(picked) ? picked : list[0];
}
