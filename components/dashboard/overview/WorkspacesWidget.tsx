// components/dashboard/overview/WorkspacesWidget.tsx
import { Link } from "expo-router";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Card from "./Card";
import EmptyState from "./EmptyState";

export type Workspace = {
  id: string;
  kind: "project" | "group";
  name: string;
  description?: string | null;
};

type Props = { workspaces: Workspace[] };

export default function WorkspacesWidget({ workspaces }: Props) {
  return (
    <Card title="Workspaces">
      {workspaces.length === 0 ? (
        <EmptyState message="You currently aren't part of any communities" />
      ) : (
        <View style={styles.grid}>
          {workspaces.map((w) => (
            <Link
              key={`${w.kind}:${w.id}`}
              href={
                w.kind === "project"
                  ? ({ pathname: "/project/[projectId]", params: { projectId: w.id } } as any)
                  : ({ pathname: "/group/[groupId]", params: { groupId: w.id } } as any)
              }
              asChild
            >
              <TouchableOpacity style={styles.tile}>
                <View style={styles.row}>
                  <Text style={styles.tileTitle} numberOfLines={1}>
                    {w.name}
                  </Text>
                  <View style={styles.pill}>
                    <Text style={styles.pillText}>{w.kind === "project" ? "Project" : "Group"}</Text>
                  </View>
                </View>

                {!!w.description && (
                  <Text numberOfLines={2} style={styles.tileDesc}>
                    {w.description}
                  </Text>
                )}
              </TouchableOpacity>
            </Link>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 16,
    width: "48%",
    minHeight: 100,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    gap: 8,
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  tileTitle: { color: "#E8ECEF", fontWeight: "700", flex: 1 },
  tileDesc: { color: "#AEB7BF", fontSize: 12 },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#171A1D",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  pillText: { color: "#9AA4AE", fontSize: 10, fontWeight: "800" },
});
