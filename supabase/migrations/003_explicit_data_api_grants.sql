-- Migration: explicit Data API grants for habits/habit_logs/follows.
--
-- Why: Supabase emailed (Oct 2026) that starting 2026-10-30, newly created
-- tables in the "public" schema on existing projects no longer get
-- automatic Data API (PostgREST/GraphQL) access — you need an explicit
-- GRANT or the API returns "permission denied" the moment the app queries
-- the table. habits/habit_logs/follows were created on THIS live project
-- before that date, so per Supabase's email they keep their current access
-- and this migration isn't strictly required here. Running it anyway is
-- harmless (GRANT is idempotent) and keeps this project's actual state
-- lined up with the explicit grants now in schema.sql, which matters more
-- for schema.sql itself: it's also what runs on any FUTURE fresh project,
-- preview branch, or local `supabase db reset`, which WOULD be subject to
-- the new behavior.

grant select, insert, update, delete on public.habits to authenticated;
grant select, insert on public.habit_logs to authenticated;
grant select, insert, delete on public.follows to authenticated;
