-- Migration 12: Add Barcode & QR Code support for Supermarkets and Retail Stores
-- Adds barcode column to products table and index for high-speed scanning lookup

ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS barcode VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_products_barcode 
ON public.products (store_id, barcode) 
WHERE barcode IS NOT NULL;

COMMENT ON COLUMN public.products.barcode IS 'Universal Product Code (UPC), EAN-13, Code-128, or QR code identifier for rapid supermarket POS scanning';
