-- ==============================================================================
-- Migration: 05_rate_limiting.sql
-- Adds distributed rate limiting ledger for brute-force protection
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
    key VARCHAR(128) PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 1,
    last_attempt TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    blocked_until TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_key ON public.auth_rate_limits(key);

-- Clean up expired rate limits older than 24 hours periodically
CREATE OR REPLACE FUNCTION public.cleanup_expired_rate_limits()
RETURNS void AS $$
BEGIN
    DELETE FROM public.auth_rate_limits
    WHERE last_attempt < timezone('utc'::text, now()) - INTERVAL '24 hours';
END;
$$ LANGUAGE plpgsql;
