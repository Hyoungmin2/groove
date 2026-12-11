import { useEffect, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";
import { C, F, formatTime } from "../ui/theme";
import type { Routine } from "../types";

const FREQUENCIES = ["daily", "weekdays", "weekends"] as const;
const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1); // 1..12
const MINUTES_5 = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];
const AMPM = ["AM", "PM"] as const;

// Wheel-picker geometry (alarm-clock style scroll wheels, no native deps).
const WHEEL_ITEM_HEIGHT = 40;
const WHEEL_VISIBLE_COUNT = 5;

// "08:00" (24h, no seconds) -> { h12, m, ampm } for the chip picker below.
function parseTimeOfDay(t: string) {
  const [hStr, mStr] = t.split(":");
  const h = Number(hStr) || 0;
  const ampm: "AM" | "PM" = h >= 12 ? "PM" : "AM";
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  const m = MINUTES_5.includes(mStr) ? mStr : "00";
  return { h12, m, ampm };
}

function toTimeOfDay(h12: number, m: string, ampm: "AM" | "PM") {
  let h = h12 % 12;
  if (ampm === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${m}`;
}

// Opened from the camera's "Choose a habit" sheet, a routine's
// "Add new habit", or Edit routine. When a routineId is passed the new habit
// is appended to that routine.
export default function CreateHabitScreen({ navigation, route }: any) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🔥");
  const [frequency, setFrequency] = useState<(typeof FREQUENCIES)[number]>("daily");
  const [timeOfDay, setTimeOfDay] = useState("08:00");
  const [timeSheetOpen, setTimeSheetOpen] = useState(false);
  const [emojiSheetOpen, setEmojiSheetOpen] = useState(false);
  const [routines, setRoutines] = useState<Routine[]>([]);
  // When opened from inside a specific routine (its own "+ New habit"), the
  // routine is fixed -- don't show the routine picker at all, just use it.
  const lockedRoutineId: string | null = route.params?.routineId ?? null;
  const [routineId, setRoutineId] = useState<string | null>(lockedRoutineId);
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
      <Pressable style={styles.input} onPress={() => setEmojiSheetOpen(true)}>
        <Text style={{ fontSize: 22 }}>{emoji || "🔥"}</Text>
      </Pressable>

      <Text style={styles.label}>Frequency</Text>
      <View style={styles.row}>
        {FREQUENCIES.map((f) => (
          <Pressable key={f} style={[styles.chip, frequency === f && styles.chipActive]} onPress={() => setFrequency(f)}>
            <Text style={styles.chipText}>{f}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Time of day</Text>
      <Pressable style={styles.input} onPress={() => setTimeSheetOpen(true)}>
        <Text style={{ fontFamily: F.body, fontSize: 16, color: C.text }}>
          {formatTime(`${timeOfDay}:00`)}
        </Text>
      </Pressable>

      {!lockedRoutineId && routines.length > 0 && (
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

      <TimeSheet
        visible={timeSheetOpen}
        value={timeOfDay}
        onChange={setTimeOfDay}
        onClose={() => setTimeSheetOpen(false)}
      />
      <EmojiSheet
        visible={emojiSheetOpen}
        value={emoji}
        onChange={setEmoji}
        onClose={() => setEmojiSheetOpen(false)}
      />
    </ScrollView>
  );
}

// Habit-relevant emoji, picked by tapping -- no system keyboard involved.
const EMOJI_OPTIONS = [
  "🔥", "💧", "🏃‍♂️", "🏃‍♀️", "🚴‍♂️", "🚶‍♀️",
  "🧘‍♀️", "🧘‍♂️", "💪", "🥗", "🍎", "😴",
  "📚", "✍️", "🎨", "🎵", "🎸", "🎮",
  "🧹", "🧺", "🚿", "🪥", "🧴", "💊",
  "☀️", "🌙", "⏰", "📵", "🧠", "❤️",
  "🙏", "💰", "📈", "🎯", "✅", "⭐️",
  "🌱", "🐾", "💻", "📖", "☕️", "🥤",
  "🏊‍♂️", "⚽️", "🏀", "🎾", "🧗‍♂️", "🚭",
];

// Emoji-only picker -- a tap grid, like TimeSheet's wheels, so no text field
// ever grabs focus and pulls up the system keyboard.
function EmojiSheet({
  visible,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  value: string;
  onChange: (e: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.timeSheet}>
          <Text style={[styles.label, { marginTop: 0, textAlign: "center" }]}>Emoji</Text>
          <View style={styles.emojiGrid}>
            {EMOJI_OPTIONS.map((e) => (
              <Pressable
                key={e}
                style={[styles.emojiCell, e === value && styles.emojiCellActive]}
                onPress={() => {
                  onChange(e);
                  onClose();
                }}
                accessibilityLabel={`Use ${e}`}
              >
                <Text style={styles.emojiCellText}>{e}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={styles.button} onPress={onClose}>
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// Chip-based "choose a time" sheet — no native picker dependency, matches
// the chip language used elsewhere in this screen (frequency, routine).
function TimeSheet({
  visible,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  value: string;
  onChange: (t: string) => void;
  onClose: () => void;
}) {
  const { h12, m, ampm } = parseTimeOfDay(value);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.timeSheet}>
          <Text style={[styles.label, { marginTop: 0, textAlign: "center" }]}>Time of day</Text>
          <View style={styles.wheelRow}>
            <View pointerEvents="none" style={styles.wheelHighlight} />
            <WheelColumn
              data={HOURS_12}
              selectedIndex={HOURS_12.indexOf(h12)}
              onChange={(i) => onChange(toTimeOfDay(HOURS_12[i], m, ampm))}
              format={(h) => String(h)}
            />
            <Text style={styles.wheelColon}>:</Text>
            <WheelColumn
              data={MINUTES_5}
              selectedIndex={MINUTES_5.indexOf(m)}
              onChange={(i) => onChange(toTimeOfDay(h12, MINUTES_5[i], ampm))}
              format={(mm) => mm}
            />
            <WheelColumn
              data={AMPM}
              selectedIndex={AMPM.indexOf(ampm)}
              onChange={(i) => onChange(toTimeOfDay(h12, m, AMPM[i]))}
              format={(ap) => ap}
              width={56}
            />
          </View>

          <Pressable style={styles.button} onPress={onClose}>
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// Alarm-clock-style scroll wheel -- pure RN (FlatList + snap), no native
// picker dependency so it works the same in Expo Go and a dev client.
function WheelColumn<T extends string | number>({
  data,
  selectedIndex,
  onChange,
  format,
  width = 64,
}: {
  data: readonly T[];
  selectedIndex: number;
  onChange: (index: number) => void;
  format: (item: T) => string;
  width?: number;
}) {
  const pad = Math.floor(WHEEL_VISIBLE_COUNT / 2);
  return (
    <FlatList
      data={data as T[]}
      keyExtractor={(_, i) => String(i)}
      style={{ height: WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_COUNT, width }}
      showsVerticalScrollIndicator={false}
      snapToInterval={WHEEL_ITEM_HEIGHT}
      decelerationRate="fast"
      getItemLayout={(_, i) => ({ length: WHEEL_ITEM_HEIGHT, offset: WHEEL_ITEM_HEIGHT * i, index: i })}
      contentContainerStyle={{ paddingVertical: WHEEL_ITEM_HEIGHT * pad }}
      initialScrollIndex={Math.max(0, selectedIndex)}
      onMomentumScrollEnd={(e) => {
        const idx = Math.round(e.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT);
        onChange(Math.max(0, Math.min(data.length - 1, idx)));
      }}
      renderItem={({ item, index }) => (
        <View style={styles.wheelItem}>
          <Text style={[styles.wheelText, index === selectedIndex && styles.wheelTextActive]}>
            {format(item)}
          </Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, backgroundColor: "rgba(28,27,25,0.25)" },
  timeSheet: {
    backgroundColor: C.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    paddingBottom: 36,
    gap: 4,
  },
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
  wheelRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 8 },
  wheelHighlight: {
    position: "absolute",
    left: 20,
    right: 20,
    top: WHEEL_ITEM_HEIGHT * Math.floor(WHEEL_VISIBLE_COUNT / 2),
    height: WHEEL_ITEM_HEIGHT,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: C.border,
  },
  wheelItem: { height: WHEEL_ITEM_HEIGHT, alignItems: "center", justifyContent: "center" },
  wheelText: { fontFamily: F.body, fontSize: 18, color: C.textTertiary },
  wheelTextActive: { fontFamily: F.bodyStrong, fontSize: 22, color: C.text },
  wheelColon: { fontFamily: F.bodyStrong, fontSize: 22, color: C.text, marginHorizontal: 2 },
  emojiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 8 },
  emojiCell: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  emojiCellActive: { backgroundColor: C.brand, borderColor: C.brandBorder },
  emojiCellText: { fontSize: 24 },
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
