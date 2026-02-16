import React from "react";
import { StyleSheet, Text, TouchableOpacity, ViewStyle } from "react-native";

type Props = {
  label?: string;
  onPress: () => void;
  position?: "bottom-left" | "bottom-right";
  style?: ViewStyle;
};

export default function FAB({ label = "Create", onPress, position = "bottom-right", style }: Props) {
  const posStyles =
    position === "bottom-left"
      ? { left: 16, bottom: 16 }
      : { right: 16, bottom: 16 };

  return (
    <TouchableOpacity onPress={onPress} style={[styles.fab, posStyles as any, style]}>
      <Text style={styles.plus}>＋</Text>
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "fixed", // web-first; change to 'absolute' for native
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#245C49",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 999,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    zIndex: 50,
  },
  plus: { color: "white", fontSize: 18, lineHeight: 18 },
  label: { color: "white", fontWeight: "700" },
});
