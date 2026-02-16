import Alert from "@blazejkustra/react-native-alert";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  deleteGroup,
  listenMembers,
  transferGroupOwnership,
  updateGroupMeta,
  uploadGroupBanner,
} from "../../lib/fbGroups";
import { getUserProfile } from "../../lib/services/users";
import type { UID } from "../../types/firestore";
import type { GroupDoc, GroupMemberDoc, GroupVisibility } from "../../types/group";

type Props = {
  visible: boolean;
  onClose: () => void;

  group: GroupDoc;
  actorUid: UID;

  canManage: boolean;
  isOwner: boolean;

  onDeleted?: () => void;
};

export default function EditGroupModal({
  visible,
  onClose,
  group,
  actorUid,
  canManage,
  isOwner,
  onDeleted,
}: Props) {
  const [title, setTitle] = useState(group.title ?? "");
  const [desc, setDesc] = useState(group.description ?? "");
  const [visibility, setVisibility] = useState<GroupVisibility>(
    group.visibility ?? "public"
  );

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);

  // transfer ownership
  const [members, setMembers] = useState<GroupMemberDoc[]>([]);
  const [newOwnerUid, setNewOwnerUid] = useState<string>("");

  // uid -> display label
  const [userByUid, setUserByUid] = useState<Record<string, { name: string; email?: string }>>({});

  useEffect(() => {
    if (!visible) return;
    setTitle(group.title ?? "");
    setDesc(group.description ?? "");
    setVisibility(group.visibility ?? "public");
    setNewOwnerUid("");
  }, [visible, group.id]);

  useEffect(() => {
    if (!visible) return;
    const unsub = listenMembers(group.id, (m) => setMembers(m));
    return () => unsub?.();
  }, [visible, group.id]);

  const managerOptions = useMemo(
    () => members.filter((m) => m.role === "manager"),
    [members]
  );

  // fetch display names for managers
  useEffect(() => {
    if (!visible) return;
    let alive = true;

    (async () => {
      const uids = Array.from(
        new Set(managerOptions.map((m) => m.uid).filter(Boolean))
      ) as string[];

      const missing = uids.filter((u) => !userByUid[u]);
      if (!missing.length) return;

      const pairs = await Promise.all(
        missing.map(async (uid) => {
          try {
            const p = await getUserProfile(uid);
            const name =
              p?.displayName ||
              (p?.email ? p.email.split("@")[0] : null) ||
              uid.slice(0, 8);

            return [uid, { name, email: p?.email ?? undefined }] as const;
          } catch {
            return [uid, { name: uid.slice(0, 8) }] as const;
          }
        })
      );

      if (!alive) return;
      setUserByUid((prev) => {
        const next = { ...prev };
        for (const [uid, data] of pairs) next[uid] = data;
        return next;
      });
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, managerOptions.map((m) => m.uid).join("|")]);

  const disabled = useMemo(
    () => !canManage || saving || deleting || bannerUploading,
    [canManage, saving, deleting, bannerUploading]
  );

  const onSave = async () => {
    if (!canManage) return;
    const cleanTitle = title.trim();
    if (!cleanTitle)
      return Alert.alert("Missing title", "Please enter a group title.");
    setSaving(true);
    try {
      await updateGroupMeta(group.id, actorUid, {
        title: cleanTitle,
        description: desc.trim() || null,
        ...(isOwner ? { visibility } : {}),
      });
      onClose();
    } catch (e: any) {
      Alert.alert("Could not save", e?.message ?? "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  const pickBanner = async () => {
    if (!canManage) return;

    try {
      setBannerUploading(true);

      if (Platform.OS === "web") {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) {
            setBannerUploading(false);
            return;
          }
          const uri = URL.createObjectURL(file);
          await uploadGroupBanner(group.id, actorUid, {
            uri,
            name: file.name,
            mime: file.type,
          });
          setBannerUploading(false);
        };
        input.click();
        return;
      }

      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) throw new Error("Permission denied");

      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.85,
      });

      if (res.canceled) return;

      const asset = res.assets[0];
      await uploadGroupBanner(group.id, actorUid, {
        uri: asset.uri,
        name: "banner.jpg",
        mime: asset.mimeType ?? "image/jpeg",
      });
    } catch (e: any) {
      Alert.alert("Banner upload failed", e?.message ?? "Unknown error");
    } finally {
      setBannerUploading(false);
    }
  };

  const onDelete = async () => {
    if (!isOwner) return;

    Alert.alert(
      "Delete group?",
      "This permanently deletes the group and its posts/tasks/members. Projects remain. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteGroup(group.id, actorUid);
              onClose();
              onDeleted?.();
            } catch (e: any) {
              Alert.alert("Could not delete", e?.message ?? "Unknown error");
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  const onTransfer = async () => {
    if (!isOwner) return;
    if (!newOwnerUid)
      return Alert.alert(
        "Pick a manager",
        "Select a manager to become the new owner."
      );

    Alert.alert(
      "Transfer ownership?",
      "You’ll become a manager. Then you can leave the group.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Transfer",
          style: "destructive",
          onPress: async () => {
            try {
              await transferGroupOwnership(group.id, actorUid, newOwnerUid as any);
              Alert.alert("Done", "Ownership transferred. You can now leave.");
              setNewOwnerUid("");
            } catch (e: any) {
              Alert.alert("Could not transfer", e?.message ?? "Unknown error");
            }
          },
        },
      ]
    );
  };

  const selectedLabel = useMemo(() => {
    if (!newOwnerUid) return "";
    return userByUid[newOwnerUid]?.name ?? newOwnerUid.slice(0, 8);
  }, [newOwnerUid, userByUid]);

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Backdrop: only this closes */}
      <Pressable style={S.backdrop} onPress={onClose}>
        {/* Card: swallow touches so they don't hit backdrop */}
        <Pressable
          style={S.card}
          onPress={(e: any) => e?.stopPropagation?.()}
          onStartShouldSetResponder={() => true}
        >
          <Text style={S.title}>Edit group</Text>

          {/* ✅ fixed-ish height + scrollable content */}
          <ScrollView
            style={S.scroll}
            contentContainerStyle={S.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={S.label}>Banner</Text>
            <View style={S.bannerRow}>
              <View style={S.bannerThumb}>
                {!!group.bannerUrl ? (
                  <Image
                    source={{ uri: group.bannerUrl }}
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <View style={S.bannerEmpty}>
                    <Text style={{ color: "#9AA4AE", fontSize: 12 }}>
                      No banner
                    </Text>
                  </View>
                )}
              </View>

              <Pressable
                onPress={pickBanner}
                disabled={disabled}
                style={[S.btnSmall, disabled && { opacity: 0.6 }]}
              >
                {bannerUploading ? (
                  <ActivityIndicator color="#E8ECEF" />
                ) : (
                  <Text style={S.btnSmallText}>Change</Text>
                )}
              </Pressable>
            </View>

            <View style={{ height: 14 }} />

            <Text style={S.label}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              editable={!disabled}
              placeholder="Group title"
              placeholderTextColor="#9AA4AE"
              style={S.input}
            />

            <View style={{ height: 10 }} />

            <Text style={S.label}>Description</Text>
            <TextInput
              value={desc}
              onChangeText={setDesc}
              editable={!disabled}
              placeholder="Short description"
              placeholderTextColor="#9AA4AE"
              style={[S.input, { height: 90, textAlignVertical: "top" }]}
              multiline
            />

            <View style={{ height: 12 }} />

            <View style={S.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={S.label}>Visibility</Text>
                <Text style={S.hint}>
                  {isOwner ? "Public or private" : "Only owner can change this"}
                </Text>
              </View>

              <View style={S.pills}>
                <Pill
                  label="Private"
                  active={visibility === "private"}
                  disabled={!isOwner || disabled}
                  onPress={() => setVisibility("private")}
                />
                <Pill
                  label="Public"
                  active={visibility === "public"}
                  disabled={!isOwner || disabled}
                  onPress={() => setVisibility("public")}
                />
              </View>
            </View>

            {isOwner && (
              <>
                <View style={{ height: 14 }} />
                <Text style={S.label}>Transfer ownership</Text>
                <Text style={S.hint}>Only managers can become owner</Text>

                <View style={{ height: 8 }} />
                <View style={S.transferRow}>
                  <View style={{ flex: 1 }}>
                    <TextInput
                      value={selectedLabel}
                      editable={false}
                      placeholder={
                        managerOptions.length
                          ? "Tap a manager below"
                          : "No managers available"
                      }
                      placeholderTextColor="#9AA4AE"
                      style={S.input}
                    />
                  </View>
                  <Pressable
                    onPress={onTransfer}
                    disabled={disabled || !managerOptions.length || !newOwnerUid}
                    style={[
                      S.btnSmall,
                      (disabled || !managerOptions.length || !newOwnerUid) && {
                        opacity: 0.6,
                      },
                    ]}
                  >
                    <Text style={S.btnSmallText}>Transfer</Text>
                  </Pressable>
                </View>

                <View style={{ height: 10 }} />
                <View style={{ gap: 6 }}>
                  {managerOptions.map((m) => {
                    const label = userByUid[m.uid]?.name ?? m.uid.slice(0, 8);
                    const email = userByUid[m.uid]?.email ?? "";
                    const selected = newOwnerUid === m.uid;

                    return (
                      <Pressable
                        key={m.uid}
                        onPress={() =>
                          setNewOwnerUid((prev) => (prev === m.uid ? "" : m.uid))
                        }
                        style={[
                          S.managerRow,
                          selected && {
                            borderColor: "rgba(99,230,190,0.55)",
                            backgroundColor: "#0f131679",
                          },
                        ]}
                      >
                        <Text style={{ color: "#E8ECEF", fontWeight: "900" }}>
                          {label}
                        </Text>
                        <Text style={{ color: "#9AA4AE", fontSize: 12 }}>
                          {email || m.uid}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            {isOwner && (
              <>
                <View style={{ height: 16 }} />
                <View style={S.dangerBox}>
                  <Text style={S.dangerTitle}>Danger zone</Text>
                  <Text style={S.dangerHint}>
                    Deleting the group permanently removes the group and its
                    posts/tasks/members. Projects remain. This cannot be undone.
                  </Text>

                  <View style={{ height: 10 }} />
                  <Pressable
                    onPress={onDelete}
                    disabled={disabled}
                    style={[S.btn, S.btnDanger, disabled && { opacity: 0.6 }]}
                  >
                    {deleting ? (
                      <ActivityIndicator color="#E8ECEF" />
                    ) : (
                      <Text style={S.btnText}>Delete group</Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}

            <View style={{ height: 10 }} />
          </ScrollView>

          {/* footer stays fixed */}
          <View style={S.footer}>
            <Pressable
              onPress={onClose}
              disabled={saving || deleting || bannerUploading}
              style={[
                S.btn,
                S.btnGhost,
                (saving || deleting || bannerUploading) && { opacity: 0.6 },
              ]}
            >
              <Text style={S.btnText}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={onSave}
              disabled={disabled}
              style={[S.btn, S.btnPrimary, disabled && { opacity: 0.6 }]}
            >
              {saving ? (
                <ActivityIndicator color="#0F1311" />
              ) : (
                <Text style={[S.btnText, { color: "#0F1311" }]}>Save</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Pill({ label, active, disabled, onPress }: any) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        S.pill,
        active && { backgroundColor: "#E8ECEF" },
        disabled && { opacity: 0.6 },
      ]}
    >
      <Text style={[S.pillText, active && { color: "#0F1311" }]}>{label}</Text>
    </Pressable>
  );
}

const S = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 520,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "#0f1316bb",

    // ✅ set a height ceiling so content scrolls
    maxHeight: 650,
  },
  scroll: {
    marginTop: 12,
    // keeps footer visible
    flexGrow: 0,
  },
  scrollContent: {
    paddingBottom: 6,
  },

  title: { color: "#E8ECEF", fontWeight: "900", fontSize: 16 },
  label: { color: "#AEB7BF", fontWeight: "700", fontSize: 12 },
  hint: { color: "#7E8A96", marginTop: 2, fontSize: 12 },

  input: {
    marginTop: 6,
    marginHorizontal: 2,
    backgroundColor: "#1F252A",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#E8ECEF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },

  bannerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
  },
  bannerThumb: {
    width: 92,
    height: 54,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#1F252A",
  },
  bannerEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  pills: { flexDirection: "row", gap: 8, marginTop: 6 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  pillText: { color: "#E8ECEF", fontWeight: "800", fontSize: 12 },

  transferRow: { flexDirection: "row", gap: 10, alignItems: "center" },

  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 12,
  },

  btn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  btnPrimary: { backgroundColor: "#E8ECEF", borderColor: "#E8ECEF" },
  btnDanger: {
    backgroundColor: "rgba(239,68,68,0.16)",
    borderColor: "rgba(239,68,68,0.5)",
  },
  btnGhost: { backgroundColor: "rgba(255,255,255,0.06)" },
  btnText: { color: "#E8ECEF", fontWeight: "900" },

  btnSmall: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  btnSmallText: { color: "#E8ECEF", fontWeight: "700" },

  managerRow: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(255,255,255,0.04)",
  },

  dangerBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.35)",
    backgroundColor: "rgba(239,68,68,0.08)",
    padding: 12,
  },
  dangerTitle: { color: "#FFD2D2", fontWeight: "900", fontSize: 12 },
  dangerHint: { color: "#FFB8B8", marginTop: 6, fontSize: 12, lineHeight: 16 },
});
