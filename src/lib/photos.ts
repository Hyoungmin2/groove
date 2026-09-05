import { supabase } from "./supabase";

const BUCKET = "habit-photos";
const DEFAULT_EXPIRES_IN = 60 * 60; // 1 hour

// The habit-photos bucket is private (see supabase/schema.sql — "Storage
// security" section). habit_logs.photo_url stores a storage PATH like
// "<uid>/171234.jpg", not a public URL, so every screen that shows a photo
// needs a short-lived signed URL instead of just using photo_url directly.
// This batches all the paths on a screen into one request instead of one
// round trip per photo.
export async function getSignedPhotoUrls(
  paths: string[],
  expiresIn: number = DEFAULT_EXPIRES_IN
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (unique.length === 0) return {};

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(unique, expiresIn);

  if (error) {
    console.log("[photos] createSignedUrls error:", error.message);
    return {};
  }

  const map: Record<string, string> = {};
  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl) map[entry.path] = entry.signedUrl;
  }
  return map;
}
