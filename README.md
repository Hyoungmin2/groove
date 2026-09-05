# Groove — v1 scaffold

React Native (Expo, TypeScript) app implementing the core loop from
`Groove_mvp_spec.docx`: sign up → create a habit → snap a photo to log it →
friends see it on the feed (and, from Week 5, on a home-screen widget) →
past snaps archive per habit.

Built without CatDoes — this is a real Expo project you run and extend
directly.

## What's actually wired up right now

- **Onboarding** — real phone/email OTP signup via Supabase Auth, creates the
  matching `public.users` row.
- **Home Feed** — lists your own habits + a friends feed (both live Supabase
  queries).
- **Create Habit** — inserts a row into `habits`.
- **Camera / Snap** — takes a photo, uploads it to Supabase Storage, inserts
  a `habit_logs` row, retake-vs-post confirm screen included.
- **Habit Detail / Archive** — grid of a habit's past snaps (see the naming
  note below).
- **Profile** — basic info + sign out.
- **Friends List** — search by username, follow (one-way, no approval —
  see the assumption note in `supabase/schema.sql`).

Everything else (visual design, streak calendar heat-map, push
notifications, the widget itself) is intentionally left for Weeks 2–6 per
the sprint doc — the goal here was a working skeleton, not final UI.

## ⚠️ Screen-naming note (needs your decision)

`The 60-Day Sprint.docx` calls the 7th screen "Habit Detail"; the spec doc
calls it "Archiving." I built one combined `HabitDetailScreen.tsx` (streak +
photo history) on the assumption these are the same screen. If you actually
want two separate screens, tell me and I'll split it — it also affects what
the Week 5 widget shows.

## One-time setup

1. **Create a Supabase project** at supabase.com.
2. In the SQL editor, run `supabase/schema.sql` (creates the 4 tables +
   row-level security policies, the users column-privacy grant, and the
   storage.objects policies for a private habit-photos bucket).
3. In Storage, create a **private** bucket named `habit-photos` (leave
   "Public bucket" OFF — access is controlled by the storage.objects
   policies in schema.sql instead, so only the owner and their accepted
   followers can view a photo).
4. In Authentication → Providers, enable **Email OTP**. For phone OTP you'll
   also need to configure an SMS provider (Twilio etc.) — skip this if
   you're testing with email only for now.
5. Copy `.env.example` to `.env` and fill in your project's URL + anon key
   (Project Settings → API).

## ⚠️ If you already have a Supabase project running (migration)

Two security gaps got fixed after the initial setup — if your project
already existed before this update, run these once:

1. **Make the bucket private** (it was created as public earlier):
   ```sql
   update storage.buckets set public = false where id = 'habit-photos';
   ```
2. **Remove old, more-permissive storage.objects policies** on this bucket
   first, or they'll silently override the new restrictive ones (Postgres
   RLS OR's multiple permissive policies together). List what exists:
   ```sql
   select policyname, cmd, qual from pg_policies
   where schemaname = 'storage' and tablename = 'objects';
   ```
   Drop anything scoped to `habit-photos` from before (e.g.
   `drop policy "<old policy name>" on storage.objects;`), then run the two
   new `create policy` statements from the "Storage security" section of
   `supabase/schema.sql`.
3. **Restrict the users table to safe columns** — run the "users column
   privacy" block from `supabase/schema.sql` (the `revoke`/`grant select (...)`
   statements). Without it, any signed-in user could read every other user's
   phone number and email straight out of the `users` table.
4. **Re-point existing habit_logs.photo_url values.** Rows created before
   this change stored a full public URL; new rows store just the storage
   path. Since there's only test data so far, easiest is to delete existing
   `habit_logs` rows and re-post a couple of test snaps rather than migrating
   the old URLs.

## Running it

```bash
npm install
npx expo start
```

- Press `i` for iOS Simulator (**requires a Mac with Xcode**), `a` for
  Android emulator, or scan the QR code with the **Expo Go** app on your own
  phone — Expo Go is the fastest way to test on a real device without any
  native build step, and works for everything in this scaffold except the
  Week 5 home-screen widget (that needs a custom dev build once we add the
  native widget extension, since Expo Go can't load unpublished native code).

## Custom dev build (only needed once you add native code, e.g. the widget)

Right now the scaffold has zero custom native modules, so **Expo Go still
works fine** — skip this section until Week 2's widget spike. When you do
add the widget extension (or any other native module Expo Go doesn't
support), here's how to get a build you can actually install and test:

1. **Install EAS CLI and log in** (one-time, needs a free Expo account):
   ```bash
   npm install --global eas-cli
   eas login
   ```
2. **Configure the project** (already has `eas.json` in this scaffold, but
   this links it to your Expo account/project):
   ```bash
   eas build:configure
   ```
3. **Build.** Cloud build (`eas build`) needs no Mac/Xcode at all — it
   compiles on Expo's servers even for iOS:
   ```bash
   eas build --profile development --platform ios      # simulator build, no Apple account needed
   eas build --profile development-device --platform ios  # real iPhone — needs a $99/yr Apple Developer account
   eas build --profile development --platform android  # free, works for both emulator and real devices
   ```
4. Once it finishes (a link + QR code appear in the terminal/dashboard),
   install it on the simulator/device, then run `npx expo start --dev-client`
   instead of plain `npx expo start` — the dev build replaces Expo Go as the
   app you're testing in, but you keep the same fast reload workflow.

You only need to repeat the build step when you add/change native code
(like the widget extension); everyday JS/TS changes still hot-reload
without rebuilding.

**Alternative — local build:** `npx expo run:ios` / `npx expo run:android`
builds on your own machine instead of Expo's servers. For iOS this still
requires a Mac with Xcode (same constraint as before), but it's the only
way to test on a real iPhone without a paid Apple Developer account.

## Project layout

```
App.tsx                     -- entry point, mounts RootNavigator
app.config.ts                -- Expo config (reads .env into `extra`)
src/
  lib/supabase.ts            -- Supabase client
  types/index.ts              -- TS types mirroring supabase/schema.sql
  navigation/RootNavigator.tsx -- auth-gated stack + bottom tabs
  screens/                    -- the 7 screens
supabase/schema.sql          -- run this in your Supabase project
```

## Known gaps / next steps (matches the sprint doc's risk list)

- **Week 3 risk (camera/upload):** the upload path works but hasn't been
  tested against real device camera output sizes/orientations yet — budget
  time for that before calling Week 3 done.
- **Week 5 risk (native widget):** nothing widget-related is built yet.
  `app.config.ts` has a comment marking where the widget config plugin goes.
  Recommend spiking this in Week 2, not Week 5, given the sprint doc already
  flags it as a real risk to the AI-builder/Expo approach — better to know
  early if we need a custom dev build or a bare-workflow eject.
- **Push notifications** (Week 6) aren't implemented — needed for both the
  friends feed and for near-real-time widget refresh.
- **Follow model:** currently one-way, no-approval. Confirm this matches
  what you actually want before Week 4's Friends List polish.
