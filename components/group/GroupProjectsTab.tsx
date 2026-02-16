// components/group/GroupProjectsTab.tsx
import Alert from "@blazejkustra/react-native-alert";
import { Link } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import EmptyState from "../dashboard/overview/EmptyState";
import Dropdown from "../ui/Dropdown";
import Card from "./Card";

import {
  createGroupProject,
  listenMembers,
  listenProjectLinksAll,
  listenProjectLinksForUser,
} from "@/lib/fbGroups";
import { getUserProfile } from "@/lib/services/users";
import type { UID } from "@/types/firestore";
import type { GroupMemberDoc, GroupProjectLinkDoc } from "@/types/group";

type SortKey = "assignedDesc" | "assignedAsc" | "completionDesc";

type Props = {
  groupId: string;
  viewerUid: UID;
  isMember: boolean;
  canManage: boolean;

  // ✅ controlled by parent screen
  createOpen: boolean;
  setCreateOpen: React.Dispatch<React.SetStateAction<boolean>>;
};

export default function GroupProjectsTab({
  groupId,
  viewerUid,
  isMember,
  canManage,
  createOpen,
  setCreateOpen,
}: Props) {
  const [links, setLinks] = useState<GroupProjectLinkDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [members, setMembers] = useState<GroupMemberDoc[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);

  const [nameByUid, setNameByUid] = useState<Record<string, string>>({});

  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("assignedDesc");

  useEffect(() => {
    setLoading(true);
    if (!isMember) {
      setLinks([]);
      setLoading(false);
      return;
    }

    const unsub = canManage
      ? listenProjectLinksAll(groupId as any, (l) => {
          setLinks(l);
          setLoading(false);
        })
      : listenProjectLinksForUser(groupId as any, viewerUid, (l) => {
          setLinks(l);
          setLoading(false);
        });

    return () => unsub?.();
  }, [groupId, isMember, canManage, viewerUid]);

  useEffect(() => {
    if (!isMember) return;
    setMembersLoading(true);
    const unsub = listenMembers(groupId as any, (m) => {
      setMembers(m);
      setMembersLoading(false);
    });
    return () => unsub?.();
  }, [groupId, isMember]);

  // displayName lookup
  useEffect(() => {
    let alive = true;
    (async () => {
      const uids = Array.from(new Set(members.map((m) => m.uid)));
      if (!uids.length) return;

      const missing = uids.filter((u) => !nameByUid[u]);
      if (!missing.length) return;

      const next: Record<string, string> = {};
      await Promise.all(
        missing.map(async (uid) => {
          try {
            const p = await getUserProfile(uid);
            next[uid] = p?.displayName || p?.email?.split("@")[0] || uid;
          } catch {
            next[uid] = uid;
          }
        })
      );

      if (alive) setNameByUid((prev) => ({ ...prev, ...next }));
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members]);

  const filteredSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = links.filter((l) => {
      const name = (l.projectName ?? "").toLowerCase();
      return !q || name.includes(q);
    });

    const toMs = (x: any) => (x?.toDate ? x.toDate().getTime() : 0);

    switch (sortKey) {
      case "assignedAsc":
        list = list.slice().sort((a, b) => toMs(a.assignedAt) - toMs(b.assignedAt));
        break;
      case "completionDesc":
        list = list.slice().sort((a, b) => (b.completion ?? 0) - (a.completion ?? 0));
        break;
      case "assignedDesc":
      default:
        list = list.slice().sort((a, b) => toMs(b.assignedAt) - toMs(a.assignedAt));
        break;
    }
    return list;
  }, [links, query, sortKey]);

  if (!isMember) {
    return (
      <Card>
        <EmptyState message="Join this group to access assigned projects." dimmed />
      </Card>
    );
  }

  return (
    <View>
      <Card style={{ gap: 14, marginBottom: 18 }}>
        <View style={S.toolbar}>
          <View style={S.searchBox}>
            <TextInput
              placeholder="Search projects."
              placeholderTextColor="#9AA4AE"
              value={query}
              onChangeText={setQuery}
              style={S.searchInput}
            />
          </View>

          <Dropdown
            label="Sort"
            value={sortKey}
            onOpenChange={() => {}}
            options={[
              { label: "Assigned (newest)", value: "assignedDesc" },
              { label: "Assigned (oldest)", value: "assignedAsc" },
              { label: "Completion (high)", value: "completionDesc" },
            ]}
            onChange={(v) => setSortKey(v as SortKey)}
            displayValue={(v) =>
              v === "assignedDesc"
                ? "Assigned (newest)"
                : v === "assignedAsc"
                ? "Assigned (oldest)"
                : "Completion (high)"
            }
            offsetX={-8}
          />
        </View>

        {loading ? (
          <View style={{ paddingVertical: 18 }}>
            <ActivityIndicator color="#E8ECEF" />
          </View>
        ) : filteredSorted.length === 0 ? (
          <EmptyState message="No projects match your filters." dimmed />
        ) : (
          <ScrollView contentContainerStyle={{ gap: 10 }}>
            {filteredSorted.map((l) => (
              <Link key={l.id} href={{ pathname: "/project/[projectId]", params: { projectId: l.projectId } }} asChild>
                <Pressable style={S.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={S.rowTitle}>{l.projectName ?? "Project"}</Text>
                    <Text style={S.rowMeta}>
                      Assigned • {fmtWhen(l.assignedAt)} • {Math.round((l.completion ?? 0) * 100)}%
                    </Text>
                  </View>
                  <View style={S.badge}>
                    <Text style={S.badgeText}>Open</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </ScrollView>
        )}
      </Card>

      {/* ✅ Modal still lives here, but is opened by page-level FAB */}
      {canManage && (
        <CreateProjectModal
          visible={createOpen}
          onClose={() => setCreateOpen(false)}
          groupId={groupId}
          actorUid={viewerUid}
          members={members}
          membersLoading={membersLoading}
          nameByUid={nameByUid}
        />
      )}
    </View>
  );
}

function fmtWhen(t: any) {
  const ms = t?.toDate?.().getTime?.() ?? 0;
  if (!ms) return "";
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" });
}

function CreateProjectModal({
  visible,
  onClose,
  groupId,
  actorUid,
  members,
  membersLoading,
  nameByUid,
}: {
  visible: boolean;
  onClose: () => void;
  groupId: string;
  actorUid: UID;
  members: GroupMemberDoc[];
  membersLoading: boolean;
  nameByUid: Record<string, string>;
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [selected, setSelected] = useState<Set<UID>>(new Set());
  const [includeMe, setIncludeMe] = useState(false);
  const [saving, setSaving] = useState(false);

  const eligibleMembers = useMemo(
    () => members.filter((m) => m.role === "member").map((m) => m.uid as any as UID),
    [members]
  );

  useEffect(() => {
    if (!visible) return;
    setTitle("");
    setDesc("");
    setSelected(new Set());
    setIncludeMe(false);
    setSaving(false);
  }, [visible]);

  const toggle = (uid: UID) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(uid) ? next.delete(uid) : next.add(uid);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(eligibleMembers));
  const clearAll = () => setSelected(new Set());

  const onCreate = async () => {
    const name = title.trim();
    if (!name) return Alert.alert("Missing title", "Enter a project title.");
    const assignedTo = Array.from(selected);
    if (!assignedTo.length) return Alert.alert("Select members", "Assign to at least one member.");

    setSaving(true);
    try {
      await createGroupProject(groupId as any, actorUid, {
        name,
        description: desc.trim() || null,
        assignedTo,
        includeMe,
      });
      onClose();
    } catch (e: any) {
      Alert.alert("Could not create", e?.message ?? "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={S.modalBackdrop}>
        <View style={S.modalCard}>
          <Text style={S.modalTitle}>Create project</Text>

          <View style={{ height: 12 }} />

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Project title"
            placeholderTextColor="#9AA4AE"
            style={S.modalInput}
          />

          <View style={{ height: 10 }} />

          <TextInput
            value={desc}
            onChangeText={setDesc}
            placeholder="Description (optional)"
            placeholderTextColor="#9AA4AE"
            style={[S.modalInput, { height: 84, textAlignVertical: "top" }]}
            multiline
          />

          <View style={{ height: 12 }} />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={S.modalLabel}>Assign to (members only)</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: "#AEB7BF", fontWeight: "800", fontSize: 12 }}>Include me</Text>
              <Switch value={includeMe} onValueChange={setIncludeMe} />
            </View>
          </View>

          <View style={{ height: 8 }} />

          {membersLoading ? (
            <ActivityIndicator color="#E8ECEF" />
          ) : (
            <>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Pressable onPress={selectAll} style={[S.btn, S.btnGhost]}>
                  <Text style={[S.btnText, { color: "#E8ECEF" }]}>Select all</Text>
                </Pressable>
                <Pressable onPress={clearAll} style={[S.btn, S.btnGhost]}>
                  <Text style={[S.btnText, { color: "#E8ECEF" }]}>Clear</Text>
                </Pressable>
              </View>

              <View style={{ height: 10 }} />

              <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 10 }}>
                {members
                  .filter((m) => m.role === "member")
                  .map((m) => {
                    const picked = selected.has(m.uid as any);
                    return (
                      <Pressable key={m.uid} onPress={() => toggle(m.uid as any)} style={S.pickRow}>
                        <View style={[S.pickBox, picked && S.pickBoxOn]}>
                          <Text style={S.pickBoxText}>{picked ? "✓" : ""}</Text>
                        </View>
                        <Text style={S.pickText}>{nameByUid[m.uid] ?? m.uid}</Text>
                      </Pressable>
                    );
                  })}
              </ScrollView>
            </>
          )}

          <View style={{ height: 14 }} />

          <View style={S.modalFooter}>
            <Pressable onPress={onClose} style={[S.btn, S.btnGhost]}>
              <Text style={[S.btnText, { color: "#E8ECEF" }]}>Cancel</Text>
            </Pressable>

            <Pressable onPress={onCreate} disabled={saving} style={[S.btn, S.btnPrimary, saving && { opacity: 0.6 }]}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={S.btnText}>Create</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const S = StyleSheet.create({
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  searchBox: {
    flex: 1,
    backgroundColor: "#111417",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { color: "#E8ECEF" },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  rowTitle: { color: "#E8ECEF", fontWeight: "900" },
  rowMeta: { color: "#AEB7BF", fontSize: 12, marginTop: 3 },
  badge: {
    backgroundColor: "#111417",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  badgeText: { color: "#E8ECEF", fontWeight: "900", fontSize: 12 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 620,
    backgroundColor: "#1D2125",
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  modalTitle: { color: "#E8ECEF", fontSize: 18, fontWeight: "900" },
  modalLabel: { color: "#AEB7BF", fontSize: 12, fontWeight: "800" },
  modalInput: {
    backgroundColor: "#111417",
    color: "#E8ECEF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },

  pickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  pickBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: "#111417",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  pickBoxOn: { backgroundColor: "#245C49" },
  pickBoxText: { color: "#fff", fontWeight: "900" },
  pickText: { color: "#E8ECEF", flex: 1 },

  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10 },
  btn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12 },
  btnText: { color: "#fff", fontWeight: "900" },
  btnPrimary: { backgroundColor: "#245C49" },
  btnGhost: {
    backgroundColor: "#111417",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
});
