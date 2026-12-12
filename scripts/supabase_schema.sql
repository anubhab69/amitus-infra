-- Amitus Construction — Supabase Cloud PostgreSQL Schema
-- Run this once in Supabase -> SQL Editor -> New Query -> Run

CREATE TABLE IF NOT EXISTS public.amitus_kv_store (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_amitus_kv_store_id_pattern
  ON public.amitus_kv_store (id text_pattern_ops);

-- Enable Row Level Security (only Service Role Key on your Node.js server reads/writes)
ALTER TABLE public.amitus_kv_store ENABLE ROW LEVEL SECURITY;

-- Block anonymous/public browser access via anon key, allow server service_role
REVOKE ALL ON TABLE public.amitus_kv_store FROM anon, authenticated;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.amitus_kv_store TO service_role;

CREATE POLICY "deny_all_client_roles"
  ON public.amitus_kv_store
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
