-- Migration 16: Tenant Paystack Subaccounts & Bank Settlement Details

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS payout_bank_code VARCHAR(50),
  ADD COLUMN IF NOT EXISTS payout_bank_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS payout_account_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS payout_account_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS paystack_subaccount_code VARCHAR(100),
  ADD COLUMN IF NOT EXISTS paystack_subaccount_active BOOLEAN NOT NULL DEFAULT false;

-- Index for subaccount lookup
CREATE INDEX IF NOT EXISTS idx_stores_paystack_subaccount ON public.stores(paystack_subaccount_code);
