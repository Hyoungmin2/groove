// Mirrors supabase/schema.sql — keep these in sync.

export type User = {
  id: string;
  username: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  avatar_url: string | null;
  bio?: string | null; // migrations/003_profile_bio.sql
  cover_url?: string | null; // migrations/005_cover_photo.sql; storage path, like photo_url
  created_at: string;
};

export type Routine = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  days: string; // 'daily' | 'sat,sun' | 'mon,wed,fri' ... (migrations/004)
  created_at: string;
};

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  emoji: string | null;
  frequency: string; // 'daily' | 'mon,wed,fri' etc.
  time_of_day: string | null; // 'HH:mm:ss'
  routine_id?: string | null; // migrations/004
  position?: number; // order inside its routine
  is_private?: boolean; // hidden from followers
  created_at: string;
};

export type HabitLog = {
  id: string;
  habit_id: string;
  user_id: string;
  photo_url: string;
  caption: string | null;
  caption_x?: number | null; // story-text center, 0..1 of photo width
  caption_y?: number | null; // story-text center, 0..1 of photo height
  logged_at: string;
};

export type Follow = {
  id: string;
  follower_id: string;
  following_id: string;
  status: "accepted" | "pending";
  created_at: string;
};

// Convenience joined shape used by the Home Feed screen
export type FeedItem = HabitLog & {
  // Joined rows — null when RLS hides them or they were deleted.
  habit: Pick<Habit, "id" | "name" | "emoji"> | null;
  user: Pick<User, "id" | "username" | "avatar_url"> | null;
};

export type RootStackParamList = {
  Onboarding: undefined;
  Main: { screen?: keyof MainTabParamList } | undefined;
  CreateHabit: { routineId?: string } | undefined;
  Camera: { habitId?: string; routineId?: string } | undefined;
  HabitDetail: { habitId: string };
  EditProfile: undefined;
  FriendsList: undefined;
  RoutineDetail: { routineId: string };
  EditRoutine: { routineId?: string; fromCamera?: boolean } | undefined;
  AllSnaps: undefined;
  EditCover: undefined;
  Settings: undefined;
};

export type MainTabParamList = {
  HomeFeed: undefined;
  Snap: undefined; // tab button only — pops back to the Camera root
  Profile: undefined;
};
