import React from "react";
import { StyleSheet, Text, View } from "react-native";
import ProgressBar from "../../ui/ProgressBar";

export type Project = {
  id: string;
  name: string;
  description?: string | null;
  progress: number; // 0..1
  visibility: "public" | "private";
  createdAt: number; // ts
  updatedAt: number; // ts
};

export default function ProjectCard({ project }: { project: Project }) {
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.dot(project.visibility)} />
        <Text style={styles.name}>{project.name}</Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.badge}>{project.visibility.toUpperCase()}</Text>
      </View>
      {!!project.description && (
        <Text numberOfLines={3} style={styles.desc}>
          {project.description}
        </Text>
      )}
      <View style={{ height: 8 }} />
      <ProgressBar progress={project.progress} />
      <Text style={styles.meta}>
        Updated {timeAgo(project.updatedAt)} • Created {new Date(project.createdAt).toLocaleDateString()}
      </Text>
    </View>
  );
}

function timeAgo(ts: number) {
  const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    gap: 8,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: (vis: "public" | "private") => ({
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: vis === "public" ? "#7DD97C" : "#FFB84D",
  }),
  name: { color: "#E8ECEF", fontWeight: "700", fontSize: 16 },
  badge: {
    color: "#B9C2CA",
    fontSize: 12,
    backgroundColor: "#171A1D",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  desc: { color: "#C8D0D6" },
  meta: { color: "#9AA4AE", fontSize: 12, marginTop: 6 },
});
