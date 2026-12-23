-- ==============================================================================
-- Migration 09: Paystack Subscriptions & Multi-Tenant Billing
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    plan_tier VARCHAR(50) NOT NULL DEFAULT 'starter' CHECK (plan_tier IN ('starter', 'pro', 'enterprise')),
    status VARCHAR(50) NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled')),
    interval VARCHAR(20) NOT NULL DEFAULT 'monthly' CHECK (interval IN ('monthly', 'annually')),
    amount NUMERIC(12, 2) NOT NULL DEFAULT 4500.00,
    currency VARCHAR(10) NOT NULL DEFAULT 'NGN',
    paystack_customer_code VARCHAR(100),
    paystack_subscription_code VARCHAR(100),
    paystack_plan_code VARCHAR(100),
    paystack_email_token VARCHAR(100),
    last_payment_reference VARCHAR(100),
    trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
    current_period_start TIMESTAMPTZ DEFAULT NOW(),
    current_period_end TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '14 days'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_store_subscription UNIQUE (store_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_subscriptions_store_id ON public.subscriptions(store_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);

-- Enable RLS on subscriptions
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to view and update only their own store's subscription
DROP POLICY IF EXISTS subscriptions_isolation_policy ON public.subscriptions;
CREATE POLICY subscriptions_isolation_policy ON public.subscriptions
    FOR ALL
    USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid)
    WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid);

-- Automatically backfill existing stores without a subscription into active 30-day grace/active status
INSERT INTO public.subscriptions (store_id, plan_tier, status, interval, amount, currency, trial_ends_at, current_period_end)
SELECT 
    s.id,
    'pro',
    'active',
    'monthly',
    9500.00,
    'NGN',
    NOW() + INTERVAL '30 days',
    NOW() + INTERVAL '30 days'
FROM public.stores s
LEFT JOIN public.subscriptions sub ON s.id = sub.store_id
WHERE sub.id IS NULL
ON CONFLICT (store_id) DO NOTHING;
