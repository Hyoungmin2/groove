import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, View } from "react-native";
import { NavigationContainer, StackActions } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator, type BottomTabBarProps } from "@react-navigation/bottom-tabs";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { clearFriendWidget, refreshFriendWidget } from "../lib/widget";
import type { MainTabParamList, RootStackParamList } from "../types";

import OnboardingScreen from "../screens/OnboardingScreen";
import HomeFeedScreen from "../screens/HomeFeedScreen";
import CreateHabitScreen from "../screens/CreateHabitScreen";
import CameraScreen from "../screens/CameraScreen";
import HabitDetailScreen from "../screens/HabitDetailScreen";
import ProfileScreen from "../screens/ProfileScreen";
import FriendsListScreen from "../screens/FriendsListScreen";
import EditProfileScreen from "../screens/EditProfileScreen";
import RoutineDetailScreen from "../screens/RoutineDetailScreen";
import EditRoutineScreen from "../screens/EditRoutineScreen";
import AllSnapsScreen from "../screens/AllSnapsScreen";
import EditCoverScreen from "../screens/EditCoverScreen";
import SettingsScreen from "../screens/SettingsScreen";
import BottomNav, { type NavKey } from "../components/BottomNav";

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function EmptyScreen() {
  return null;
}

// Figma "BottomNavigation": feed / snap / profile in a floating pill.
// "Snap" isn't a real tab — it pops back to the Camera, the root of the
// logged-in stack (Locket-style). Friends moved off the tab bar (Figma has
// three items); it's reachable from the feed header and the profile.
function PillTabBar({ state, navigation }: BottomTabBarProps) {
  const current = state.routes[state.index]?.name;
  const active: NavKey = current === "Profile" ? "profile" : "feed";
  return (
    <BottomNav
      active={active}
      onPress={(key) => {
        if (key === "snap") navigation.dispatch(StackActions.popTo("Camera"));
        else navigation.navigate(key === "feed" ? "HomeFeed" : "Profile");
      }}
    />
  );
}

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <PillTabBar {...props} />}
    >
      <Tab.Screen name="HomeFeed" component={HomeFeedScreen} options={{ title: "Feed" }} />
      <Tab.Screen name="Snap" component={EmptyScreen} options={{ title: "Snap" }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // Password signup is multi-step (email -> password -> verify -> name ->
  // username -> friends) and a Supabase session already exists partway
  // through it (as soon as the email is verified) — well before the
  // public.users profile row is created. If we routed on `session` alone,
  // a half-signed-up person would get yanked into the Main tabs the moment
  // their email is confirmed, skipping Name/Username/friends entirely. So
  // we also check whether their profile row exists, and keep them in
  // OnboardingScreen (which resumes at the right step) until it does.
  const [needsProfile, setNeedsProfile] = useState(false);

  async function checkProfile(uid: string) {
    const { data } = await supabase.from("users").select("id").eq("id", uid).maybeSingle();
    setNeedsProfile(!data);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) await checkProfile(data.session.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (!session) {
        setNeedsProfile(false);
        clearFriendWidget();
        return;
      }
      // Only re-check the profile row on an actual sign-in (e.g. right
      // after email verification, or a fresh login) — not on every
      // background TOKEN_REFRESHED, which fires periodically for a
      // long-lived session and would otherwise re-query mid-onboarding and
      // could flip needsProfile to false while the user is still on the
      // Name/Username/Friends steps (the profile row already exists by
      // then; only onProfileComplete() should clear that flag).
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
        checkProfile(session.user.id);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Keep the iOS home-screen widget fresh: whenever we're signed in and the
  // app comes to the foreground, pull the newest friend snap into it.
  // (No-op in Expo Go / Android — see src/lib/widget.ts.)
  const signedIn = !!session && !needsProfile;
  useEffect(() => {
    if (!signedIn) return;
    refreshFriendWidget();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshFriendWidget();
    });
    return () => sub.remove();
  }, [signedIn]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerTitleAlign: "center" }}>
        {!session || needsProfile ? (
          <Stack.Screen name="Onboarding" options={{ headerShown: false }}>
            {() => (
              <OnboardingScreen
                hasSession={!!session}
                onProfileComplete={() => setNeedsProfile(false)}
              />
            )}
          </Stack.Screen>
        ) : (
          <>
            {/* Camera is listed first so it's the initial screen right after
                login / app open — Locket-style. Feed, Friends and Profile
                (the Main tabs) are pushed on top of it. */}
            <Stack.Screen name="Camera" component={CameraScreen} options={{ headerShown: false }} />
            <Stack.Screen
              name="Main"
              component={MainTabs}
              options={{ headerShown: false, animation: "none" }}
            />
            <Stack.Screen name="CreateHabit" component={CreateHabitScreen} options={{ title: "New habit" }} />
            <Stack.Screen name="FriendsList" component={FriendsListScreen} options={{ title: "Friends" }} />
            <Stack.Screen
              name="RoutineDetail"
              component={RoutineDetailScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="EditRoutine"
              component={EditRoutineScreen}
              options={{ headerShown: false, presentation: "modal" }}
            />
            <Stack.Screen name="HabitDetail" component={HabitDetailScreen} options={{ title: "" }} />
            <Stack.Screen
              name="EditProfile"
              component={EditProfileScreen}
              options={{ headerShown: false, presentation: "modal" }}
            />
            <Stack.Screen name="AllSnaps" component={AllSnapsScreen} options={{ title: "All snaps" }} />
            <Stack.Screen
              name="EditCover"
              component={EditCoverScreen}
              options={{ headerShown: false, presentation: "modal" }}
            />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ headerShown: false, presentation: "modal" }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
