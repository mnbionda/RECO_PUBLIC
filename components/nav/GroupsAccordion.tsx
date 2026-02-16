import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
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

import { UserContext } from "@/context/UserContext";
import { useUserGroups } from "@/hooks";
import { createGroup } from "@/lib/fbGroups";

export default function GroupsAccordion() {
  const router = useRouter();
  const { user } = React.useContext(UserContext);

  const uid = user?.uid ?? null;

  const [open, setOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [creating, setCreating] = useState(false);

  const { groups, hasMore, loading, loadMore, refresh } = useUserGroups(uid, 8);

  const sorted = useMemo(() => {
    return [...groups].sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  }, [groups]);

  const onCreate = async () => {
    if (!uid) return;
    const clean = title.trim();
    if (!clean) return;

    setCreating(true);
    try {
      const groupId = await createGroup(uid, {
        title: clean,
        description: desc.trim() || null,
        visibility,
      });

      setCreateOpen(false);
      setTitle("");
      setDesc("");
      setVisibility("public");

      // refresh sidebar list quickly
      refresh();

      // go to group
      router.push({ pathname: "/group/[groupId]", params: { groupId } });
    } finally {
      setCreating(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setOpen((o) => !o)} style={styles.headerLeft} activeOpacity={0.85}>
          <Text style={styles.title}>Groups</Text>
          <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color="#9AA4AE" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setCreateOpen(true)}
          style={styles.newBtn}
          disabled={!uid}
          activeOpacity={0.85}
        >
          <Feather name="plus" size={14} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* List */}
      {open && (
        <View style={styles.list}>
          {!uid ? (
            <Text style={styles.muted}>Sign in to see your groups.</Text>
          ) : sorted.length === 0 && !loading ? (
            <Text style={styles.muted}>No groups yet.</Text>
          ) : (
            <>
              {sorted.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  style={styles.item}
                  onPress={() => router.push({ pathname: "/group/[groupId]", params: { groupId: g.id } })}
                  activeOpacity={0.85}
                >
                  <Text style={styles.itemTxt} numberOfLines={1}>
                    {g.title}
                  </Text>

                  {/* Keep the meta info, but styled subtly so the row still feels like Projects */}
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {g.visibility === "private" ? "Private" : "Public"} • {g.role}
                  </Text>
                </TouchableOpacity>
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
            </>
          )}
        </View>
      )}

      {/* Create Group Modal (styled like ProjectsAccordion) */}
      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCreateOpen(false)} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create group</Text>

            <Text style={styles.label}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              style={styles.input}
              placeholder="Group title"
              placeholderTextColor="#9AA4AE"
              autoFocus
            />

            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              value={desc}
              onChangeText={setDesc}
              style={[styles.input, { height: 90 }]}
              multiline
              placeholder="Short summary…"
              placeholderTextColor="#9AA4AE"
            />

            <Text style={styles.label}>Visibility</Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip active={visibility === "public"} label="Public" onPress={() => setVisibility("public")} />
              <Chip active={visibility === "private"} label="Private" onPress={() => setVisibility("private")} />
            </View>

            <View style={{ height: 12 }} />
            <View style={styles.rowEnd}>
              <TouchableOpacity
                style={[styles.btn, styles.btnGhost]}
                onPress={() => setCreateOpen(false)}
                disabled={creating}
                activeOpacity={0.85}
              >
                <Text style={styles.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <View style={{ width: 8 }} />
              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary, (!title.trim() || !uid) && { opacity: 0.6 }]}
                onPress={onCreate}
                disabled={!title.trim() || creating || !uid}
                activeOpacity={0.85}
              >
                {creating ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, active && styles.chipOn]} activeOpacity={0.85}>
      <Text style={active ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // match ProjectsAccordion spacing
  wrap: { marginTop: 12 },

  // match ProjectsAccordion header
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: "#E8ECEF", fontWeight: "700" },

  // match ProjectsAccordion "New" button, but with Feather plus
  newBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    padding: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
  },

  // match ProjectsAccordion list/item styling
  list: { marginTop: 6, gap: 4 },
  item: { paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8 },
  itemTxt: { color: "#ffffffff" },
  itemMeta: { color: "#9AA4AE", fontSize: 11, marginTop: 2 },

  muted: { color: "#9AA4AE", fontSize: 12, paddingHorizontal: 8, paddingVertical: 6 },

  loadMore: {
    backgroundColor: "rgba(99,230,190,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(99,230,190,0.3)",
  },

  // modal (copied from ProjectsAccordion look)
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

  chip: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  chipOn: { borderColor: "rgba(99,230,190,0.45)", backgroundColor: "rgba(99,230,190,0.08)" },
  chipText: { color: "#E8ECEF", fontWeight: "800" },
  chipTextOn: { color: "#63E6BE", fontWeight: "900" },
});
