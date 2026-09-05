import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";

const FREQUENCIES = ["daily", "weekdays", "weekends"] as const;

export default function CreateHabitScreen({ navigation }: any) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🔥");
  const [frequency, setFrequency] = useState<(typeof FREQUENCIES)[number]>("daily");
  const [timeOfDay, setTimeOfDay] = useState("08:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    if (!name.trim()) {
      setError("Give the habit a name.");
      return;
    }
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    const { error } = await supabase.from("habits").insert({
      user_id: uid,
      name: name.trim(),
      emoji,
      frequency,
      time_of_day: `${timeOfDay}:00`,
    });
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    navigation.goBack();
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Habit name</Text>
      <TextInput
        style={styles.input}
        placeholder="Read 10 pages"
        value={name}
        onChangeText={setName}
      />

      <Text style={styles.label}>Emoji</Text>
      <TextInput style={styles.input} value={emoji} onChangeText={setEmoji} />

      <Text style={styles.label}>Frequency</Text>
      <View style={styles.row}>
        {FREQUENCIES.map((f) => (
          <Pressable
            key={f}
            style={[styles.chip, frequency === f && styles.chipActive]}
            onPress={() => setFrequency(f)}
          >
            <Text style={frequency === f ? styles.chipTextActive : styles.chipText}>
              {f}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Time of day</Text>
      <TextInput
        style={styles.input}
        placeholder="08:00"
        value={timeOfDay}
        onChangeText={setTimeOfDay}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.button} onPress={save} disabled={saving}>
        <Text style={styles.buttonText}>{saving ? "Saving…" : "Create habit"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: "#fff", gap: 6 },
  label: { fontSize: 13, color: "#666", marginTop: 14 },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
  },
  row: { flexDirection: "row", gap: 8, marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  chipActive: { backgroundColor: "#111", borderColor: "#111" },
  chipText: { color: "#333" },
  chipTextActive: { color: "#fff" },
  error: { color: "#C0392B", marginTop: 12 },
  button: {
    backgroundColor: "#111",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 24,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
