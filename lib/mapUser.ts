// lib/mapUser.ts
import type { User as FbUser } from "firebase/auth";
import type { AppUser } from "../context/UserContext";

export function mapUser(fbUser: FbUser | null): AppUser {
  if (!fbUser) return null;
  return {
    uid: fbUser.uid,
    email: fbUser.email ?? null,
    displayName: fbUser.displayName ?? null,
    photoURL: fbUser.photoURL ?? null,
  };
}