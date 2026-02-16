// components/project/ProjectHeader.tsx
import { UserContext } from "@/context/UserContext";
import { deleteProject, leaveProject, listenProject, removeProjectMember, updateProjectMeta } from "@/lib/fbBoard";
import { cancelProjectInvite, fetchProjectInvites, sendProjectInvite } from "@/lib/fbInvites";
import { getUserProfile } from "@/lib/services/users";
import { ProjectDoc, UID, Visibility } from "@/types/firestore";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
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




export default function ProjectHeader() {
  const router = useRouter();
  const { projectId } = useLocalSearchParams<{ projectId?: string }>();
  const { user } = React.useContext(UserContext);

  const pid = Array.isArray(projectId) ? projectId[0] : projectId ?? "";

  const [proj, setProj] = useState<ProjectDoc | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Share modal
  const [shareOpen, setShareOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<{ id: string; toEmail: string }[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);

  // NEW: members list in share modal
  const [members, setMembers] = useState<
    { uid: UID; name: string; email: string | null; isOwner: boolean }[]
  >([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [actingInviteId, setActingInviteId] = useState<string | null>(null);
  const [actingMemberId, setActingMemberId] = useState<string | null>(null);

  // Load project
  useEffect(() => {
    if (!pid) return;
    const unsub = listenProject(pid, (p) => {
      setProj(p);
      if (p) {
        setName(p.name);
        setDescription(p.description ?? "");
        setVisibility(p.visibility ?? "private");
      }
    });
    return () => unsub?.();
  }, [pid]);

  // Load pending invites when share modal opens
  useEffect(() => {
    if (!shareOpen || !proj?.id) return;
    let mounted = true;
    (async () => {
      setLoadingInvites(true);
      try {
        const list = await fetchProjectInvites(proj.id);
        if (mounted) {
          setPendingInvites(list.map((i) => ({ id: i.id, toEmail: i.toEmail })));
        }
      } finally {
        if (mounted) setLoadingInvites(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [shareOpen, proj?.id]);

  // Load member profiles when share modal opens
  useEffect(() => {
    if (!shareOpen || !proj?.members || proj.members.length === 0) {
      setMembers([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingMembers(true);
      try {
        const items = await Promise.all(
          proj.members.map(async (uid) => {
            const profile = await getUserProfile(uid);
            const name =
              profile?.displayName ??
              profile?.email ??
              uid;
            const email = profile?.email ?? null;
            const isOwner = uid === proj.ownerId;
            return { uid, name, email, isOwner };
          })
        );
        if (!cancelled) setMembers(items);
      } catch (err) {
        console.warn("Failed to load members", err);
        if (!cancelled) setMembers([]);
      } finally {
        if (!cancelled) setLoadingMembers(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shareOpen, proj?.id]);

  const isOwner = !!user?.uid && proj?.ownerId === user.uid;

  const saveSettings = async () => {
    if (!proj || !user?.uid) return;
    setSaving(true);
    try {
      await updateProjectMeta(user.uid, proj.id, {
        name: name.trim() || "Untitled Project",
        description: description.trim() || null,
        visibility,
      });
      setSettingsOpen(false);
    } catch (e: any) {
      console.warn(e?.message || e);
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!proj || !user?.uid) return;
    try {
      await deleteProject(user.uid, proj.id);
      router.replace("/(main)/dashboard");
    } catch (e: any) {
      console.warn(e?.message || e);
    }
  };

  const doLeave = async () => {
    if (!proj || !user?.uid) return;
    try {
      await leaveProject(user.uid, proj.id);
      router.replace("/(main)/dashboard");
    } catch (e: any) {
      console.warn(e?.message || e);
    }
  };

  const sendInvite = async () => {
    if (!proj || !user?.uid) return;
    const mail = inviteEmail.trim();
    if (!mail) return;
    setSendingInvite(true);
    try {
      await sendProjectInvite(proj.id, proj.name, user.uid, mail);
      setInviteEmail("");
      const list = await fetchProjectInvites(proj.id);
      setPendingInvites(list.map((i) => ({ id: i.id, toEmail: i.toEmail })));
    } catch (e: any) {
      console.warn(e?.message || e);
    } finally {
      setSendingInvite(false);
    }
  };

  const handleCancelInvite = async (inviteId: string) => {
    if (!proj || !user?.uid) return;
    setActingInviteId(inviteId);
    try {
      await cancelProjectInvite(inviteId, user.uid);
      setPendingInvites((prev) => prev.filter((i) => i.id !== inviteId));
    } catch (e: any) {
      console.warn(e?.message || e);
    } finally {
      setActingInviteId(null);
    }
  };

  const handleRemoveMember = async (memberUid: UID) => {
    if (!proj || !user?.uid) return;
    setActingMemberId(memberUid);
    try {
      await removeProjectMember(user.uid, proj.id, memberUid);
      setMembers((prev) => prev.filter((m) => m.uid !== memberUid));
    } catch (e: any) {
      console.warn(e?.message || e);
    } finally {
      setActingMemberId(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{proj?.name ?? pid}</Text>
      <View style={{ flexDirection: "row", gap: 10, marginLeft: 10 }}>
        {/* Share */}
        <TouchableOpacity
          onPress={() => setShareOpen(true)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="share-2" size={18} color="#E8ECEF" />
        </TouchableOpacity>
        {/* Settings */}
        <TouchableOpacity
          onPress={() => setSettingsOpen(true)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="settings" size={18} color="#E8ECEF" />
        </TouchableOpacity>
      </View>

      {/* SETTINGS MODAL */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setSettingsOpen(false)}>
          <Pressable style={styles.modal} onPress={() => {}}>
            <Text style={styles.modalTitle}>Project Settings</Text>

            <Text style={styles.label}>Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              style={styles.input}
              placeholder="Project name"
              placeholderTextColor="#9AA4AE"
            />

            <Text style={styles.label}>Description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              style={[styles.input, { height: 90 }]}
              placeholder="Optional description"
              placeholderTextColor="#9AA4AE"
              multiline
            />

            <Text style={styles.label}>Visibility</Text>
            <View style={styles.row}>
              {(["private", "public"] as Visibility[]).map((v) => (
                <TouchableOpacity
                  key={v}
                  onPress={() => setVisibility(v)}
                  style={[styles.chip, visibility === v && styles.chipOn]}
                >
                  <Text style={visibility === v ? styles.chipTextOn : styles.chipText}>
                    {v}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View
              style={[
                styles.row,
                { justifyContent: "flex-end", marginTop: 12, gap: 8 },
              ]}
            >
              <TouchableOpacity
                onPress={() => setSettingsOpen(false)}
                style={styles.btnGhost}
              >
                <Text style={styles.btnGhostText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveSettings}
                style={styles.btnPrimary}
                disabled={saving}
              >
                <Text style={styles.btnText}>{saving ? "Saving…" : "Save"}</Text>
              </TouchableOpacity>
            </View>

            <View style={{ height: 10 }} />
            {isOwner ? (
              <TouchableOpacity onPress={doDelete} style={styles.btnDanger}>
                <Text style={styles.btnText}>Delete Project</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={doLeave} style={styles.btnDanger}>
                <Text style={styles.btnText}>Leave Project</Text>
              </TouchableOpacity>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* SHARE / INVITE MODAL */}
      <Modal
        visible={shareOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setShareOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setShareOpen(false)}>
          <Pressable style={styles.modal} onPress={() => {}}>
            <Text style={styles.modalTitle}>Invite to project</Text>

            <Text style={styles.label}>User email</Text>
            <TextInput
              value={inviteEmail}
              onChangeText={setInviteEmail}
              style={styles.input}
              placeholder="name@domain.com"
              placeholderTextColor="#9AA4AE"
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <View style={[styles.row, { justifyContent: "space-between", marginTop: 10 }]}>
              <TouchableOpacity
                onPress={sendInvite}
                style={styles.btnPrimary}
                disabled={sendingInvite}
              >
                <Text style={styles.btnText}>
                  {sendingInvite ? "Sending…" : "Send invite"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShareOpen(false)}
                style={styles.btnGhost}
              >
                <Text style={styles.btnGhostText}>Close</Text>
              </TouchableOpacity>

            </View>

            {/* MEMBERS */}
            <View style={{ height: 16 }} />
            <Text style={styles.subtle}>Members</Text>
            {loadingMembers ? (
              <View style={{ paddingVertical: 10 }}>
                <ActivityIndicator color="#E8ECEF" size="small" />
              </View>
            ) : (
              <View style={{ gap: 8, marginTop: 6 }}>
                {members.map((m) => (
                  <View key={m.uid} style={styles.memberRow}>
                    <View style={styles.memberMain}>
                      <View style={styles.memberAvatar}>
                        <Text style={styles.memberAvatarText}>
                          {getInitials(m.name)}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>{m.name}</Text>
                        {!!m.email && (
                          <Text style={styles.memberEmail}>{m.email}</Text>
                        )}
                      </View>
                      {m.isOwner && (
                        <View style={styles.memberRolePill}>
                          <Text style={styles.memberRoleText}>Owner</Text>
                        </View>
                      )}
                    </View>
                    {isOwner && !m.isOwner && (
                      <TouchableOpacity
                        onPress={() => handleRemoveMember(m.uid)}
                        style={styles.memberRemove}
                        disabled={actingMemberId === m.uid}
                      >
                        <Text style={styles.memberRemoveText}>
                          {actingMemberId === m.uid ? "…" : "Remove"}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
                {members.length === 0 && !loadingMembers && (
                  <Text style={[styles.subtle, { marginTop: 4 }]}>
                    No other members yet.
                  </Text>
                )}
              </View>
            )}

            {/* PENDING INVITES */}
            <View style={{ height: 16 }} />
            {loadingInvites ? (
              <View style={{ paddingVertical: 10 }}>
                <ActivityIndicator color="#9AA4AE" size="small" />
              </View>
            ) : pendingInvites.length === 0 ? (
              <Text style={[styles.subtle, { marginTop: 4 }]}>
                No pending invites.
              </Text>
            ) : (
              <View style={{ gap: 8 }}>
                <Text style={styles.subtle}>Pending invites</Text>
                {pendingInvites.map((i) => (
                  <View key={i.id} style={styles.inviteRow}>
                    <View>
                      <Text style={{ color: "#E8ECEF" }}>{i.toEmail}</Text>
                      <Text style={{ color: "#9AA4AE", fontSize: 12 }}>
                        Pending
                      </Text>
                    </View>
                    {isOwner ? (
                      <TouchableOpacity
                        onPress={() => handleCancelInvite(i.id)}
                        style={styles.inviteCancelBtn}
                        disabled={actingInviteId === i.id}
                      >
                        <Text style={styles.inviteCancelText}>
                          {actingInviteId === i.id ? "…" : "Cancel"}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <Text style={{ color: "#9AA4AE" }}>Pending</Text>
                    )}
                  </View>
                ))}
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const second = parts.length > 1 ? parts[1][0] ?? "" : "";
  return (first + second).toUpperCase();
}

const styles = StyleSheet.create({
  title: { color: "#E8ECEF", fontWeight: "900", fontSize: 20 },

  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modal: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: "#1D2125",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2A3137",
  },
  modalTitle: { color: "#E8ECEF", fontWeight: "800", fontSize: 16, marginBottom: 10 },

  row: { flexDirection: "row", alignItems: "center", gap: 8 },

  input: {
    backgroundColor: "#121518",
    color: "#E8ECEF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.select({ web: 10, default: 12 }),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },

  chip: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  chipOn: { borderColor: "rgba(99,230,190,0.45)", backgroundColor: "rgba(99,230,190,0.08)" },
  chipText: { color: "#E8ECEF", fontWeight: "600" },
  chipTextOn: { color: "#63E6BE", fontWeight: "800" },

  btnPrimary: { 
    backgroundColor: "#245C49", 
    paddingVertical: 10, 
    paddingHorizontal: 12, 
    borderRadius: 10, 
    alignSelf: "flex-start" },
  btnDanger: { 
    backgroundColor: "#8A3232", 
    paddingVertical: 10, 
    paddingHorizontal: 12, 
    borderRadius: 10, 
    alignSelf: "flex-start", 
    marginTop: 8 },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  btnText: { color: "#fff", fontWeight: "600" },
  btnGhostText: { color: "#E8ECEF", fontWeight: "600" },

  inviteRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#2A2F34",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  wrap: {
    alignSelf: "center",
    width: "50%",
    maxWidth: 1200,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  label: {
    color: "#9AA4AE",
    fontSize: 12,
    marginTop: 10,
    marginBottom: 4,
  },

  subtle: { color: "#9AA4AE", fontSize: 12 },

  // NEW: members styles
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#2A2F34",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  memberMain: { flexDirection: "row", alignItems: "center", flex: 1, gap: 8 },
  memberAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#3B434A",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  memberAvatarText: {
    color: "#E8ECEF",
    fontWeight: "800",
    fontSize: 12,
  },
  memberName: {
    color: "#E8ECEF",
    fontWeight: "700",
  },
  memberEmail: {
    color: "#9AA4AE",
    fontSize: 12,
  },
  memberRolePill: {
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#245C49",
  },
  memberRoleText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  memberRemove: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(228,75,75,0.8)",
  },
  memberRemoveText: {
    color: "#E44B4B",
    fontSize: 12,
    fontWeight: "700",
  },

  inviteCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  inviteCancelText: {
    color: "#E8ECEF",
    fontSize: 12,
    fontWeight: "700",
  },
});
