import Alert from "@blazejkustra/react-native-alert";
import { Link } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import EmptyState from "../dashboard/overview/EmptyState";
import Card from "./Card";

import { getUserProfile } from "@/lib/services/users";
import {
  approveJoinRequest,
  declineJoinRequest,
  kickMember,
  listenJoinRequests,
  listenMembers,
  setMemberRole,
} from "../../lib/fbGroups";
import type { UID } from "../../types/firestore";
import type {
  GroupDoc,
  GroupJoinRequestDoc,
  GroupMemberDoc,
  GroupRole,
} from "../../types/group";

type Props = {
  group: GroupDoc;
  groupId: string;
  viewerUid: UID;
  isMember: boolean;
  canManage: boolean; // owner/manager
  isOwner: boolean;
};

export default function GroupMembersTab({
  group,
  groupId,
  viewerUid,
  isMember,
  canManage,
  isOwner,
}: Props) {
  const [members, setMembers] = useState<GroupMemberDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");

  const [requests, setRequests] = useState<GroupJoinRequestDoc[]>([]);
  const [requestsOpen, setRequestsOpen] = useState(false);

  // ✅ name cache
  const [nameByUid, setNameByUid] = useState<Record<string, string>>({});

  useEffect(() => {
    setLoading(true);
    if (!isMember) {
      setMembers([]);
      setLoading(false);
      return;
    }
    const unsub = listenMembers(groupId, (m) => {
      setMembers(m);
      setLoading(false);
    });
    return () => unsub?.();
  }, [groupId, isMember]);

  useEffect(() => {
    if (!isMember) return;
    if (!canManage) return;
    if (group.visibility !== "private") return;

    const unsub = listenJoinRequests(groupId, (r) => setRequests(r));
    return () => unsub?.();
  }, [groupId, isMember, canManage, group.visibility]);

  // ✅ fetch display names for visible members
  useEffect(() => {
    let alive = true;

    (async () => {
      const uids = Array.from(new Set(members.map((m) => m.uid).filter(Boolean))) as string[];
      const missing = uids.filter((u) => !nameByUid[u]);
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
      setNameByUid((prev) => {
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter(
      (m) =>
        !q ||
        (m.uid ?? "").toLowerCase().includes(q) ||
        (m.role ?? "").toLowerCase().includes(q) ||
        (nameByUid[m.uid as any] ?? "").toLowerCase().includes(q)
    );
  }, [members, query, nameByUid]);

  if (!isMember) {
    return (
      <Card>
        <EmptyState message="Join this group to view members." dimmed />
      </Card>
    );
  }

  return (
    <View>
      <Card style={{ gap: 14 }}>
        <View style={S.toolbar}>
          <View style={S.searchBox}>
            <TextInput
              placeholder="Search members..."
              placeholderTextColor="#9AA4AE"
              value={query}
              onChangeText={setQuery}
              style={S.searchInput}
            />
          </View>

          {canManage && group.visibility === "private" && (
            <Pressable onPress={() => setRequestsOpen(true)} style={S.requestsBtn}>
              <Text style={S.requestsText}>Requests</Text>
              {!!requests.length && (
                <View style={S.badge}>
                  <Text style={S.badgeText}>{requests.length}</Text>
                </View>
              )}
            </Pressable>
          )}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 18 }}>
            <ActivityIndicator color="#E8ECEF" />
          </View>
        ) : filtered.length === 0 ? (
          <EmptyState message="No members found." dimmed />
        ) : (
          <ScrollView contentContainerStyle={{ gap: 10 }}>
            {filtered.map((m) => (
              <MemberRow
                key={m.uid}
                viewerUid={viewerUid}
                member={m}
                canManage={canManage}
                isOwner={isOwner}
                nameByUid={nameByUid}
                onKick={async () => {
                  try {
                    await kickMember(groupId, viewerUid, m.uid as any);
                  } catch (e: any) {
                    Alert.alert("Could not kick", e?.message ?? "Unknown error");
                  }
                }}
                onToggleManager={async () => {
                  try {
                    const nextRole: GroupRole =
                      m.role === "manager" ? "member" : "manager";
                    await setMemberRole(groupId, viewerUid, m.uid as any, nextRole);
                  } catch (e: any) {
                    Alert.alert("Could not update role", e?.message ?? "Unknown error");
                  }
                }}
              />
            ))}
          </ScrollView>
        )}
      </Card>

      <JoinRequestsModal
        visible={requestsOpen}
        onClose={() => setRequestsOpen(false)}
        groupId={groupId}
        actorUid={viewerUid}
        requests={requests}
      />
    </View>
  );
}

function MemberRow({
  viewerUid,
  member,
  canManage,
  isOwner,
  nameByUid,
  onKick,
  onToggleManager,
}: {
  viewerUid: UID;
  member: GroupMemberDoc;
  canManage: boolean;
  isOwner: boolean;
  nameByUid: Record<string, string>;
  onKick: () => void;
  onToggleManager: () => void;
}) {
  const isSelf = member.uid === viewerUid;
  const isTargetOwner = member.role === "owner";
  const isTargetManager = member.role === "manager";

  // Managers can kick standard members only; owner can kick managers + members
  const canKick =
    canManage && !isSelf && !isTargetOwner && (isOwner ? true : !isTargetManager);

  const canToggle = isOwner && !isSelf && !isTargetOwner;

  const label = nameByUid[member.uid as any] ?? String(member.uid ?? "U");
  const initials = label.trim().slice(0, 2).toUpperCase();

  return (
    <View style={S.row}>
      <View style={S.avatar}>
        <Text style={S.avatarText}>{initials}</Text>
      </View>

      <View style={{ flex: 1 }}>
        <Link
          href={{ pathname: "/user/[userId]", params: { userId: member.uid } }}
          asChild
        >
          <Pressable>
            <Text style={S.name}>{nameByUid[member.uid as any] ?? member.uid}</Text>
          </Pressable>
        </Link>
        <Text style={S.meta}>{member.role}</Text>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {canToggle && (
          <Pressable onPress={onToggleManager} style={S.smallBtn}>
            <Text style={S.smallBtnText}>
              {member.role === "manager" ? "Remove manager" : "Make manager"}
            </Text>
          </Pressable>
        )}
        {canKick && (
          <Pressable onPress={onKick} style={[S.smallBtn, { backgroundColor: "#992e27" }]}>
            <Text style={S.smallBtnText}>Kick</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function JoinRequestsModal({
  visible,
  onClose,
  groupId,
  actorUid,
  requests,
}: {
  visible: boolean;
  onClose: () => void;
  groupId: string;
  actorUid: UID;
  requests: GroupJoinRequestDoc[];
}) {
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const approve = async (uid: string) => {
    setBusyUid(uid);
    try {
      await approveJoinRequest(groupId, actorUid, uid as any);
    } catch (e: any) {
      Alert.alert("Could not approve", e?.message ?? "Unknown error");
    } finally {
      setBusyUid(null);
    }
  };

  const decline = async (uid: string) => {
    setBusyUid(uid);
    try {
      await declineJoinRequest(groupId, actorUid, uid as any);
    } catch (e: any) {
      Alert.alert("Could not decline", e?.message ?? "Unknown error");
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={S.modalBackdrop}>
        <View style={S.modalCard}>
          <View style={S.modalTop}>
            <Text style={S.modalTitle}>Join requests</Text>
            <Pressable onPress={onClose} style={S.smallBtn}>
              <Text style={S.smallBtnText}>Close</Text>
            </Pressable>
          </View>

          <View style={{ height: 12 }} />

          {requests.length === 0 ? (
            <EmptyState message="No pending requests." dimmed />
          ) : (
            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 10 }}>
              {requests.map((r) => (
                <View key={r.uid} style={S.reqRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={S.reqName}>{r.displayName || r.uid}</Text>
                    <Text style={S.reqMeta}>{r.email ?? "No email"}</Text>
                  </View>

                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Pressable
                      onPress={() => decline(r.uid as any)}
                      disabled={busyUid === r.uid}
                      style={[S.reqBtn, { backgroundColor: "#111417" }]}
                    >
                      {busyUid === r.uid ? (
                        <ActivityIndicator color="#E8ECEF" />
                      ) : (
                        <Text style={S.reqBtnText}>Decline</Text>
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() => approve(r.uid as any)}
                      disabled={busyUid === r.uid}
                      style={[S.reqBtn, { backgroundColor: "#245C49" }]}
                    >
                      {busyUid === r.uid ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={[S.reqBtnText, { color: "#fff" }]}>Approve</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const S = StyleSheet.create({
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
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
  requestsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#111417",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  requestsText: { color: "#E8ECEF", fontWeight: "900" },
  badge: {
    minWidth: 20,
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#245C49",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontWeight: "900", fontSize: 12 },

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
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#1A1F22",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#E8ECEF", fontWeight: "900" },
  name: { color: "#E8ECEF", fontWeight: "900" },
  meta: { color: "#AEB7BF", fontSize: 12, marginTop: 3 },

  smallBtn: {
    backgroundColor: "#111417",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  smallBtnText: { color: "#E8ECEF", fontWeight: "600", fontSize: 12 },

  // modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 680,
    backgroundColor: "#1D2125",
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  modalTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  modalTitle: { color: "#E8ECEF", fontSize: 18, fontWeight: "900" },

  reqRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  reqName: { color: "#E8ECEF", fontWeight: "900" },
  reqMeta: { color: "#AEB7BF", fontSize: 12, marginTop: 3 },
  reqBtn: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  reqBtnText: { color: "#E8ECEF", fontWeight: "900" },
});
