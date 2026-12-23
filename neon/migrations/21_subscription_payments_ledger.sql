-- Migration 21: Subscription payments ledger + agent commissions
-- Ledger is the idempotency/replay guard for subscription activation:
-- one row per Paystack reference, inserted before the subscription period
-- is extended. Agent commissions are recorded pending for management
-- verification/payout via SalesHub reconciliation.

CREATE TABLE IF NOT EXISTS public.subscription_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    reference VARCHAR(100) NOT NULL UNIQUE,
    plan_tier VARCHAR(50) NOT NULL CHECK (plan_tier IN ('starter', 'growth', 'enterprise')),
    interval VARCHAR(20) NOT NULL CHECK (interval IN ('monthly', 'annually')),
    amount_kobo BIGINT NOT NULL CHECK (amount_kobo >= 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'NGN',
    onboarding_fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (onboarding_fee_kobo >= 0),
    agent_code VARCHAR(100),
    sale_type VARCHAR(20) NOT NULL DEFAULT 'self_serve'
        CHECK (sale_type IN ('self_serve', 'agent_annual')),
    status VARCHAR(50) NOT NULL DEFAULT 'success',
    paid_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_store
    ON public.subscription_payments(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_agent
    ON public.subscription_payments(store_id, agent_code)
    WHERE agent_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.agent_commissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_payment_id UUID NOT NULL UNIQUE
        REFERENCES public.subscription_payments(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    agent_code VARCHAR(100) NOT NULL,
    commission_type VARCHAR(20) NOT NULL CHECK (commission_type IN ('initial', 'recurring')),
    base_amount_kobo BIGINT NOT NULL CHECK (base_amount_kobo >= 0),
    rate NUMERIC(6, 4) NOT NULL CHECK (rate >= 0 AND rate <= 1),
    commission_amount_kobo BIGINT NOT NULL CHECK (commission_amount_kobo >= 0),
    status VARCHAR(50) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_commissions_agent
    ON public.agent_commissions(agent_code, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_commissions_store
    ON public.agent_commissions(store_id, created_at DESC);

-- RLS consistent with subscriptions (migration 09/10): tenant isolation by
-- app.current_store_id. Server code filters by store_id explicitly as well.
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.agent_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_commissions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_payments_isolation_policy ON public.subscription_payments;
CREATE POLICY subscription_payments_isolation_policy ON public.subscription_payments
    FOR ALL
    USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid)
    WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid);

DROP POLICY IF EXISTS agent_commissions_isolation_policy ON public.agent_commissions;
CREATE POLICY agent_commissions_isolation_policy ON public.agent_commissions
    FOR ALL
    USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid)
    WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid);
