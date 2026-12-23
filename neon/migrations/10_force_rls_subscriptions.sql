-- ==============================================================================
-- Migration 10: Force Row Level Security on Subscriptions Table
-- ==============================================================================

-- Force RLS on public.subscriptions so table owner (neondb_owner) also obeys tenant isolation
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;
