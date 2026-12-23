-- Migration 07: Support for hybrid businesses (products & services) and custom user-defined business categories
-- 1. Expand stores.business_type column length to VARCHAR(100) to allow custom business titles
ALTER TABLE public.stores ALTER COLUMN business_type TYPE VARCHAR(100);

-- 2. Drop the restrictive enum CHECK constraint on stores.business_type
ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_business_type_check;

-- 3. Replace with a non-empty string check constraint so business owners can specify any category or hybrid model
ALTER TABLE public.stores ADD CONSTRAINT stores_business_type_check 
CHECK (length(trim(business_type)) > 0);
