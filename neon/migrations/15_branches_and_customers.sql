-- Migration 15: Multi-Branch Store Memberships & Customer VIP Loyalty System

-- 1. Store Memberships / Multi-Branch table
CREATE TABLE IF NOT EXISTS public.store_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL DEFAULT 'staff', -- owner, manager, cashier, staff
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, store_id)
);

-- Backfill initial store_members from existing users table
INSERT INTO public.store_members (user_id, store_id, role)
SELECT id, store_id, role
FROM public.users
WHERE store_id IS NOT NULL
ON CONFLICT (user_id, store_id) DO NOTHING;

-- 2. Customers & VIP Loyalty table
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  address TEXT,
  total_spend NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  visits_count INTEGER NOT NULL DEFAULT 0,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  vip_tier VARCHAR(50) NOT NULL DEFAULT 'Regular', -- Regular, Bronze, Silver, Gold, Platinum
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_store_members_user ON public.store_members(user_id);
CREATE INDEX IF NOT EXISTS idx_store_members_store ON public.store_members(store_id);
CREATE INDEX IF NOT EXISTS idx_customers_store ON public.customers(store_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers(store_id, phone);

-- Enable RLS
ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS store_members_isolation ON public.store_members;
DROP POLICY IF EXISTS customers_store_isolation ON public.customers;

-- RLS Policies
-- Allow users to see memberships where store_id matches tenant or user_id matches session
CREATE POLICY store_members_isolation ON public.store_members
  USING (
    store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::UUID
  )
  WITH CHECK (
    store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID
  );

CREATE POLICY customers_store_isolation ON public.customers
  USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID)
  WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID);
