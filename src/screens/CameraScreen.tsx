import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setStatusBarStyle } from "expo-status-bar";
import { requireOptionalNativeModule } from "expo";
import type { CameraType, CameraView as CameraViewRef } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import BottomNav, { type NavKey } from "../components/BottomNav";
import ChooserSheet from "../components/ChooserSheet";
import { DEFAULT_CAPTION_POS, DraggableCaption } from "../components/StoryCaption";
import { C, F } from "../ui/theme";
import type { Habit, Routine } from "../types";

// Figma "Log" section (High-fidelity screens, 3832:15232):
//   1. take photo     — live square viewfinder, dark shutter
//   2. select routine — photo taken, grey (disabled) send button
//   3. select habit   — habit chosen, yellow send button
// plus the "Choose a routine" / "Choose a habit" bottom sheets.
//
// Still the FIRST screen after login (Locket-style). New on top of the
// design: after snapping, tap the photo to type on it like an Instagram
// story; drag the text to move it, tap it to edit. It's saved with the log
// (habit_logs.caption + caption_x/caption_y) and shown on the feed.
//
// Upload flow unchanged: snap -> upload to the private `habit-photos` bucket
// -> insert a habit_logs row holding the storage PATH (src/lib/photos.ts).

// expo-camera is a native module. If the installed app binary was built
// before it was added, a plain import would crash on launch — so load it
// only if the native side exists and otherwise fall back to
// expo-image-picker (the phone's own camera app).
const CameraLib: typeof import("expo-camera") | null = (() => {
  try {
    if (!requireOptionalNativeModule("ExpoCamera")) return null;
    return require("expo-camera");
  } catch {
    return null;
  }
})();
const useCamPermissions = CameraLib?.useCameraPermissions ?? ImagePicker.useCameraPermissions;

// expo-camera's `zoom` prop only zooms IN (0..1 of the device's max zoom) —
// it can't zoom OUT past the default field of view. A true "0.5x" needs the
// physical ultra-wide lens, selected via `selectedLens` (see below).
const ZOOM_STEPS = [
  { label: "1x" },
  { label: "0.5" },
];

export default function CameraScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraViewRef>(null);
  const [permission, requestPermission] = useCamPermissions();
  const [systemCamera, setSystemCamera] = useState(!CameraLib);

  const [facing, setFacing] = useState<CameraType>("back");
  const [flashOn, setFlashOn] = useState(false);
  const [zoomIdx, setZoomIdx] = useState(0);
  // Populated by onAvailableLensesChanged once the live camera mounts; used
  // to find the physical ultra-wide lens for the "0.5" zoom step.
  const [lenses, setLenses] = useState<{ deviceType: string; localizedName: string }[]>([]);
  const ultraWideLens = lenses.find(
    (l) => /ultra/i.test(l.localizedName) || /ultra/i.test(l.deviceType)
  );
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const [routines, setRoutines] = useState<Routine[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [routineId, setRoutineId] = useState<string | null>(null);
  const [habitId, setHabitId] = useState<string | null>(route.params?.habitId ?? null);
  const [sheet, setSheet] = useState<"routine" | "habit" | null>(null);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [captionPos, setCaptionPos] = useState(DEFAULT_CAPTION_POS);
  const [editingText, setEditingText] = useState(false);
  const [draft, setDraft] = useState("");

  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentToast, setSentToast] = useState(false);

  // Figma: full-width square (402 on a 402 frame). On shorter phones shrink
  // it so the controls and the nav pill still fit.
  const size = Math.min(width, Math.max(240, height - 370 - insets.top - insets.bottom));
  const barWidth = Math.min(368, width - 34);

  const habit = habits.find((h) => h.id === habitId) ?? null;
  const routine = routines.find((r) => r.id === routineId) ?? null;
  const habitOptions = useMemo(
    () =>
      (routineId ? habits.filter((h) => h.routine_id === routineId) : habits).sort(
        (a, b) => (a.position ?? 0) - (b.position ?? 0)
      ),
    [habits, routineId]
  );

  // Coming back from the feed / a routine with a specific habit tapped.
  useEffect(() => {
    const id = route.params?.habitId;
    if (!id) return;
    setHabitId(id);
    const h = habits.find((x) => x.id === id);
    if (h) setRoutineId(h.routine_id ?? null);
  }, [route.params?.habitId, habits]);

  // Coming back from "Choose a routine" -> "Add new" -> New routine (and,
  // inside that, maybe "+ New habit" too): select the routine we just made
  // so its freshly-added habit(s) are right there in "Choose a habit".
  useEffect(() => {
    const id = route.params?.routineId;
    if (!id) return;
    setRoutineId(id);
  }, [route.params?.routineId]);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("dark");
      return () => setStatusBarStyle("auto");
    }, [])
  );

  // Refetch on every focus so a habit/routine created elsewhere shows up
  // (and gets selected) as soon as you land back here.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const { data: userData } = await supabase.auth.getUser();
        const uid = userData.user?.id;
        if (!uid) return;
        const [{ data: h }, { data: r }] = await Promise.all([
          supabase.from("habits").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
          supabase.from("routines").select("*").eq("user_id", uid).order("created_at"),
        ]);
        if (cancelled) return;
        // `routines` is missing until migrations/004 has been run — the
        // camera keeps working with habits only in that case.
        setHabits(h ?? []);
        setRoutines(r ?? []);
        setHabitId((cur) => (cur && (h ?? []).some((x) => x.id === cur) ? cur : null));
        setRoutineId((cur) => (cur && (r ?? []).some((x) => x.id === cur) ? cur : null));
      })();
      return () => {
        cancelled = true;
      };
    }, [])
  );

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [permission?.status]);

  function resetShot() {
    setPhotoUri(null);
    setCaption("");
    setDraft("");
    setEditingText(false);
    setCaptionPos(DEFAULT_CAPTION_POS);
  }

  async function snap() {
    setError(null);
    if (systemCamera) {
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
    try {
      const pic = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (pic?.uri) setPhotoUri(pic.uri);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't take the photo.");
    } finally {
      setCapturing(false);
    }
  }

  function startEditing() {
    setDraft(caption);
    setEditingText(true);
  }

  function finishEditing() {
    const text = draft.replace(/\s+$/g, "").trim();
    setCaption(text);
    if (!caption && text) setCaptionPos(DEFAULT_CAPTION_POS); // new text starts bottom-center, like stories
    setEditingText(false);
  }

  async function post() {
    if (!photoUri || posting) return;
    if (!habitId) {
      setError("Pick a habit first.");
      setSheet(routineId || routines.length === 0 ? "habit" : "routine");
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

      const row: Record<string, unknown> = { habit_id: habitId, user_id: uid, photo_url: fileName };
      if (caption) {
        row.caption = caption;
        row.caption_x = Number(captionPos.x.toFixed(4));
        row.caption_y = Number(captionPos.y.toFixed(4));
      }
      const { error: insertError } = await supabase.from("habit_logs").insert(row);
      if (insertError) throw insertError;

      // TODO (Week 5): push to followers so their widget refreshes.
      resetShot();
      setSentToast(true);
      setTimeout(() => setSentToast(false), 1600);
    } catch (e: any) {
      setError(e.message ?? "Something went wrong posting your snap.");
    } finally {
      setPosting(false);
    }
  }

  function onNav(key: NavKey) {
    if (key === "feed") navigation.navigate("Main", { screen: "HomeFeed" });
    if (key === "profile") navigation.navigate("Main", { screen: "Profile" });
  }

  // ---- viewfinder content ------------------------------------------------
  let viewfinder: React.ReactNode;
  if (!permission) {
    viewfinder = <ActivityIndicator color="#fff" />;
  } else if (!permission.granted) {
    viewfinder = (
      <View style={styles.permBox}>
        <Text style={styles.permText}>Groove needs your camera to snap your habits.</Text>
        <Pressable style={styles.permButton} onPress={requestPermission}>
          <Text style={styles.permButtonText}>Allow camera</Text>
        </Pressable>
      </View>
    );
  } else if (photoUri) {
    viewfinder = (
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={startEditing}
        accessibilityLabel="Add text to photo"
      >
        <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} />
      </Pressable>
    );
  } else if (systemCamera || !CameraLib) {
    viewfinder = (
      <Pressable style={styles.permBox} onPress={snap}>
        <Feather name="camera" size={36} color={C.textOnNeutral} />
        <Text style={styles.permText}>Tap the shutter to take a snap</Text>
      </Pressable>
    );
  } else if (isFocused) {
    const LiveCamera = CameraLib.CameraView;
    viewfinder = (
      <LiveCamera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        // `flash` only fires the strobe at the moment of capture — it does
        // nothing while framing, which reads as "the flash doesn't work".
        // `enableTorch` turns on a continuous light so toggling it is
        // immediately visible, and the capture itself is already well-lit.
        flash={flashOn ? "on" : "off"}
        enableTorch={flashOn}
        zoom={0}
        selectedLens={zoomIdx === 1 ? ultraWideLens?.deviceType : undefined}
        onAvailableLensesChanged={(e) => setLenses(e.lenses)}
        mirror={facing === "front"}
        onCameraReady={() => setCameraReady(true)}
        onMountError={() => setSystemCamera(true)}
      />
    );
  }

  const canSend = !!photoUri && !!habitId;
  const habitDimmed = routines.length > 0 && !routineId && !habitId;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      {/* Camera screen */}
      <View style={[styles.viewfinder, { width: size, height: size, borderRadius: size * 0.15 }]}>
        {viewfinder}

        {!photoUri && !systemCamera && permission?.granted && (
          <View style={styles.lensRow} pointerEvents="box-none">
            <Pressable
              style={styles.lensBtn}
              onPress={() => setFlashOn((f) => !f)}
              accessibilityLabel={flashOn ? "Flash on" : "Flash off"}
              hitSlop={8}
            >
              <Feather name={flashOn ? "zap" : "zap-off"} size={20} color={flashOn ? C.brand : "#FFFFFF"} />
            </Pressable>
            <Pressable
              style={styles.lensBtn}
              onPress={() => setZoomIdx((i) => (i + 1) % ZOOM_STEPS.length)}
              accessibilityLabel="Zoom"
              hitSlop={8}
            >
              <Text style={styles.lensText}>{ZOOM_STEPS[zoomIdx].label}</Text>
            </Pressable>
          </View>
        )}

        {/* story text */}
        {photoUri && !editingText && !!caption && (
          <DraggableCaption
            text={caption}
            pos={captionPos}
            box={size}
            onMove={setCaptionPos}
            onTap={startEditing}
          />
        )}
        {photoUri && !editingText && !caption && (
          <Pressable style={styles.addTextHint} onPress={startEditing}>
            <Feather name="type" size={14} color={C.textOnNeutral} />
            <Text style={styles.addTextHintText}>Tap to add text</Text>
          </Pressable>
        )}
        {editingText && (
          <View style={styles.editScrim}>
            <Pressable style={styles.doneBtn} onPress={finishEditing} hitSlop={8}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              autoFocus
              multiline
              maxLength={80}
              placeholder="did yoga"
              placeholderTextColor="rgba(255,253,248,0.5)"
              style={styles.editInput}
              submitBehavior="blurAndSubmit"
              returnKeyType="done"
              onSubmitEditing={finishEditing}
              onBlur={finishEditing}
              selectionColor={C.brand}
            />
          </View>
        )}

        {sentToast && (
          <View style={styles.toast}>
            <Text style={styles.toastText}>Sent ✓</Text>
          </View>
        )}
      </View>

      {/* selectBarGroup */}
      <View style={[styles.selectGroup, { width: barWidth }]}>
        <SelectBar
          label="Routine"
          position="top"
          active={!!routine}
          chip={routine ? { text: routine.name, icon: "sunrise" } : null}
          onPress={() => setSheet("routine")}
        />
        <SelectBar
          label="Habit"
          position="bottom"
          active={!!habit}
          dimmed={habitDimmed}
          chip={habit ? { text: habit.name, emoji: habit.emoji ?? "🔥" } : null}
          onPress={() => setSheet("habit")}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {/* RE-Camera stack */}
      <View style={styles.controls}>
        <Pressable
          style={styles.sideBtn}
          onPress={() => {
            setError(null);
            if (photoUri) resetShot();
            setRoutineId(null);
            setHabitId(null);
          }}
          accessibilityLabel={photoUri ? "Discard photo" : "Clear selection"}
        >
          <Feather name="x" size={32} color={C.text} />
        </Pressable>

        {photoUri ? (
          <Pressable
            style={[styles.bigBtn, canSend ? styles.sendOn : styles.sendOff]}
            onPress={post}
            disabled={posting}
            accessibilityLabel="Send snap"
          >
            {posting ? (
              <ActivityIndicator color={C.textOnBrand} />
            ) : (
              <Feather name="send" size={44} color={canSend ? C.textOnBrand : C.bgSecondary} style={{ marginLeft: -4, marginTop: 4 }} />
            )}
          </Pressable>
        ) : (
          <Pressable
            style={styles.shutterOuter}
            onPress={snap}
            disabled={!permission?.granted || (!systemCamera && !cameraReady) || capturing}
            accessibilityLabel="Take photo"
          >
            <View style={[styles.shutterInner, capturing && { opacity: 0.6 }]} />
          </Pressable>
        )}

        <Pressable
          style={[styles.sideBtn, (photoUri || systemCamera) && { opacity: 0.4 }]}
          disabled={!!photoUri || systemCamera}
          onPress={() => {
            setCameraReady(false);
            setFacing((f) => (f === "back" ? "front" : "back"));
          }}
          accessibilityLabel="Flip camera"
        >
          <Feather name="refresh-cw" size={30} color={C.text} />
        </Pressable>
      </View>

      <BottomNav active="snap" onPress={onNav} />

      <ChooserSheet
        visible={sheet === "routine"}
        title="Choose a routine"
        options={routines.map((r) => ({ id: r.id, label: r.name, icon: "sunrise" as const }))}
        selectedId={routineId}
        emptyText="No routines yet — group your habits into one."
        onSelect={(id) => {
          const next = id === routineId ? null : id;
          setRoutineId(next);
          if (next && habit && habit.routine_id !== next) setHabitId(null);
          setSheet(next ? "habit" : null);
        }}
        onAddNew={() => {
          setSheet(null);
          navigation.navigate("EditRoutine", { fromCamera: true });
        }}
        onClose={() => setSheet(null)}
      />
      <ChooserSheet
        visible={sheet === "habit"}
        title="Choose a habit"
        options={habitOptions.map((h) => ({ id: h.id, label: h.name, emoji: h.emoji ?? "🔥" }))}
        selectedId={habitId}
        emptyText={routine ? `No habits in ${routine.name} yet.` : "No habits yet."}
        onSelect={(id) => {
          const next = id === habitId ? null : id;
          setHabitId(next);
          if (next) {
            const h = habits.find((x) => x.id === next);
            if (h?.routine_id && !routineId) setRoutineId(h.routine_id);
          }
          setError(null);
          setSheet(null);
        }}
        onAddNew={() => {
          setSheet(null);
          navigation.navigate("CreateHabit", routineId ? { routineId } : undefined);
        }}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

function SelectBar({
  label,
  position,
  active,
  dimmed,
  chip,
  onPress,
}: {
  label: string;
  position: "top" | "bottom";
  active: boolean;
  dimmed?: boolean;
  chip: { text: string; emoji?: string; icon?: keyof typeof Feather.glyphMap } | null;
  onPress: () => void;
}) {
  const color = dimmed ? C.textTertiary : C.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${chip?.text ?? "choose"}`}
      style={[
        styles.selectBar,
        position === "top" ? styles.selectTop : styles.selectBottom,
        active && { backgroundColor: C.brand },
      ]}
    >
      <Text style={[styles.selectLabel, { color }]}>{label}</Text>
      <View style={styles.selectRight}>
        {chip ? (
          <View style={styles.selectChip}>
            {chip.emoji ? (
              <Text style={{ fontSize: 14 }}>{chip.emoji}</Text>
            ) : chip.icon ? (
              <Feather name={chip.icon} size={16} color={C.textOnBrand} />
            ) : null}
            <Text style={styles.selectChipText} numberOfLines={1}>
              {chip.text}
            </Text>
          </View>
        ) : (
          <View style={styles.chooseBtn}>
            <Text style={[styles.chooseText, { color }]}>Choose</Text>
          </View>
        )}
        <Feather name="chevron-right" size={24} color={active ? C.neutral : dimmed ? C.textTertiary : C.textSecondary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg, alignItems: "center" },
  viewfinder: {
    overflow: "hidden",
    backgroundColor: "#3F3E3C",
    alignItems: "center",
    justifyContent: "center",
  },
  lensRow: {
    position: "absolute",
    top: 24,
    left: 24,
    right: 24,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  lensBtn: {
    width: 36,
    height: 36,
    borderRadius: 32,
    backgroundColor: "rgba(249,246,239,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  lensText: { fontFamily: F.bodyStrong, fontSize: 12, color: "#FFFFFF", letterSpacing: -0.024 },
  permBox: { padding: 24, alignItems: "center", gap: 14 },
  permText: { fontFamily: F.body, color: "#EEE", textAlign: "center", fontSize: 15 },
  permButton: { backgroundColor: C.brand, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 20 },
  permButtonText: { fontFamily: F.bodyStrong, color: C.textOnBrand },
  addTextHint: {
    position: "absolute",
    bottom: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: "rgba(57,55,53,0.35)",
  },
  addTextHintText: { fontFamily: F.body, fontSize: 14, color: C.textOnNeutral },
  editScrim: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: "rgba(28,27,25,0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  doneBtn: {
    position: "absolute",
    top: 22,
    right: 22,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: C.brand,
  },
  doneText: { fontFamily: F.bodyStrong, fontSize: 14, color: C.textOnBrand },
  editInput: {
    fontFamily: F.bodyStrong,
    fontSize: 26,
    lineHeight: 32,
    color: C.textOnNeutral,
    textAlign: "center",
    alignSelf: "stretch",
    maxHeight: "70%",
  },
  toast: {
    position: "absolute",
    top: 24,
    backgroundColor: C.brand,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  toastText: { fontFamily: F.bodyStrong, color: C.textOnBrand },
  selectGroup: { marginTop: 16 },
  selectBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 24,
    paddingRight: 20,
    height: 64,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    overflow: "hidden",
  },
  selectTop: { borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  selectBottom: { borderBottomLeftRadius: 32, borderBottomRightRadius: 32, marginTop: -1 },
  selectLabel: { fontFamily: F.bodyStrong, fontSize: 16 },
  selectRight: { flexDirection: "row", alignItems: "center", flexShrink: 1, marginLeft: 12 },
  chooseBtn: { minWidth: 96, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" },
  chooseText: { fontFamily: F.body, fontSize: 16, lineHeight: 16 },
  selectChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 96,
    maxWidth: 200,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: "#DEE115",
    backgroundColor: C.brandTertiary,
    marginRight: 4,
  },
  selectChipText: { fontFamily: F.body, fontSize: 16, lineHeight: 18, color: C.textOnBrand, flexShrink: 1 },
  error: { fontFamily: F.body, color: "#C0392B", marginTop: 8, paddingHorizontal: 24, textAlign: "center" },
  controls: {
    marginTop: 28,
    height: 96,
    alignSelf: "stretch",
    paddingHorizontal: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sideBtn: {
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterOuter: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 4,
    borderColor: C.neutral,
    backgroundColor: C.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: { width: 80, height: 80, borderRadius: 40, backgroundColor: C.neutral },
  bigBtn: { width: 96, height: 96, borderRadius: 48, alignItems: "center", justifyContent: "center" },
  sendOn: { backgroundColor: C.brand, borderWidth: 4, borderColor: C.brand },
  sendOff: { backgroundColor: C.disabled },
});
