import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";
import { C, F } from "../ui/theme";
import type { Routine } from "../types";

const FREQUENCIES = ["daily", "weekdays", "weekends"] as const;

// Opened from the camera's "Choose a habit" sheet, a routine's
// "Add new habit", or Edit routine. When a routineId is passed the new habit
// is appended to that routine.
export default function CreateHabitScreen({ navigation, route }: any) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🔥");
  const [frequency, setFrequency] = useState<(typeof FREQUENCIES)[number]>("daily");
  const [timeOfDay, setTimeOfDay] = useState("08:00");
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [routineId, setRoutineId] = useState<string | null>(route.params?.routineId ?? null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return;
      // empty until migrations/004 has been run — the form still works
      const { data } = await supabase.from("routines").select("*").eq("user_id", uid).order("created_at");
      setRoutines(data ?? []);
    })();
  }, []);

  async function save() {
    setError(null);
    if (!name.trim()) {
      setError("Give the habit a name.");
      return;
    }
    if (!/^\d{1,2}:\d{2}$/.test(timeOfDay.trim())) {
      setError("Time should look like 08:00.");
      return;
    }
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;

    const row: Record<string, unknown> = {
      user_id: uid,
      name: name.trim(),
      emoji: emoji.trim() || null,
      frequency,
      time_of_day: `${timeOfDay.trim().padStart(5, "0")}:00`,
    };
    // Only send the routine columns when used, so habit creation still
    // works on a project that hasn't run migrations/004 yet.
    if (routineId) {
      const { count } = await supabase
        .from("habits")
        .select("id", { count: "exact", head: true })
        .eq("routine_id", routineId);
      row.routine_id = routineId;
      row.position = count ?? 0;
    }
    if (isPrivate) row.is_private = true;

    const { error } = await supabase.from("habits").insert(row);
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    navigation.goBack();
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20, gap: 6, paddingBottom: 48 }}>
      <Text style={styles.label}>Habit name</Text>
      <TextInput
        style={styles.input}
        placeholder="Read 10 pages"
        placeholderTextColor={C.textTertiary}
        value={name}
        onChangeText={setName}
      />

      <Text style={styles.label}>Emoji</Text>
      <TextInput style={styles.input} value={emoji} onChangeText={setEmoji} maxLength={4} />

      <Text style={styles.label}>Frequency</Text>
      <View style={styles.row}>
        {FREQUENCIES.map((f) => (
          <Pressable key={f} style={[styles.chip, frequency === f && styles.chipActive]} onPress={() => setFrequency(f)}>
            <Text style={styles.chipText}>{f}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Time of day</Text>
      <TextInput
        style={styles.input}
        placeholder="08:00"
        placeholderTextColor={C.textTertiary}
        value={timeOfDay}
        onChangeText={setTimeOfDay}
        keyboardType="numbers-and-punctuation"
      />

      {routines.length > 0 && (
        <>
          <Text style={styles.label}>Routine</Text>
          <View style={styles.row}>
            <Pressable style={[styles.chip, !routineId && styles.chipActive]} onPress={() => setRoutineId(null)}>
              <Text style={styles.chipText}>None</Text>
            </Pressable>
            {routines.map((r) => (
              <Pressable
                key={r.id}
                style={[styles.chip, routineId === r.id && styles.chipActive]}
                onPress={() => setRoutineId(r.id)}
              >
                <Text style={styles.chipText}>{r.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <View style={styles.privateRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.privateTitle}>Private</Text>
          <Text style={styles.privateHint}>Friends won't see this habit or its snaps.</Text>
        </View>
        <Switch
          value={isPrivate}
          onValueChange={setIsPrivate}
          trackColor={{ true: C.neutralHover, false: C.border }}
        />
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.button} onPress={save} disabled={saving}>
        <Text style={styles.buttonText}>{saving ? "Saving…" : "Create habit"}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  label: { fontFamily: F.body, fontSize: 14, color: C.textSecondary, marginTop: 14 },
  input: {
    fontFamily: F.body,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: C.text,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  chipActive: { backgroundColor: C.brand, borderColor: C.brandBorder },
  chipText: { fontFamily: F.body, fontSize: 16, color: C.text },
  privateRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 20 },
  privateTitle: { fontFamily: F.bodyStrong, fontSize: 16, color: C.text },
  privateHint: { fontFamily: F.body, fontSize: 13, color: C.textTertiary, marginTop: 2 },
  error: { fontFamily: F.body, color: "#C0392B", marginTop: 12 },
  button: {
    backgroundColor: C.neutral,
    borderRadius: 32,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 24,
  },
  buttonText: { fontFamily: F.bodyStrong, color: C.textOnNeutral, fontSize: 16 },
});
