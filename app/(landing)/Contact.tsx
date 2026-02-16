import { Feather } from "@expo/vector-icons";
import React from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Colors from "../../constants/Colors";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

const channels: { icon: FeatherName; label: string; detail: string; action: () => void }[] = [
  {
    icon: "mail",
    label: "Escribinos",
    detail: "hola@reco.team",
    action: () => Linking.openURL("mailto:hola@reco.team"),
  },
  {
    icon: "message-circle",
    label: "Slack de la comunidad",
    detail: "Sumate a compartiresumenes.slack.com",
    action: () => Linking.openURL("https://slack.com"),
  },
  {
    icon: "calendar",
    label: "Agendá una demo",
    detail: "30 minutos para recorrer la plataforma",
    action: () => Linking.openURL("https://cal.com"),
  },
];

export default function Contact() {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>Contacto</Text>
        <Text style={styles.heading}>Hablemos sobre tu próximo repaso</Text>
        <Text style={styles.copy}>
          Contanos qué necesitás organizar y el equipo de RECO te ayuda a levantar la primera
          workspace. También podés agendar una demo o sumarte a la comunidad.
        </Text>
      </View>

      <View style={[styles.section, styles.formSection]}>
        <Text style={styles.sectionTitle}>Escribí un mensaje</Text>
        <View style={styles.formRow}>
          <View style={styles.field}>
            <Text style={styles.label}>Nombre</Text>
            <TextInput
              style={styles.input}
              placeholder="Tu nombre"
              placeholderTextColor="rgba(17,24,39,0.35)"
              selectionColor={Colors.accent}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              placeholder="tu@email.com"
              placeholderTextColor="rgba(17,24,39,0.35)"
              keyboardType="email-address"
              autoCapitalize="none"
              selectionColor={Colors.accent}
            />
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>¿Cómo podemos ayudarte?</Text>
          <TextInput
            style={[styles.input, styles.messageInput]}
            placeholder="Contanos sobre tu equipo, talleres o cohortes."
            placeholderTextColor="rgba(17,24,39,0.35)"
            multiline
            numberOfLines={4}
            selectionColor={Colors.accent}
          />
        </View>
        <Pressable style={styles.primaryButton} onPress={() => alert("Mensaje enviado")}>
          <Text style={styles.primaryButtonText}>Enviar mensaje</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>O elegí un canal rápido</Text>
        <View style={styles.channelList}>
          {channels.map((channel) => (
            <Pressable key={channel.label} style={styles.channelCard} onPress={channel.action}>
              <View style={styles.channelIcon}>
                <Feather name={channel.icon} size={18} color={Colors.accent} />
              </View>
              <View style={styles.channelText}>
                <Text style={styles.channelLabel}>{channel.label}</Text>
                <Text style={styles.channelDetail}>{channel.detail}</Text>
              </View>
              <Feather name="arrow-up-right" size={16} color={Colors.muted} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.section, styles.faqSection]}>
        <Text style={styles.sectionTitle}>Preguntas frecuentes</Text>
        <View style={styles.faqList}>
          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>¿Cuánto demora configurar un workspace?</Text>
            <Text style={styles.faqAnswer}>
              En menos de 10 minutos podés importar recursos, invitar a tu grupo y programar el primer repaso.
            </Text>
          </View>
          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>¿Puedo usar RECO gratis?</Text>
            <Text style={styles.faqAnswer}>
              Sí, tenemos un plan gratuito para grupos pequeños. Pagás solo cuando tu equipo crece o necesitás reportes avanzados.
            </Text>
          </View>
        </View>
      </View>

      <Text style={styles.footer}>© {new Date().getFullYear()} RECO · Aprendemos mejor juntos</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 72,
    gap: 36,
  },
  hero: {
    backgroundColor: Colors.surface,
    borderRadius: 28,
    padding: 28,
    gap: 14,
    shadowColor: "#1F2937",
    shadowOpacity: 0.08,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 18 },
    elevation: 3,
  },
  eyebrow: {
    textTransform: "uppercase",
    letterSpacing: 1,
    fontSize: 12,
    color: Colors.muted,
  },
  heading: {
    fontSize: 30,
    fontWeight: "800",
    color: Colors.primary,
  },
  copy: {
    color: Colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  section: {
    backgroundColor: Colors.surface,
    borderRadius: 28,
    padding: 28,
    gap: 20,
    shadowColor: "#1F2937",
    shadowOpacity: 0.05,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 16 },
    elevation: 2,
  },
  formSection: {
    width: "75%",
    maxWidth: 720,
    minWidth: 260,
    alignSelf: "center",
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: Colors.primary,
  },
  formRow: {
    flexDirection: "row",
    gap: 16,
    flexWrap: "wrap",
  },
  field: {
    flex: 1,
    minWidth: 220,
    gap: 6,
  },
  label: {
    color: Colors.muted,
    fontSize: 13,
    letterSpacing: 0.4,
  },
  input: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Colors.secondary,
    fontSize: 15,
    color: Colors.primary,
  },
  messageInput: {
    minHeight: 120,
    textAlignVertical: "top",
  },
  primaryButton: {
    backgroundColor: Colors.cta,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    alignSelf: "center",
    paddingHorizontal: 28,
    minWidth: 200,
  },
  primaryButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: "700",
  },
  channelList: {
    gap: 14,
  },
  channelCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 18,
    borderRadius: 20,
    backgroundColor: Colors.secondary,
  },
  channelIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  channelText: {
    flex: 1,
    gap: 4,
  },
  channelLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: Colors.primary,
  },
  channelDetail: {
    color: Colors.muted,
    fontSize: 13,
  },
  faqSection: {
    gap: 16,
  },
  faqList: {
    gap: 16,
  },
  faqItem: {
    backgroundColor: Colors.secondary,
    borderRadius: 20,
    padding: 18,
    gap: 8,
  },
  faqQuestion: {
    fontSize: 15,
    fontWeight: "600",
    color: Colors.primary,
  },
  faqAnswer: {
    color: Colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    textAlign: "center",
    color: Colors.muted,
    fontSize: 12,
  },
});
