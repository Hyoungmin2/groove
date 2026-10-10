import { useCallback, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { StackActions, useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setStatusBarStyle } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import { getSignedPhotoUrls } from "../lib/photos";
import type { Habit, User } from "../types";

// Profile — implements Figma "profile" (Groove file, node 3525:4681).
// Every snap you take on the Camera screen lands here: the newest one becomes
// the backdrop, "All snaps" fans out your latest three, and each habit gets
// its own stack (big latest + two smaller previous) with a count and
// time-since-last-snap.

// Design tokens (SDS variables from the Figma file)
const C = {
  bg: "#FFFDF8", // background/default/default
  bgSecondary: "#F9F6EF", // background/default/secondary
  brand: "#F0F573", // background/brand/default
  brandBorder: "#DFE52B", // border/brand/secondary
  border: "#DDDAD4", // border/default/default
  text: "#393735", // text/default/default
  textSecondary: "#706D6A",
  textTertiary: "#A6A39F",
};
const F = {
  heading: "AveriaSerifLibre_700Bold",
  subheading: "AveriaSerifLibre_400Regular",
  body: "Archivo_400Regular",
};

type Log = { id: string; habit_id: string; photo_url: string; logged_at: string; url?: string };
type Group = { key: string; title: string; habitId?: string; logs: Log[] };

function timeAgo(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / (86400 * 7))}w`;
}

export default function ProfileScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [profile, setProfile] = useState<User | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(0);
  const [tab, setTab] = useState<"Snaps" | "Habits" | "Stats">("Snaps");

  const load = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return;

    // phone/email are never exposed via the users table — see "users column
    // privacy" in supabase/schema.sql.
    const [{ data: u }, { data: h }, { data: l }, fr, fg] = await Promise.all([
      supabase
        .from("users")
        .select("id, username, first_name, last_name, avatar_url, bio, created_at")
        .eq("id", uid)
        .single(),
      supabase.from("habits").select("*").eq("user_id", uid).order("created_at"),
      supabase
        .from("habit_logs")
        .select("id, habit_id, photo_url, logged_at")
        .eq("user_id", uid)
        .order("logged_at", { ascending: false })
        .limit(1000),
      supabase
        .from("follows")
        .select("id", { count: "exact", head: true })
        .eq("following_id", uid)
        .eq("status", "accepted"),
      supabase
        .from("follows")
        .select("id", { count: "exact", head: true })
        .eq("follower_id", uid)
        .eq("status", "accepted"),
    ]);

    setProfile(u ? { ...u, phone: null, email: null } : null);
    setHabits(h ?? []);
    setFollowers(fr.count ?? 0);
    setFollowing(fg.count ?? 0);

    // Only sign the photos actually on screen: backdrop + top 3 per group.
    const rows = (l ?? []) as Log[];
    const need = new Set<string>();
    rows.slice(0, 3).forEach((r) => need.add(r.photo_url));
    const seen: Record<string, number> = {};
    for (const r of rows) {
      seen[r.habit_id] = (seen[r.habit_id] ?? 0) + 1;
      if (seen[r.habit_id] <= 3) need.add(r.photo_url);
    }
    const urls = await getSignedPhotoUrls([...need]);
    setLogs(rows.map((r) => ({ ...r, url: urls[r.photo_url] })));
  }, []);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light"); // icons sit on the photo backdrop
      load();
      return () => setStatusBarStyle("auto");
    }, [load])
  );

  const groups: Group[] = [
    { key: "all", title: "All snaps", logs },
    ...habits
      .map((h) => ({
        key: h.id,
        habitId: h.id,
        title: `${h.emoji ? h.emoji + " " : ""}${h.name}`,
        logs: logs.filter((x) => x.habit_id === h.id),
      }))
      .filter((g) => g.logs.length > 0)
      .sort((a, b) => b.logs[0].logged_at.localeCompare(a.logs[0].logged_at)),
  ];

  const name =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || profile?.username || "…";
  const backdrop = logs[0]?.url;
  const avatarUri = profile?.avatar_url?.startsWith("http") ? profile.avatar_url : undefined;

  // Figma frame is 402 wide: 16px side padding, two 178px groups.
  const groupW = Math.floor((width - 32 - 14) / 2);
  const s = groupW / 178;

  function onMore() {
    Alert.alert(profile?.username ?? "Profile", undefined, [
      { text: "Sign out", style: "destructive", onPress: () => supabase.auth.signOut() },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 44 }}>
      {/* backdrop: your latest snap */}
      <View style={styles.backdrop}>
        {backdrop ? (
          <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: C.brand }]} />
        )}
        <View style={[styles.topNav, { top: Math.max(insets.top, 8) + 4 }]}>
          <IconButton
            name="chevron-left"
            onPress={() => navigation.dispatch(StackActions.popTo("Camera"))}
          />
          <View style={{ flexDirection: "row" }}>
            <IconButton
              name="share"
              onPress={() =>
                Share.share({ message: `Follow me on Groove: @${profile?.username ?? ""}` })
              }
            />
            <IconButton name="more-vertical" onPress={onMore} />
          </View>
        </View>
      </View>

      {/* profile */}
      <View style={styles.profile}>
        <View style={{ gap: 8 }}>
          <View style={styles.avatar}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={StyleSheet.absoluteFill} />
            ) : (
              <Text style={styles.avatarInitial}>{(name[0] ?? "").toUpperCase()}</Text>
            )}
          </View>
          <View style={{ gap: 4 }}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.handle}>@{profile?.username ?? ""}</Text>
          </View>
          <View style={styles.followRow}>
            <Text style={styles.handle}>{followers} followers</Text>
            <Text style={styles.handle}>{following} following</Text>
          </View>
          {profile?.bio ? (
            <Text style={styles.bio}>{profile.bio}</Text>
          ) : (
            <Pressable onPress={() => navigation.navigate("EditProfile")}>
              <Text style={[styles.bio, { color: C.textTertiary }]}>+ Add a bio</Text>
            </Pressable>
          )}
        </View>

        {/* infoOverview */}
        <View style={styles.overviewRow}>
          <View style={[styles.summaryCard, styles.summaryBrand]}>
            <Text style={styles.summaryNum}>{logs.length}</Text>
            <Text style={styles.summaryLabel}>Snaps</Text>
          </View>
          <View style={[styles.summaryCard, styles.summaryList]}>
            <View style={styles.summaryCell}>
              <Text style={styles.summaryNum}>{habits.length}</Text>
              <Text style={styles.summaryLabel}>Habits</Text>
            </View>
          </View>
          <Pressable style={styles.editButton} onPress={() => navigation.navigate("EditProfile")}>
            <Feather name="edit-2" size={16} color={C.text} />
            <Text style={styles.editButtonText}>Edit profile</Text>
          </Pressable>
        </View>
      </View>

      {/* tabs + content */}
      <View style={styles.content}>
        <View style={styles.tabs}>
          {(["Snaps", "Habits", "Stats"] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
              <Text style={[styles.tabText, tab === t && { color: C.text }]}>{t}</Text>
            </Pressable>
          ))}
        </View>

        {tab === "Snaps" && (
          <View style={styles.grid}>
            {groups.map((g) => (
              <Pressable
                key={g.key}
                style={{ width: groupW, gap: 8 }}
                disabled={!g.habitId}
                onPress={() => g.habitId && navigation.navigate("HabitDetail", { habitId: g.habitId })}
              >
                {g.key === "all" ? <FanStack logs={g.logs} s={s} /> : <HabitStack logs={g.logs} s={s} />}
                <View style={{ gap: 4 }}>
                  <Text style={styles.snapTitle} numberOfLines={1}>
                    {g.title}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 4 }}>
                    <Text style={styles.snapMeta}>{g.logs.length} snaps</Text>
                    <Text style={[styles.snapMeta, { color: C.textTertiary }]}>
                      {timeAgo(g.logs[0]?.logged_at)}
                    </Text>
                  </View>
                </View>
              </Pressable>
            ))}
            {logs.length === 0 && (
              <Text style={styles.empty}>Snap your first habit — it'll show up here.</Text>
            )}
          </View>
        )}

        {tab === "Habits" && (
          <View style={{ gap: 8, alignSelf: "stretch" }}>
            {habits.map((h) => (
              <Pressable
                key={h.id}
                style={styles.habitRow}
                onPress={() => navigation.navigate("HabitDetail", { habitId: h.id })}
              >
                <Text style={styles.snapTitle}>
                  {h.emoji ?? "🔥"} {h.name}
                </Text>
                <Text style={[styles.snapMeta, { color: C.textTertiary }]}>
                  {logs.filter((x) => x.habit_id === h.id).length} snaps
                </Text>
              </Pressable>
            ))}
            {habits.length === 0 && <Text style={styles.empty}>No habits yet.</Text>}
          </View>
        )}

        {tab === "Stats" && <Text style={styles.empty}>Stats are coming soon.</Text>}
      </View>
    </ScrollView>
  );
}

function IconButton({ name, onPress }: { name: keyof typeof Feather.glyphMap; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={4} style={styles.iconButton}>
      <Feather name={name} size={20} color="#FFFFFF" />
    </Pressable>
  );
}

function Photo({ uri, style }: { uri?: string; style: any }) {
  return (
    <View style={[styles.snap, style]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
    </View>
  );
}

// "All snaps": three 122px cards fanned 28px apart, newest in front.
function FanStack({ logs, s }: { logs: Log[]; s: number }) {
  const c = 122 * s;
  return (
    <View style={{ width: 178 * s, height: c }}>
      <Photo uri={logs[2]?.url} style={{ position: "absolute", left: 56 * s, width: c, height: c, borderRadius: 16 }} />
      <Photo uri={logs[1]?.url} style={{ position: "absolute", left: 28 * s, width: c, height: c, borderRadius: 16 }} />
      <Photo uri={logs[0]?.url} style={{ position: "absolute", left: 0, width: c, height: c, borderRadius: 16 }} />
    </View>
  );
}

// Per habit: big latest snap + two previous ones stacked on the right.
function HabitStack({ logs, s }: { logs: Log[]; s: number }) {
  const c = 122 * s;
  const sm = 62 * s;
  return (
    <View style={{ width: 178 * s, height: c }}>
      <Photo
        uri={logs[0]?.url}
        style={{ position: "absolute", left: 0, width: c, height: c, borderTopLeftRadius: 16, borderBottomLeftRadius: 16 }}
      />
      <View style={{ position: "absolute", left: 116 * s, top: 0 }}>
        <Photo uri={logs[1]?.url} style={{ width: sm, height: sm, marginBottom: -2, borderTopRightRadius: 16 }} />
        <Photo uri={logs[2]?.url} style={{ width: sm, height: sm, borderBottomRightRadius: 16 }} />
      </View>
    </View>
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
  profile: { marginTop: -32, paddingHorizontal: 24, gap: 16 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { fontFamily: F.heading, fontSize: 28, color: C.text },
  name: { fontFamily: F.heading, fontSize: 24, lineHeight: 29, letterSpacing: -0.48, color: C.text },
  handle: { fontFamily: F.body, fontSize: 16, lineHeight: 18, color: C.textSecondary },
  followRow: { flexDirection: "row", gap: 16 },
  bio: { fontFamily: F.body, fontSize: 16, lineHeight: 20, color: C.text },
  editButton: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
  },
  editButtonText: { fontFamily: F.body, fontSize: 14, color: C.text },
  overviewRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  summaryCard: {
    height: 68,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  summaryBrand: { width: 68, backgroundColor: C.brand, borderColor: C.brandBorder, gap: 4 },
  summaryList: { backgroundColor: C.bgSecondary, borderColor: C.border, flexDirection: "row", gap: 8 },
  summaryCell: { height: 68, padding: 4, gap: 4, alignItems: "center", justifyContent: "center" },
  summaryNum: { fontFamily: F.subheading, fontSize: 20, lineHeight: 24, color: C.text },
  summaryLabel: { fontFamily: F.body, fontSize: 14, lineHeight: 15, color: C.textSecondary },
  content: { marginTop: 24, paddingHorizontal: 16, gap: 16, alignItems: "center" },
  tabs: { flexDirection: "row", alignSelf: "stretch", paddingHorizontal: 8 },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: "transparent",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  tabActive: { borderBottomColor: C.text },
  tabText: { fontFamily: F.body, fontSize: 16, lineHeight: 22.4, color: C.textTertiary },
  grid: {
    alignSelf: "stretch",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  snap: { borderWidth: 1, borderColor: C.border, backgroundColor: C.bgSecondary, overflow: "hidden" },
  snapTitle: { fontFamily: F.body, fontSize: 16, lineHeight: 18, color: C.text },
  snapMeta: { fontSize: 12, lineHeight: 13, color: C.text },
  habitRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
  },
  empty: { fontFamily: F.body, color: C.textTertiary, textAlign: "center", marginTop: 24, width: "100%" },
});
