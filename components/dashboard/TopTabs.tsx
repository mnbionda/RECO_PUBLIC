import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

type Tab = { key: string; label: string };
type Props = {
  tabs: Tab[];
  active: string;
  onChange: (key: string) => void;
};

export default function TopTabs({ tabs, active, onChange }: Props) {
  const { width } = useWindowDimensions();
  const compact = width < 360;

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={styles.scrollContent}
        style={{ flexGrow: 0, flexShrink: 0 }}
      >
        {tabs.map((t) => {
          const selected = t.key === active;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => onChange(t.key)}
              activeOpacity={0.85}
              style={[
                styles.tab,
                compact && styles.tabCompact,
                selected && styles.tabActive,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  compact && styles.labelCompact,
                  selected && styles.labelActive,
                ]}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    maxWidth: "100%",
  },

  // ✅ Right-align when it fits, scroll when it doesn't
  scrollContent: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    minWidth: "100%",
  },

  tab: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#1A1F22",
  },
  tabCompact: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
  },

  tabActive: {
    backgroundColor: "#2A3237",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },

  label: { color: "#AEB7BF", fontWeight: "700" },
  labelCompact: { fontSize: 12 },
  labelActive: { color: "#E8ECEF" },
});
