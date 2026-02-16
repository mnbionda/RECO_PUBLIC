import { Link, router } from "expo-router";
import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context"; // ✅ add
import Colors from "../constants/Colors";
import { UserContext } from "../context/UserContext";
import GroupsAccordion from "./nav/GroupsAccordion";
import ProjectsAccordion from "./nav/ProjectsAccordion";

const NAVBAR_HEIGHT = 60;
const SIDEBAR_WIDTH = 240;
const H_PADDING = 20;

export default function Navbar() {
  const { user, setUser } = useContext(UserContext);
  const isAuthenticated = Boolean(user);

  const insets = useSafeAreaInsets(); // ✅ add
  const NAVBAR_TOTAL_HEIGHT = NAVBAR_HEIGHT + insets.top; // ✅ add

  // Profile dropdown
  const [menuOpen, setMenuOpen] = useState(false);

  // Burger drawer (animated)
  const [burgerVisible, setBurgerVisible] = useState(false);
  const [burgerOpen, setBurgerOpen] = useState(false);
  const slideAnim = useRef(new Animated.Value(-SIDEBAR_WIDTH)).current;

  useEffect(() => {
    if (!burgerVisible) return;

    Animated.timing(slideAnim, {
      toValue: burgerOpen ? 0 : -SIDEBAR_WIDTH,
      duration: 250,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !burgerOpen) setBurgerVisible(false);
    });
  }, [burgerOpen, burgerVisible, slideAnim]);

  const openBurger = () => {
    setBurgerVisible(true);
    requestAnimationFrame(() => setBurgerOpen(true));
  };

  const closeBurger = () => setBurgerOpen(false);

  const handleLogout = async () => {
    try {
      const { auth } = await import("../lib/firebase");
      const { signOut } = await import("firebase/auth");
      await signOut(auth);
      setUser(null);
      setMenuOpen(false);
      closeBurger();
      router.replace("/");
    } catch (e) {
      console.error("Error logging out", e);
    }
  };

  return (
    <View
      style={[
        styles.container,
        isAuthenticated ? styles.containerAuth : styles.containerPublic,
        {
          paddingTop: insets.top,          // ✅ pushes content below notch/status bar
          height: NAVBAR_TOTAL_HEIGHT,     // ✅ navbar includes safe area
        },
      ]}
    >
      {isAuthenticated ? (
        <>
          <View style={styles.left}>
            <TouchableOpacity onPress={openBurger}>
              <Text style={styles.burger}>☰</Text>
            </TouchableOpacity>
            <Text style={[styles.logo, styles.logoAuth]}>RECO</Text>
          </View>

          <TouchableOpacity style={styles.userSection} onPress={() => setMenuOpen(true)}>
            {user?.photoURL && <Image source={{ uri: user.photoURL }} style={styles.avatar} />}
            <Text style={styles.username}>{user?.displayName || "User"}</Text>
          </TouchableOpacity>

          {/* Profile dropdown */}
          <Modal transparent visible={menuOpen} animationType="fade" onRequestClose={() => setMenuOpen(false)} statusBarTranslucent >
            <View style={styles.fullscreen}>
              <Pressable style={styles.absoluteFill} onPress={() => setMenuOpen(false)} />
              <View style={[styles.dropdownInModal, { top: NAVBAR_TOTAL_HEIGHT }]}>
                {user && (
                  <Link href={{ pathname: "/user/[userId]", params: { userId: user.uid } }} asChild>
                    <TouchableOpacity style={styles.dropdownItem}>
                      <Text style={styles.dropdownText}>Profile</Text>
                    </TouchableOpacity>
                  </Link>
                )}
                <Link href="/user/settings" asChild>
                  <TouchableOpacity style={styles.dropdownItem}>
                    <Text style={styles.dropdownText}>Settings</Text>
                  </TouchableOpacity>
                </Link>
                <TouchableOpacity style={styles.dropdownItem} onPress={handleLogout}>
                  <Text style={[styles.dropdownText, { color: "red" }]}>Log out</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* Burger drawer */}
          <Modal transparent visible={burgerVisible} animationType="fade" onRequestClose={closeBurger} statusBarTranslucent >
            <View style={styles.fullscreen}>
              <Pressable style={styles.absoluteFill} onPress={closeBurger} />
              <Animated.View
                style={[
                  styles.sidebar,
                  { top: NAVBAR_TOTAL_HEIGHT }, // ✅ drawer starts exactly under navbar
                  { transform: [{ translateX: slideAnim }] },
                ]}
              >
                <Link href="/(main)/dashboard" asChild>
                  <TouchableOpacity style={styles.sideItem} onPress={closeBurger}>
                    <Text style={styles.sideText}>Dashboard</Text>
                  </TouchableOpacity>
                </Link>
                <Link href="/(main)/discovery" asChild>
                  <TouchableOpacity style={styles.sideItem} onPress={closeBurger}>
                    <Text style={styles.sideText}>Discovery</Text>
                  </TouchableOpacity>
                </Link>

                <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled>
                  <ProjectsAccordion onNavigate={() => setBurgerOpen(false)} />
                  <GroupsAccordion />
                </ScrollView>
              </Animated.View>
            </View>
          </Modal>
        </>
      ) : (
        <>
          {Platform.OS !== "web" ? (
            <View style={styles.publicLeft}>
              <Text style={[styles.logo, styles.logoPublic]}>RECO</Text>
            </View>
          ) : (
            <>
              <View style={styles.publicLeft}>
                <Text style={[styles.logo, styles.logoPublic]}>RECO</Text>
                <View style={styles.navLinks}>
                  <Link href="/" asChild>
                    <TouchableOpacity>
                      <Text style={styles.link}>Inicio</Text>
                    </TouchableOpacity>
                  </Link>
                  <Link href="/about" asChild>
                    <TouchableOpacity>
                      <Text style={styles.link}>Nosotros</Text>
                    </TouchableOpacity>
                  </Link>
                  <Link href="/contact" asChild>
                    <TouchableOpacity>
                      <Text style={styles.link}>Contacto</Text>
                    </TouchableOpacity>
                  </Link>
                </View>
              </View>

              <View style={styles.publicActions}>
                <Link href="/login" asChild>
                  <TouchableOpacity>
                    <Text style={styles.link}>Iniciar sesión</Text>
                  </TouchableOpacity>
                </Link>
                <Link href="/register" asChild>
                  <TouchableOpacity style={styles.ctaButton}>
                    <Text style={styles.ctaText}>Comenzar</Text>
                  </TouchableOpacity>
                </Link>
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: H_PADDING,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    position: "relative",
    zIndex: 100,
  },
  containerAuth: { backgroundColor: Colors.primary },
  containerPublic: {
    backgroundColor: Colors.primary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  left: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { fontSize: 20, fontWeight: "800", letterSpacing: 0.8 },
  logoAuth: { color: Colors.white },
  logoPublic: { color: Colors.white },
  navLinks: { flexDirection: "row", alignItems: "center", gap: 18 },
  link: { color: "rgba(255,255,255,0.88)", fontSize: 15, fontWeight: "600" },
  burger: { fontSize: 24, color: Colors.white, marginRight: 12 },
  userSection: { flexDirection: "row", alignItems: "center", gap: 8 },
  username: { color: Colors.white, fontSize: 16, fontWeight: "600" },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  publicLeft: { flexDirection: "row", alignItems: "center", gap: 32 },
  publicActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  ctaButton: { backgroundColor: Colors.cta, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  ctaText: { color: Colors.white, fontWeight: "700", fontSize: 15 },

  fullscreen: { flex: 1 },
  absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },

  dropdownInModal: {
    position: "absolute",
    right: H_PADDING,
    backgroundColor: "#fff",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    minWidth: 160,
  },
  dropdownItem: { paddingVertical: 10 },
  dropdownText: { fontSize: 16, color: "#333" },

  sidebar: {
    position: "absolute",
    left: 0,
    bottom: 0,
    width: SIDEBAR_WIDTH,
    backgroundColor: "#55745fff",
    padding: 20,
    borderTopRightRadius: 8,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  sideItem: { paddingVertical: 15 },
  sideText: { fontSize: 16, fontWeight: "500", color: "#E8ECEF" },
});
