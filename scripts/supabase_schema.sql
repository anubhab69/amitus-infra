-- Amitus Infra — Supabase Cloud PostgreSQL Schema
-- Run this once in Supabase -> SQL Editor -> New Query -> Run

CREATE TABLE IF NOT EXISTS public.amitus_kv_store (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (only Service Role Key on your Node.js server reads/writes)
ALTER TABLE public.amitus_kv_store ENABLE ROW LEVEL SECURITY;

-- Block anonymous/public browser access via anon key
REVOKE ALL ON TABLE public.amitus_kv_store FROM anon, authenticated;
