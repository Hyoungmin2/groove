-- Migration: routines + story-style captions on snaps.
-- Run once in the Supabase SQL editor against your EXISTING project
-- (schema.sql is already updated for fresh setups).
--
-- Figma "High-fidelity screens":
--   * Log (camera)        -> pick a Routine, then a Habit, then send
--   * profile - routines  -> Routines tab on the profile
--   * morning routine     -> Routine detail (repeats on, ordered habits,
--                            per-habit time, private habits with a lock)
--
-- Data model: a habit belongs to at most ONE routine (habits.routine_id),
-- ordered inside it by habits.position. A habit with no routine still works
-- everywhere (camera, feed, profile) exactly like before.

-- routines --------------------------------------------------------------
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text check (description is null or char_length(description) <= 140),
  days text not null default 'daily', -- 'daily' | 'sat,sun' | 'mon,wed,fri' ...
  created_at timestamptz not null default now()
);

create index if not exists routines_user_id_idx on public.routines (user_id, created_at);

alter table public.routines enable row level security;

drop policy if exists "routines are readable by their owner" on public.routines;
create policy "routines are readable by their owner"
  on public.routines for select
  using (auth.uid() = user_id);

drop policy if exists "routines are readable by followers" on public.routines;
create policy "routines are readable by followers"
  on public.routines for select
  using (
    exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid()
        and f.following_id = routines.user_id
        and f.status = 'accepted'
    )
  );

drop policy if exists "routines are writable by their owner" on public.routines;
create policy "routines are writable by their owner"
  on public.routines for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Explicit Data API grant (see the note in schema.sql: tables created after
-- 2026-10-30 get no automatic PostgREST access).
grant select, insert, update, delete on public.routines to authenticated;

-- habits: routine membership, order, privacy --------------------------------
alter table public.habits
  add column if not exists routine_id uuid references public.routines(id) on delete set null,
  add column if not exists position int not null default 0,
  add column if not exists is_private boolean not null default false;

create index if not exists habits_routine_id_idx on public.habits (routine_id, position);

-- Private habits (the dark "Journal" row with a lock in Figma) are hidden
-- from followers: neither the habit nor its logs are readable by them.
drop policy if exists "habits are readable by followers" on public.habits;
create policy "habits are readable by followers"
  on public.habits for select
  using (
    not habits.is_private
    and exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid()
        and f.following_id = habits.user_id
        and f.status = 'accepted'
    )
  );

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
      and not exists (
        select 1 from public.habits h
        where h.id = habit_logs.habit_id and h.is_private
      )
    )
  );

-- habit_logs: Instagram-story-style text on the photo ----------------------
-- `caption` already existed. caption_x / caption_y are the CENTER of the
-- text tag as a fraction (0..1) of the square photo, so it renders in the
-- same spot at any screen size.
alter table public.habit_logs
  add column if not exists caption_x real check (caption_x is null or caption_x between 0 and 1),
  add column if not exists caption_y real check (caption_y is null or caption_y between 0 and 1);

alter table public.habit_logs
  drop constraint if exists habit_logs_caption_len;
alter table public.habit_logs
  add constraint habit_logs_caption_len check (caption is null or char_length(caption) <= 80);
