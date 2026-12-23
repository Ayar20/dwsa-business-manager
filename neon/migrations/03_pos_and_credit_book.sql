-- ==============================================================================
-- Migration: 03_pos_and_credit_book.sql
-- Adds Customer Credit Book / Debtors ledger (Owo Onigbese) for micro-retailers
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.customer_credits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    customer_name VARCHAR(255) NOT NULL,
    customer_phone VARCHAR(50),
    amount_due NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (amount_due >= 0),
    amount_paid NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (amount_paid >= 0),
    description TEXT,
    due_date DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partially_paid', 'settled')),
    receipt_number VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Row Level Security
ALTER TABLE public.customer_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_credits_tenant_isolation ON public.customer_credits;
CREATE POLICY customer_credits_tenant_isolation ON public.customer_credits
    FOR ALL
    USING (
        store_id = public.current_store_id() 
        OR current_setting('app.bypass_rls', true) = 'on'
    )
    WITH CHECK (
        store_id = public.current_store_id() 
        OR current_setting('app.bypass_rls', true) = 'on'
    );

-- Seed a sample credit record for the demo store
INSERT INTO public.customer_credits (
    store_id,
    customer_name,
    customer_phone,
    amount_due,
    amount_paid,
    description,
    due_date,
    status,
    receipt_number
) VALUES (
    '00000000-0000-0000-0000-000000000001',
    'Alhaji Musa (Shop 4)',
    '+2348031234567',
    14500.00,
    5000.00,
    '2x Peak Milk Powder + 1x Devon King 5L (Balance remaining)',
    CURRENT_DATE + INTERVAL '5 days',
    'partially_paid',
    'REC-261111-9104'
) ON CONFLICT DO NOTHING;
