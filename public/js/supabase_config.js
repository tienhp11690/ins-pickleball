// Public client configuration for Serverless Supabase deployment (Vercel / Cloudflare Pages / GitHub Pages).
// SECURITY NOTE:
// - ONLY the public project URL and Publishable key (sb_publishable_...) belong here.
// - NEVER put a Secret key (sb_secret_...) or service_role key in frontend code!
// - All data access is strictly enforced by PostgreSQL Row Level Security (RLS) on Supabase.

export const SUPABASE_PUBLIC_CONFIG = {
  supabaseUrl: 'https://tmnfurkrxuimqqcjsgou.supabase.co',
  publishableKey: 'sb_publishable_3zS4Xt0_GV3ScLuNKeOj_w_S4oAeQQD',
  allowSignup: true,
  // true = Connect directly to Supabase Postgres + Auth + Storage (works on any static host AND localhost)
  // Pass ?local=1 in URL to force local Dart SQLite backend, or ?demo=1 for browser-only demo mode.
  useSupabaseDirect: true,
};
