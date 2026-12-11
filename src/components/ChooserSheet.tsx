import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, F } from "../ui/theme";

// Figma "Routine overlay" / "Habit overlay" (3832:14545 / 3832:14546):
// bottom sheet with a grab handle, a title, a divider, wrapping option
// chips and a dark "Add new" button.

export type ChooserOption = {
  id: string;
  label: string;
  emoji?: string | null;
  icon?: keyof typeof Feather.glyphMap;
};

export default function ChooserSheet({
  visible,
  title,
  options,
  selectedId,
  onSelect,
  onAddNew,
  onClose,
  emptyText,
  footer,
}: {
  visible: boolean;
  title: string;
  options: ChooserOption[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onAddNew: () => void;
  onClose: () => void;
  emptyText?: string;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 40 }]}>
        <View style={styles.handle} />
        <View style={{ gap: 16, alignSelf: "stretch" }}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.divider} />
          <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
            <View style={styles.chips}>
              {options.map((o) => {
                const on = o.id === selectedId;
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => onSelect(o.id)}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    {o.emoji ? (
                      <Text style={styles.emoji}>{o.emoji}</Text>
                    ) : o.icon ? (
                      <Feather name={o.icon} size={16} color={on ? C.textOnBrand : C.text} />
                    ) : null}
                    <Text style={[styles.chipText, on && { color: C.textOnBrand }]}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {options.length === 0 && emptyText ? (
              <Text style={styles.empty}>{emptyText}</Text>
            ) : null}
            <Pressable style={styles.addBtn} onPress={onAddNew}>
              <Feather name="plus" size={16} color={C.textOnNeutral} />
              <Text style={styles.addText}>Add new</Text>
            </Pressable>
            {footer}
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, backgroundColor: "rgba(28,27,25,0.25)" },
  sheet: {
    backgroundColor: C.bg,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    borderColor: C.border,
    paddingTop: 20,
    paddingHorizontal: 32,
    alignItems: "center",
    gap: 36,
    shadowColor: C.border,
    shadowOpacity: 1,
    shadowRadius: 25,
    shadowOffset: { width: 0, height: 0 },
  },
  handle: { width: 72, height: 4, borderRadius: 2, backgroundColor: C.textSecondary },
  title: { fontFamily: F.bodyStrong, fontSize: 16, lineHeight: 22.4, color: C.text },
  divider: { height: 1, backgroundColor: C.textTertiary, alignSelf: "stretch" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minWidth: 96,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSecondary,
  },
  chipOn: { backgroundColor: C.brandTertiary, borderColor: "#DEE115" },
  emoji: { fontSize: 14, lineHeight: 16 },
  chipText: { fontFamily: F.body, fontSize: 16, lineHeight: 16, color: C.text },
  empty: { fontFamily: F.body, fontSize: 14, color: C.textTertiary },
  addBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 32,
    backgroundColor: C.neutral,
  },
  addText: { fontFamily: F.bodyStrong, fontSize: 16, color: C.textOnNeutral },
});
