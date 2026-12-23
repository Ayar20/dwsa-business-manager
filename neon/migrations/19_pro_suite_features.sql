-- Migration 19: Pro Suite Features (Nightly Owner Briefing, Loyalty Config, Digital Receipts, Expiry Radar)
-- Safe, idempotent migration using IF NOT EXISTS

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS nightly_summary_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS nightly_summary_time TEXT NOT NULL DEFAULT '21:00',
  ADD COLUMN IF NOT EXISTS nightly_summary_email TEXT,
  ADD COLUMN IF NOT EXISTS nightly_summary_whatsapp TEXT,
  ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT,
  ADD COLUMN IF NOT EXISTS loyalty_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS loyalty_points_per_100 INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS loyalty_naira_per_point NUMERIC(10, 2) NOT NULL DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS google_review_url TEXT;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS expiry_date DATE,
  ADD COLUMN IF NOT EXISTS reorder_threshold INTEGER NOT NULL DEFAULT 5;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS loyalty_points_earned INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS loyalty_points_redeemed INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS items_json JSONB;

CREATE INDEX IF NOT EXISTS idx_transactions_receipt_number
  ON public.transactions(receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_expiry_date
  ON public.products(store_id, expiry_date)
  WHERE expiry_date IS NOT NULL;
