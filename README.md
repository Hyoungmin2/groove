# Groove — habit tracking with photo proof and friends

A React Native (Expo, TypeScript) app for habit tracking that's social and
accountability-based instead of a private checklist: sign up → create a
habit → "snap" a photo to log it (camera-verified, not just a checkbox) →
friends see it on the feed and on an iOS home-screen widget → past snaps
archive per habit. Habits can also be grouped into routines (e.g. a
"Morning routine") with their own order and schedule.

## What's wired up

- **Onboarding** — email/password signup via Supabase Auth (`signUp` +
  `signInWithPassword`), with a 6-digit email verification code
  (`verifyOtp`) before the account is usable, creating the matching
  `public.users` row.
- **Home Feed** — your own habits plus a friends feed (live Supabase
  queries).
- **Create Habit / Routines** — create habits, group them into routines,
  reorder habits within a routine, set schedule/time-of-day.
- **Camera / Snap** — takes a photo, uploads it to Supabase Storage, inserts
  a `habit_logs` row, with a retake-vs-post confirm step.
- **Habit Detail / Archive** — a habit's streak + past-snap history.
- **Profile** — basic info + sign out.
- **Friends List** — search by username, follow (one-way, no approval).
- **iOS home-screen widget** — a native WidgetKit extension (via
  `expo-widgets`) that surfaces friends' latest habit snaps directly on the
  home screen, sharing data with the app through an App Group.

## Security / data access

Groove treats habit logs and photos as data only the logger and their
followers should see, not public content:

- **Row-level security everywhere.** `habits` and `habit_logs` are gated by
  Postgres RLS policies keyed off the follow graph in `supabase/schema.sql`
  and the migrations in `supabase/migrations/` — a query from any other
  user simply returns no rows, there's no app-layer filtering to get wrong.
- **Column-level restriction on `users`.** The table is locked down with
  `revoke`/`grant select (...)` so other signed-in users can read a
  username but never a phone number or email straight out of Postgres.
- **Private storage, signed URLs only.** The `habit-photos` bucket is
  private (not a public bucket); the app never stores or serves a public
  URL. Every photo is fetched through a short-lived signed URL generated on
  request (`src/lib/photos.ts`) and gated by storage RLS policies, so a
  user can only ever get a signed URL for a photo they're already allowed
  to see.

## Custom dev client + EAS build pipeline

The widget's native code means Expo Go can't run this app — it needs a
custom development client. The project has separate EAS build profiles for
each stage of the pipeline (see `eas.json`):

- `development` — iOS Simulator build, no Apple Developer account needed;
  fastest inner loop while iterating.
- `development-device` — real iPhone, ad-hoc signed; needs the Apple
  Developer Program for provisioning.
- `preview` — internal-distribution build for testers (e.g. the designer)
  to install and get OTA JS updates via `eas update --branch preview`.
- `production` — store-distribution build.

```bash
npm install
eas build --profile development --platform ios   # or development-device / preview
npx expo start --dev-client
```

Day-to-day JS/TS changes hot-reload through the dev client exactly like
Expo Go; a full rebuild is only needed when native code changes (e.g. a new
native dependency or widget change), since that changes the app's native
"fingerprint" and what OTA updates it can load.

## Notable fixes

- **Widget showed a black/placeholder image instead of the real photo.**
  Four separate issues stacked on top of each other, found and fixed one at
  a time:
  1. `app.config.ts`'s `expo-widgets` plugin config was missing
     `ios.initialLayout`, so the widget's compiled layout bundle was always
     empty.
  2. `expo-widgets`' `Widget` constructor passed a live JS function
     reference (not a real string) as the native "layout" argument; it got
     coerced into a garbage string that permanently shadowed the correct
     embedded layout in shared `UserDefaults`. Patched via
     `patches/expo-widgets+58.0.29.patch` (kept applied automatically
     through `postinstall: patch-package`).
  3. A full-resolution photo (1.5MB+) blew past the widget extension's much
     tighter memory/time budget during image decode, so iOS silently kept
     showing the stale placeholder forever instead of ever finishing a real
     render. Fixed by downscaling to 480px width / 0.6 JPEG quality
     (`expo-image-manipulator`) before writing the photo into the widget's
     shared App Group directory (`src/lib/widget.ts`).
  4. An iOS-level cache tied to the widget's "kind" identifier persisted
     stale content across app reinstalls, even after a full device reboot.
     Fixed by renaming the widget kind (`FriendSnap` → `FriendSnapV2`) so
     iOS treats it as an entirely new widget with no cache to collide with.

- **A private habit's logs, captions, and photos were readable by followers
  anyway.** Setting a habit to `is_private` correctly hid its *name*, but
  not the photos logged under it. The `habit_logs` SELECT policy tried to
  exclude private habits with a subquery
  (`not exists (select 1 from habits h where h.id = ... and h.is_private)`),
  but that subquery runs under the *caller's* role and is itself subject to
  `habits`' own RLS -- whose follower-read policy already requires
  `not habits.is_private`. So for a private habit, a follower's subquery
  always saw 0 rows regardless of the real flag, "not exists" was always
  true, and the exclusion never fired. The `habit-photos` storage policy
  didn't check `is_private` at all, so a private habit's photos were
  readable by any accepted follower outright. Fixed with two
  `SECURITY DEFINER` helper functions (`habit_is_private`,
  `photo_url_is_private`), owned by the same role that owns
  `habits`/`habit_logs` so they bypass RLS the same way the table owner
  already does, used by both policies instead of the broken self-referential
  checks -- see `supabase/migrations/006_private_habits_fix.sql` (run this
  once on an existing project; `schema.sql` already has the fix for new
  ones). Verified by reproducing the leak and the fix against a real
  Postgres instance running this repo's schema, plus a regression check
  that non-private habits are still visible to followers as expected.

## One-time Supabase setup

1. Create a Supabase project at supabase.com.
2. Run `supabase/schema.sql`, then the migrations in `supabase/migrations/`
   in order — these create the tables, RLS policies, the `users`
   column-privacy grant, and the private-bucket storage policies.
3. In Storage, create a **private** bucket named `habit-photos` ("Public
   bucket" OFF).
4. In Authentication → Providers, enable Email/Password sign-in and
   customize the "Confirm signup" email template — the app expects it to
   contain a 6-digit `{{ .Token }}` code rather than a magic link.
5. Copy `.env.example` to `.env` and fill in your project's URL + anon key.

## Project layout

```
App.tsx                      -- entry point, mounts RootNavigator
app.config.ts                 -- Expo config (reads .env into `extra`), widget plugin config
src/
  lib/supabase.ts             -- Supabase client
  lib/photos.ts                -- signed-URL photo fetch helper
  types/index.ts                -- TS types mirroring supabase/schema.sql
  navigation/RootNavigator.tsx  -- auth-gated stack + bottom tabs
  screens/                      -- Onboarding, HomeFeed, Camera, CreateHabit,
                                   RoutineDetail, HabitDetail, FriendsList, Profile
supabase/schema.sql            -- base schema + RLS policies
supabase/migrations/           -- incremental auth/profile/grants migrations
```

## Screenshots

| Home feed | Camera / snap flow | Routine detail | Home-screen widget |
| --- | --- | --- | --- |
| <img src="screenshots/home_feed.png" width="200" alt="Home feed showing friends' latest snaps"> | <img src="screenshots/camera_flow.png" width="200" alt="Camera screen with routine/habit picker"> | <img src="screenshots/routine_detail.png" width="200" alt="Profile routines list"> | <img src="screenshots/widget.png" width="200" alt="Home-screen widget showing a friend's latest snap"> |
