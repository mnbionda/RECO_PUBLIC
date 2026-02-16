// app/index.tsx
import { Redirect } from "expo-router";
import React, { useContext } from "react";
import { Platform } from "react-native";
import { UserContext } from "../context/UserContext";

export default function Index() {
  const { user } = useContext(UserContext);

  // If user is logged in, go straight to dashboard
  if (user) {
    return <Redirect href="/(main)/dashboard" />;
  }

  // ✅ Native app: go straight to login
  if (Platform.OS !== "web") {
    return <Redirect href="/login" />;
  }

  // ✅ Web: show landing page
  return <Redirect href="/(landing)/home" />;
}
