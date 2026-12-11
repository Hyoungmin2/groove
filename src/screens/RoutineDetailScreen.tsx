import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StackActions, useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setStatusBarStyle } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import { getSignedPhotoUrls } from "../lib/photos";
import ChooserSheet from "../components/ChooserSheet";
import { C, F, dayLabels, formatTime } from "../ui/theme";
import type { Habit, Routine } from "../types";

// Figma "morning routine" (High-fidelity screens, 3832:15329):
// backdrop photo, routine title + description, "Repeats on" day tags,
// the routine's habits in order (emoji, name, time, friends doing the same
// habit today), private habits as a dark row with a lock, and an
// "Add new habit" button.
//
// NOTE: drag-to-reorder (Spotify-style long-press + drag) is temporarily
// removed -- it needs react-native-gesture-handler / reanimated / worklets,
// which changes the app's native fingerprint and breaks EAS Update preview
// builds for anyone whose installed app predates those libraries (e.g. the
// designer's phone). Until we can ship them a fresh native build, reordering
// goes through the tap menu: tap the "menu" icon (or long-press the row) for
// Move up / Move down.

type FriendMap = Record<string, string[]>; // lowercased habit name -> usernames

export default function RoutineDetailScreen({ route, navigation }: any) {
  const { routineId } = route.params as { routineId: string };
  const insets = useSafeAreaInsets();
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [allHabits, setAllHabits] = useState<Habit[]>([]);
  const [backdrop, setBackdrop] = useState<string | undefined>();
  const [friends, setFriends] = useState<FriendMap>({});
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    const { data: r, error } = await supabase.from("routines").select("*").eq("id", routineId).maybeSingle();
    if (error || !r) {
      setLoading(false);
      setRoutine(null);
      return;
    }
    setRoutine(r);
    setIsOwner(r.user_id === uid);

    const { data: h } = await supabase
      .from("habits")
      .select("*")
      .eq("routine_id", routineId)
      .order("position")
      .order("created_at");
    const list = h ?? [];
    setHabits(list);

    if (r.user_id === uid) {
      const { data: mine } = await supabase.from("habits").select("*").eq("user_id", uid).order("created_at");
      setAllHabits(mine ?? []);
    }

    // backdrop: newest snap from any habit in this routine
    if (list.length) {
      const { data: last } = await supabase
        .from("habit_logs")
        .select("photo_url")
        .in(
          "habit_id",
          list.map((x) => x.id)
        )
        .order("logged_at", { ascending: false })
        .limit(1);
      const path = last?.[0]?.photo_url;
      if (path) {
        const urls = await getSignedPhotoUrls([path]);
        setBackdrop(urls[path]);
      } else setBackdrop(undefined);
    }

    // Friends who snapped a habit with the same name today (the "S H F +1"
    // avatars in Figma). RLS already limits this to people you follow.
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const { data: today } = await supabase
      .from("habit_logs")
      .select("user_id, habit:habits(name), user:users(username)")
      .gte("logged_at", start.toISOString())
      .neq("user_id", r.user_id)
      .limit(300);
    const map: FriendMap = {};
    for (const row of (today ?? []) as any[]) {
      const name = row.habit?.name?.trim().toLowerCase();
      const who = row.user?.username;
      if (!name || !who) continue;
      map[name] = map[name] ?? [];
      if (!map[name].includes(who)) map[name].push(who);
    }
    setFriends(map);
    setLoading(false);
  }, [routineId]);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      load();
      return () => setStatusBarStyle("auto");
    }, [load])
  );

  async function savePositions(next: Habit[]) {
    setHabits(next);
    await Promise.all(
      next.map((h, i) =>
        h.position === i ? null : supabase.from("habits").update({ position: i }).eq("id", h.id)
      )
    );
    setHabits(next.map((h, i) => ({ ...h, position: i })));
  }

  function move(index: number, delta: number) {
    const j = index + delta;
    if (j < 0 || j >= habits.length) return;
    const next = [...habits];
    [next[index], next[j]] = [next[j], next[index]];
    savePositions(next);
  }

  async function update(h: Habit, patch: Partial<Habit>) {
    const { error } = await supabase.from("habits").update(patch).eq("id", h.id);
    if (error) Alert.alert("Couldn't update habit", error.message);
    load();
  }

  function habitMenu(h: Habit, index: number) {
    if (!isOwner) return;
    Alert.alert(`${h.emoji ?? ""} ${h.name}`.trim(), undefined, [
      {
        text: "Snap it now",
        onPress: () => navigation.dispatch(StackActions.popTo("Camera", { habitId: h.id })),
      },
      ...(index > 0 ? [{ text: "Move up", onPress: () => move(index, -1) }] : []),
      ...(index < habits.length - 1 ? [{ text: "Move down", onPress: () => move(index, 1) }] : []),
      {
        text: h.is_private ? "Make visible to friends" : "Make private",
        onPress: () => update(h, { is_private: !h.is_private }),
      },
      {
        text: "Remove from routine",
        style: "destructive" as const,
        onPress: () => update(h, { routine_id: null }),
      },
      {
        text: "Delete habit",
        style: "destructive" as const,
        onPress: () =>
          Alert.alert(
            `Delete ${h.emoji ?? ""} ${h.name}`.trim() + "?",
            "This deletes the habit and all its snaps. This can't be undone.",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: async () => {
                  const { error } = await supabase.from("habits").delete().eq("id", h.id);
                  if (error) Alert.alert("Couldn't delete", error.message);
                  else load();
                },
              },
            ]
          ),
      },
      { text: "Cancel", style: "cancel" as const },
    ]);
  }

  function moreMenu() {
    if (!routine || !isOwner) return;
    Alert.alert(routine.name, undefined, [
      { text: "Edit routine", onPress: () => navigation.navigate("EditRoutine", { routineId }) },
      {
        text: "Delete routine",
        style: "destructive",
        onPress: () =>
          Alert.alert("Delete this routine?", "Its habits and snaps are kept.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: async () => {
                const { error } = await supabase.from("routines").delete().eq("id", routineId);
                if (error) Alert.alert("Couldn't delete", error.message);
                else navigation.goBack();
              },
            },
          ]),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function addExisting(id: string) {
    setAdding(false);
    const { error } = await supabase
      .from("habits")
      .update({ routine_id: routineId, position: habits.length })
      .eq("id", id);
    if (error) Alert.alert("Couldn't add habit", error.message);
    load();
  }

  if (loading) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!routine) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
        <Text style={styles.empty}>This routine isn't available.</Text>
        <Pressable onPress={() => navigation.goBack()} style={{ marginTop: 16 }}>
          <Text style={styles.link}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const days = dayLabels(routine.days);
  const addable = allHabits.filter((h) => h.routine_id !== routineId);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {/* backdrop */}
        <View style={styles.backdrop}>
          {backdrop ? (
            <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: C.brand }]} />
          )}
          <View style={[styles.topNav, { top: Math.max(insets.top, 8) + 4 }]}>
            <IconButton name="chevron-left" onPress={() => navigation.goBack()} dark={!backdrop} />
            <View style={{ flexDirection: "row" }}>
              <IconButton
                name="share"
                dark={!backdrop}
                onPress={() =>
                  Share.share({
                    message: `My ${routine.name} on Groove:\n${habits
                      .filter((h) => !h.is_private)
                      .map((h) => `${h.emoji ?? "•"} ${h.name}${h.time_of_day ? ` — ${formatTime(h.time_of_day)}` : ""}`)
                      .join("\n")}`,
                  })
                }
              />
              {isOwner && <IconButton name="more-vertical" onPress={moreMenu} dark={!backdrop} />}
            </View>
          </View>
        </View>

        <View style={styles.body}>
          {/* title + repeats */}
          <View style={{ gap: 12 }}>
            <View style={{ gap: 4 }}>
              <Text style={styles.title}>{routine.name}</Text>
              {routine.description ? <Text style={styles.desc}>{routine.description}</Text> : null}
            </View>
            <View style={styles.repeatRow}>
              <Text style={styles.repeatLabel}>Repeats on</Text>
              <View style={styles.dayTags}>
                {days.map((d) => (
                  <View key={d} style={styles.dayTag}>
                    <Text style={styles.dayTagText}>{d}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* habits */}
          <View style={{ gap: 8 }}>
            {habits.length === 0 ? (
              <Text style={styles.empty}>No habits in this routine yet.</Text>
            ) : (
              habits.map((h, i) => {
                const dark = !!h.is_private;
                const who = friends[h.name.trim().toLowerCase()] ?? [];
                const textColor = dark ? C.textOnNeutral : C.text;
                return (
                  <Pressable
                    key={h.id}
                    onPress={() => navigation.navigate("HabitDetail", { habitId: h.id })}
                    onLongPress={() => habitMenu(h, i)}
                    style={[styles.habitRow, dark && styles.habitRowPrivate]}
                  >
                    <View style={styles.habitLeft}>
                      <Pressable
                        onPress={() => habitMenu(h, i)}
                        hitSlop={10}
                        disabled={!isOwner}
                        accessibilityLabel={`Options for ${h.name}`}
                      >
                        <Feather name="menu" size={16} color={dark ? C.textOnNeutral : C.textSecondary} />
                      </Pressable>
                      <View style={styles.habitTag}>
                        <Text style={[styles.habitText, { color: textColor }]}>{h.emoji ?? "🔥"}</Text>
                        <Text style={[styles.habitText, { color: textColor }]} numberOfLines={1}>
                          {h.name}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.habitRight}>
                      {dark ? (
                        <View style={styles.lockAvatar}>
                          <Feather name="lock" size={12} color={C.text} />
                        </View>
                      ) : who.length ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <View style={{ flexDirection: "row" }}>
                            {who.slice(0, 3).map((u, k) => (
                              <View key={u} style={[styles.avatar, k < Math.min(3, who.length) - 1 && { marginRight: -6 }]}>
                                <Text style={styles.avatarText}>{u[0]?.toUpperCase()}</Text>
                              </View>
                            ))}
                          </View>
                          {who.length > 3 && <Text style={styles.more}>+{who.length - 3}</Text>}
                        </View>
                      ) : null}
                      {h.time_of_day ? (
                        <Text style={[styles.time, { color: textColor }]}>{formatTime(h.time_of_day)}</Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })
            )}

            {isOwner && (
              <Pressable style={styles.addBtn} onPress={() => setAdding(true)}>
                <Feather name="plus" size={16} color={C.textOnBrand} />
                <Text style={styles.addText}>Add new habit</Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>

      <ChooserSheet
        visible={adding}
        title={`Add to ${routine.name}`}
        options={addable.map((h) => ({ id: h.id, label: h.name, emoji: h.emoji ?? "🔥" }))}
        emptyText="All your habits are already here."
        onSelect={addExisting}
        onAddNew={() => {
          setAdding(false);
          navigation.navigate("CreateHabit", { routineId });
        }}
        onClose={() => setAdding(false)}
      />
    </View>
  );
}

function IconButton({
  name,
  onPress,
  dark,
}: {
  name: keyof typeof Feather.glyphMap;
  onPress: () => void;
  dark?: boolean;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={4} style={styles.iconButton}>
      <Feather name={name} size={20} color={dark ? C.text : "#FFFFFF"} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  backdrop: { height: 207, width: "100%", overflow: "hidden" },
  topNav: {
    position: "absolute",
    left: 16,
    right: 16,
    height: 40,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  iconButton: { width: 40, height: 40, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  body: { padding: 24, gap: 24 },
  title: { fontFamily: F.subheading, fontSize: 20, lineHeight: 24, color: "#000" },
  desc: { fontFamily: F.body, fontSize: 16, lineHeight: 22.4, color: "#000" },
  repeatRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  repeatLabel: { fontFamily: F.body, fontSize: 14, lineHeight: 19.6, color: C.textSecondary },
  dayTags: { flexDirection: "row", flexWrap: "wrap", gap: 4, justifyContent: "flex-end", maxWidth: 212 },
  dayTag: { backgroundColor: C.bgTertiary, borderRadius: 32, paddingHorizontal: 12, paddingVertical: 8 },
  dayTagText: { fontFamily: F.body, fontSize: 16, lineHeight: 16, color: C.text },
  habitRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    minHeight: 58,
  },
  habitRowPrivate: { backgroundColor: C.neutralHover, borderColor: C.neutralHover },
  habitLeft: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minHeight: 32 },
  habitTag: { flexDirection: "row", alignItems: "center", gap: 8, padding: 8, flexShrink: 1 },
  habitText: { fontFamily: F.body, fontSize: 16, lineHeight: 18 },
  habitRight: { alignItems: "flex-end", justifyContent: "center", gap: 4, minHeight: 32 },
  time: { fontFamily: F.body, fontSize: 14, lineHeight: 19.6 },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.brandTertiary,
    borderWidth: 1,
    borderColor: C.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontFamily: F.body, fontSize: 14, lineHeight: 18, color: C.textOnBrand },
  more: { fontFamily: F.body, fontSize: 14, color: "#000" },
  lockAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: C.brand,
  },
  addText: { fontFamily: F.body, fontSize: 16, lineHeight: 18, color: C.textOnBrand },
  empty: { fontFamily: F.body, fontSize: 15, color: C.textTertiary, textAlign: "center", marginTop: 8 },
  link: { fontFamily: F.bodyStrong, fontSize: 15, color: C.text },
});
