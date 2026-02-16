// app/_layout.tsx
import "react-native-gesture-handler"; // ✅ must be first (side-effect import)

import { Slot, usePathname, useRouter, useSegments } from "expo-router";
import { onAuthStateChanged } from "firebase/auth";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { UserContext, type AppUser } from "../context/UserContext";
import { auth } from "../lib/firebase";
import { mapUser } from "../lib/mapUser";
import { ensureCurrentUserProfile } from "../lib/services/users";

export default function RootLayout() {
  const [user, setUser] = useState<AppUser>(null);
  const [booting, setBooting] = useState(true);
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fb) => {
      setUser(mapUser(fb));
      if (fb) void ensureCurrentUserProfile();
      setBooting(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (booting) return;
    const inLoginGroup = segments[0] === "(login)";
    if (user && inLoginGroup) {
      if (pathname !== "/") router.replace("/");
    }
  }, [segments, user, booting, pathname]);

  if (booting) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" />
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <UserContext.Provider value={{ user, setUser }}>
        <Slot />
      </UserContext.Provider>
    </GestureHandlerRootView>
  );
}
