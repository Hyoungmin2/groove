import { Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "../ui/theme";

// Figma "BottomNavigation" (node 3863:16753): a floating pill with three
// icon buttons — feed (globe), snap (camera), profile (user). The active
// one sits in a dark rounded square.

export type NavKey = "feed" | "snap" | "profile";

const ITEMS: { key: NavKey; icon: keyof typeof Feather.glyphMap; label: string }[] = [
  { key: "feed", icon: "globe", label: "Feed" },
  { key: "snap", icon: "camera", label: "Snap" },
  { key: "profile", icon: "user", label: "Profile" },
];

export default function BottomNav({
  active,
  onPress,
  floating = true,
}: {
  active: NavKey;
  onPress: (key: NavKey) => void;
  floating?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={floating ? [styles.wrap, { bottom: Math.max(insets.bottom, 12) + 8 }] : styles.inline}
    >
      <View style={styles.pill}>
        {ITEMS.map((it) => {
          const on = it.key === active;
          return (
            <Pressable
              key={it.key}
              accessibilityRole="button"
              accessibilityLabel={it.label}
              accessibilityState={{ selected: on }}
              onPress={() => onPress(it.key)}
              style={[styles.btn, on && styles.btnOn]}
              hitSlop={4}
            >
              <Feather name={it.icon} size={24} color={on ? C.textOnNeutral : C.textSecondary} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  inline: { alignItems: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
  },
  btn: { padding: 12, borderRadius: 20 },
  btnOn: { backgroundColor: C.neutral },
});
