import React from "react";
import {
  Image,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Colors from "../constants/Colors";
import Button from "./Button";

interface SectionProps {
  title: string;
  subtitle?: string;
  body?: string;
  image: string;
  reverse?: boolean; // when true → text right, image left
  eyebrow?: string;
  background?: string;
  ctaLabel?: string;
  onCtaPress?: () => void;
}

const Section: React.FC<SectionProps> = ({
  title,
  subtitle,
  body,
  image,
  reverse,
  eyebrow,
  background,
  ctaLabel = "Learn More",
  onCtaPress,
}) => {
  const { width } = useWindowDimensions();
  const isStacked = width < 900;

  return (
    <View style={[styles.wrapper, { backgroundColor: background ?? Colors.surface }]}>
      <View
        style={[
          styles.container,
          reverse && !isStacked && styles.reverse,
          isStacked && styles.stacked,
        ]}
      >
        {/* Text block */}
        <View style={styles.textBlock}>
          {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
          <Text style={styles.heading}>{title}</Text>
          {subtitle && <Text style={styles.subheading}>{subtitle}</Text>}
          {body && <Text style={styles.body}>{body}</Text>}
          {ctaLabel && (
            <Button
              title={ctaLabel}
              onPress={onCtaPress ?? (() => alert("Learn more pressed"))}
            />
          )}
        </View>

        {/* Image block */}
        <Image
          source={{ uri: image }}
          style={[styles.image, isStacked && styles.imageStacked]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 24,
    marginBottom: 32,
    borderRadius: 24,
    shadowColor: "#1F2937",
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 12 },
    shadowRadius: 24,
    elevation: 4,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 40,
    gap: 20,
    borderRadius: 24,
  },
  reverse: {
    flexDirection: "row-reverse",
  },
  stacked: {
    flexDirection: "column",
  },
  textBlock: {
    flex: 1,
    paddingHorizontal: 20,
  },
  eyebrow: {
    fontSize: 14,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: Colors.muted,
    marginBottom: 8,
  },
  heading: { fontSize: 28, fontWeight: "700", marginBottom: 12, color: Colors.primary },
  subheading: { fontSize: 18, fontWeight: "600", marginBottom: 10, color: Colors.muted },
  body: { fontSize: 15, color: "#444", marginBottom: 18, lineHeight: 22 },
  image: {
    flex: 1,
    height: 250,
    borderRadius: 10,
    resizeMode: "cover",
  },
  imageStacked: {
    width: "100%",
    marginTop: 24,
  },
});

export default Section;
