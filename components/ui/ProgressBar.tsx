import React from "react";
import { StyleSheet, View } from "react-native";

export default function ProgressBar({ progress }: { progress: number }) {
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <View style={styles.wrap}>
      <View style={[styles.fill, { width: `${pct * 100}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 10,
    backgroundColor: "#2A2F34",
    borderRadius: 6,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  fill: {
    height: "100%",
    backgroundColor: "#63E6BE",
  },
});
