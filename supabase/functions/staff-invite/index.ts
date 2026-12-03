// Sends a login invitation to a staff member and links the login to their membership.
// Only people with the staff.manage permission in that clinic (or its owner) may call it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);

function cors(req: Request) {
  const origin = req.headers.get('origin') || '';
  const allow = ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': allow ? origin || '*' : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });

  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const auth = req.headers.get('Authorization') || '';

    // Who is calling?
    const asCaller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: who, error: whoErr } = await asCaller.auth.getUser();
    if (whoErr || !who?.user) return reply({ error: 'Sign in first' }, 401);

    const body = await req.json().catch(() => ({}));
    const clinicId = String(body.clinic_id || '');
    const membershipId = String(body.membership_id || '');
    // The link may only lead back to this app's own password page, never to an address the caller picks.
    const appUrl = (Deno.env.get('APP_URL') || 'https://physiolize.github.io/physiolize/').replace(/\/?$/, '/');
    const asked = typeof body.redirect_to === 'string' ? body.redirect_to : '';
    const redirectTo = /^http:\/\/localhost(:\d+)?\//.test(asked) ? asked : `${appUrl}reset-password`;
    if (!UUID.test(clinicId) || !UUID.test(membershipId)) return reply({ error: 'Bad request' }, 400);

    const admin = createClient(url, service, { auth: { persistSession: false } });

    // The caller must be an active owner or have staff.manage in this clinic.
    const { data: caller } = await admin.from('memberships').select('is_owner, permissions, active')
      .eq('clinic_id', clinicId).eq('user_id', who.user.id).maybeSingle();
    if (!caller?.active || !(caller.is_owner || (caller.permissions || []).includes('staff.manage'))) {
      return reply({ error: 'Not allowed' }, 403);
    }

    const { data: m } = await admin.from('memberships').select('id, clinic_id, email, user_id, is_owner, active')
      .eq('id', membershipId).eq('clinic_id', clinicId).maybeSingle();
    if (!m) return reply({ error: 'Staff member not found' }, 404);
    if (m.user_id) return reply({ ok: true, already: true });
    if (!m.active) return reply({ error: 'This staff member is inactive' }, 400);
    const email = String(m.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: 'Add an email address first' }, 400);

    const invited = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (invited.error) {
      if (!/already|registered|exists/i.test(invited.error.message)) return reply({ error: invited.error.message }, 400);
      // This person already has an account. They are not added until they accept the invitation
      // in the app; a sign-in email lets them know there is something waiting.
      const notify = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
      await notify.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: appUrl } }).catch(() => null);
      return reply({ ok: true, pending: true });
    }

    const userId = invited.data.user?.id || null;
    if (!userId) return reply({ error: 'Could not send the invitation' }, 500);
    // Until this person sets a password, the app keeps them on the password page.
    await admin.auth.admin.updateUserById(userId, { app_metadata: { must_set_password: true } });

    const { error: upErr } = await admin.from('memberships').update({ user_id: userId }).eq('id', m.id);
    if (upErr) return reply({ error: upErr.message }, 400);
    return reply({ ok: true });
  } catch (e) {
    return reply({ error: (e as Error).message || 'Server error' }, 500);
  }
});
