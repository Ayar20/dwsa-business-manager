-- Migration 08: Support for Superadmin Role and Platform Operator Privileges
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check 
CHECK (role IN ('owner', 'staff', 'superadmin'));

-- Update root account to superadmin
UPDATE public.users 
SET role = 'superadmin' 
WHERE email = 'chidinma@store.com';
