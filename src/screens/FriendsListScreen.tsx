import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";
import type { User } from "../types";

export default function FriendsListScreen() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<User[]>([]);
  const [following, setFollowing] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function loadFollowing() {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return;
    // Only these columns are grantable for rows you don't own — see the
    // "users column privacy" section in supabase/schema.sql. phone/email are
    // never exposed for anyone but yourself, and the app doesn't need them
    // here anyway.
    const { data } = await supabase
      .from("follows")
      .select(
        "following:users!follows_following_id_fkey(id, username, first_name, last_name, avatar_url, created_at)"
      )
      .eq("follower_id", uid);
    setFollowing(
      (data ?? []).map((r: any) => ({ ...r.following, phone: null, email: null }))
    );
  }

  useEffect(() => {
    loadFollowing();
  }, []);

  async function search(text: string) {
    setQuery(text);
    if (!text.trim()) {
      setResults([]);
      return;
    }
    const { data } = await supabase
      .from("users")
      .select("id, username, first_name, last_name, avatar_url, created_at")
      .ilike("username", `%${text.trim()}%`)
      .limit(20);
    setResults((data ?? []).map((u) => ({ ...u, phone: null, email: null })));
  }

  async function follow(user: User) {
    setError(null);
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return;
    // status defaults to 'accepted' — see the follow-model assumption in supabase/schema.sql
    const { error } = await supabase
      .from("follows")
      .insert({ follower_id: uid, following_id: user.id });
    if (error) {
      setError(error.message);
      return;
    }
    loadFollowing();
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        placeholder="Search by username"
        value={query}
        onChangeText={search}
      />
      {error && <Text style={styles.error}>{error}</Text>}

      {query.length > 0 ? (
        <FlatList
          data={results}
          keyExtractor={(u) => u.id}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <Text style={styles.username}>{item.username}</Text>
              <Pressable style={styles.followButton} onPress={() => follow(item)}>
                <Text style={styles.followButtonText}>Follow</Text>
              </Pressable>
            </View>
          )}
        />
      ) : (
        <>
          <Text style={styles.sectionTitle}>Following ({following.length})</Text>
          <FlatList
            data={following}
            keyExtractor={(u) => u.id}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Text style={styles.username}>{item.username}</Text>
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.empty}>
                Search above to find and follow friends.
              </Text>
            }
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: "#fff" },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 15, fontWeight: "600", marginBottom: 8, color: "#666" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#eee",
  },
  username: { fontSize: 16 },
  followButton: { backgroundColor: "#111", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  followButtonText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  empty: { textAlign: "center", color: "#888", marginTop: 24 },
  error: { color: "#C0392B", marginBottom: 8 },
});
