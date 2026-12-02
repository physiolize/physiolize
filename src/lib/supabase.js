import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// Invite and password links arrive with the tokens in the address (#access_token=...). Read them before
// the client starts, so the password page can use them, and so they never stay in the browser history.
function readLink() {
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (h.get('access_token') && h.get('refresh_token')) {
    return { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), type: h.get('type') || '' };
  }
  if (h.get('error') || h.get('error_code')) return { error: h.get('error_code') || h.get('error') };
  return null;
}
export const linkTokens = readLink();
if (linkTokens) window.history.replaceState(null, '', window.location.pathname + window.location.search);

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

// Password reset emails must work when opened on another device, so they use links that carry the
// tokens themselves instead of a code that only the requesting browser can redeem.
export const linkClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit', storageKey: 'physiolize-link' },
});
