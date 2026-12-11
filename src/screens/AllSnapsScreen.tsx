import { useEffect, useState } from "react";
import { FlatList, Image, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { PlacedCaption } from "../components/StoryCaption";
import { supabase } from "../lib/supabase";
import { getSignedPhotoUrls } from "../lib/photos";
import type { HabitLog } from "../types";

// "All snaps" — opened from the Profile screen's "All snaps" group. Same
// grid pattern as HabitDetailScreen, just unfiltered (every habit_log for
// this user instead of one habit's).

type HabitLogWithUrl = HabitLog & { signedUrl?: string };

export default function AllSnapsScreen() {
  const { width } = useWindowDimensions();
  const thumbW = (width - 8) * 0.33;
  const [logs, setLogs] = useState<HabitLogWithUrl[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) {
        setLoading(false);
        return;
      }
      const { data: l } = await supabase
        .from("habit_logs")
        .select("*")
        .eq("user_id", uid)
        .order("logged_at", { ascending: false })
        .limit(500);
      const rows = l ?? [];
      // photo_url is a storage path (private bucket) — resolve signed URLs
      // for the whole grid in one batched call.
      const urls = await getSignedPhotoUrls(rows.map((r) => r.photo_url));
      setLogs(rows.map((r) => ({ ...r, signedUrl: urls[r.photo_url] })));
      setLoading(false);
    })();
  }, []);

  return (
    <FlatList
      style={styles.container}
      data={logs}
      keyExtractor={(l) => l.id}
      numColumns={3}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.title}>All snaps</Text>
          <Text style={styles.count}>{logs.length} snaps</Text>
        </View>
      }
      renderItem={({ item }) =>
        item.signedUrl ? (
          <View style={styles.thumb}>
            <Image source={{ uri: item.signedUrl }} style={StyleSheet.absoluteFill} />
            <PlacedCaption text={item.caption} x={item.caption_x} y={item.caption_y} boxWidth={thumbW} />
          </View>
        ) : (
          <View style={styles.thumb} />
        )
      }
      ListEmptyComponent={
        !loading ? <Text style={styles.empty}>Snap your first habit — it'll show up here.</Text> : undefined
      }
      contentContainerStyle={{ padding: 4 }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  header: { padding: 16 },
  title: { fontSize: 22, fontWeight: "700" },
  count: { color: "#666", marginTop: 4 },
  thumb: { width: "33%", aspectRatio: 1, margin: "0.5%" },
  empty: { textAlign: "center", color: "#888", marginTop: 40 },
});
