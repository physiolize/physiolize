// مين بيعالج مرضى فعلًا. صاحب المركز والمدير عندهم صلاحية الكتابة الطبية، وده مش معناه إنهم بيتحجز عندهم.
export const THERAPIST_ROLES = ['physiotherapist', 'senior_physiotherapist', 'junior_physiotherapist'];
export const rolesOf = (m) => [m?.role_key, ...(m?.extra_roles || [])].filter(Boolean);
export const hasRole = (m, ...keys) => rolesOf(m).some((r) => keys.includes(r));
export const isTherapist = (m) => hasRole(m, ...THERAPIST_ROLES);

/** اللي يتحجز عندهم: دوره أخصائي، أو ليه مرضى أو مواعيد بالفعل. مركز كل موظفينه «مدير» بيفضل زي ما هو. */
export function bookable(staff, patients, appts) {
  const able = staff.filter((m) => m.active && (m.permissions || []).includes('clinical.edit'));
  if (!able.some(isTherapist)) return able;
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const busy = new Set([...patients.filter((p) => p.status === 'active').map((p) => p.primary_therapist_id), ...appts.filter((a) => a.starts_at >= since && a.status !== 'cancelled').map((a) => a.therapist_id)]);
  return able.filter((m) => isTherapist(m) || busy.has(m.id));
}
