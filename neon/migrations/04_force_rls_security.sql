-- ==============================================================================
-- Migration: 04_force_rls_security.sql
-- Phase 1 Security Hardening: Force Row-Level Security on all tenant tables
-- 
-- By default, PostgreSQL RLS is bypassed by the table OWNER (neondb_owner).
-- FORCE ROW LEVEL SECURITY ensures the RLS policies apply even to the owner role,
-- guaranteeing strict cross-tenant data isolation in a multi-tenant SaaS context.
-- ==============================================================================

-- Force RLS on all tenant-scoped tables so neondb_owner is also restricted
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customer_credits FORCE ROW LEVEL SECURITY;

-- users table: Enable and force RLS so tenants cannot read each other's user records
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_tenant_isolation ON public.users;
CREATE POLICY users_tenant_isolation ON public.users
    FOR ALL
    USING (
        store_id = public.current_store_id()
        OR current_setting('app.bypass_rls', true) = 'on'
    )
    WITH CHECK (
        store_id = public.current_store_id()
        OR current_setting('app.bypass_rls', true) = 'on'
    );

-- stores table: Enable RLS so tenants can only read their own store record
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stores_tenant_isolation ON public.stores;
CREATE POLICY stores_tenant_isolation ON public.stores
    FOR ALL
    USING (
        id = public.current_store_id()
        OR current_setting('app.bypass_rls', true) = 'on'
    )
    WITH CHECK (
        id = public.current_store_id()
        OR current_setting('app.bypass_rls', true) = 'on'
    );
