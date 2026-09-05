import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { MainTabParamList, RootStackParamList } from "../types";

import OnboardingScreen from "../screens/OnboardingScreen";
import HomeFeedScreen from "../screens/HomeFeedScreen";
import CreateHabitScreen from "../screens/CreateHabitScreen";
import CameraScreen from "../screens/CameraScreen";
import HabitDetailScreen from "../screens/HabitDetailScreen";
import ProfileScreen from "../screens/ProfileScreen";
import FriendsListScreen from "../screens/FriendsListScreen";

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen name="HomeFeed" component={HomeFeedScreen} options={{ title: "Feed" }} />
      <Tab.Screen name="FriendsList" component={FriendsListScreen} options={{ title: "Friends" }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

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
        {!session ? (
          <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen name="CreateHabit" component={CreateHabitScreen} options={{ title: "New habit" }} />
            <Stack.Screen name="Camera" component={CameraScreen} options={{ title: "Snap" }} />
            <Stack.Screen name="HabitDetail" component={HabitDetailScreen} options={{ title: "" }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
