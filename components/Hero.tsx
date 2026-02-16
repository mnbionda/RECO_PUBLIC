import { Feather } from "@expo/vector-icons";
import React from "react";
import { ImageBackground, StyleSheet, Text, View } from "react-native";
import Colors from "../constants/Colors";
import Button from "./Button";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

const highlights: { icon: FeatherName; label: string }[] = [
  { icon: "star", label: "Personalized review plans" },
  { icon: "users", label: "Trusted by study groups" },
];

const Hero: React.FC = () => {
  return (
    <ImageBackground
      source={{ uri: "https://picsum.photos/1200/600" }}
      style={styles.hero}
      resizeMode="cover"
    >
      <View style={styles.overlay} />
      <View style={styles.content}>
        <View style={styles.tag}>
          <Feather name="sun" size={16} color={Colors.accent} />
          <Text style={styles.tagText}>Now open for your next study sprint</Text>
        </View>

        <Text style={styles.title}>Donde repasar es conocer</Text>
        <Text style={styles.subtitle}>
          Centralize your notes, revisit key concepts, and collaborate with your circle.
          RECO keeps every study session focused and every teammate aligned.
        </Text>

        <View style={styles.ctaRow}>
          <Button
            title="Start reviewing"
            onPress={() => alert("CTA pressed")}
            style={styles.primaryButton}
          />
          <Button
            title="Watch demo"
            onPress={() => alert("Demo pressed")}
            variant="ghost"
            style={styles.secondaryButton}
          />
        </View>

        <View style={styles.highlightRow}>
          {highlights.map(({ icon, label }) => (
            <View key={icon} style={styles.highlightItem}>
              <Feather name={icon} size={18} color={Colors.accent} />
              <Text style={styles.highlightText}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  hero: {
    height: 400,
    justifyContent: "center",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(19, 27, 23, 0.65)",
  },
  content: {
    paddingHorizontal: 30,
    maxWidth: 720,
    zIndex: 1,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    marginBottom: 18,
  },
  tagText: {
    color: Colors.white,
    fontSize: 13,
    letterSpacing: 0.3,
    fontWeight: "600",
  },
  title: {
    color: "white",
    fontSize: 40,
    fontWeight: "bold",
    marginBottom: 16,
  },
  subtitle: {
    color: "white",
    fontSize: 18,
    marginBottom: 26,
    maxWidth: 520,
    lineHeight: 26,
  },
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 28,
  },
  primaryButton: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    backgroundColor: Colors.cta,
  },
  secondaryButton: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderColor: "rgba(255,255,255,0.4)",
  },
  highlightRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 18,
  },
  highlightItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  highlightText: {
    color: Colors.white,
    fontSize: 14,
  },
});

export default Hero;
