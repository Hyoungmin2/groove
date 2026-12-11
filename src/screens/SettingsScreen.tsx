import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { supabase } from "../lib/supabase";
import { C, F } from "../ui/theme";

// "Settings" — opened from the Profile screen's ⋮ menu. Minimal for now
// (account + sign out); grows as more account-level settings are needed.

export default function SettingsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      setEmail(data.user?.email ?? null);
    })();
  }, []);

  function confirmSignOut() {
    Alert.alert("Sign out?", undefined, [
      { text: "Sign out", style: "destructive", onPress: () => supabase.auth.signOut() },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Text style={styles.headerAction}>Done</Text>
        </Pressable>
        <Text style={styles.title}>Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Account</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Email</Text>
          <Text style={styles.rowValue} numberOfLines={1}>
            {email ?? "…"}
          </Text>
        </View>
      </View>

      <Pressable style={styles.signOutBtn} onPress={confirmSignOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>

      <Text style={styles.version}>Groove {Constants.expoConfig?.version ?? ""}</Text>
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
  headerAction: { fontFamily: F.body, fontSize: 16, color: C.textSecondary, width: 40 },
  section: { padding: 20, gap: 8 },
  sectionLabel: { fontFamily: F.body, fontSize: 13, color: C.textTertiary, textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
  },
  rowLabel: { fontFamily: F.body, fontSize: 16, color: C.text },
  rowValue: { fontFamily: F.body, fontSize: 15, color: C.textSecondary, flexShrink: 1, marginLeft: 12 },
  signOutBtn: {
    marginHorizontal: 20,
    marginTop: 8,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#C0392B",
  },
  signOutText: { fontFamily: F.bodyStrong, fontSize: 16, color: "#C0392B" },
  version: { fontFamily: F.body, fontSize: 12, color: C.textTertiary, textAlign: "center", marginTop: 24 },
});
