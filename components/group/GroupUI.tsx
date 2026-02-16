// components/group/GroupUI.tsx
import Alert from "@blazejkustra/react-native-alert";
import { Feather } from "@expo/vector-icons";
import React from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from "react-native";
export const MAX_W = 980;

export function SurfaceCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionHeader({
  title,
  right,
}: {
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {!!right && <View style={{ flexDirection: "row", gap: 8 }}>{right}</View>}
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Badge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{count}</Text>
    </View>
  );
}

export function SearchInput({
  value,
  onChangeText,
  placeholder = "Search…",
  right,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.searchWrap}>
      <Feather name="search" size={16} color="#9AA4AE" />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#9AA4AE"
        style={styles.searchInput}
      />
      {!!right && <View style={{ marginLeft: 8 }}>{right}</View>}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Feather>["name"];
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.primaryBtn, disabled && { opacity: 0.5 }]}
    >
      {!!icon && <Feather name={icon} size={16} color="white" />}
      <Text style={styles.primaryBtnText}>{label}</Text>
    </Pressable>
  );
}

export function GhostButton({
  label,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Feather>["name"];
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.ghostBtn, disabled && { opacity: 0.5 }]}
    >
      {!!icon && <Feather name={icon} size={16} color="#E8ECEF" />}
      <Text style={styles.ghostBtnText}>{label}</Text>
    </Pressable>
  );
}

/** Firestore Timestamp-ish -> ms */
export function toMs(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === "number") return ts;
  if (ts?.toMillis) return ts.toMillis();
  if (ts?.toDate) return ts.toDate().getTime();
  return 0;
}

export function formatDateTime(ts: any): string {
  const ms = toMs(ts);
  if (!ms) return "";
  return new Date(ms).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function confirmAction(message: string): Promise<boolean> {
  if (Platform.OS === "web") {
    // @ts-ignore
    return Promise.resolve(window.confirm(message));
  }
  return new Promise((resolve) => {
    // Lazy import to avoid web bundling quirks
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    Alert.alert("Confirm", message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "OK", style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1D2125",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2A3137",
  },
  sectionHeader: {
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },

  header: {
    backgroundColor: "#cfd6cf",
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  sectionTitle: { color: "#E8ECEF", fontSize: 16, fontWeight: "800" },

  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  chipActive: {
    backgroundColor: "#2A3237",
    borderColor: "rgba(255,255,255,0.14)",
  },
  chipText: { color: "#AEB7BF", fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: "#E8ECEF" },

  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: "#245C49",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "white", fontWeight: "900", fontSize: 12 },

  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  searchInput: { flex: 1, color: "#E8ECEF", fontWeight: "600" },

  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#245C49",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  primaryBtnText: { color: "white", fontWeight: "800" },

  ghostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  ghostBtnText: { color: "#E8ECEF", fontWeight: "800" },
});
