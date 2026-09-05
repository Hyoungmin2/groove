import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../lib/supabase";
import type { Habit } from "../types";
import { useEffect } from "react";

// Week 3 in the sprint doc ("highest risk — camera/photo upload"). This is a
// real end-to-end version: capture -> confirm (retake vs. post) -> upload to
// Supabase Storage -> insert habit_logs row -> the widget (Week 5) reads the
// latest habit_logs row for a friend to show on-device.

export default function CameraScreen({ route, navigation }: any) {
  const habitId: string | undefined = route.params?.habitId;
  const [habits, setHabits] = useState<Habit[]>([]);
  const [selectedHabit, setSelectedHabit] = useState<string | undefined>(habitId);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return;
      const { data } = await supabase.from("habits").select("*").eq("user_id", uid);
      setHabits(data ?? []);
      if (!selectedHabit && data?.length) setSelectedHabit(data[0].id);
    })();
  }, []);

  async function takePhoto() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError("Camera permission is required to log a habit.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.7,
      allowsEditing: false,
    });
    if (!result.canceled) {
      setPhotoUri(result.assets[0].uri);
    }
  }

  async function post() {
    if (!photoUri || !selectedHabit) return;
    setPosting(true);
    setError(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in.");

      const response = await fetch(photoUri);
      const blob = await response.arrayBuffer();
      const fileName = `${uid}/${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("habit-photos")
        .upload(fileName, blob, { contentType: "image/jpeg" });
      if (uploadError) throw uploadError;

      // habit-photos is a private bucket, so we store the storage PATH here,
      // not a public URL — screens that display the photo resolve a
      // short-lived signed URL for it at render time (see src/lib/photos.ts).
      const { error: insertError } = await supabase.from("habit_logs").insert({
        habit_id: selectedHabit,
        user_id: uid,
        photo_url: fileName,
      });
      if (insertError) throw insertError;

      // TODO (Week 5): trigger a push notification to followers here so
      // their widget refreshes near-instantly instead of on the next app open.
      navigation.navigate("Main", { screen: "HomeFeed" });
    } catch (e: any) {
      setError(e.message ?? "Something went wrong posting your snap.");
    } finally {
      setPosting(false);
    }
  }

  if (photoUri) {
    return (
      <View style={styles.container}>
        <Image source={{ uri: photoUri }} style={styles.preview} />
        <View style={styles.row}>
          <Pressable style={styles.secondaryButton} onPress={() => setPhotoUri(null)}>
            <Text style={styles.secondaryButtonText}>Retake</Text>
          </Pressable>
          <Pressable style={styles.button} onPress={post} disabled={posting}>
            {posting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Post</Text>
            )}
          </Pressable>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Logging: </Text>
      <View style={styles.row}>
        {habits.map((h) => (
          <Pressable
            key={h.id}
            style={[styles.chip, selectedHabit === h.id && styles.chipActive]}
            onPress={() => setSelectedHabit(h.id)}
          >
            <Text style={selectedHabit === h.id ? styles.chipTextActive : styles.chipText}>
              {h.emoji} {h.name}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable style={styles.button} onPress={takePhoto} disabled={!selectedHabit}>
        <Text style={styles.buttonText}>Open camera</Text>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: "#fff", justifyContent: "center", gap: 16 },
  label: { fontSize: 14, color: "#666" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14 },
  chipActive: { backgroundColor: "#111", borderColor: "#111" },
  chipText: { color: "#333" },
  chipTextActive: { color: "#fff" },
  preview: { flex: 1, borderRadius: 14 },
  button: { backgroundColor: "#111", borderRadius: 10, paddingVertical: 14, alignItems: "center", flex: 1 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  secondaryButton: { borderWidth: 1, borderColor: "#111", borderRadius: 10, paddingVertical: 14, alignItems: "center", flex: 1 },
  secondaryButtonText: { color: "#111", fontSize: 16, fontWeight: "600" },
  error: { color: "#C0392B", textAlign: "center" },
});
