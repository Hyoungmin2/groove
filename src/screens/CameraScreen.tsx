import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setStatusBarStyle } from "expo-status-bar";
import { requireOptionalNativeModule } from "expo";
import type { CameraType, CameraView as CameraViewRef } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../lib/supabase";
import type { Habit } from "../types";

// Locket-style home: this is the FIRST screen after login. The live camera
// is already running when the app opens — one tap on the shutter snaps,
// a second tap on Send posts it to habit_logs, and you stay on the camera
// for the next one. Feed / Friends / Profile hang off this screen.
//
// Upload flow (unchanged from Week 3): snap -> upload to the private
// `habit-photos` bucket -> insert a habit_logs row holding the storage PATH
// (screens resolve signed URLs at render time, see src/lib/photos.ts).

// expo-camera (in-app live viewfinder) is a native module. If the installed
// app binary was built before it was added, a plain `import "expo-camera"`
// would crash the whole app on launch. So load it only if the native side
// exists, and otherwise fall back to expo-image-picker, which opens the
// phone's own camera app (the Week 3 behaviour) — still works, just not live.
const CameraLib: typeof import("expo-camera") | null = (() => {
  try {
    if (!requireOptionalNativeModule("ExpoCamera")) return null;
    return require("expo-camera");
  } catch {
    return null;
  }
})();
const useCamPermissions = CameraLib?.useCameraPermissions ?? ImagePicker.useCameraPermissions;

const YELLOW = "#EFF621";
const INK = "#2A2B04";
const BG = "#111110";

export default function CameraScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraViewRef>(null);
  const [permission, requestPermission] = useCamPermissions();
  // Live viewfinder when expo-camera is available; flips to the system
  // camera if it's missing or fails to start on this device.
  const [systemCamera, setSystemCamera] = useState(!CameraLib);

  const [facing, setFacing] = useState<CameraType>("back");
  const [flashOn, setFlashOn] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const [habits, setHabits] = useState<Habit[]>([]);
  const [selectedHabit, setSelectedHabit] = useState<string | undefined>(
    route.params?.habitId
  );
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentToast, setSentToast] = useState(false);

  // Square viewfinder, like Locket.
  const size = Math.min(width - 24, height * 0.52);

  // Coming back from the feed with a specific habit tapped.
  useEffect(() => {
    if (route.params?.habitId) setSelectedHabit(route.params.habitId);
  }, [route.params?.habitId]);

  // Dark camera UI -> light status bar while this screen is on top.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("auto");
    }, [])
  );

  // Refetch on every focus so a habit created in CreateHabit shows up
  // (and gets auto-selected) as soon as you land back here.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const { data: userData } = await supabase.auth.getUser();
        const uid = userData.user?.id;
        if (!uid) return;
        const { data } = await supabase
          .from("habits")
          .select("*")
          .eq("user_id", uid)
          .order("created_at", { ascending: false });
        if (cancelled) return;
        const list = data ?? [];
        setHabits(list);
        setSelectedHabit((cur) =>
          cur && list.some((h) => h.id === cur) ? cur : list[0]?.id
        );
      })();
      return () => {
        cancelled = true;
      };
    }, [])
  );

  // Ask for camera access right away on first open (Locket does the same).
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission?.status]);

  async function snap() {
    if (systemCamera) {
      setError(null);
      try {
        const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
        if (!result.canceled) setPhotoUri(result.assets[0].uri);
      } catch (e: any) {
        setError(e?.message ?? "Couldn't open the camera.");
      }
      return;
    }
    if (!cameraRef.current || !cameraReady || capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const pic = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (pic?.uri) setPhotoUri(pic.uri);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't take the photo.");
    } finally {
      setCapturing(false);
    }
  }

  async function post() {
    if (!photoUri) return;
    if (!selectedHabit) {
      setError("Pick a habit first.");
      return;
    }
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

      const { error: insertError } = await supabase.from("habit_logs").insert({
        habit_id: selectedHabit,
        user_id: uid,
        photo_url: fileName,
      });
      if (insertError) throw insertError;

      // TODO (Week 5): push to followers so their widget refreshes.
      setPhotoUri(null);
      setSentToast(true);
      setTimeout(() => setSentToast(false), 1600);
    } catch (e: any) {
      setError(e.message ?? "Something went wrong posting your snap.");
    } finally {
      setPosting(false);
    }
  }

  const goTab = (screen: "HomeFeed" | "FriendsList" | "Profile") =>
    navigation.navigate("Main", { screen });

  // ---- Permission states -------------------------------------------------
  let viewfinder: React.ReactNode;
  if (!permission) {
    viewfinder = <ActivityIndicator color="#fff" />;
  } else if (!permission.granted) {
    viewfinder = (
      <View style={styles.permBox}>
        <Text style={styles.permText}>
          Groove needs your camera to snap your habits.
        </Text>
        <Pressable style={styles.permButton} onPress={requestPermission}>
          <Text style={styles.permButtonText}>Allow camera</Text>
        </Pressable>
      </View>
    );
  } else if (photoUri) {
    viewfinder = <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} />;
  } else if (systemCamera || !CameraLib) {
    viewfinder = (
      <Pressable style={styles.permBox} onPress={snap}>
        <Text style={{ fontSize: 40 }}>📸</Text>
        <Text style={styles.permText}>Tap the shutter to take a snap</Text>
      </Pressable>
    );
  } else if (isFocused) {
    // Only mount the camera while this screen is on top, so it isn't
    // running behind the feed.
    const LiveCamera = CameraLib.CameraView;
    viewfinder = (
      <LiveCamera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        flash={flashOn ? "on" : "off"}
        mirror={facing === "front"}
        onCameraReady={() => setCameraReady(true)}
        onMountError={() => setSystemCamera(true)}
      />
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <Pressable style={styles.roundBtn} onPress={() => goTab("Profile")} hitSlop={8}>
          <Text style={styles.roundBtnText}>👤</Text>
        </Pressable>
        <Pressable style={styles.pill} onPress={() => goTab("FriendsList")}>
          <Text style={styles.pillText}>👥 Friends</Text>
        </Pressable>
        <Pressable style={styles.roundBtn} onPress={() => goTab("HomeFeed")} hitSlop={8}>
          <Text style={styles.roundBtnText}>💬</Text>
        </Pressable>
      </View>

      {/* Viewfinder */}
      <View style={[styles.viewfinder, { width: size, height: size }]}>
        {viewfinder}
        {sentToast && (
          <View style={styles.toast}>
            <Text style={styles.toastText}>Sent ✓</Text>
          </View>
        )}
      </View>

      {/* Habit picker */}
      <View style={styles.habitRow}>
        <FlatList
          horizontal
          data={habits}
          keyExtractor={(h) => h.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
          renderItem={({ item }) => {
            const active = selectedHabit === item.id;
            return (
              <Pressable
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedHabit(item.id)}
              >
                <Text style={active ? styles.chipTextActive : styles.chipText}>
                  {item.emoji ?? "🔥"} {item.name}
                </Text>
              </Pressable>
            );
          }}
          ListFooterComponent={
            <Pressable style={styles.chip} onPress={() => navigation.navigate("CreateHabit")}>
              <Text style={styles.chipText}>＋ {habits.length ? "" : "Create a habit"}</Text>
            </Pressable>
          }
        />
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {/* Controls */}
      {photoUri ? (
        <View style={styles.controls}>
          <Pressable style={styles.sideBtn} onPress={() => setPhotoUri(null)} disabled={posting}>
            <Text style={styles.sideBtnText}>✕</Text>
          </Pressable>
          <Pressable style={styles.sendBtn} onPress={post} disabled={posting || !selectedHabit}>
            {posting ? (
              <ActivityIndicator color={INK} />
            ) : (
              <Text style={styles.sendBtnText}>➤</Text>
            )}
          </Pressable>
          <View style={styles.sideBtn} />
        </View>
      ) : (
        <View style={styles.controls}>
          <Pressable
            style={[styles.sideBtn, systemCamera && { opacity: 0 }]}
            disabled={systemCamera}
            onPress={() => setFlashOn((f) => !f)}
          >
            <Text style={[styles.sideBtnText, flashOn && { color: YELLOW }]}>⚡︎</Text>
          </Pressable>
          <Pressable
            style={styles.shutterOuter}
            onPress={snap}
            disabled={!permission?.granted || (!systemCamera && !cameraReady) || capturing}
          >
            <View style={[styles.shutterInner, capturing && { opacity: 0.6 }]} />
          </Pressable>
          <Pressable
            style={[styles.sideBtn, systemCamera && { opacity: 0 }]}
            disabled={systemCamera}
            onPress={() => {
              setCameraReady(false);
              setFacing((f) => (f === "back" ? "front" : "back"));
            }}
          >
            <Text style={styles.sideBtnText}>⟲</Text>
          </Pressable>
        </View>
      )}

      {/* Feed shortcut, Locket's "History" */}
      <Pressable style={styles.history} onPress={() => goTab("HomeFeed")}>
        <Text style={styles.historyText}>Feed</Text>
        <Text style={styles.historyChevron}>⌄</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG, alignItems: "center" },
  topBar: {
    width: "100%",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#2A2927",
    alignItems: "center",
    justifyContent: "center",
  },
  roundBtnText: { fontSize: 20 },
  pill: { backgroundColor: "#2A2927", borderRadius: 22, paddingVertical: 11, paddingHorizontal: 18 },
  pillText: { color: "#fff", fontWeight: "600", fontSize: 15 },
  viewfinder: {
    borderRadius: 44,
    overflow: "hidden",
    backgroundColor: "#1F1E1C",
    alignItems: "center",
    justifyContent: "center",
  },
  permBox: { padding: 24, alignItems: "center", gap: 14 },
  permText: { color: "#ddd", textAlign: "center", fontSize: 15 },
  permButton: { backgroundColor: YELLOW, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 20 },
  permButtonText: { color: INK, fontWeight: "700" },
  toast: {
    position: "absolute",
    bottom: 18,
    backgroundColor: YELLOW,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  toastText: { color: INK, fontWeight: "700" },
  habitRow: { height: 40, marginTop: 18, alignSelf: "stretch" },
  chip: {
    backgroundColor: "#2A2927",
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 14,
    marginRight: 8,
  },
  chipActive: { backgroundColor: YELLOW },
  chipText: { color: "#E8E6E1", fontSize: 14 },
  chipTextActive: { color: INK, fontSize: 14, fontWeight: "700" },
  error: { color: "#FF8A7A", marginTop: 8, paddingHorizontal: 24, textAlign: "center" },
  controls: {
    flex: 1,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
  },
  sideBtn: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  sideBtnText: { color: "#fff", fontSize: 28 },
  shutterOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: YELLOW,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: { width: 66, height: 66, borderRadius: 33, backgroundColor: "#fff" },
  sendBtn: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: YELLOW,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnText: { color: INK, fontSize: 32, fontWeight: "700" },
  history: { alignItems: "center", paddingVertical: 4 },
  historyText: { color: "#fff", fontWeight: "600", fontSize: 15 },
  historyChevron: { color: "#fff", fontSize: 18, marginTop: -4 },
});
