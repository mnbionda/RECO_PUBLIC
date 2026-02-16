// app/user/settings.tsx
import Alert from "@blazejkustra/react-native-alert";
import * as ImagePicker from "expo-image-picker";
import { EmailAuthProvider, reauthenticateWithCredential, updateEmail, updatePassword, updateProfile } from "firebase/auth";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { UserContext } from "../../../context/UserContext";
import { auth, db, storage } from "../../../lib/firebase";
import { getUserProfile } from "../../../lib/services/users";

export default function SettingsScreen() {
  const { user } = React.useContext(UserContext);

  const [loading, setLoading] = useState(true);

  // Profile fields
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState<string>("");

  // Avatar
  const [currentPhotoURL, setCurrentPhotoURL] = useState<string>(""); // what we already have in Auth/Firestore
  const [localImageUri, setLocalImageUri] = useState<string | null>(null); // newly picked image (not uploaded yet)
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);

  // Account fields
  const [email, setEmail] = useState<string>("");
  const [currentPassword, setCurrentPassword] = useState<string>("");
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");

  // Per-section spinners
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!user?.uid) { setLoading(false); return; }
      const profile = await getUserProfile(user.uid);
      if (!mounted) return;
      setDisplayName(profile?.displayName ?? user.displayName ?? "");
      setCurrentPhotoURL(profile?.photoURL ?? user.photoURL ?? "");
      setBio(profile?.bio ?? "");
      setEmail(profile?.email ?? auth.currentUser?.email ?? "");
      setLoading(false);
    })();
    return () => { mounted = false; };
  }, [user?.uid]);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color="#E8ECEF" /></View>;
  }

  if (!user?.uid) {
    return (
      <View style={styles.center}>
        <Text style={{ color: "#E8ECEF", fontSize: 16 }}>You need to sign in to edit your settings.</Text>
      </View>
    );
  }

  const uid = user.uid;

  // ---- Image Picker ----
  const chooseImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      Alert.alert("Permission needed", "We need access to your photos to select an avatar.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
      allowsEditing: true,
      aspect: [1, 1], // square crop feel
    });
    if (res.canceled) return;
    const asset = res.assets?.[0];
    if (!asset?.uri) return;
    setLocalImageUri(asset.uri); // preview immediately
  };

  const removeImage = () => {
    setLocalImageUri(null);
    setCurrentPhotoURL(""); // show placeholder; on save we’ll clear it in Auth/Firestore
  };

  // Upload picked image and return the download URL
  const uploadAvatarAndGetUrl = async (fileUri: string): Promise<string> => {
    setUploading(true);
    setUploadPct(0);
    try {
        // 1) Fetch blob
        const resp = await fetch(fileUri);
        const blob = await resp.blob();

        // 2) Build a safe filename from MIME or asset fileName
        const contentType = blob.type || "image/jpeg";
        // crude map to extension
        const ext =
        contentType === "image/png"  ? "png"  :
        contentType === "image/webp" ? "webp" :
        contentType === "image/gif"  ? "gif"  : "jpg";

        // unique path to bust caches:
        const objectPath = `user-avatars/${uid}/${Date.now()}.${ext}`;
        const storageRef = ref(storage, objectPath);

        // 3) Upload with contentType so the emulator/SDK sets headers properly
        const task = uploadBytesResumable(storageRef, blob, { contentType });
        await new Promise<void>((resolve, reject) => {
        task.on(
            "state_changed",
            (snap) => setUploadPct((snap.bytesTransferred / snap.totalBytes) * 100),
            reject,
            () => resolve()
        );
        });

        // 4) Get a public URL (emulator works too)
        const url = await getDownloadURL(storageRef);
        return url;
    } finally {
        setUploading(false);
        setUploadPct(0);
    }
  };


  // ---- Save handlers ----
  const saveProfile = async () => {
    if (!auth.currentUser) return;
    setSavingProfile(true);
    try {
      // 1) If a new image was picked, upload it first
      let finalPhotoURL: string | null = currentPhotoURL || null;
      if (localImageUri) {
        finalPhotoURL = await uploadAvatarAndGetUrl(localImageUri);
        setCurrentPhotoURL(finalPhotoURL || "");
        setLocalImageUri(null);
      }

      // If user clicked "Remove", we allow null photo
      if (!localImageUri && currentPhotoURL === "") {
        finalPhotoURL = null;
      }

      // 2) Update Auth profile
      await updateProfile(auth.currentUser, {
        displayName: displayName.trim() || null,
        photoURL: finalPhotoURL,
      });

      // 3) Mirror to Firestore
      await updateDoc(doc(db, "users", uid), {
        displayName: displayName.trim() || null,
        photoURL: finalPhotoURL || null,
        bio: bio.trim() || null,
        email: auth.currentUser.email ?? null,
        updatedAt: serverTimestamp(),
      });

      Alert.alert("Saved", "Profile updated successfully.");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const saveEmail = async () => {
    if (!auth.currentUser) return;
    const newMail = email.trim();
    if (!newMail) return Alert.alert("Error", "Email cannot be empty.");
    setSavingEmail(true);
    try {
      if (currentPassword) {
        const cred = EmailAuthProvider.credential(auth.currentUser.email ?? "", currentPassword);
        await reauthenticateWithCredential(auth.currentUser, cred);
      }
      await updateEmail(auth.currentUser, newMail);
      await updateDoc(doc(db, "users", uid), { email: newMail, updatedAt: serverTimestamp() });
      Alert.alert("Saved", "Email updated successfully.");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Failed to update email");
    } finally {
      setSavingEmail(false);
    }
  };

  const savePassword = async () => {
    if (!auth.currentUser) return;
    if (!newPassword) return Alert.alert("Error", "Enter a new password.");
    if (newPassword.length < 6) return Alert.alert("Error", "Password must be at least 6 characters.");
    if (newPassword !== confirmPassword) return Alert.alert("Error", "Passwords do not match.");
    setSavingPass(true);
    try {
      if (!currentPassword) return Alert.alert("Error", "Enter your current password to change password.");
      const cred = EmailAuthProvider.credential(auth.currentUser.email ?? "", currentPassword);
      await reauthenticateWithCredential(auth.currentUser, cred);
      await updatePassword(auth.currentUser, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      Alert.alert("Saved", "Password updated successfully.");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Failed to update password");
    } finally {
      setSavingPass(false);
    }
  };

  // ---- UI ----
  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#0f1011" }} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.container}>
        <Text style={styles.h1}>Settings</Text>

        {/* ---------- Profile ---------- */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Profile</Text>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Name</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor="#9AA4AE"
                style={styles.input}
              />

              <Text style={styles.label}>Description</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="About you"
                placeholderTextColor="#9AA4AE"
                style={[styles.input, { height: 90 }]}
                multiline
              />

              <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={saveProfile} disabled={savingProfile || uploading}>
                {savingProfile || uploading ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <ActivityIndicator color="#fff" />
                    {uploading ? <Text style={styles.btnText}>Uploading {Math.round(uploadPct)}%</Text> : <Text style={styles.btnText}>Saving…</Text>}
                  </View>
                ) : (
                  <Text style={styles.btnText}>Save profile</Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.avatarWrap}>
              <Image
                source={{ uri: localImageUri || currentPhotoURL || "https://i.pravatar.cc/200?img=13" }}
                style={styles.avatar}
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity style={[styles.btnSmall, styles.btnPrimary]} onPress={chooseImage} disabled={uploading}>
                  <Text style={styles.btnText}>Choose image</Text>
                </TouchableOpacity>
                {(localImageUri || currentPhotoURL) ? (
                  <TouchableOpacity style={[styles.btnSmall, styles.btnGhost]} onPress={removeImage} disabled={uploading}>
                    <Text style={styles.btnGhostText}>Remove</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {uploading ? <Text style={styles.hint}>Uploading… {Math.round(uploadPct)}%</Text> : null}
            </View>
          </View>
        </View>

        {/* ---------- Account (Email) ---------- */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>

          <Text style={styles.label}>Email</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="name@domain.com"
            placeholderTextColor="#9AA4AE"
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />
          <Text style={styles.hint}>Changing email might require your current password (enter it below).</Text>

          <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={saveEmail} disabled={savingEmail}>
            {savingEmail ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Update email</Text>}
          </TouchableOpacity>
        </View>

        {/* ---------- Password ---------- */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Password</Text>

          <Text style={styles.label}>Current password</Text>
          <TextInput
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="••••••••"
            placeholderTextColor="#9AA4AE"
            secureTextEntry
            style={styles.input}
          />

          <Text style={styles.label}>New password</Text>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="At least 6 characters"
            placeholderTextColor="#9AA4AE"
            secureTextEntry
            style={styles.input}
          />

          <Text style={styles.label}>Confirm new password</Text>
          <TextInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Repeat new password"
            placeholderTextColor="#9AA4AE"
            secureTextEntry
            style={styles.input}
          />

          <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={savePassword} disabled={savingPass}>
            {savingPass ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Change password</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const MAX_W = 760;

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0f1011" },

  container: {
    alignSelf: "center",
    width: "100%",
    maxWidth: MAX_W,
    paddingHorizontal: 16,
    paddingTop: 18,
    gap: 16,
  },

  h1: { color: "#E8ECEF", fontSize: 24, fontWeight: "900", marginBottom: 6 },

  section: {
    backgroundColor: "#1D2125",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#2A3137",
    gap: 10,
  },
  sectionTitle: { color: "#E8ECEF", fontSize: 16, fontWeight: "800", marginBottom: 6 },

  row: { flexDirection: "row", gap: 16, alignItems: "flex-start" },

  avatarWrap: { width: 180, alignItems: "center", gap: 20, marginRight: 22 },
  avatar: { width: 120, height: 120, borderRadius: 60, backgroundColor: "#2A2F34", marginTop: 12 },

  label: { color: "#AEB7BF", marginBottom: 6, marginTop: 8 },
  hint: { color: "#9AA4AE", fontSize: 12, marginTop: -2, marginBottom: 8 },

  input: {
    backgroundColor: "#121518",
    color: "#E8ECEF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.select({ web: 10, default: 12 }),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },

  btn: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  btnSmall: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  btnPrimary: { backgroundColor: "#245C49" },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  btnGhostText: { color: "#E8ECEF", fontWeight: "700" },
  btnText: { color: "white", fontWeight: "700" },
});
