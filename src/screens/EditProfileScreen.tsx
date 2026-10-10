import { useEffect, useState } from "react";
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

// "Edit profile" — opened from the Profile screen's Edit button / "+ Add a bio".
// Writes to public.users (RLS: you can only update your own row). The bio
// column comes from supabase/migrations/003_profile_bio.sql.

const BIO_MAX = 150;

const C = {
  bg: "#FFFDF8",
  field: "#F9F6EF",
  border: "#DDDAD4",
  text: "#393735",
  textSecondary: "#706D6A",
  textTertiary: "#A6A39F",
  brand: "#EFF621",
  brandBorder: "#F0F573",
  brandText: "#2A2B04",
};

export default function EditProfileScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [bio, setBio] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return;
      const { data } = await supabase
        .from("users")
        .select("first_name, last_name, bio")
        .eq("id", uid)
        .single();
      setFirstName(data?.first_name ?? "");
      setLastName(data?.last_name ?? "");
      setBio(data?.bio ?? "");
      setLoading(false);
    })();
  }, []);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in.");
      const { error } = await supabase
        .from("users")
        .update({
          first_name: firstName.trim() || null,
          last_name: lastName.trim() || null,
          bio: bio.trim() || null,
        })
        .eq("id", uid);
      if (error) throw error;
      navigation.goBack();
    } catch (e: any) {
      setError(e.message ?? "Couldn't save your profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.header, { paddingTop: Platform.OS === "ios" ? 16 : insets.top + 12 }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Text style={styles.headerAction}>Cancel</Text>
        </Pressable>
        <Text style={styles.title}>Edit profile</Text>
        <Pressable onPress={save} disabled={saving || loading} hitSlop={8}>
          {saving ? (
            <ActivityIndicator color={C.text} />
          ) : (
            <Text style={[styles.headerAction, styles.save]}>Save</Text>
          )}
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={C.text} />
      ) : (
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <View style={styles.row}>
            <Field label="First name" style={{ flex: 1 }}>
              <TextInput
                style={styles.input}
                value={firstName}
                onChangeText={setFirstName}
                placeholder="First name"
                placeholderTextColor={C.textTertiary}
              />
            </Field>
            <Field label="Last name" style={{ flex: 1 }}>
              <TextInput
                style={styles.input}
                value={lastName}
                onChangeText={setLastName}
                placeholder="Last name"
                placeholderTextColor={C.textTertiary}
              />
            </Field>
          </View>

          <Field label="Bio">
            <TextInput
              style={[styles.input, styles.bioInput]}
              value={bio}
              onChangeText={(t) => setBio(t.slice(0, BIO_MAX))}
              placeholder="Welcome to my healthy journal :)"
              placeholderTextColor={C.textTertiary}
              multiline
              maxLength={BIO_MAX}
              autoFocus
            />
            <Text style={styles.counter}>
              {bio.length}/{BIO_MAX}
            </Text>
          </Field>

          {error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: any }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      <Text style={styles.label}>{label}</Text>
      {children}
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
  title: { fontFamily: "AveriaSerifLibre_700Bold", fontSize: 18, color: C.text },
  headerAction: { fontFamily: "Archivo_400Regular", fontSize: 16, color: C.textSecondary },
  save: { fontFamily: "Archivo_600SemiBold", color: C.text },
  form: { padding: 20, gap: 18 },
  row: { flexDirection: "row", gap: 12 },
  label: { fontFamily: "Archivo_600SemiBold", fontSize: 14, color: C.textSecondary },
  input: {
    backgroundColor: C.field,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: "Archivo_400Regular",
    fontSize: 16,
    color: C.text,
  },
  bioInput: { minHeight: 96, textAlignVertical: "top" },
  counter: { alignSelf: "flex-end", fontFamily: "Archivo_400Regular", fontSize: 12, color: C.textTertiary },
  error: { color: "#C0392B", fontFamily: "Archivo_400Regular" },
});
