// Opens a private copy of the sample clinic for whoever follows the demo link.
// Each visit gets a throwaway account; demo clinics and accounts are deleted after a day.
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

function randomText(bytes: number) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    // Old demos go first, so the system never fills up with them.
    const { data: old } = await admin.rpc('cleanup_demos');
    for (const id of (old || []) as string[]) await admin.auth.admin.deleteUser(id).catch(() => null);

    const { data: allowed, error: limitErr } = await admin.rpc('demo_start_allowed');
    if (limitErr) return reply({ error: limitErr.message }, 500);
    if (!allowed) return reply({ error: 'busy' }, 429);

    const email = `demo-${randomText(8)}@demo.physiolize.app`;
    const password = randomText(24);
    const made = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { demo: true }, user_metadata: { demo: true } });
    if (made.error) return reply({ error: made.error.message }, 500);

    const visitor = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const signed = await visitor.auth.signInWithPassword({ email, password });
    if (signed.error || !signed.data.session) return reply({ error: signed.error?.message || 'Could not open the demo' }, 500);

    const { error: demoErr } = await visitor.rpc('create_demo_clinic');
    if (demoErr) return reply({ error: demoErr.message }, 500);

    const s = signed.data.session;
    return reply({ access_token: s.access_token, refresh_token: s.refresh_token });
  } catch (e) {
    return reply({ error: (e as Error).message || 'Server error' }, 500);
  }
});
