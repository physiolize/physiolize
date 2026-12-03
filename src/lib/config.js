// Where the app finds its server. The cloud edition talks to Supabase; the clinic edition talks to
// the computer it was opened from, so every device on the clinic network reaches it by itself.
export const IS_LOCAL = import.meta.env.VITE_LOCAL === '1';

const CLOUD_URL = import.meta.env.VITE_SUPABASE_URL || 'https://uwqtfwtciaucmsdydhrb.supabase.co';
const CLOUD_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Rk3CVdKTWGUumpqdndTSbw_4fdCqdVY';

// The publishable key is meant to ship in the browser: row level security in the database decides
// what each signed-in user can read or change. The clinic edition issues its own keys instead.
export const SUPABASE_URL = IS_LOCAL ? window.location.origin : CLOUD_URL;
export const SUPABASE_KEY = IS_LOCAL ? 'clinic-edition' : CLOUD_KEY;
