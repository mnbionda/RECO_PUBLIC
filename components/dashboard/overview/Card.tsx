// components\dashboard\overview\Card.tsx
import React, { ReactNode } from "react";
import { StyleSheet, Text, View, ViewStyle } from "react-native";

type Props = {
  title: string;
  children: ReactNode;
  style?: ViewStyle;
};

export default function Card({ title, children, style }: Props) {
  return (
    <View style={[styles.card, style]}>
      <Text style={styles.title}>{title}</Text>
      <View style={{ height: 12 }} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  title: {
    color: "#E8ECEF",
    fontSize: 18,
    fontWeight: "700",
  },
});
