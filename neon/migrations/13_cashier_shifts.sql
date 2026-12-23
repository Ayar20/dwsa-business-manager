-- Migration 13: Cashier Shift Closeout & Daily Cash Drawer Balancing
-- Supermarket standard register reconciliation (End of Shift / Z-Report)

CREATE TABLE IF NOT EXISTS public.cashier_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  cashier_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  cashier_name VARCHAR(120) NOT NULL,
  start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  end_time TIMESTAMPTZ,
  opening_cash NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  expected_cash NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  actual_cash NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  cash_variance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  pos_card_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  bank_transfer_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  credit_sales_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  total_sales NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  transactions_count INTEGER NOT NULL DEFAULT 0,
  cash_drops NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  closing_notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_drops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES public.cashier_shifts(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  amount NUMERIC(15, 2) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_cashier_shifts_store_status ON public.cashier_shifts (store_id, status);
CREATE INDEX IF NOT EXISTS idx_cashier_shifts_created ON public.cashier_shifts (store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_drops_shift ON public.cash_drops (shift_id);

-- Enable strict Multi-tenant Row Level Security
ALTER TABLE public.cashier_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashier_shifts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.cash_drops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_drops FORCE ROW LEVEL SECURITY;

-- RLS Policies
DROP POLICY IF EXISTS tenant_isolation_cashier_shifts ON public.cashier_shifts;
CREATE POLICY tenant_isolation_cashier_shifts ON public.cashier_shifts
  FOR ALL
  USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid)
  WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation_cash_drops ON public.cash_drops;
CREATE POLICY tenant_isolation_cash_drops ON public.cash_drops
  FOR ALL
  USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid)
  WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::uuid);
