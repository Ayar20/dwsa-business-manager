-- Migration 11: Update default trial period from 14 days to 7 days
ALTER TABLE public.subscriptions 
  ALTER COLUMN trial_ends_at SET DEFAULT (NOW() + INTERVAL '7 days');

ALTER TABLE public.subscriptions 
  ALTER COLUMN current_period_end SET DEFAULT (NOW() + INTERVAL '7 days');
