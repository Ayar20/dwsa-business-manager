-- Migration 22 (Group C): TOTP two-factor auth, session revocation,
-- email-verification expiry, and the superadmin platform audit log.
--
-- Apply in Neon BEFORE (or immediately after) merging the Group C PR.
-- Application code tolerates the missing user columns (2FA simply cannot
-- be enrolled yet), but superadmin mutations fail closed until
-- platform_audit_log exists, because every such action must be audited.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS totp_secret_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS totp_enabled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS totp_last_used_step BIGINT,
  ADD COLUMN IF NOT EXISTS recovery_code_hashes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS email_verification_expires TIMESTAMPTZ;

COMMENT ON COLUMN public.users.session_version IS
  'Bumped on password reset / 2FA change; sessions minted with an older version are rejected at login-check time.';
COMMENT ON COLUMN public.users.totp_secret_encrypted IS
  'AES-256-GCM encrypted TOTP secret (key derived from SESSION_SECRET). Never store the raw secret.';

CREATE TABLE IF NOT EXISTS public.platform_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    reason TEXT NOT NULL CHECK (char_length(btrim(reason)) >= 8),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_audit_created
    ON public.platform_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_audit_target
    ON public.platform_audit_log (target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_audit_actor
    ON public.platform_audit_log (actor_email, created_at DESC);

-- Platform audit rows are not tenant data: no tenant policy grants access.
-- Server code connects as the table owner; if a restricted role is adopted
-- later, grant it INSERT/SELECT on this table explicitly.
ALTER TABLE public.platform_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_audit_log_no_tenant_access ON public.platform_audit_log;
CREATE POLICY platform_audit_log_no_tenant_access ON public.platform_audit_log
    FOR ALL
    USING (current_setting('app.bypass_rls', true) = 'on')
    WITH CHECK (current_setting('app.bypass_rls', true) = 'on');

-- One initial (40%) agent commission per store+agent, ever. The activation
-- code inserts with ON CONFLICT against this partial index, so concurrent
-- first payments cannot both earn the initial rate.
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_commissions_one_initial
    ON public.agent_commissions (store_id, agent_code)
    WHERE commission_type = 'initial';
