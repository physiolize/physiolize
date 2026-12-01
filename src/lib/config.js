// Public connection details. The publishable key is meant to ship in the browser:
// row level security in the database decides what each signed-in user can read or change.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://uwqtfwtciaucmsdydhrb.supabase.co';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Rk3CVdKTWGUumpqdndTSbw_4fdCqdVY';
export const APP_VERSION = '1.0.0';
