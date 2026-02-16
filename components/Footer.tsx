import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Colors from "../constants/Colors";

const Footer: React.FC = () => {
  return (
    <View style={styles.wrapper}>
      <View style={styles.footer}>
        <View style={styles.brand}>
          <Text style={styles.siteName}>RECO</Text>
          <Text style={styles.tagline}>
            Study smarter together. Build consistent review habits, track progress, and stay
            accountable with your crew.
          </Text>
        </View>

        <View style={styles.linksRow}>
          <View style={styles.linksColumn}>
            <Text style={styles.columnHeading}>Product</Text>
            <Text style={styles.link}>Features</Text>
            <Text style={styles.link}>Integrations</Text>
            <Text style={styles.link}>Pricing</Text>
          </View>
          <View style={styles.linksColumn}>
            <Text style={styles.columnHeading}>Company</Text>
            <Text style={styles.link}>About</Text>
            <Text style={styles.link}>Careers</Text>
            <Text style={styles.link}>Contact</Text>
          </View>
          <View style={styles.linksColumn}>
            <Text style={styles.columnHeading}>Resources</Text>
            <Text style={styles.link}>Guides</Text>
            <Text style={styles.link}>Community</Text>
            <Text style={styles.link}>Support</Text>
          </View>
        </View>
      </View>

      <View style={styles.bottomBar}>
        <Text style={styles.copy}>© {new Date().getFullYear()} RECO. All rights reserved.</Text>
        <View style={styles.bottomLinks}>
          <Text style={styles.link}>Terms</Text>
          <Text style={styles.link}>Privacy</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 32,
    marginTop: 40,
  },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 32,
    justifyContent: "space-between",
    marginBottom: 24,
  },
  brand: {
    flex: 1,
    minWidth: 220,
    maxWidth: 360,
  },
  siteName: { fontWeight: "700", marginBottom: 6, fontSize: 20, color: Colors.white },
  tagline: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 14,
    lineHeight: 20,
  },
  linksRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
  },
  linksColumn: {
    minWidth: 120,
  },
  columnHeading: {
    color: Colors.white,
    fontWeight: "600",
    marginBottom: 12,
  },
  link: {
    fontSize: 14,
    color: "rgba(255,255,255,0.7)",
    marginBottom: 8,
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingTop: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 16,
  },
  bottomLinks: {
    flexDirection: "row",
    gap: 16,
  },
  copy: { fontSize: 12, color: "rgba(255,255,255,0.6)" },
});

export default Footer;
