// components/group/GroupTasksTab.tsx
import { getUserProfile } from "@/lib/services/users";
import Alert from "@blazejkustra/react-native-alert";
import DateTimePicker from "@react-native-community/datetimepicker";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import EmptyState from "../dashboard/overview/EmptyState";
import Dropdown from "../ui/Dropdown";
import Card from "./Card";
import TaskDetail from "./TaskDetail";

import {
  createGroupTask,
  deleteGroupTask,
  listenMembers,
  listenMyTaskSubmission,
  listenTasksAll,
  listenTasksForUser,
} from "../../lib/fbGroups";

import type { UID } from "../../types/firestore";
import type { GroupMemberDoc, GroupTaskDoc, GroupTaskSubmissionDoc } from "../../types/group";

type SortKey = "assignedDesc" | "assignedAsc";

type Props = {
  groupId: string;
  viewerUid: UID;
  isMember: boolean;
  canManage: boolean;

  // ✅ new
  assignOpen: boolean;
  setAssignOpen: React.Dispatch<React.SetStateAction<boolean>>;
};

function toMs(ts: any): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    if (typeof ts === "number") return ts;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

function formatDate(ts: any): string {
  const ms = toMs(ts);
  if (!ms) return "";
  return new Date(ms).toLocaleString();
}

// --- helper ---
function isPastDue(task: any): boolean {
  const ms = toMs(task?.dueAt);
  return !!ms && Date.now() > ms;
}

export default function GroupTasksTab({
  groupId,
  viewerUid,
  isMember,
  canManage,
  assignOpen,
  setAssignOpen,
}: Props) {
  const [tasks, setTasks] = useState<GroupTaskDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [members, setMembers] = useState<GroupMemberDoc[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("assignedDesc");
  const [showDone, setShowDone] = useState(true);

  // ✅ Inline detail selection (replaces modal approach)
  const [selectedTask, setSelectedTask] = useState<GroupTaskDoc | null>(null);

  // Per-user submissions cache (only used for members, non-managers)
  const [subs, setSubs] = useState<Record<string, GroupTaskSubmissionDoc | null>>({});
  const unsubsRef = useRef<Record<string, (() => void) | undefined>>({});

  useEffect(() => {
    setLoading(true);
    if (!isMember) {
      setTasks([]);
      setLoading(false);
      return;
    }

    const unsub = canManage
      ? listenTasksAll(groupId, (t) => {
          setTasks(t);
          setLoading(false);
        })
      : listenTasksForUser(groupId, viewerUid, (t) => {
          setTasks(t);
          setLoading(false);
        });

    return () => unsub?.();
  }, [groupId, isMember, canManage, viewerUid]);

  useEffect(() => {
    if (!isMember) return;
    setMembersLoading(true);
    const unsub = listenMembers(groupId, (m) => {
      setMembers(m);
      setMembersLoading(false);
    });
    return () => unsub?.();
  }, [groupId, isMember]);

  // Subscribe to my submissions for tasks in view (member view only)
  useEffect(() => {
    // cleanup previous
    Object.values(unsubsRef.current).forEach((u) => u?.());
    unsubsRef.current = {};
    setSubs({});

    if (!isMember || canManage) return;

    for (const t of tasks) {
      const unsub = listenMyTaskSubmission(groupId, t.id as any, viewerUid, (s) => {
        setSubs((prev) => ({ ...prev, [t.id]: s }));
      });
      unsubsRef.current[t.id] = unsub;
    }

    return () => {
      Object.values(unsubsRef.current).forEach((u) => u?.());
      unsubsRef.current = {};
    };
  }, [tasks, isMember, canManage, groupId, viewerUid]);

  // If the selected task disappears from list (deleted) - go back
  useEffect(() => {
    if (!selectedTask) return;
    const stillThere = tasks.some((t) => t.id === selectedTask.id);
    if (!stillThere) setSelectedTask(null);
  }, [tasks, selectedTask]);

  const filteredSorted = useMemo(() => {
    const q = query.trim().toLowerCase();

    let list = tasks.filter((t) => {
      const matchQ =
        !q ||
        (t.title ?? "").toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q);

      if (canManage) return matchQ;

      // member view: done means "handedIn"
      const s = subs[t.id];
      const done = s?.handedIn === true;
      const matchDone = showDone ? true : !done;
      return matchQ && matchDone;
    });

    switch (sortKey) {
      case "assignedAsc":
        list = list.slice().sort((a, b) => toMs(a.assignedAt) - toMs(b.assignedAt));
        break;
      case "assignedDesc":
      default:
        list = list.slice().sort((a, b) => toMs(b.assignedAt) - toMs(a.assignedAt));
        break;
    }
    return list;
  }, [tasks, query, showDone, sortKey, canManage, subs]);

  if (!isMember) {
    return (
      <Card>
        <EmptyState message="Join this group to access tasks." dimmed />
      </Card>
    );
  }

  return (
    <View>
      <Card style={{ gap: 14, marginBottom: 18 }}>
        {selectedTask ? (
          <TaskDetail
            groupId={groupId}
            task={selectedTask}
            viewerUid={viewerUid}
            canManage={canManage}
            onBack={() => setSelectedTask(null)}
          />
        ) : (
          <>
            <View style={S.toolbar}>
              <View style={S.searchBox}>
                <TextInput
                  placeholder="Search tasks…"
                  placeholderTextColor="#9AA4AE"
                  value={query}
                  onChangeText={setQuery}
                  style={S.searchInput}
                />
              </View>

              <View style={S.rightControls}>
                <Dropdown
                  label="Sort"
                  value={sortKey}
                  options={[
                    { label: "Assigned (newest)", value: "assignedDesc" },
                    { label: "Assigned (oldest)", value: "assignedAsc" },
                  ]}
                  onChange={(v) => setSortKey(v as SortKey)}
                  displayValue={(v) =>
                    v === "assignedAsc" ? "Assigned (oldest)" : "Assigned (newest)"
                  }
                  offsetX={-8}
                />

                {!canManage && (
                  <Pressable
                    onPress={() => setShowDone((s) => !s)}
                    style={[S.toggleBtn, showDone && S.toggleBtnActive]}
                  >
                    <Text style={[S.toggleText, showDone && S.toggleTextActive]}>
                      {showDone ? "Showing done" : "Hiding done"}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>

            {loading ? (
              <View style={{ paddingVertical: 18 }}>
                <ActivityIndicator color="#E8ECEF" />
              </View>
            ) : filteredSorted.length === 0 ? (
              <EmptyState message="No tasks match your filters." dimmed />
            ) : (
              <ScrollView contentContainerStyle={{ gap: 10 }}>
                {filteredSorted.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    canManage={canManage}
                    mySub={subs[t.id] ?? null}
                    onOpen={() => setSelectedTask(t)} // ✅ inline detail
                    onDelete={async () => {
                      try {
                        await deleteGroupTask(groupId, t.id as any, viewerUid);
                      } catch (e: any) {
                        Alert.alert("Could not delete", e?.message ?? "Unknown error");
                      }
                    }}
                  />
                ))}
              </ScrollView>
            )}
          </>
        )}
      </Card>

      {canManage && (
        <AssignTaskModal
          visible={assignOpen}
          onClose={() => setAssignOpen(false)}
          groupId={groupId}
          actorUid={viewerUid}
          members={members}
          membersLoading={membersLoading}
        />
      )}
    </View>
  );
}

function TaskRow({
  task,
  canManage,
  mySub,
  onOpen,
  onDelete,
}: {
  task: GroupTaskDoc;
  canManage: boolean;
  mySub: GroupTaskSubmissionDoc | null;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const dueMs = toMs(task.dueAt);
  const now = Date.now();
  const pastDue = !!dueMs && now > dueMs;

  // Member-only status indicator
  let status: "none" | "tick" | "cross" = "none";
  if (!canManage) {
    if (mySub?.handedIn) status = "tick";
    else if (pastDue) status = "cross";
  }

  return (
    <Pressable onPress={onOpen} style={S.row}>
      <View style={S.statusBox}>
        <Text style={S.statusText}>{status === "tick" ? "✓" : status === "cross" ? "✗" : ""}</Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text style={S.rowTitle}>{task.title}</Text>
        {!!task.description && <Text style={S.rowSub}>{task.description}</Text>}
        <View style={{ flexDirection: "row", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
          <Text style={S.meta}>Assigned: {formatDate(task.assignedAt) || "—"}</Text>
          <Text style={S.meta}>Due: {formatDate(task.dueAt) || "—"}</Text>
        </View>
      </View>

      {canManage && (
        <Pressable onPress={onDelete} style={S.deleteBtn}>
          <Text style={{ color: "#FF6B6B", fontWeight: "600" }}>Delete</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

function AssignTaskModal({
  visible,
  onClose,
  groupId,
  actorUid,
  members,
  membersLoading,
}: {
  visible: boolean;
  onClose: () => void;
  groupId: string;
  actorUid: UID;
  members: GroupMemberDoc[];
  membersLoading: boolean;
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");

  // ✅ DateTimePicker due state (native) + web input mirror
  const [due, setDue] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [webDueStr, setWebDueStr] = useState("");

  const [selected, setSelected] = useState<Set<UID>>(new Set());
  const [saving, setSaving] = useState(false);

  const [nameMap, setNameMap] = useState<Record<string, string>>({});

  const eligibleMembers = useMemo(
    () => members.filter((m) => m.role === "member").map((m) => m.uid as any as UID),
    [members]
  );

  useEffect(() => {
    let alive = true;

    (async () => {
      const missing = members.map((m) => m.uid).filter((uid) => uid && !nameMap[uid]);

      if (!missing.length) return;

      const pairs = await Promise.all(
        missing.map(async (uid) => {
          try {
            const p = await getUserProfile(uid);
            const label =
              p?.displayName ||
              (p?.email ? p.email.split("@")[0] : null) ||
              uid.slice(0, 8);
            return [uid, label] as const;
          } catch {
            return [uid, uid.slice(0, 8)] as const;
          }
        })
      );

      if (!alive) return;
      setNameMap((prev) => {
        const next = { ...prev };
        for (const [uid, label] of pairs) next[uid] = label;
        return next;
      });
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members.map((m) => m.uid).join("|")]);

  // same formatter used in TaskDrawer
  const fmtLocal = (d: Date) => d.toLocaleString();

  const nameOf = (uid: UID) => nameMap[uid] ?? uid.slice(0, 8);

  useEffect(() => {
    if (!visible) return;
    setTitle("");
    setDesc("");
    setDue(null);
    setWebDueStr("");
    setShowDatePicker(false);
    setShowTimePicker(false);
    setSelected(new Set());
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
    const clean = title.trim();
    if (!clean) {
      Alert.alert("Missing title", "Please enter a task title.");
      return;
    }
    const assignedTo = Array.from(selected);
    if (!assignedTo.length) {
      Alert.alert("Select members", "Assign the task to at least one member.");
      return;
    }

    setSaving(true);
    try {
      await createGroupTask(groupId as any, actorUid, {
        title: clean,
        description: desc.trim() || null,
        assignedTo,
        dueAt: due, // ✅ pass due Date (or null)
      });

      // ✅ after success reset (and close)
      setDue(null);
      setWebDueStr("");
      onClose();
    } catch (e: any) {
      Alert.alert("Could not create task", e?.message ?? "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={S.modalBackdrop}>
        <View style={S.modalCard}>
          <Text style={S.modalTitle}>Assign task</Text>

          <View style={{ height: 12 }} />

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Task title"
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

          {Platform.OS !== "web" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <TouchableOpacity style={S.btnGhost} onPress={() => setShowDatePicker(true)}>
                <Text style={S.btnGhostText}>{due ? fmtLocal(due) : "Pick date & time"}</Text>
              </TouchableOpacity>

              {!!due && (
                <TouchableOpacity style={S.btnGhost} onPress={() => setDue(null)}>
                  <Text style={S.btnGhostText}>Clear</Text>
                </TouchableOpacity>
              )}

              {showDatePicker && (
                <DateTimePicker
                  mode="date"
                  value={due ?? new Date()}
                  onChange={(e, d) => {
                    setShowDatePicker(false);
                    if (d) {
                      const base = new Date(d);
                      const h = due ? due.getHours() : 9;
                      const m = due ? due.getMinutes() : 0;
                      base.setHours(h, m, 0, 0);
                      setDue(base);
                      setShowTimePicker(true);
                    }
                  }}
                />
              )}

              {showTimePicker && (
                <DateTimePicker
                  mode="time"
                  value={due ?? new Date()}
                  is24Hour
                  onChange={(e, d) => {
                    setShowTimePicker(false);
                    if (d) {
                      const base = new Date(due ?? new Date());
                      base.setHours(d.getHours(), d.getMinutes(), 0, 0);
                      setDue(base);
                    }
                  }}
                />
              )}
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input
                type="datetime-local"
                value={webDueStr}
                onChange={(e: any) => {
                  const v = e.target.value as string;
                  setWebDueStr(v);
                  if (!v) {
                    setDue(null);
                    return;
                  }
                  const dt = new Date(v);
                  if (!isNaN(dt.getTime())) setDue(dt);
                }}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.16)",
                  background: "#2A2F34",
                  color: "#E8ECEF",
                  outline: "none",
                  flexGrow: 1,
                  minWidth: 220,
                }}
              />

              {!!due && (
                <TouchableOpacity
                  style={S.btnGhost}
                  onPress={() => {
                    setDue(null);
                    setWebDueStr("");
                  }}
                >
                  <Text style={S.btnGhostText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={{ height: 12 }} />
          <Text style={S.modalLabel}>Assign to</Text>

          <View style={{ height: 8 }} />

          {membersLoading ? (
            <ActivityIndicator color="#E8ECEF" />
          ) : (
            <>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Pressable onPress={selectAll} style={[S.btn, S.btnGhostBtn]}>
                  <Text style={[S.btnText, { color: "#E8ECEF" }]}>Select all</Text>
                </Pressable>
                <Pressable onPress={clearAll} style={[S.btn, S.btnGhostBtn]}>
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
                        <Text style={S.pickText}>{nameOf(m.uid as any)}</Text>
                      </Pressable>
                    );
                  })}
              </ScrollView>
            </>
          )}

          <View style={{ height: 14 }} />

          <View style={S.modalFooter}>
            <Pressable onPress={onClose} style={[S.btn, S.btnGhostBtn]}>
              <Text style={[S.btnText, { color: "#E8ECEF" }]}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={onCreate}
              disabled={saving}
              style={[S.btn, S.btnPrimary, saving && { opacity: 0.6 }]}
            >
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
  rightControls: { flexDirection: "row", gap: 10, alignItems: "center" },
  toggleBtn: {
    backgroundColor: "#111417",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  toggleBtnActive: { backgroundColor: "#2A3237" },
  toggleText: { color: "#AEB7BF", fontWeight: "800", fontSize: 12 },
  toggleTextActive: { color: "#E8ECEF" },

  row: {
    flexDirection: "row",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#2A2F34",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#1F2937",
    alignItems: "flex-start",
  },
  statusBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#0B0E11",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  statusText: { color: "#63E6BE", fontWeight: "900" },
  rowTitle: { color: "#E8ECEF", fontWeight: "900", fontSize: 15 },
  rowSub: { color: "#AEB7BF", marginTop: 4 },
  meta: { color: "#9AA4AE", fontSize: 12 },
  deleteBtn: { paddingHorizontal: 10, paddingVertical: 6 },

  // ✅ inline detail header (kept from your file)
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingBottom: 6,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#111417",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  backText: { color: "#E8ECEF", fontWeight: "900", fontSize: 16 },
  detailTitle: { color: "#E8ECEF", fontWeight: "900", fontSize: 16, flex: 1, textAlign: "center" },

  detailBlock: {
    backgroundColor: "#0F1316",
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#0F1316",
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  modalTitle: { color: "#E8ECEF", fontWeight: "900", fontSize: 16 },
  modalInput: {
    color: "#E8ECEF",
    backgroundColor: "#111417",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalLabel: { color: "#AEB7BF", fontWeight: "800" },
  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10 },

  pickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#111417",
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  pickBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B0E11",
  },
  pickBoxOn: { backgroundColor: "#245C49", borderColor: "rgba(99,230,190,0.5)" },
  pickBoxText: { color: "white", fontWeight: "900" },
  pickText: { color: "#E8ECEF", flex: 1 },

  label: { color: "#AEB7BF", fontWeight: "800", marginTop: 10 },
  value: { color: "#E8ECEF", marginTop: 4 },

  btn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 100,
  },
  btnPrimary: { backgroundColor: "#245C49" },

  // keep your original ghost for non-button uses (unchanged)
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  // button variant used in modal footer/select all/clear (so it still gets S.btn sizing)
  btnGhostBtn: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  btnGhostText: { color: "#E8ECEF", fontWeight: "900" },

  btnText: { color: "white", fontWeight: "900" },

  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#111417",
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
});
