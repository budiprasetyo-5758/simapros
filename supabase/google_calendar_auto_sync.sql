-- Full auto-sync Google Calendar: per-user OAuth tokens.
-- Run this in Supabase Dashboard > SQL Editor (production and beta).

CREATE TABLE IF NOT EXISTS public.google_calendar_tokens (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token TEXT,
  refresh_token TEXT,
  token_expiry TIMESTAMPTZ,
  is_gcal_connected BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only edge functions (service role key) read or write these tokens.
ALTER TABLE public.google_calendar_tokens ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_google_calendar_tokens_updated_at
  ON public.google_calendar_tokens;
CREATE TRIGGER update_google_calendar_tokens_updated_at
  BEFORE UPDATE ON public.google_calendar_tokens
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS google_calendar_event_id TEXT;
