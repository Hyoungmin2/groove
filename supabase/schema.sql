-- Groove v1 schema — run this in the Supabase SQL editor for a fresh project.
-- Matches src/types/index.ts. Keep both in sync if you change this file.
--
-- If you already have a live project from before Week 3 (OTP-only auth),
-- don't re-run this whole file — run supabase/migrations/002_password_auth_and_profile.sql
-- instead, which adds just the new first_name/last_name columns + grants.

create extension if not exists "pgcrypto";

-- users: one row per authenticated person, keyed to Supabase auth.users
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  first_name text,
  last_name text,
  phone text,
  email text,
  avatar_url text,
  bio text check (bio is null or char_length(bio) <= 150),
  created_at timestamptz not null default now()
);

-- habits: things a user is trying to build
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  emoji text,
  frequency text not null default 'daily', -- 'daily' | 'mon,wed,fri' | ...
  time_of_day time,
  created_at timestamptz not null default now()
);

-- habit_logs: one row per photo/completion
-- NOTE: photo_url stores a storage PATH ("<uid>/<file>.jpg"), not a public
-- URL — the habit-photos bucket is private (see "Storage security" below),
-- so the app resolves a short-lived signed URL from this path at render
-- time (src/lib/photos.ts). Column name kept as-is to avoid a migration.
create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  photo_url text not null,
  caption text,
  logged_at timestamptz not null default now()
);

-- follows: ASSUMPTION — one-way follow, no approval needed (status defaults to
-- 'accepted'). If you want mutual friend-requests instead, default this to
-- 'pending' and add an accept action in the Friends List screen.
create table public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.users(id) on delete cascade,
  following_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'accepted',
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create index habit_logs_user_id_idx on public.habit_logs (user_id, logged_at desc);
create index habit_logs_habit_id_idx on public.habit_logs (habit_id, logged_at desc);
create index follows_follower_idx on public.follows (follower_id);
create index follows_following_idx on public.follows (following_id);

-- Row Level Security ---------------------------------------------------

alter table public.users enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.follows enable row level security;

-- users: anyone signed in can read profiles (needed for feed/friends list);
-- you can only edit your own row.
create policy "users are publicly readable to signed-in users"
  on public.users for select
  using (auth.role() = 'authenticated');

create policy "users can insert their own row"
  on public.users for insert
  with check (auth.uid() = id);

create policy "users can update their own row"
  on public.users for update
  using (auth.uid() = id);

-- users column privacy ---------------------------------------------------
-- RLS above only controls which ROWS are visible (any signed-in user, so
-- Friends List search / Feed usernames work) — it does NOT hide columns.
-- Without this, any authenticated user could read every OTHER user's phone
-- number and email straight out of `public.users`. This restricts the
-- "authenticated" role to the safe columns only; nobody (including a user
-- reading their own row through this table) gets phone/email from here —
-- your own email/phone should come from supabase.auth.getUser() instead,
-- which is the canonical copy anyway.
revoke select on public.users from authenticated;
grant select (id, username, first_name, last_name, avatar_url, bio, created_at)
  on public.users to authenticated;

-- habits: readable by the owner AND by anyone who follows them (needed so a
-- friend tapping a photo in the feed can open Habit Detail/Archive and see
-- the habit name/emoji, not just the photos from habit_logs); writable only
-- by the owner.
create policy "habits are readable by their owner"
  on public.habits for select
  using (auth.uid() = user_id);

create policy "habits are readable by followers"
  on public.habits for select
  using (
    exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid()
        and f.following_id = habits.user_id
        and f.status = 'accepted'
    )
  );

create policy "habits are writable by their owner"
  on public.habits for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- habit_logs: readable by the owner AND by anyone who follows them (the feed);
-- writable only by the owner.
create policy "habit_logs readable by owner or followers"
  on public.habit_logs for select
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid()
        and f.following_id = habit_logs.user_id
        and f.status = 'accepted'
    )
  );

create policy "habit_logs writable by owner"
  on public.habit_logs for insert
  with check (auth.uid() = user_id);

-- follows: you can see who you follow / who follows you; you can only create
-- or delete rows where you're the follower.
create policy "follows readable by either side"
  on public.follows for select
  using (auth.uid() = follower_id or auth.uid() = following_id);

create policy "follows writable by the follower"
  on public.follows for insert
  with check (auth.uid() = follower_id);

create policy "follows deletable by the follower"
  on public.follows for delete
  using (auth.uid() = follower_id);

-- Storage security ---------------------------------------------------
-- Create the "habit-photos" bucket in the Supabase dashboard (Storage tab)
-- as a PRIVATE bucket (not public) — a public bucket serves any object to
-- anyone with the URL, no login and no follow relationship required, which
-- breaks the "friends can see it, strangers can't" model. If you created it
-- as public earlier, flip it to private:
--   update storage.buckets set public = false where id = 'habit-photos';
--
-- With a private bucket, reads go through RLS on storage.objects, mirroring
-- the habit_logs policy: the owner or an accepted follower can read a photo,
-- nobody else can. Uploads stay owner-only, scoped to their own "<uid>/..."
-- folder.
create policy "habit photos readable by owner or followers"
  on storage.objects for select
  using (
    bucket_id = 'habit-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.follows f
        where f.follower_id = auth.uid()
          and f.following_id = (storage.foldername(name))[1]::uuid
          and f.status = 'accepted'
      )
    )
  );

create policy "users can upload to their own folder in habit-photos"
  on storage.objects for insert
  with check (
    bucket_id = 'habit-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
