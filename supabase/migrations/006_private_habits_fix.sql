-- Fixes a real privacy bypass: a habit marked is_private still leaked its
-- habit_logs (photo captions included) and its photos to followers.
--
-- Root cause: the habit_logs SELECT policy tried to exclude private habits
-- with
--   not exists (select 1 from public.habits h where h.id = ... and h.is_private)
-- but that subquery runs under the CALLING (follower's) role, so it is
-- itself subject to habits' own RLS. habits' follower-read policy already
-- requires `not habits.is_private`, so for a private habit the subquery
-- sees 0 rows regardless of the real flag -- "not exists" is then always
-- true, and the exclusion never fires. Separately, the habit-photos
-- storage policy never checked is_private at all, so a private habit's
-- photos were readable by any accepted follower outright.
--
-- Fix: two SECURITY DEFINER helper functions (owned by the same role that
-- owns habits/habit_logs, so they bypass RLS the same way the table owner
-- already does) that report the real is_private flag regardless of the
-- calling role, used by both the habit_logs policy and the storage policy.
--
-- Run this once in the Supabase SQL editor on an existing project.

create or replace function public.habit_is_private(_habit_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(is_private, false) from public.habits where id = _habit_id;
$$;

revoke all on function public.habit_is_private(uuid) from public;
grant execute on function public.habit_is_private(uuid) to authenticated;

create or replace function public.photo_url_is_private(_photo_url text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(h.is_private, false)
  from public.habit_logs hl
  join public.habits h on h.id = hl.habit_id
  where hl.photo_url = _photo_url
  limit 1;
$$;

revoke all on function public.photo_url_is_private(text) from public;
grant execute on function public.photo_url_is_private(text) to authenticated;

-- habit_logs: replace the broken self-referential check
drop policy if exists "habit_logs readable by owner or followers" on public.habit_logs;
create policy "habit_logs readable by owner or followers"
  on public.habit_logs for select
  using (
    auth.uid() = user_id
    or (
      exists (
        select 1 from public.follows f
        where f.follower_id = auth.uid()
          and f.following_id = habit_logs.user_id
          and f.status = 'accepted'
      )
      and not public.habit_is_private(habit_logs.habit_id)
    )
  );

-- habit-photos storage: add the is_private check that was missing entirely
drop policy if exists "habit photos readable by owner or followers" on storage.objects;
create policy "habit photos readable by owner or followers"
  on storage.objects for select
  using (
    bucket_id = 'habit-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        exists (
          select 1 from public.follows f
          where f.follower_id = auth.uid()
            and f.following_id = (storage.foldername(name))[1]::uuid
            and f.status = 'accepted'
        )
        and not public.photo_url_is_private(name)
      )
    )
  );
