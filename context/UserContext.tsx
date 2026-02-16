// context/UserContext.tsx
import { onAuthStateChanged } from "firebase/auth";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { auth } from "../lib/firebase";
import { mapUser } from "../lib/mapUser";
import { ensureCurrentUserProfile } from "../lib/services/users";

export type AppUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
} | null;

type Ctx = {
  user: AppUser;
  setUser: (u: AppUser) => void;
};

export const UserContext = createContext<Ctx>({
  user: null,
  setUser: () => {},
});

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(mapUser(fbUser));
      if (fbUser) {
        // create/update /users/{uid} from Auth fields
        try {
          await ensureCurrentUserProfile();
        } catch {
          // no-op in dev/emulator
        }
      }
    });
    return unsub;
  }, []);

  const value = useMemo(() => ({ user, setUser }), [user]);
  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

// Optional convenience hook
export const useAppUser = () => useContext(UserContext);
