// components/dashboard/projects/InvitesModal.tsx
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { UserContext } from "../../../context/UserContext";
import { acceptProjectInvite, declineProjectInvite, fetchInvitesForEmail, type ProjectInvite } from "../../../lib/fbInvites";

type Props = {
  visible: boolean;
  onClose: () => void;
  onChanged?: () => void; // refresh parent badge/count after accept/decline
};

export default function InvitesModal({ visible, onClose, onChanged }: Props) {
  const { user } = React.useContext(UserContext);
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<ProjectInvite[]>([]);
  const [acting, setActing] = useState<string | null>(null);

  const load = async () => {
    if (!user?.email) { setItems([]); return; }
    setLoading(true);
    try {
      const list = await fetchInvitesForEmail(user.email);
      setItems(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, user?.email]);

  const onAccept = async (inviteId: string) => {
    if (!user?.uid) return;
    setActing(inviteId);
    try {
      const projectId = await acceptProjectInvite(inviteId, user.uid);
      onChanged?.();
      onClose();
      router.replace({ pathname: "/project/[projectId]", params: { projectId } });
    } finally {
      setActing(null);
    }
  };

  const onDecline = async (inviteId: string) => {
    setActing(inviteId);
    try {
      await declineProjectInvite(inviteId);
      setItems((prev) => prev.filter((i) => i.id !== inviteId));
      onChanged?.();
    } finally {
      setActing(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.modal} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>Project Invites</Text>
            <TouchableOpacity onPress={onClose} style={styles.btnGhost}><Text style={styles.btnGhostText}>Close</Text></TouchableOpacity>
          </View>

          {!user?.email ? (
            <View style={styles.center}><Text style={styles.muted}>Sign in with an email to receive invites.</Text></View>
          ) : loading ? (
            <View style={styles.center}><ActivityIndicator color="#E8ECEF" /></View>
          ) : items.length === 0 ? (
            <View style={styles.center}><Text style={styles.muted}>No pending invites</Text></View>
          ) : (
            <View style={{ gap: 10 }}>
              {items.map((inv) => (
                <View key={inv.id} style={styles.inviteRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.invName}>{inv.projectName ?? inv.projectId}</Text>
                    <Text style={styles.subtle}>From: {inv.fromUid}</Text>
                    <Text style={styles.subtle}>To: {inv.toEmail}</Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => onDecline(inv.id)}
                      disabled={acting === inv.id}
                      style={styles.btnGhost}
                    >
                      <Text style={styles.btnGhostText}>{acting === inv.id ? "…" : "Decline"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onAccept(inv.id)}
                      disabled={acting === inv.id}
                      style={styles.btnPrimary}
                    >
                      {acting === inv.id ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Accept</Text>}
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 16 },
  modal: {
    width: "100%", maxWidth: 560,
    backgroundColor: "#1D2125", borderRadius: 16, padding: 16,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#2A3137",
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  title: { color: "#E8ECEF", fontWeight: "800", fontSize: 16 },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 28 },
  muted: { color: "#9AA4AE" },

  inviteRow: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: "#2A2F34", padding: 10, borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.06)",
  },
  invName: { color: "#E8ECEF", fontWeight: "800" },
  subtle: { color: "#9AA4AE", fontSize: 12 },

  btnPrimary: { backgroundColor: "#245C49", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignSelf: "flex-start" },
  btnText: { color: "white", fontWeight: "700" },
  btnGhost: {
    backgroundColor: "transparent", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignSelf: "flex-start",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)",
  },
  btnGhostText: { color: "#E8ECEF", fontWeight: "700" },
});
