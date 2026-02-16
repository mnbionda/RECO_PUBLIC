// lib/firebase.ts
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, initializeAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { getStorage } from "firebase/storage";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const firebaseConfig = {

};

// Avoid double init during Fast Refresh / HMR
export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// ✅ Auth: web uses browser persistence, native uses AsyncStorage persistence
export const auth = (() => {
  if (Platform.OS === "web") return getAuth(app);

  // TS typings often miss this export, but it's available at runtime in RN builds
  const { getReactNativePersistence } = require("firebase/auth") as {
    getReactNativePersistence: (storage: any) => any;
  };

  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    // If initializeAuth already ran (Fast Refresh), fall back safely
    return getAuth(app);
  }
})();

export const db = getFirestore(app);
export const functions = getFunctions(app, "us-central1");
export const rtdb = getDatabase(app);
export const storage = getStorage(app);
