import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { C, DAYS, DAY_LABEL, F } from "../ui/theme";
import type { Habit, Routine } from "../types";

// Create / edit a routine: name, short description, which days it repeats
// on, and which of your habits belong to it. Styled with the same tokens
// as the Figma routine screens (there's no dedicated frame for this form).

export default function EditRoutineScreen({ route, navigation }: any) {
  const routineId: string | undefined = route.params?.routineId;
  // Set when opened from the camera's "Choose a routine" -> "Add new" (as
  // opposed to a routine created/edited from the routines list elsewhere):
  // on save, go straight back to the camera with the new routine selected,
  // instead of to its detail page, since the whole point was to log a snap.
  const fromCamera: boolean = !!route.params?.fromCamera;
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [days, setDays] = useState<string[]>([]); // empty = every day
  const [habits, setHabits] = useState<Habit[]>([]);
  const [routineNames, setRoutineNames] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Re-runs on focus so a habit made via "＋ New habit" shows up on return;
  // the routine's own fields are only filled in once.
  const formLoaded = useRef(false);
  // Habit ids we've already seen, so we can tell a brand-new habit (just
  // created via "+ New habit") apart from ones that were already here.
  const knownHabitIds = useRef<Set<string>>(new Set());
  useFocusEffect(
    useCallback(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return;
      const [{ data: h }, { data: rs, error: rErr }] = await Promise.all([
        supabase.from("habits").select("*").eq("user_id", uid).order("created_at"),
        supabase.from("routines").select("id, name").eq("user_id", uid),
      ]);
      if (rErr) setError("Routines aren't set up yet — run supabase/migrations/004_routines_and_captions.sql.");
      setHabits(h ?? []);
      setRoutineNames(Object.fromEntries((rs ?? []).map((r: any) => [r.id, r.name])));
      if (formLoaded.current) {
        // keep the user's picks; add any habit just created into this routine.
        // A habit created for THIS routine already carries its routine_id
        // (when routineId exists), but a brand-new, not-yet-saved routine has
        // no id yet to stamp onto it — so also catch any habit we've never
        // seen before and that isn't already claimed by another routine, and
        // tag it here immediately so it's selectable (and selected) without
        // waiting for a save/reload round trip.
        const fresh = (h ?? [])
          .filter(
            (x) =>
              (routineId && x.routine_id === routineId) ||
              (!knownHabitIds.current.has(x.id) && !x.routine_id)
          )
          .map((x) => x.id);
        setSelected((cur) => [...cur, ...fresh.filter((id) => !cur.includes(id))]);
        knownHabitIds.current = new Set((h ?? []).map((x) => x.id));
        return;
      }
      formLoaded.current = true;
      knownHabitIds.current = new Set((h ?? []).map((x) => x.id));
      if (routineId) {
        const { data: r } = await supabase.from("routines").select("*").eq("id", routineId).single<Routine>();
        if (r) {
          setName(r.name);
          setDescription(r.description ?? "");
          setDays(r.days && r.days !== "daily" ? r.days.split(",") : []);
        }
        setSelected(
          (h ?? [])
            .filter((x) => x.routine_id === routineId)
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
            .map((x) => x.id)
        );
      }
      setLoading(false);
    })();
    }, [routineId])
  );

  function toggleDay(d: string) {
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  }

  function toggleHabit(id: string) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function save() {
    setError(null);
    if (!name.trim()) {
      setError("Give the routine a name.");
      return;
    }
    setSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in.");
      const ordered = DAYS.filter((d) => days.includes(d));
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        days: ordered.length === 0 || ordered.length === 7 ? "daily" : ordered.join(","),
      };

      let id = routineId;
      if (id) {
        const { error } = await supabase.from("routines").update(payload).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("routines")
          .insert({ ...payload, user_id: uid })
          .select("id")
          .single();
        if (error) throw error;
        id = data.id as string;
      }

      // habit membership: selected (in tap order) -> this routine;
      // previously-in-this-routine but now unselected -> no routine.
      const ops = [
        ...selected.map((hid, i) =>
          supabase.from("habits").update({ routine_id: id, position: i }).eq("id", hid)
        ),
        ...habits
          .filter((h) => h.routine_id === id && !selected.includes(h.id))
          .map((h) => supabase.from("habits").update({ routine_id: null }).eq("id", h.id)),
      ];
      const results = await Promise.all(ops);
      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;

      if (routineId) navigation.goBack();
      else if (fromCamera) navigation.navigate("Camera", { routineId: id });
      else navigation.replace("RoutineDetail", { routineId: id });
    } catch (e: any) {
      setError(e?.message ?? "Couldn't save the routine.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.header, { paddingTop: Platform.OS === "ios" ? 16 : insets.top + 8 }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Text style={styles.headerBtn}>Cancel</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{routineId ? "Edit routine" : "New routine"}</Text>
        <Pressable onPress={save} disabled={saving || loading} hitSlop={8}>
          {saving ? <ActivityIndicator /> : <Text style={[styles.headerBtn, styles.headerSave]}>Save</Text>}
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]}>
          <View style={styles.field}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Weekend routine"
              placeholderTextColor={C.textTertiary}
              value={name}
              onChangeText={setName}
              maxLength={60}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Description</Text>
            <TextInput
              style={styles.input}
              placeholder="Chill but productive weekend"
              placeholderTextColor={C.textTertiary}
              value={description}
              onChangeText={setDescription}
              maxLength={140}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Repeats on</Text>
            <View style={styles.wrap}>
              <Pressable
                onPress={() => setDays([])}
                style={[styles.tag, days.length === 0 && styles.tagOn]}
              >
                <Text style={styles.tagText}>Every day</Text>
              </Pressable>
              {DAYS.map((d) => (
                <Pressable
                  key={d}
                  onPress={() => toggleDay(d)}
                  style={[styles.tag, days.includes(d) && styles.tagOn]}
                >
                  <Text style={styles.tagText}>{DAY_LABEL[d]}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Habits</Text>
            <View style={styles.wrap}>
              {habits.map((h) => {
                const on = selected.includes(h.id);
                const elsewhere =
                  !on && h.routine_id && h.routine_id !== routineId ? routineNames[h.routine_id] : null;
                return (
                  <Pressable key={h.id} onPress={() => toggleHabit(h.id)} style={[styles.tag, on && styles.tagOn]}>
                    <Text style={styles.tagText}>
                      {h.emoji ?? "🔥"} {h.name}
                      {on ? `  ${selected.indexOf(h.id) + 1}` : ""}
                    </Text>
                    {elsewhere ? <Text style={styles.tagHint}>in {elsewhere}</Text> : null}
                  </Pressable>
                );
              })}
              <Pressable
                style={[styles.tag, { backgroundColor: C.neutral, borderColor: C.neutral }]}
                onPress={() => navigation.navigate("CreateHabit", routineId ? { routineId } : undefined)}
              >
                <Text style={[styles.tagText, { color: C.textOnNeutral }]}>＋ New habit</Text>
              </Pressable>
            </View>
            <Text style={styles.help}>Tap habits in the order you do them. A habit lives in one routine at a time.</Text>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: { fontFamily: F.subheading, fontSize: 18, color: C.text },
  headerBtn: { fontFamily: F.body, fontSize: 16, color: C.textSecondary },
  headerSave: { fontFamily: F.bodyStrong, color: C.text },
  body: { padding: 24, gap: 24 },
  field: { gap: 8 },
  label: { fontFamily: F.body, fontSize: 14, color: C.textSecondary },
  input: {
    fontFamily: F.body,
    fontSize: 16,
    color: C.text,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
  },
  tagOn: { backgroundColor: C.brand, borderColor: C.brandBorder },
  tagText: { fontFamily: F.body, fontSize: 16, lineHeight: 20, color: C.text },
  tagHint: { fontFamily: F.body, fontSize: 11, color: C.textTertiary },
  help: { fontFamily: F.body, fontSize: 13, color: C.textTertiary },
  error: { fontFamily: F.body, color: "#C0392B" },
});
