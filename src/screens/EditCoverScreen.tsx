import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../lib/supabase";
import { C, F } from "../ui/theme";

// "Edit cover" — opened from the Profile screen's ⋮ menu. Picks a photo from
// the library and stores it at habit-photos/{uid}/cover.jpg (same private
// bucket + per-user-folder RLS as snaps, see supabase/schema.sql "Storage
// security"), then points users.cover_url at that path. ProfileScreen
// prefers cover_url over the latest snap as the backdrop once it's set.

export default function EditCoverScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.7,
    });
    if (!result.canceled) setUri(result.assets[0].uri);
  }

  async function save() {
    if (!uri) return;
    setSaving(true);
    setError(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in.");

      const response = await fetch(uri);
      const blob = await response.arrayBuffer();
      const path = `${uid}/cover.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("habit-photos")
        .upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (uploadError) throw uploadError;

      const { error: updateError } = await supabase
        .from("users")
        .update({ cover_url: path })
        .eq("id", uid);
      if (updateError) throw updateError;

      navigation.goBack();
    } catch (e: any) {
      setError(e.message ?? "Couldn't save your cover photo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Text style={styles.headerAction}>Cancel</Text>
        </Pressable>
        <Text style={styles.title}>Edit cover</Text>
        <Pressable onPress={save} disabled={saving || !uri} hitSlop={8}>
          {saving ? (
            <ActivityIndicator color={C.text} />
          ) : (
            <Text style={[styles.headerAction, styles.save, !uri && { opacity: 0.4 }]}>Save</Text>
          )}
        </Pressable>
      </View>

      <Pressable style={styles.preview} onPress={pick}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <Text style={styles.hint}>Tap to choose a cover photo</Text>
        )}
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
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
  title: { fontFamily: F.subheading, fontSize: 18, color: C.text },
  headerAction: { fontFamily: F.body, fontSize: 16, color: C.textSecondary },
  save: { fontFamily: F.bodyStrong, color: C.text },
  preview: {
    margin: 20,
    height: 180,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  hint: { fontFamily: F.body, color: C.textTertiary, fontSize: 15 },
  error: { fontFamily: F.body, color: "#C0392B", marginHorizontal: 20 },
});
