import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions } from "../firebase";

// Existing callable (keep it in case you use it somewhere else)
export async function updateUserDoc(patch: Record<string, unknown>) {
  const call = httpsCallable(functions, "updateUserDoc");
  const res = await call(patch);
  return res.data as { ok: true };
}

export type UserProfile = {
  displayName: string;
  photoURL: string | null;
  bio?: string | null;
  email?: string | null;
  createdAt?: any;
  updatedAt?: any;
};

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

/** Create or update the current user's profile in Firestore from Auth fields */
export async function ensureCurrentUserProfile(): Promise<UserProfile | null> {
  const u = auth.currentUser;
  if (!u) return null;

  const profile: UserProfile = {
    displayName:
      u.displayName ??
      (u.email ? u.email.split("@")[0] : "User"),
    photoURL: u.photoURL ?? null,
    email: u.email ?? null,
  };

  const ref = doc(db, "users", u.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      ...profile,
      updatedAt: serverTimestamp(),
    });
  }

  const finalSnap = await getDoc(ref);
  return finalSnap.data() as UserProfile;
}
