import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = {
  rangeLabel: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
};

export default function CalendarControls({ rangeLabel, onPrev, onNext, onToday }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.range}>{rangeLabel}</Text>
      <TouchableOpacity style={styles.ghostBtn} onPress={onToday}>
        <Text style={styles.ghostText}>Today</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.iconBtn} onPress={onPrev} accessibilityLabel="Previous week">
        <Text style={styles.iconTxt}>‹</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.iconBtn} onPress={onNext} accessibilityLabel="Next week">
        <Text style={styles.iconTxt}>›</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  range: { color: "#9AA4AE", marginRight: 6, fontSize: 13 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.10)",
  },
  iconTxt: { color: "#E8ECEF", fontSize: 18, lineHeight: 18 },
  ghostBtn: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)",
  },
  ghostText: { color: "#E8ECEF", fontWeight: "700" },
});
