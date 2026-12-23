-- Migration 06: Support for service-based businesses (Salons, Tailors, Repairs, Laundry, Services)
-- 1. Add is_service flag to products table (Physical goods vs Service/Labour)
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS is_service BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Index for fast querying of catalog items by service/physical status
CREATE INDEX IF NOT EXISTS idx_products_is_service ON public.products(store_id, is_service);

-- 3. Expand stores.business_type constraint to allow common service businesses
ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_business_type_check;
ALTER TABLE public.stores ADD CONSTRAINT stores_business_type_check 
CHECK (business_type IN ('provision', 'boutique', 'grains', 'children_shop', 'salon', 'tailoring', 'laundry', 'repairs', 'catering', 'service', 'other'));
