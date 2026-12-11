import { useEffect, useState } from "react";
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { PlacedCaption } from "../components/StoryCaption";
import { supabase } from "../lib/supabase";
import { getSignedPhotoUrls } from "../lib/photos";
import type { Habit, HabitLog } from "../types";

// Combined "Habit Detail / Archive" screen — see the note in the Week 1 kit
// about the two source docs naming this screen differently. Shows a habit's
// streak (simple count for now — Week 4 adds the real calendar heat-map) and
// its full photo history.

type HabitLogWithUrl = HabitLog & { signedUrl?: string };

export default function HabitDetailScreen({ route, navigation }: any) {
  const { habitId } = route.params as { habitId: string };
  const { width } = useWindowDimensions();
  const thumbW = (width - 8) * 0.33;
  const [habit, setHabit] = useState<Habit | null>(null);
  const [logs, setLogs] = useState<HabitLogWithUrl[]>([]);

  useEffect(() => {
    (async () => {
      const { data: h } = await supabase.from("habits").select("*").eq("id", habitId).single();
      setHabit(h);
      const { data: l } = await supabase
        .from("habit_logs")
        .select("*")
        .eq("habit_id", habitId)
        .order("logged_at", { ascending: false });
      const rows = l ?? [];
      // photo_url is a storage path (private bucket) — resolve signed URLs
      // for the whole grid in one batched call.
      const urls = await getSignedPhotoUrls(rows.map((r) => r.photo_url));
      setLogs(rows.map((r) => ({ ...r, signedUrl: urls[r.photo_url] })));
    })();
  }, [habitId]);

  function confirmDelete() {
    Alert.alert(
      `Delete ${habit?.emoji ?? ""} ${habit?.name ?? "this habit"}?`.trim(),
      `This deletes the habit and all ${logs.length} of its snaps. This can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase.from("habits").delete().eq("id", habitId);
            if (error) Alert.alert("Couldn't delete", error.message);
            else navigation.goBack();
          },
        },
      ]
    );
  }

  return (
    <FlatList
      style={styles.container}
      data={logs}
      keyExtractor={(l) => l.id}
      numColumns={3}
      ListHeaderComponent={
        <View style={[styles.header, { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }]}>
          <View>
            <Text style={styles.title}>
              {habit?.emoji} {habit?.name}
            </Text>
            <Text style={styles.streak}>{logs.length}-day archive</Text>
            {/* TODO (Week 4): replace with the real calendar heat-map + grace-period rule */}
          </View>
          <Pressable onPress={confirmDelete} hitSlop={10} accessibilityLabel="Delete habit">
            <Feather name="trash-2" size={20} color="#C0392B" />
          </Pressable>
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
      ListEmptyComponent={<Text style={styles.empty}>No snaps logged yet.</Text>}
      contentContainerStyle={{ padding: 4 }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  header: { padding: 16 },
  title: { fontSize: 22, fontWeight: "700" },
  streak: { color: "#666", marginTop: 4 },
  thumb: { width: "33%", aspectRatio: 1, margin: "0.5%" },
  empty: { textAlign: "center", color: "#888", marginTop: 40 },
});
