// Opens a private copy of the sample clinic for whoever follows the demo link.
// Each visit gets a throwaway account; demo clinics and accounts are deleted after a day.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, publicError, jsonReply } from '../_shared/http.ts';

function randomText(bytes: number) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  const reply = jsonReply(headers);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    // Old demos go first, so the system never fills up with them.
    const { data: old } = await admin.rpc('cleanup_demos');
    for (const id of (old || []) as string[]) await admin.auth.admin.deleteUser(id).catch(() => null);

    const { data: allowed, error: limitErr } = await admin.rpc('demo_start_allowed');
    if (limitErr) return reply({ error: publicError(limitErr, 'The demo could not be opened.') }, 500);
    if (!allowed) return reply({ error: 'busy' }, 429);

    const email = `demo-${randomText(8)}@demo.physiolize.app`;
    const password = randomText(24);
    const made = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { demo: true }, user_metadata: { demo: true } });
    if (made.error) return reply({ error: publicError(made.error, 'The demo could not be opened.') }, 500);

    const visitor = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const signed = await visitor.auth.signInWithPassword({ email, password });
    if (signed.error || !signed.data.session) return reply({ error: 'Could not open the demo' }, 500);

    const { error: demoErr } = await visitor.rpc('create_demo_clinic');
    if (demoErr) return reply({ error: publicError(demoErr, 'The sample clinic could not be opened.') }, 500);

    const s = signed.data.session;
    return reply({ access_token: s.access_token, refresh_token: s.refresh_token });
  } catch (e) {
    console.error('demo failed:', (e as Error)?.message);
    return reply({ error: publicError(e, 'The demo could not be opened.') }, 500);
  }
});
