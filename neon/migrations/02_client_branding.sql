-- ==============================================================================
-- Migration: 02_client_branding.sql
-- Adds Client / Store Branding fields: address, phone, email, and logo_url
-- ==============================================================================

ALTER TABLE public.stores
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS phone VARCHAR(50),
    ADD COLUMN IF NOT EXISTS email VARCHAR(255),
    ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- Update demo store with sample Nigerian micro-business address
UPDATE public.stores
SET address = 'Plot 12 Commercial Avenue, Yaba, Lagos, Nigeria',
    phone = '+234 802 345 6789',
    email = 'chidinma@store.com',
    logo_url = '/icon-192.png'
WHERE id = '00000000-0000-0000-0000-000000000001';
