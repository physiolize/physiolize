// Public checkout: creates the owner's account and clinic, applies a promo code, and records the
// transfer with its screenshot. The clinic stays closed until a 100% code or an approved payment.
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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'];

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const appUrl = (Deno.env.get('APP_URL') || 'https://physiolize.github.io/physiolize/').replace(/\/?$/, '/');
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  let createdUser: string | null = null;

  try {
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const { data: allowed } = await admin.rpc('checkout_allowed', { p_ip: ip });
    if (allowed === false) return reply({ error: 'too_many' }, 429);

    const form = await req.formData();
    const s = (k: string) => String(form.get(k) ?? '').trim();
    const plan = s('plan');
    const months = Number(s('months')) === 12 ? 12 : 1;
    const code = s('code');
    const file = form.get('proof');

    // Signed-in people (for example staff opening their own clinic) use their account.
    let uid: string | null = null;
    let needsConfirm = false;
    const auth = req.headers.get('Authorization') || '';
    if (/^Bearer ey/.test(auth) && !auth.endsWith(anon)) {
      const { data } = await createClient(url, anon, { global: { headers: { Authorization: auth } } }).auth.getUser();
      uid = data?.user?.id || null;
    }

    const { data: quote, error: qErr } = await admin.rpc('quote_price', { p_plan: plan, p_months: months, p_code: code || null });
    if (qErr) return reply({ error: qErr.message }, 400);
    if (code && quote.code !== 'ok') return reply({ error: `promo_${quote.code}` }, 400);
    const paying = Number(quote.amount) > 0;
    if (paying) {
      if (!(file instanceof File) || file.size === 0) return reply({ error: 'Upload the transfer screenshot first' }, 400);
      if (file.size > 8 * 1024 * 1024 || (file.type && !TYPES.includes(file.type))) return reply({ error: 'proof_bad' }, 400);
    }
    if (!s('clinic_ar') && !s('clinic_en')) return reply({ error: 'clinic_name_required' }, 400);
    if (!s('name_ar') && !s('name_en')) return reply({ error: 'your_name_required' }, 400);

    if (!uid) {
      const email = s('email').toLowerCase();
      const password = String(form.get('password') ?? '');
      if (!EMAIL.test(email)) return reply({ error: 'enter_valid_email' }, 400);
      if (password.length < 10) return reply({ error: 'password_short' }, 400);
      const signUp = await createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
        .auth.signUp({ email, password, options: { emailRedirectTo: `${appUrl}login` } });
      // An address that already has an account: the person signs in and subscribes from there.
      // Depending on the server's settings this comes back as an error or as a user with no identities.
      if (signUp.error) {
        if (/already registered|already exists|user_already/i.test(signUp.error.message)) return reply({ error: 'email_exists' }, 409);
        return reply({ error: signUp.error.message }, 400);
      }
      if (!signUp.data.user || !(signUp.data.user.identities || []).length) return reply({ error: 'email_exists' }, 409);
      uid = signUp.data.user.id;
      createdUser = uid;
      needsConfirm = !signUp.data.session;
    }

    const visit = s('visit_at');
    const { data: made, error: mErr } = await admin.rpc('checkout_create', {
      p_uid: uid, p_clinic_ar: s('clinic_ar'), p_clinic_en: s('clinic_en'), p_name_ar: s('name_ar'), p_name_en: s('name_en'),
      p_phone: s('phone'), p_country: s('country') || 'EG', p_currency: s('currency') || 'EGP', p_plan: plan, p_months: months,
      p_code: code || null, p_method: s('method') || null, p_sender: s('sender') || null, p_visit_at: visit || null,
    });
    if (mErr) throw new Error(mErr.message);

    if (made.request_id && file instanceof File) {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png';
      const path = `${made.clinic_id}/${crypto.randomUUID()}.${ext}`;
      const up = await admin.storage.from('payment-proofs').upload(path, file, { contentType: file.type || undefined });
      if (up.error) throw new Error(up.error.message);
      const { error: pErr } = await admin.from('payment_requests').update({ proof_path: path }).eq('id', made.request_id);
      if (pErr) throw new Error(pErr.message);
    }
    createdUser = null;
    return reply({ ok: true, ...made, needs_confirm: needsConfirm });
  } catch (e) {
    // Nothing half-made stays behind: the new account goes with its clinic.
    if (createdUser) await admin.auth.admin.deleteUser(createdUser).catch(() => null);
    const msg = (e as Error).message || 'Server error';
    return reply({ error: msg.replace(/^promo_/, 'promo_') }, 400);
  }
});
