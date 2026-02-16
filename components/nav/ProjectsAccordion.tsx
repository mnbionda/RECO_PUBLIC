// components/nav/ProjectsAccordion.tsx
import { Feather } from "@expo/vector-icons";
import { Link, useRouter } from "expo-router";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { UserContext } from "../../context/UserContext";
import { useUserProjects } from "../../hooks";
import { createProject } from "../../lib/fbBoard";

type Props = {
  pageSize?: number; // default 5
  onNavigate?: () => void; // close sidebar after click
};

export default function ProjectsAccordion({ pageSize = 5, onNavigate }: Props) {
  const router = useRouter();
  const { user } = React.useContext(UserContext);
  const [open, setOpen] = React.useState(true);
  const { projects, hasMore, loading, loadMore } = useUserProjects(user?.uid ?? null, pageSize);

  // create modal state
  const [newOpen, setNewOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [desc, setDesc] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const onCreate = async () => {
    if (!user?.uid) {
      setError("You must be signed in to create a project");
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a name");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const id = await createProject(user.uid, { name: trimmed, description: desc.trim() || null });
      // close modal + sidebar, then navigate
      setNewOpen(false);
      setName("");
      setDesc("");
      onNavigate?.();
      router.push(`/project/${id}`);
    } catch (e: any) {
      setError(e?.message || "Failed to create project");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setOpen((o) => !o)} style={styles.headerLeft} activeOpacity={0.85}>
          <Text style={styles.title}>Projects</Text>
          <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color="#9AA4AE" />
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setNewOpen(true)} style={styles.newBtn} disabled={!user} activeOpacity={0.85}>
          <Feather name="plus" size={14} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* List */}
      {open && (
        <View style={styles.list}>
          {projects.map((p) => (
            <Link
              key={p.id}
              href={{ pathname: "/project/[projectId]" as const, params: { projectId: p.id } }}
              asChild
            >
              <TouchableOpacity style={styles.item} onPress={onNavigate} activeOpacity={0.85}>
                <Text style={styles.itemTxt} numberOfLines={1}>
                  {p.name}
                </Text>
              </TouchableOpacity>
            </Link>
          ))}

          {hasMore && (
            <TouchableOpacity
              style={[styles.item, styles.loadMore]}
              onPress={loadMore}
              disabled={loading}
              activeOpacity={0.85}
            >
              <Text style={[styles.itemTxt, { color: "#63E6BE" }]}>{loading ? "Loading…" : "Load more"}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Create Project Modal */}
      <Modal transparent visible={newOpen} animationType="fade" onRequestClose={() => setNewOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setNewOpen(false)} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create project</Text>

            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="My awesome project"
              placeholderTextColor="#9AA4AE"
              autoFocus
            />

            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              style={[styles.input, { height: 80 }]}
              value={desc}
              onChangeText={setDesc}
              placeholder="Short summary…"
              placeholderTextColor="#9AA4AE"
              multiline
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <View style={{ height: 8 }} />
            <View style={styles.rowEnd}>
              <TouchableOpacity
                style={[styles.btn, styles.btnGhost]}
                onPress={() => setNewOpen(false)}
                disabled={submitting}
                activeOpacity={0.85}
              >
                <Text style={styles.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <View style={{ width: 8 }} />
              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary]}
                onPress={onCreate}
                disabled={submitting || !user}
                activeOpacity={0.85}
              >
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: "#E8ECEF", fontWeight: "700" },

  newBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    padding: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
  },

  list: { marginTop: 6, gap: 4 },
  item: { paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8 },
  itemTxt: { color: "#ffffffff" },
  loadMore: {
    backgroundColor: "rgba(99,230,190,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(99,230,190,0.3)",
  },

  // modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: 520,
    maxWidth: "100%",
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  modalTitle: { color: "#E8ECEF", fontSize: 18, fontWeight: "700", marginBottom: 12 },
  label: { color: "#9AA4AE", marginBottom: 6, marginTop: 8 },
  input: {
    backgroundColor: "#121518",
    color: "#E8ECEF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.select({ web: 10, default: 12 }),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  rowEnd: { flexDirection: "row", justifyContent: "flex-end" },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10 },
  btnPrimary: { backgroundColor: "#245C49" },
  btnText: { color: "#fff", fontWeight: "700" },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  btnGhostText: { color: "#E8ECEF", fontWeight: "700" },
  error: { color: "#E44B4B", marginTop: 8 },
});
