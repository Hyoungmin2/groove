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
  if (cached !== undefined) {
    console.log("[widget] loadWidget: returning cached value, is null?", cached === null);
    return cached;
  }
  cached = null;
  if (Platform.OS !== "ios") {
    console.log("[widget] loadWidget: not iOS, Platform.OS =", Platform.OS);
    return cached;
  }
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    console.log("[widget] loadWidget: running in Expo Go (StoreClient)");
    return cached; // Expo Go
  }
  try {
    // Lazy require: importing these in Expo Go throws (native module missing).
    // Requiring the widget file also registers its layout with the extension.
    const widget = require("../widgets/FriendSnapWidget").default;
    const { widgetsDirectory } = require("expo-widgets");
    console.log("[widget] loadWidget: widget truthy?", !!widget, "widgetsDirectory:", widgetsDirectory);
    if (widget && widgetsDirectory) cached = { widget, widgetsDirectory };
  } catch (e) {
    console.log("[widget] not available:", (e as Error).message, (e as Error).stack);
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
    console.log("[widget] latest id:", data.id, "lastLogId:", lastLogId);
    if (data.id === lastLogId) return; // already showing this one

    const row = data as any;
    const urls = await getSignedPhotoUrls([row.photo_url]);
    const signed = urls[row.photo_url];
    if (!signed) throw new Error("no signed URL for widget photo");

    // One file per log id so iOS never shows a stale cached image; clear old ones.
    const dir = mod.widgetsDirectory.endsWith("/") ? mod.widgetsDirectory : mod.widgetsDirectory + "/";
    const canonicalPath = dir + `snap-${row.id}.jpg`;
    // Our own main-app process can't reliably read .exists/.size back through
    // the /private/var/... form expo-widgets reports (comes back as 0 even
    // right after a successful write). Reading/writing through the /var/...
    // symlink form works fine here, so use it for our own bookkeeping.
    // BUT the widget *extension* runs as a separate process with its own
    // sandbox, and its native Image view reads the file with
    // `Data(contentsOf:)` using whatever path string we hand it — that needs
    // the canonical /private/var/... path to succeed (the /var/... form
    // reads as empty there), so updateSnapshot() always gets canonicalPath,
    // never dest.uri.
    const safeDir = dir.replace("file:///private/var/", "file:///var/");
    const dest = new File(safeDir + `snap-${row.id}.jpg`);
    // Re-download if missing OR if a previous attempt left a zero-byte/corrupt
    // file behind (e.g. an interrupted download never threw, so !dest.exists
    // alone would wrongly treat it as already-downloaded forever).
    if (!dest.exists || dest.size === 0) {
      if (dest.exists) dest.delete();
      await File.downloadFileAsync(signed, dest);
    }
    console.log("[widget] final dest.uri:", dest.uri, "size:", dest.size, "exists:", dest.exists);
    try {
      const buf = await dest.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const head = Array.from(bytes.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
      const tail = Array.from(bytes.slice(-2)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
      console.log("[widget] byte check - length:", bytes.length, "head:", head, "tail:", tail);
    } catch (e) {
      console.log("[widget] byte check failed:", (e as Error).message);
    }
    cleanupOld(dir, dest.name);

    const habit = row.habit ? `${row.habit.emoji ?? ""} ${row.habit.name}`.trim() : undefined;
    console.log("[widget] calling updateSnapshot with imagePath:", canonicalPath);
    mod.widget.updateSnapshot({
      imagePath: canonicalPath,
      username: row.user?.username,
      habit,
      postedAt: new Date(row.logged_at).getTime(),
    });
    lastLogId = row.id;
  } catch (e) {
    console.log("[widget] refresh failed:", (e as Error).message);
  }
}

function cleanupOld(dir: string, keepName: string) {
  try {
    const d = new Directory(dir);
    for (const item of d.list()) {
      if (item instanceof File && item.name.startsWith("snap-") && item.name !== keepName) {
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
