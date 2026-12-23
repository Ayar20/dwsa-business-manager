-- Migration 18: Agent & Staff Referral Tracking System
CREATE TABLE IF NOT EXISTS public.referral_agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    referral_code VARCHAR(50) UNIQUE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_agents_code ON public.referral_agents(UPPER(referral_code));

ALTER TABLE public.stores
ADD COLUMN IF NOT EXISTS referred_by_agent_id UUID REFERENCES public.referral_agents(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS referred_by_code VARCHAR(50),
ADD COLUMN IF NOT EXISTS referred_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_stores_referred_by_agent ON public.stores(referred_by_agent_id);
