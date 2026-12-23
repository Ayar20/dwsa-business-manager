-- Migration 14: Suppliers & Restock Invoices
-- Adds supplier directory, restock purchase orders, line items, and inventory sync

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  company_name VARCHAR(255),
  phone VARCHAR(50),
  email VARCHAR(255),
  address TEXT,
  payment_terms VARCHAR(100) DEFAULT 'Net 0 (Cash on Delivery)',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.supplier_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name VARCHAR(255) NOT NULL,
  invoice_number VARCHAR(100) NOT NULL,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  payment_status VARCHAR(50) NOT NULL DEFAULT 'unpaid', -- unpaid, partial, paid
  status VARCHAR(50) NOT NULL DEFAULT 'received', -- pending, received, cancelled
  notes TEXT,
  invoice_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.supplier_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.supplier_invoices(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name VARCHAR(255) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_suppliers_store ON public.suppliers(store_id);
CREATE INDEX IF NOT EXISTS idx_supplier_invoices_store ON public.supplier_invoices(store_id);
CREATE INDEX IF NOT EXISTS idx_supplier_invoices_supplier ON public.supplier_invoices(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_invoices_date ON public.supplier_invoices(invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_invoice_items_invoice ON public.supplier_invoice_items(invoice_id);

-- Enable RLS
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_invoice_items ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS suppliers_store_isolation ON public.suppliers;
DROP POLICY IF EXISTS supplier_invoices_store_isolation ON public.supplier_invoices;
DROP POLICY IF EXISTS supplier_invoice_items_store_isolation ON public.supplier_invoice_items;

-- RLS Policies for store isolation
CREATE POLICY suppliers_store_isolation ON public.suppliers
  USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID)
  WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID);

CREATE POLICY supplier_invoices_store_isolation ON public.supplier_invoices
  USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID)
  WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID);

CREATE POLICY supplier_invoice_items_store_isolation ON public.supplier_invoice_items
  USING (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID)
  WITH CHECK (store_id = NULLIF(current_setting('app.current_store_id', true), '')::UUID);
