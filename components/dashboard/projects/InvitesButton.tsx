// components/dashboard/projects/InvitesButton.tsx
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { UserContext } from "../../../context/UserContext";
import { fetchInvitesForEmail } from "../../../lib/fbInvites";
import InvitesModal from "./InvitesModal";

export default function InvitesButton() {
  const { user } = React.useContext(UserContext);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState<number>(0);
  const email = user?.email ?? null;

  const refresh = async () => {
    if (!email) { setCount(0); return; }
    const list = await fetchInvitesForEmail(email);
    setCount(list.length);
  };

  useEffect(() => { void refresh(); }, [email]);

  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} style={styles.btn} disabled={!email}>
        <Text style={styles.btnText}>📨</Text>
        {count > 0 && (
          <View style={styles.badge}><Text style={styles.badgeText}>{count}</Text></View>
        )}
      </TouchableOpacity>

      <InvitesModal
        visible={open}
        onClose={() => setOpen(false)}
        onChanged={refresh}
      />
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    position: "relative",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  btnText: { color: "#E8ECEF", fontWeight: "700" },
  badge: {
    minWidth: 18, paddingHorizontal: 5, height: 18, borderRadius: 9,
    backgroundColor: "#63E6BE", alignItems: "center", justifyContent: "center",
  },
  badgeText: { color: "#0f1011", fontWeight: "900", fontSize: 11 },
});
