import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { IS_LOCAL } from './config.js';

/** Physiolize plans, in EGP per clinic per month. Admin seats are free on every plan. */
export const PLANS = [
  { id: 'solo', price: 399, therapists: 1 },
  { id: 'clinic', price: 899, therapists: 5 },
  { id: 'center', price: 1799, therapists: 15 },
];
export const ANNUAL_MONTHS = 10; // a year costs 10 months
export const SALES_EMAIL = 'physiolizems@gmail.com';

const CACHE = 'physiolize:subscription:';

/** What the subscription covers right now. */
export function subscriptionState(s) {
  // The clinic edition is paid for once, with its licence, so the system is always open.
  if (IS_LOCAL) return { kind: 'free_life' };
  if (!s) return { kind: 'unknown' };
  const now = Date.now();
  if (s.percent_off === 100 && s.discount_lifetime) return { kind: 'free_life' };
  if (s.percent_off === 100 && s.discount_until && Date.parse(s.discount_until) > now) return { kind: 'free_until', until: s.discount_until };
  if (s.paid_until && Date.parse(s.paid_until) > now) return { kind: 'paid_until', until: s.paid_until };
  return { kind: 'inactive' };
}

/** Reads the clinic subscription online, and keeps the last copy for offline use. */
export function useSubscription(clinicId) {
  const [sub, setSub] = useState(() => {
    try { return JSON.parse(localStorage.getItem(CACHE + clinicId) || 'null'); } catch { return null; }
  });
  const load = useCallback(async () => {
    if (!clinicId || !navigator.onLine) return;
    const { data } = await supabase.from('clinic_subscriptions').select('*').eq('clinic_id', clinicId).maybeSingle();
    if (data) {
      setSub(data);
      try { localStorage.setItem(CACHE + clinicId, JSON.stringify(data)); } catch { /* storage full */ }
    }
  }, [clinicId]);
  useEffect(() => { load(); }, [load]);
  return [sub, load, setSub];
}

/** Redeems a promo code. Resolves to { ok, error } with error as an i18n key. */
export async function redeemPromo(clinicId, code) {
  const { data, error } = await supabase.rpc('redeem_promo', { p_clinic: clinicId, p_code: code });
  if (error) return { ok: false, error: /manager/i.test(error.message) ? 'promo_not_manager' : 'promo_failed' };
  if (!data?.ok) return { ok: false, error: `promo_${data?.error || 'failed'}` };
  try { localStorage.setItem(CACHE + clinicId, JSON.stringify(data.subscription)); } catch { /* storage full */ }
  return { ok: true, subscription: data.subscription };
}
