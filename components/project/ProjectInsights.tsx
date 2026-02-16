// components/project/ProjectInsights.tsx
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { TaskDoc, UID } from "../../types/firestore";

type Member = { uid: UID; name: string };

type Props = {
  tasks: TaskDoc[];
  members: Member[];
};

function pct(n: number) { return Math.round(n * 100); }

export default function ProjectInsights({ tasks, members }: Props) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.completed === true).length;
  const rate = total ? done / total : 0;

  // per-member completed (based on assignee)
  const byUid = new Map<UID, number>();
  tasks.forEach((t) => {
    if (t.completed && t.assigneeId) {
      byUid.set(t.assigneeId, (byUid.get(t.assigneeId) ?? 0) + 1);
    }
  });

  const rows = members.map((m) => ({
    uid: m.uid,
    name: m.name,
    count: byUid.get(m.uid) ?? 0,
  })).sort((a,b)=>b.count - a.count);

  const max = Math.max(1, ...rows.map(r=>r.count));

  return (
    <View style={S.wrap}>
      <Text style={S.h1}>Insights</Text>

      <View style={S.topRow}>
        <Stat label="Tasks" value={String(total)} />
        <Stat label="Completed" value={String(done)} />
        <Stat label="Completion" value={`${pct(rate)}%`} />
      </View>

      <View style={{ height: 10 }} />
      <Text style={S.h2}>Completed by member</Text>
      {rows.length === 0 ? (
        <Text style={S.muted}>No completed tasks yet.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {rows.map((r) => (
            <View key={r.uid} style={S.row}>
              <Text style={S.rowName}>{r.name}</Text>
              <View style={S.barWrap}>
                <View style={[S.bar, { width: `${(r.count / max) * 100}%` }]} />
              </View>
              <Text style={S.rowVal}>{r.count}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={S.stat}>
      <Text style={S.statLabel}>{label}</Text>
      <Text style={S.statVal}>{value}</Text>
    </View>
  );
}

const S = StyleSheet.create({
  wrap: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    padding: 16,
  },
  h1: { color: "#E8ECEF", fontWeight: "900", fontSize: 18, marginBottom: 8 },
  h2: { color: "#E8ECEF", fontWeight: "800", fontSize: 14, marginBottom: 6 },
  muted: { color: "#9AA4AE" },

  topRow: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  stat: {
    flexGrow: 1, flexBasis: 140,
    backgroundColor: "#2A2F34",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    padding: 12,
  },
  statLabel: { color: "#9AA4AE", marginBottom: 4 },
  statVal: { color: "#E8ECEF", fontWeight: "900", fontSize: 22 },

  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowName: { color: "#E8ECEF", fontWeight: "700", flex: 1 },
  barWrap: {
    flex: 1,
    height: 8,
    backgroundColor: "#2A2F34",
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    overflow: "hidden",
  },
  bar: { height: "100%", backgroundColor: "#63E6BE" },
  rowVal: { color: "#E8ECEF", width: 36, textAlign: "right" },
});
