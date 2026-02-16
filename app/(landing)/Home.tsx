import { Feather } from "@expo/vector-icons";
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Button from "../../components/Button";
import Footer from "../../components/Footer";
import Hero from "../../components/Hero";
import Section from "../../components/Section";
import Colors from "../../constants/Colors";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

const stats = [
  { value: "12K+", label: "Concepts revisited" },
  { value: "87%", label: "Study habits formed" },
  { value: "2.4x", label: "Faster team prep" },
];

const features: { icon: FeatherName; title: string; body: string }[] = [
  {
    icon: "target",
    title: "Smart review loops",
    body: "RECO highlights what needs your focus next and keeps your team on track automatically.",
  },
  {
    icon: "map",
    title: "Shared spaces",
    body: "Drop in notes, links, and flashcards—everyone sees the latest context in one place.",
  },
  {
    icon: "trending-up",
    title: "Progress you can feel",
    body: "Clean visuals help you celebrate milestones and jump in quickly if someone falls behind.",
  },
];

const steps = [
  {
    title: "Create a workspace",
    body: "Invite classmates or colleagues and tailor permissions so the right people see the right prep.",
  },
  {
    title: "Build focused playlists",
    body: "Group related documents, questions, and videos into digestible sessions that are easy to revisit.",
  },
  {
    title: "Review together—anywhere",
    body: "Hop in live or async. Comment, react, and keep momentum with reminders that nudge the team forward.",
  },
];

const testimonials = [
  {
    quote:
      "RECO took our scattered study group and made it feel like a well-oiled system. Everyone knows exactly what to do next.",
    name: "María Hernández",
    role: "Medical Student, UNAM",
  },
  {
    quote:
      "We now recap every sprint in half the time. The shared playlists and recaps are the difference-maker for our remote cohort.",
    name: "Diego Ramos",
    role: "Lead Instructor, UpSkill Labs",
  },
];

export default function Home() {
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Hero />

      <View style={styles.section}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>Impact</Text>
          <View style={styles.statsRow}>
            {stats.map((item) => (
              <View key={item.label} style={styles.statItem}>
                <Text style={styles.statValue}>{item.value}</Text>
                <Text style={styles.statLabel}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>Why RECO</Text>
          <Text style={styles.sectionTitle}>Everything you need to stay in rhythm</Text>
          <Text style={styles.sectionSubtitle}>
            Designed for teams who take learning seriously. Intuitive tools keep everyone aligned.
          </Text>
        </View>
        <View style={styles.featuresGrid}>
          {features.map((feature) => (
            <View key={feature.title} style={styles.featureCard}>
              <View style={styles.featureIcon}>
                <Feather name={feature.icon} size={20} color={Colors.primary} />
              </View>
              <Text style={styles.featureTitle}>{feature.title}</Text>
              <Text style={styles.featureBody}>{feature.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <Section
        eyebrow="Organize without the grind"
        title="Bring every resource into one calming workspace"
        subtitle="Search less, do more"
        body="Import your notes, flashcards, and video links in seconds. RECO auto-sorts everything so your focus stays on the review—not the setup."
        image="https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=900&q=80"
        ctaLabel="See workspace templates"
      />

      <Section
        eyebrow="Insights that guide you"
        title="See progress in context"
        subtitle="Keep your circle aligned"
        body="Session summaries highlight wins, blockers, and next steps. Everyone leaves with clarity, even if they missed the live review."
        image="https://images.unsplash.com/photo-1545239351-1141bd82e8a6?auto=format&fit=crop&w=900&q=80"
        reverse
        ctaLabel="Preview a summary"
      />

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>How it works</Text>
          <Text style={styles.sectionTitle}>A smoother loop from notes to mastery</Text>
        </View>
        <View style={styles.timeline}>
          {steps.map((step, index) => (
            <View key={step.title} style={styles.timelineCard}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepNumber}>{index + 1}</Text>
              </View>
              <Text style={styles.timelineTitle}>{step.title}</Text>
              <Text style={styles.timelineBody}>{step.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>Loved by reviewers</Text>
          <Text style={styles.sectionTitle}>Built around real study teams</Text>
        </View>
        <View style={styles.testimonialsRow}>
          {testimonials.map((testimonial) => (
            <View key={testimonial.name} style={styles.testimonialCard}>
              <Text style={styles.quoteMark}>“</Text>
              <Text style={styles.quote}>{testimonial.quote}</Text>
              <Text style={styles.person}>
                {testimonial.name} · {testimonial.role}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.ctaCard}>
          <View style={styles.ctaTextBlock}>
            <Text style={styles.ctaTitle}>Ready to anchor your next sprint?</Text>
            <Text style={styles.ctaSubtitle}>
              Start a workspace free and upgrade when the whole team is hooked.
            </Text>
          </View>
          <Button
            title="Launch workspace"
            onPress={() => alert("Get started pressed")}
            style={styles.ctaButton}
          />
        </View>
      </View>

      <Footer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: {
    paddingBottom: 16,
  },
  section: {
    paddingHorizontal: 24,
    marginTop: 40,
    marginBottom: 32,
  },
  card: {
    backgroundColor: Colors.surface,
    padding: 28,
    borderRadius: 24,
    shadowColor: "#1F2937",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 16 },
    shadowRadius: 32,
    elevation: 3,
  },
  eyebrow: {
    textTransform: "uppercase",
    letterSpacing: 1,
    fontSize: 12,
    color: Colors.muted,
    marginBottom: 18,
  },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
  },
  statItem: {
    minWidth: 120,
  },
  statValue: {
    fontSize: 32,
    fontWeight: "700",
    color: Colors.primary,
  },
  statLabel: {
    color: Colors.muted,
    marginTop: 6,
  },
  sectionHeader: {
    marginBottom: 24,
  },
  sectionEyebrow: {
    textTransform: "uppercase",
    letterSpacing: 1,
    fontSize: 12,
    color: Colors.muted,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: Colors.primary,
    marginBottom: 12,
  },
  sectionSubtitle: {
    color: Colors.muted,
    maxWidth: 500,
    lineHeight: 22,
  },
  featuresGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 20,
  },
  featureCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 20,
    shadowColor: "#1F2937",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 12 },
    shadowRadius: 24,
    elevation: 2,
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  featureTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: Colors.primary,
    marginBottom: 8,
  },
  featureBody: {
    color: Colors.muted,
    lineHeight: 20,
    fontSize: 14,
  },
  timeline: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 18,
  },
  timelineCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  stepBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  stepNumber: {
    fontWeight: "700",
    color: Colors.primary,
  },
  timelineTitle: {
    fontSize: 17,
    fontWeight: "600",
    color: Colors.primary,
    marginBottom: 8,
  },
  timelineBody: {
    color: Colors.muted,
    lineHeight: 20,
    fontSize: 14,
  },
  testimonialsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 20,
  },
  testimonialCard: {
    flex: 1,
    minWidth: 240,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 24,
    shadowColor: "#1F2937",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 16 },
    shadowRadius: 26,
    elevation: 3,
  },
  quoteMark: {
    fontSize: 28,
    color: Colors.accent,
    marginBottom: 12,
  },
  quote: {
    fontSize: 16,
    lineHeight: 23,
    color: Colors.primary,
    marginBottom: 18,
  },
  person: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.muted,
  },
  ctaCard: {
    backgroundColor: Colors.primary,
    borderRadius: 26,
    padding: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 16,
  },
  ctaTextBlock: {
    flex: 1,
    minWidth: 220,
  },
  ctaTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: Colors.white,
    marginBottom: 8,
  },
  ctaSubtitle: {
    color: "rgba(255,255,255,0.75)",
    lineHeight: 21,
    maxWidth: 420,
  },
  ctaButton: {
    backgroundColor: Colors.cta,
    paddingHorizontal: 26,
    paddingVertical: 14,
  },
});
