import { useCallback, useState } from "react";
import { StackActions, useFocusEffect } from "@react-navigation/native";
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { PlacedCaption } from "../components/StoryCaption";
import { BOTTOM_NAV_SPACE } from "../ui/theme";
import { supabase } from "../lib/supabase";
import { getSignedPhotoUrls } from "../lib/photos";
import { refreshFriendWidget } from "../lib/widget";
import type { FeedItem, Habit } from "../types";

// Week 2 target per the sprint doc. Wired to real Supabase queries now so
// there's something to look at as soon as Create Habit + Camera land.

type FeedItemWithUrl = FeedItem & { signedUrl?: string };

export default function HomeFeedScreen({ navigation }: any) {
  const { width } = useWindowDimensions();
  const photoW = width - 32; // contentContainer padding 16 each side
  const [habits, setHabits] = useState<Habit[]>([]);
  const [feed, setFeed] = useState<FeedItemWithUrl[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.log("[HomeFeed] getUser error:", userError.message);
      setError(userError.message);
      return;
    }
    const uid = userData.user?.id;
    if (!uid) return;

    const { data: myHabits, error: habitsError } = await supabase
      .from("habits")
      .select("*")
      .eq("user_id", uid)
      .order("created_at", { ascending: false });
    if (habitsError) {
      console.log("[HomeFeed] habits query error:", habitsError.message);
      setError(habitsError.message);
    }
    setHabits(myHabits ?? []);

    // Friends feed: RLS (see supabase/schema.sql) already limits this to
    // rows the signed-in user is allowed to see (self + accepted follows).
    const { data: feedRows, error: feedError } = await supabase
      .from("habit_logs")
      .select("*, habit:habits(id, name, emoji), user:users(id, username, avatar_url)")
      .order("logged_at", { ascending: false })
      .limit(50);
    if (feedError) {
      // Surfaced on screen below instead of failing silently — this is the
      // error to screenshot/share if the feed stays empty despite rows
      // existing in habit_logs.
      console.log("[HomeFeed] feed query error:", feedError.message);
      setError(feedError.message);
    }
    console.log("[HomeFeed] feedRows count:", feedRows?.length ?? 0, feedRows);

    // photo_url is a storage path (private bucket) — resolve signed URLs for
    // everything on screen in one batched call.
    const rows = (feedRows as unknown as FeedItem[]) ?? [];
    const urls = await getSignedPhotoUrls(rows.map((r) => r.photo_url));
    setFeed(rows.map((r) => ({ ...r, signedUrl: urls[r.photo_url] })));
    refreshFriendWidget(); // pull-to-refresh also updates the home-screen widget
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <FlatList
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      data={feed}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={
        <View style={styles.habitsRow}>
          <Pressable style={styles.friendsBtn} onPress={() => navigation.navigate("FriendsList")}>
            <Feather name="users" size={16} color="#393735" />
            <Text style={styles.friendsText}>Friends</Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.sectionTitle}>Today's habits</Text>
          <FlatList
            horizontal
            data={habits}
            keyExtractor={(h) => h.id}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item }) => (
              <Pressable
                style={styles.habitChip}
                onPress={() => navigation.dispatch(StackActions.popTo("Camera", { habitId: item.id }))}
              >
                <Text style={styles.habitEmoji}>{item.emoji ?? "🔥"}</Text>
                <Text style={styles.habitName}>{item.name}</Text>
              </Pressable>
            )}
            ListEmptyComponent={
              <Pressable
                style={styles.habitChip}
                onPress={() => navigation.navigate("CreateHabit")}
              >
                <Text style={styles.habitName}>+ Create a habit</Text>
              </Pressable>
            }
          />
          <Text style={styles.sectionTitle}>Friends</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          style={styles.feedCard}
          disabled={!item.habit}
          onPress={() => item.habit && navigation.navigate("HabitDetail", { habitId: item.habit.id })}
        >
          {item.signedUrl && (
            <View>
              <Image source={{ uri: item.signedUrl }} style={styles.feedImage} />
              {/* story text typed on the camera screen */}
              <PlacedCaption
                text={item.caption}
                x={item.caption_x}
                y={item.caption_y}
                boxWidth={photoW}
              />
            </View>
          )}
          <Text style={styles.feedCaption}>
            {/* habit/user come from joins and can be null if RLS hides the
                row (or it was deleted) — never let one bad row crash the feed. */}
            {item.user?.username ?? "someone"}
            {item.habit ? ` · ${item.habit.emoji ?? ""} ${item.habit.name}` : ""}
          </Text>
        </Pressable>
      )}
      ListEmptyComponent={
        <Text style={styles.empty}>
          No snaps yet — once you and your friends start logging habits, they'll
          show up here.
        </Text>
      }
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: BOTTOM_NAV_SPACE + 16 }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  habitsRow: { gap: 8, marginBottom: 8 },
  friendsBtn: {
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#DDDAD4",
    backgroundColor: "#F9F6EF",
  },
  friendsText: { fontSize: 14, color: "#393735" },
  sectionTitle: { fontSize: 18, fontWeight: "700", marginTop: 8 },
  habitChip: {
    backgroundColor: "#F4F4F5",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginRight: 8,
    alignItems: "center",
  },
  habitEmoji: { fontSize: 22 },
  habitName: { fontSize: 13, marginTop: 4 },
  feedCard: { borderRadius: 14, overflow: "hidden", backgroundColor: "#F4F4F5" },
  feedImage: { width: "100%", aspectRatio: 1 },
  feedCaption: { padding: 10, fontSize: 13 },
  empty: { textAlign: "center", color: "#888", marginTop: 40, paddingHorizontal: 24 },
  error: { color: "#C0392B", marginBottom: 8, fontSize: 13 },
});
