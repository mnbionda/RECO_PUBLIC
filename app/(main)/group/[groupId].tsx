// app/(main)/group/[groupId].tsx
import Alert from "@blazejkustra/react-native-alert";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import TopTabs from "../../../components/dashboard/TopTabs";
import EditGroupModal from "../../../components/group/EditGroupModal";
import GroupFeedTab from "../../../components/group/GroupFeedTab";
import GroupMembersTab from "../../../components/group/GroupMembersTab";
import GroupProjectsTab from "../../../components/group/GroupProjectsTab";
import GroupTasksTab from "../../../components/group/GroupTasksTab";
import { UserContext } from "../../../context/UserContext";
import {
  joinPublicGroup,
  leaveGroup,
  listenGroup,
  listenMyJoinRequest,
  listenMyMembership,
  requestToJoinPrivateGroup,
} from "../../../lib/fbGroups";
import type { GroupDoc } from "../../../types/group";

import { Feather } from "@expo/vector-icons";

const MAX_W = 860;

export default function GroupPage() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const { user } = React.useContext(UserContext);

  const uid = user?.uid ?? null;

  const [group, setGroup] = useState<GroupDoc | null>(null);
  const [loadingGroup, setLoadingGroup] = useState(true);

  const [membership, setMembership] = useState<any | null>(null);
  const [joinReq, setJoinReq] = useState<any | null>(null);

  const [tab, setTab] = useState<"feed" | "tasks" | "projects" | "members">("feed");
  const [editOpen, setEditOpen] = useState(false);

  // ✅ FAB-triggered modals live at the page level now
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [assignTaskOpen, setAssignTaskOpen] = useState(false);

  useEffect(() => {
    if (!groupId) return;
    setLoadingGroup(true);
    const unsub = listenGroup(groupId, (g) => {
      setGroup(g);
      setLoadingGroup(false);
    });
    return () => unsub?.();
  }, [groupId]);

  useEffect(() => {
    if (!groupId || !uid) return;
    const unsub = listenMyMembership(groupId, uid as any, (m) => setMembership(m));
    return () => unsub?.();
  }, [groupId, uid]);

  useEffect(() => {
    if (!groupId || !uid) return;
    const unsub = listenMyJoinRequest(groupId, uid as any, (r) => setJoinReq(r));
    return () => unsub?.();
  }, [groupId, uid]);

  const isMember = !!membership;
  const role = (membership?.role ?? null) as string | null;
  const canManage = isMember && (role === "owner" || role === "manager");
  const isOwner = isMember && role === "owner";

  const privateLocked = group?.visibility === "private" && !isMember;

  // ✅ decide if/which FAB should show
  const fab = useMemo(() => {
    if (privateLocked) return null;
    if (!canManage) return null;

    if (tab === "projects") {
      return { label: "Create project", onPress: () => setCreateProjectOpen(true) };
    }
    if (tab === "tasks") {
      return { label: "Assign task", onPress: () => setAssignTaskOpen(true) };
    }

    return null;
  }, [tab, canManage, privateLocked]);

  const onJoin = async () => {
    if (!group || !uid) return;
    try {
      if (group.visibility === "public") {
        await joinPublicGroup(group.id, uid as any);
      } else {
        if (joinReq) return; // already pending
        await requestToJoinPrivateGroup(group.id, {
          uid: uid as any,
          displayName: user?.displayName ?? "User",
          email: user?.email ?? null,
        });
      }
    } catch (e: any) {
      Alert.alert("Could not join", e?.message ?? "Unknown error");
    }
  };

  // ✅ navigate away after leaving
  const onLeave = async () => {
    if (!group || !uid) return;

    Alert.alert("Leave group?", "You will lose access to group content.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          try {
            await leaveGroup(group.id, uid as any);
            router.back();
          } catch (e: any) {
            Alert.alert("Could not leave", e?.message ?? "Unknown error");
          }
        },
      },
    ]);
  };

  const joinLabel = useMemo(() => {
    if (!group) return "Join";
    if (isMember) return "Member";
    if (group.visibility === "private") return joinReq ? "Pending" : "Request to join";
    return "Join";
  }, [group, isMember, joinReq]);

  if (loadingGroup || !groupId) {
    return (
      <View style={S.page}>
        <ActivityIndicator color="#E8ECEF" />
      </View>
    );
  }

  if (!group) {
    return (
      <View style={S.page}>
        <Text style={{ color: "#E8ECEF" }}>Group not found.</Text>
      </View>
    );
  }

  return (
    <View style={S.page}>
      <ScrollView
        contentContainerStyle={[
          S.content,
          // ✅ add room for FAB so it doesn’t cover bottom content
          fab ? { paddingBottom: 16 + 90 } : null,
        ]}
      >
        <View style={S.headerOuter}>
          <ImageBackground
            // ✅ show banner if present
            source={{
              uri:
                (group as any)?.bannerUrl ||
                "https://images.unsplash.com/photo-1528825871115-3581a5387919?auto=format&fit=crop&w=1600&q=70",
            }}
            style={S.hero}
            imageStyle={{ borderRadius: 14 }}
          >
            <View style={S.heroOverlay} />

            <View style={S.headerInner}>
              <View style={{ flex: 1 }}>
                <Text style={S.hTitle}>{group.title}</Text>
                {!!group.description && <Text style={S.hDesc}>{group.description}</Text>}

                <View style={{ height: 10 }} />

                <View style={S.metaRow}>
                  <View style={S.metaPill}>
                    <Text style={S.metaText}>
                      {group.visibility === "public" ? "Public group" : "Private group"}
                    </Text>
                  </View>
                  {isMember && (
                    <View style={S.metaPill}>
                      <Text style={S.metaText}>Role: {role}</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* ✅ managers get edit + leave; owners no leave */}
              <View style={S.actions}>
                {!isMember ? (
                  <Pressable
                    onPress={onJoin}
                    disabled={group.visibility === "private" && !!joinReq}
                    style={[
                      S.actionBtn,
                      S.actionPrimary,
                      group.visibility === "private" && !!joinReq && { opacity: 0.6 },
                    ]}
                  >
                    <Text style={S.actionText}>{joinLabel}</Text>
                  </Pressable>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {canManage && (
                      <Pressable onPress={() => setEditOpen(true)} style={[S.actionBtn, S.actionGhost]}>
                        <Feather name="sliders" size={16} color="#E5E7EB" />
                      </Pressable>
                    )}

                    {/* ✅ managers + members can leave */}
                    {!isOwner && (
                      <Pressable onPress={onLeave} style={[S.actionBtn, S.actionGhost]}>
                        <Text style={[S.actionText, { color: "#E8ECEF" }]}>Leave</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            </View>
          </ImageBackground>
        </View>

        <View style={S.tabsRow}>
          {!privateLocked ? (
            <TopTabs
              tabs={[
                { key: "feed", label: "Feed" },
                { key: "tasks", label: "Tasks" },
                { key: "projects", label: "Projects" },
                { key: "members", label: "Members" },
              ]}
              active={tab}
              onChange={(k) => setTab(k as any)}
            />
          ) : (
            <View style={S.lockCard}>
              <Text style={S.lockTitle}>This group is private</Text>
              <Text style={S.lockText}>
                You can view the group details, but content is hidden until a manager/owner approves your request.
              </Text>
            </View>
          )}
        </View>

        <View style={S.sheet}>
          {privateLocked ? (
            <View style={{ padding: 14 }}>
              <Text style={{ color: "#E8ECEF", fontWeight: "900", fontSize: 16 }}>
                Request access to view content
              </Text>
              <Text style={{ color: "#AEB7BF", marginTop: 6, lineHeight: 18 }}>
                Click “Request to join”. Once approved, you’ll gain access to Feed, Tasks, Projects, and Members.
              </Text>

              <View style={{ height: 12 }} />

              <Pressable
                onPress={onJoin}
                disabled={!!joinReq}
                style={[S.actionBtn, S.actionPrimary, !!joinReq && { opacity: 0.6, alignSelf: "flex-start" }]}
              >
                <Text style={S.actionText}>{joinReq ? "Pending" : "Request to join"}</Text>
              </Pressable>
            </View>
          ) : tab === "feed" ? (
            <GroupFeedTab
              groupId={group.id}
              groupTitle={group.title}
              groupVisibility={group.visibility}
              isMember={isMember}
              isManagerOrOwner={canManage}
            />
          ) : tab === "tasks" ? (
            <GroupTasksTab
              groupId={group.id}
              viewerUid={uid as any}
              isMember={isMember}
              canManage={canManage}
              // ✅ new (modal state hoisted to page)
              assignOpen={assignTaskOpen}
              setAssignOpen={setAssignTaskOpen}
            />
          ) : tab === "projects" ? (
            <GroupProjectsTab
              groupId={group.id}
              viewerUid={uid as any}
              isMember={isMember}
              canManage={canManage}
              // ✅ new (modal state hoisted to page)
              createOpen={createProjectOpen}
              setCreateOpen={setCreateProjectOpen}
            />
          ) : (
            <GroupMembersTab
              group={group}
              groupId={group.id}
              viewerUid={uid as any}
              isMember={isMember}
              canManage={canManage}
              isOwner={isOwner}
            />
          )}
        </View>
      </ScrollView>

      {/* ✅ overlay FAB (NOT inside ScrollView) */}
      {fab ? (
        <Pressable onPress={fab.onPress} style={S.fab}>
          <Text style={S.fabText}>{fab.label}</Text>
        </Pressable>
      ) : null}

      <EditGroupModal
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        group={group}
        actorUid={uid as any}
        canManage={canManage}
        isOwner={isOwner}
        onDeleted={() => router.back()}
      />
    </View>
  );
}

const S = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0F1311", position: "relative" },
  content: { padding: 16, gap: 12, alignItems: "center" },

  headerOuter: { width: "100%", maxWidth: MAX_W },
  hero: { width: "100%", minHeight: 210, borderRadius: 14, overflow: "hidden" },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,19,17,0.55)",
  },
  headerInner: {
    flex: 1,
    padding: 16,
    flexDirection: "row",
    gap: 14,
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  hTitle: { color: "#FFFFFF", fontSize: 34, fontWeight: "900" },
  hDesc: { color: "rgba(255,255,255,0.85)", marginTop: 8, maxWidth: 640, lineHeight: 18 },
  metaRow: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  metaPill: {
    backgroundColor: "rgba(0,0,0,0.35)",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  metaText: { color: "#fff", fontWeight: "800", fontSize: 12 },

  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" },
  actionBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12 },
  actionText: { color: "#fff", fontWeight: "900" },
  actionPrimary: { backgroundColor: "#245C49" },
  actionGhost: {
    backgroundColor: "rgba(0,0,0,0.35)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },

  tabsRow: { width: "100%", maxWidth: MAX_W, alignItems: "flex-end" },

  sheet: {
    width: "100%",
    maxWidth: MAX_W,
    backgroundColor: "#0F1311",
    borderRadius: 14,
    paddingTop: 2,
  },

  lockCard: {
    width: "100%",
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  lockTitle: { color: "#E8ECEF", fontWeight: "900", fontSize: 14 },
  lockText: { color: "#AEB7BF", marginTop: 6, lineHeight: 18 },

  // ✅ FAB styling
  fab: {
    position: "absolute",
    right: 16,
    bottom: 16,
    zIndex: 999,
    elevation: 10,
    backgroundColor: "#245C49",
    height: 46,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  fabText: { color: "white", fontWeight: "900" },
});
