import { Feather } from "@expo/vector-icons";
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Colors from "../../constants/Colors";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

const milestones = [
  { year: "2022", title: "La idea", body: "Detectamos que los repasos en equipo quedaban dispersos entre canales y nadie podía seguir el ritmo." },
  { year: "2023", title: "Primeras cohortes", body: "Universitarios de medicina y bootcamps probaron RECO para ordenar recursos y sostener la motivación." },
  { year: "2024", title: "Equipos híbridos", body: "Crecimos hacia empresas que combinan entrenamiento remoto con sesiones presenciales." },
];

const values: { icon: FeatherName; title: string; body: string }[] = [
  { icon: "users", title: "Mejor juntos", body: "Creemos que el aprendizaje profundo ocurre cuando cada integrante puede aportar y recibir contexto." },
  { icon: "clock", title: "Respeto por tu tiempo", body: "Automatizamos recordatorios y resúmenes para que cada minuto de repaso valga." },
  { icon: "trending-up", title: "Evolución constante", body: "Escuchamos a comunidades reales para iterar funciones que ayuden a lograr sus metas." },
];

export default function About() {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>Nuestra historia</Text>
        <Text style={styles.heading}>Repensamos cómo aprendemos en equipo</Text>
        <Text style={styles.copy}>
          RECO nació para que cada repaso se sienta organizado, motivador y compartido. Nos mueve ayudar a que los grupos
          alcancen sus objetivos sin perder tiempo coordinando.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Nuestros valores</Text>
        <View style={styles.valuesGrid}>
          {values.map((value) => (
            <View key={value.title} style={styles.valueCard}>
              <View style={styles.iconBadge}>
                <Feather name={value.icon} size={18} color={Colors.accent} />
              </View>
              <Text style={styles.cardHeading}>{value.title}</Text>
              <Text style={styles.cardBody}>{value.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Hitos que nos trajeron hasta acá</Text>
        <View style={styles.timeline}>
          {milestones.map((milestone, index) => (
            <View key={milestone.title} style={styles.milestone}>
              <View style={styles.milestoneLine}>
                <View style={styles.milestoneDot} />
                {index !== milestones.length - 1 && <View style={styles.milestoneConnector} />}
              </View>
              <View style={styles.milestoneContent}>
                <Text style={styles.milestoneYear}>{milestone.year}</Text>
                <Text style={styles.cardHeading}>{milestone.title}</Text>
                <Text style={styles.cardBody}>{milestone.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.section, styles.teamSection]}>
        <Text style={styles.sectionTitle}>Equipo distribuido, misión compartida</Text>
        <Text style={styles.copy}>
          Somos facilitadores de aprendizaje, diseñadores y desarrolladores que trabajamos remoto desde Ciudad de México,
          Buenos Aires y Madrid. Nos une la convicción de que aprender junto a otros es el camino más humano para crecer.
        </Text>
      </View>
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
    paddingBottom: 64,
    paddingTop: 48,
    gap: 40,
  },
  hero: {
    backgroundColor: Colors.surface,
    borderRadius: 28,
    padding: 28,
    shadowColor: "#1F2937",
    shadowOpacity: 0.08,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 18 },
    elevation: 3,
    gap: 12,
  },
  eyebrow: {
    textTransform: "uppercase",
    letterSpacing: 1.1,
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
    gap: 24,
    shadowColor: "#1F2937",
    shadowOpacity: 0.05,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 16 },
    elevation: 2,
  },
  teamSection: {
    alignItems: "flex-start",
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: Colors.primary,
  },
  valuesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 20,
  },
  valueCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: Colors.secondary,
    borderRadius: 20,
    padding: 20,
    gap: 10,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeading: {
    fontSize: 18,
    fontWeight: "600",
    color: Colors.primary,
  },
  cardBody: {
    color: Colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  timeline: {
    gap: 20,
  },
  milestone: {
    flexDirection: "row",
    gap: 16,
  },
  milestoneLine: {
    alignItems: "center",
  },
  milestoneDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.accent,
  },
  milestoneConnector: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.border,
    marginTop: 4,
  },
  milestoneContent: {
    flex: 1,
    gap: 6,
  },
  milestoneYear: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.muted,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
});
