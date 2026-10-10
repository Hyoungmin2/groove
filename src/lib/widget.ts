import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Directory, File } from "expo-file-system";
import { supabase } from "./supabase";
import { getSignedPhotoUrls } from "./photos";
import type { FriendSnapProps } from "../widgets/FriendSnapWidget";

// Keeps the iOS home-screen widget (src/widgets/FriendSnapWidget.tsx) showing
// the newest snap from someone you follow.
//
// The widget itself can't hit the network, so the APP does the work: find the
// latest friend habit_log -> download the photo into the App Group folder the
// widget can read -> updateSnapshot(). Called on app start / foreground and
// after the feed loads (see RootNavigator + HomeFeedScreen).
//
// Expo Go and Android don't have the native widget module, so everything here
// is a silent no-op there.

type WidgetModule = {
  widget: { updateSnapshot(p: FriendSnapProps): void };
  widgetsDirectory: string;
};

let cached: WidgetModule | null | undefined;

function loadWidget(): WidgetModule | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS !== "ios") return cached;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return cached; // Expo Go
  try {
    // Lazy require: importing these in Expo Go throws (native module missing).
    // Requiring the widget file also registers its layout with the extension.
    const widget = require("../widgets/FriendSnapWidget").default;
    const { widgetsDirectory } = require("expo-widgets");
    if (widget && widgetsDirectory) cached = { widget, widgetsDirectory };
  } catch (e) {
    console.log("[widget] not available:", (e as Error).message);
  }
  return cached;
}

let lastLogId: string | null = null;
let inFlight: Promise<void> | null = null;

export function refreshFriendWidget(): Promise<void> {
  if (!loadWidget()) return Promise.resolve();
  if (!inFlight) inFlight = doRefresh().finally(() => (inFlight = null));
  return inFlight;
}

async function doRefresh() {
  const mod = loadWidget()!;
  try {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) {
      lastLogId = null;
      mod.widget.updateSnapshot({});
      return;
    }

    // RLS already limits habit_logs to self + people you follow; drop self.
    const { data, error } = await supabase
      .from("habit_logs")
      .select("id, photo_url, logged_at, habit:habits(name, emoji), user:users(username)")
      .neq("user_id", uid)
      .order("logged_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;

    if (!data) {
      lastLogId = null;
      mod.widget.updateSnapshot({});
      return;
    }
    if (data.id === lastLogId) return; // already showing this one

    const row = data as any;
    const urls = await getSignedPhotoUrls([row.photo_url]);
    const signed = urls[row.photo_url];
    if (!signed) throw new Error("no signed URL for widget photo");

    // One file per log id so iOS never shows a stale cached image; clear old ones.
    const dir = mod.widgetsDirectory.endsWith("/") ? mod.widgetsDirectory : mod.widgetsDirectory + "/";
    const dest = new File(dir + `snap-${row.id}.jpg`);
    if (!dest.exists) {
      await File.downloadFileAsync(signed, dest);
    }
    cleanupOld(dir, dest.uri);

    const habit = row.habit ? `${row.habit.emoji ?? ""} ${row.habit.name}`.trim() : undefined;
    mod.widget.updateSnapshot({
      imagePath: dest.uri,
      username: row.user?.username,
      habit,
      postedAt: new Date(row.logged_at).getTime(),
    });
    lastLogId = row.id;
  } catch (e) {
    console.log("[widget] refresh failed:", (e as Error).message);
  }
}

function cleanupOld(dir: string, keepUri: string) {
  try {
    const d = new Directory(dir);
    for (const item of d.list()) {
      if (item instanceof File && item.name.startsWith("snap-") && item.uri !== keepUri) {
        item.delete();
      }
    }
  } catch {}
}

// Exposed for tests / sign-out.
export function clearFriendWidget() {
  const mod = loadWidget();
  lastLogId = null;
  mod?.widget.updateSnapshot({});
}
