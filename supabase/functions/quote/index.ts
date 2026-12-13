// The price of a plan, and -- when a code is given -- whether that code is real.
// Checking a code is kept here, behind a count of the tries, because an answer given freely to
// anybody says which codes exist, and a launch code is worth a lifetime subscription. The database
// no longer lets the browser ask that question at all.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, clientIp, publicError, jsonReply } from '../_shared/http.ts';

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  const reply = jsonReply(headers);

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json().catch(() => ({}));
    const plan = String(body.plan ?? '').trim();
    const months = Number(body.months) === 12 ? 12 : 1;
    const code = String(body.code ?? '').trim();

    if (!code) {
      const { data, error } = await admin.rpc('quote_price', { p_plan: plan, p_months: months });
      if (error) return reply({ error: publicError(error) }, 400);
      return reply(data);
    }
    const { data, error } = await admin.rpc('quote_code', {
      p_plan: plan, p_months: months, p_code: code, p_ip: clientIp(req),
    });
    if (error) return reply({ error: publicError(error) }, 400);
    return reply(data);
  } catch (e) {
    return reply({ error: publicError(e) }, 400);
  }
});
