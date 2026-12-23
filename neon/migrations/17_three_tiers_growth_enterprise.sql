-- Migration 17: Support 3 Tiers (Starter, Growth, Enterprise)
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_tier_check;

ALTER TABLE public.subscriptions 
ADD CONSTRAINT subscriptions_plan_tier_check 
CHECK (plan_tier IN ('starter', 'growth', 'pro', 'enterprise'));

-- Migrate any existing 'pro' tier references to 'growth'
UPDATE public.subscriptions 
SET plan_tier = 'growth' 
WHERE plan_tier = 'pro';
