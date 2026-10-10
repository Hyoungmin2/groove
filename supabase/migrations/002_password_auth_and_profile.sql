-- Migration: password-based auth + name fields for the new Figma onboarding flow.
-- Run this once in the Supabase SQL editor against your EXISTING project
-- (schema.sql has already been updated to match, for anyone setting up fresh).
--
-- What changed and why:
-- 1. Auth itself moves from OTP (magic code) to email+password
--    (supabase.auth.signUp / signInWithPassword). That's a client-side/Auth
--    setting change — nothing to run here for that part.
-- 2. The new "Name" onboarding step collects first/last name, which
--    public.users didn't have a column for.
-- 3. The new "Better together" (friend-suggestion) screen shows a real name
--    next to each suggested friend, so first_name/last_name need to be
--    readable by any signed-in user (like username/avatar_url already are),
--    not just by the owner.

alter table public.users
  add column if not exists first_name text,
  add column if not exists last_name text;

-- Re-grant the "safe" column set to authenticated, now including the two
-- new name columns. (Postgres re-GRANTs are additive/idempotent — safe to
-- run even if some of these were already granted.)
grant select (id, username, first_name, last_name, avatar_url, created_at)
  on public.users to authenticated;
