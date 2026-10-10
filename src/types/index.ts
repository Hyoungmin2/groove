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
  created_at: string;
};

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  emoji: string | null;
  frequency: string; // 'daily' | 'mon,wed,fri' etc.
  time_of_day: string | null; // 'HH:mm:ss'
  created_at: string;
};

export type HabitLog = {
  id: string;
  habit_id: string;
  user_id: string;
  photo_url: string;
  caption: string | null;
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
  CreateHabit: undefined;
  Camera: { habitId?: string } | undefined;
  HabitDetail: { habitId: string };
  EditProfile: undefined;
};

export type MainTabParamList = {
  HomeFeed: undefined;
  Snap: undefined; // tab button only — pops back to the Camera root
  FriendsList: undefined;
  Profile: undefined;
};
