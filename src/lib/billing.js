// Visits that were completed but neither invoiced nor taken from a package.
export function unbilledVisits(appts, invoices, usages, sinceDate) {
  const billed = new Set([
    ...invoices.filter((i) => i.appointment_id && i.status !== 'void').map((i) => i.appointment_id),
    ...usages.filter((u) => u.appointment_id).map((u) => u.appointment_id),
  ]);
  return appts.filter((a) => a.status === 'completed' && !billed.has(a.id) && (!sinceDate || a.starts_at >= sinceDate))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

export function isBilled(apptId, invoices, usages) {
  return invoices.some((i) => i.appointment_id === apptId && i.status !== 'void') || usages.some((u) => u.appointment_id === apptId);
}
