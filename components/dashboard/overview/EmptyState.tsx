// components\dashboard\overview\EmptyState.tsx
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = {
  message: string;
  actionLabel?: string;
  onActionPress?: () => void;
  dimmed?: boolean;
};

export default function EmptyState({ message, actionLabel, onActionPress, dimmed }: Props) {
  return (
    <View style={[styles.empty, dimmed && { backgroundColor: "rgba(255,255,255,0.02)", borderRadius: 8 }]}>
      <Text style={styles.text}>{message}</Text>
      {!!actionLabel && onActionPress && (
        <TouchableOpacity style={styles.btn} onPress={onActionPress}>
          <Text style={styles.btnText}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    paddingHorizontal: 12,
  },
  text: { color: "#9AA4AE", fontSize: 14, textAlign: "center" },
  btn: {
    marginTop: 12,
    backgroundColor: "#245C49",
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  btnText: { color: "white", fontWeight: "600" },
});
