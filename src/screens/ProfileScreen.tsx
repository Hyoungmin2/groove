import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import type { Habit, User } from "../types";

export default function ProfileScreen() {
  const [profile, setProfile] = useState<User | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return;
      // phone/email are never exposed via the users table anymore, even for
      // your own row — see "users column privacy" in supabase/schema.sql.
      // If we need to show the user's own email/phone later, read it from
      // supabase.auth.getUser() (userData above) instead.
      const { data: u } = await supabase
        .from("users")
        .select("id, username, first_name, last_name, avatar_url, created_at")
        .eq("id", uid)
        .single();
      setProfile(u ? { ...u, phone: null, email: null } : null);
      const { data: h } = await supabase.from("habits").select("*").eq("user_id", uid);
      setHabits(h ?? []);
    })();
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.avatarPlaceholder} />
      <Text style={styles.username}>{profile?.username ?? "…"}</Text>
      <Text style={styles.stat}>{habits.length} habits being tracked</Text>

      <Pressable style={styles.button} onPress={() => supabase.auth.signOut()}>
        <Text style={styles.buttonText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", paddingTop: 60, backgroundColor: "#fff" },
  avatarPlaceholder: { width: 88, height: 88, borderRadius: 44, backgroundColor: "#F4F4F5" },
  username: { fontSize: 20, fontWeight: "700", marginTop: 12 },
  stat: { color: "#666", marginTop: 4 },
  button: {
    marginTop: 40,
    borderWidth: 1,
    borderColor: "#C0392B",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  buttonText: { color: "#C0392B", fontWeight: "600" },
});
