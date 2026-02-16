// components/dashboard/overview/TaskList.tsx
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Card from "./Card";
import EmptyState from "./EmptyState";

export type Task = {
  id: string;
  title: string;
  project?: string | null;
  dueAt?: string | null; // ISO
  completed?: boolean;
};

type Props = { tasks: Task[] };

const GAP = 10;
const VISIBLE_ROWS = 3;
// rough row height estimate based on your styles (title + meta + padding)
const ROW_EST_HEIGHT = 66;
const MAX_LIST_HEIGHT = VISIBLE_ROWS * ROW_EST_HEIGHT + (VISIBLE_ROWS - 1) * GAP;

export default function TaskList({ tasks }: Props) {
  return (
    <Card title="Tasks">
      {tasks.length === 0 ? (
        <EmptyState message="There are no tasks available" dimmed />
      ) : (
        <ScrollView
          style={{ maxHeight: MAX_LIST_HEIGHT }}
          contentContainerStyle={{ gap: GAP }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {tasks.map((t) => (
            <View key={t.id} style={styles.item}>
              <View style={styles.dot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t.title}</Text>
                <Text style={styles.meta}>
                  {t.project ? `${t.project} • ` : ""}
                  {t.dueAt ? formatDue(t.dueAt) : "No due date"}
                </Text>
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{t.project ? "Task" : "Todo"}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </Card>
  );
}

function formatDue(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const styles = StyleSheet.create({
  item: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#50C878" },
  title: { color: "#E8ECEF", fontWeight: "700", fontSize: 15 },
  meta: { color: "#AEB7BF", marginTop: 2, fontSize: 12 },
  badge: {
    backgroundColor: "#171A1D",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  badgeText: { color: "#E8ECEF", fontSize: 12, fontWeight: "600" },
});
