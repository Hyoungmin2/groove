-- Migration: profile bio ("Welcome to my healthy journal :)" on the Profile
-- screen). Run once in the Supabase SQL editor against your EXISTING project
-- (schema.sql is already updated for fresh setups).
--
-- Editing is done from the app's "Edit profile" screen. The existing
-- "users can update their own row" RLS policy already limits writes to
-- your own row; this just adds the column and makes it readable to other
-- signed-in users (friends see your bio on your profile).

alter table public.users
  add column if not exists bio text
  check (bio is null or char_length(bio) <= 150);

grant select (id, username, first_name, last_name, avatar_url, bio, created_at)
  on public.users to authenticated;
