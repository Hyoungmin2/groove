-- Migration: profile cover photo ("Edit cover" on the Profile screen's ⋮
-- menu). Run once in the Supabase SQL editor against your EXISTING project
-- (schema.sql is already updated for fresh setups).
--
-- The photo itself goes through the existing private "habit-photos" bucket
-- at "<uid>/cover.jpg" — the existing "users can upload to their own folder
-- in habit-photos" storage policy already covers this path, so no storage
-- policy changes are needed. This column just stores that path (same
-- convention as habit_logs.photo_url — resolve a signed URL at render time,
-- see src/lib/photos.ts).
--
-- Only an explicit SELECT grant is added below (same as migrations/003_
-- profile_bio.sql did for `bio`) — INSERT/UPDATE on public.users already
-- isn't column-restricted, so the existing "users can update their own row"
-- RLS policy is enough for EditCoverScreen's update to cover_url.

alter table public.users
  add column if not exists cover_url text;

grant select (id, username, first_name, last_name, avatar_url, bio, cover_url, created_at)
  on public.users to authenticated;
