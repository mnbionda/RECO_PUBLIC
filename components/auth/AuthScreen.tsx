import { useRouter } from "expo-router";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "../../constants/Colors";
import { UserContext } from "../../context/UserContext";
import { auth } from "../../lib/firebase";
import { mapUser } from "../../lib/mapUser";
import { updateUserDoc } from "../../lib/services/users";

type Mode = "login" | "register";

interface AuthScreenProps {
  initialMode?: Mode;
}

const AuthScreen: React.FC<AuthScreenProps> = ({ initialMode = "login" }) => {
  const { setUser } = useContext(UserContext);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [secure, setSecure] = useState(true);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const toggleMode = () => {
    setMsg(null);
    setMode((m) => (m === "login" ? "register" : "login"));
  };

  const validate = () => {
    if (!email.trim()) return "Ingresá tu email";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Email inválido";
    if (!password) return "Ingresá tu contraseña";
    if (mode === "register" && !displayName.trim()) return "Ingresá tu nombre";
    if (password.length < 6) return "La contraseña debe tener al menos 6 caracteres";
    return null;
  };

  const onSubmit = async () => {
    setMsg(null);
    const err = validate();
    if (err) {
      setMsg(err);
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
          await updateUserDoc({ displayName: displayName.trim() });
        }
      }

      setUser(mapUser(auth.currentUser));
      router.replace("/");
    } catch (e: any) {
      let m = e?.message || "Error desconocido";
      if (m.includes("auth/invalid-email")) m = "Email inválido";
      if (m.includes("auth/invalid-credential") || m.includes("auth/wrong-password")) m = "Credenciales inválidas";
      if (m.includes("auth/user-not-found")) m = "Usuario no encontrado";
      if (m.includes("auth/email-already-in-use")) m = "Ese email ya está en uso";
      if (m.includes("network-request-failed")) m = "No hay conexión con el servidor";
      setMsg(m);
    } finally {
      setLoading(false);
    }
  };

  const onReset = async () => {
    setMsg(null);
    if (!email.trim()) {
      setMsg("Ingresá tu email para enviar el reset");
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setMsg("Te enviamos un correo para resetear la contraseña");
    } catch (e: any) {
      let m = e?.message || "Error enviando el correo";
      if (m.includes("auth/invalid-email")) m = "Email inválido";
      if (m.includes("auth/user-not-found")) m = "No hay cuenta asociada a ese email";
      setMsg(m);
    } finally {
      setLoading(false);
    }
  };

  const formTitle = mode === "login" ? "Iniciar sesión" : "Crear cuenta";
  const heroCopy = useMemo(
    () =>
      mode === "login"
        ? "Bienvenido de vuelta. Seguí tus repasos y retoma donde lo dejaste."
        : "Sumate a RECO y traé a tu equipo para preparar el próximo repaso juntos.",
    [mode]
  );

  const inputProps = {
    placeholderTextColor: "rgba(255,255,255,0.35)",
    selectionColor: Colors.accent,
  };

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top, 24),
          paddingBottom: Math.max(insets.bottom, 32),
        },
      ]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingHorizontal: isWide ? 48 : 24 }]}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View style={[styles.hero, isWide && styles.heroWide]}>
            <Text style={styles.brand}>RECO</Text>
            <Text style={styles.eyebrow}>{mode === "login" ? "Retomar" : "Crear equipo"}</Text>
            <Text style={styles.heading}>{formTitle}</Text>
            <Text style={styles.copy}>{heroCopy}</Text>
          </View>

          <View style={[styles.card, isWide && styles.cardWide]}>
            <View style={styles.modeToggle}>
              <TouchableOpacity
                style={[styles.modeButton, mode === "login" && styles.modeButtonActive]}
                onPress={() => setMode("login")}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.modeText,
                    mode === "login" && styles.modeTextActive,
                  ]}
                >
                  Ingreso
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeButton, mode === "register" && styles.modeButtonActive]}
                onPress={() => setMode("register")}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.modeText,
                    mode === "register" && styles.modeTextActive,
                  ]}
                >
                  Registro
                </Text>
              </TouchableOpacity>
            </View>

            {mode === "register" && (
              <View style={styles.field}>
                <Text style={styles.label}>Nombre</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  autoCapitalize="words"
                  placeholder="Tu nombre"
                  returnKeyType="next"
                  {...inputProps}
                />
              </View>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="tu@email.com"
                returnKeyType="next"
                textContentType="emailAddress"
                {...inputProps}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Contraseña</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={secure}
                  placeholder="••••••••"
                  textContentType="password"
                  {...inputProps}
                />
                <TouchableOpacity
                  style={styles.toggle}
                  onPress={() => setSecure((s) => !s)}
                  disabled={loading}
                >
                  <Text style={styles.toggleText}>{secure ? "Mostrar" : "Ocultar"}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {!!msg && <Text style={styles.message}>{msg}</Text>}

            <TouchableOpacity
              style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}
              onPress={onSubmit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={Colors.white} />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {mode === "login" ? "Entrar" : "Registrarme"}
                </Text>
              )}
            </TouchableOpacity>

            {mode === "login" && (
              <TouchableOpacity
                onPress={onReset}
                disabled={loading}
                style={styles.subAction}
              >
                <Text style={styles.subActionText}>¿Olvidaste tu contraseña?</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity onPress={toggleMode} disabled={loading} style={styles.switchAction}>
              <Text style={styles.switchText}>
                {mode === "login"
                  ? "¿No tenés cuenta? Registrate"
                  : "¿Ya tenés cuenta? Iniciá sesión"}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    gap: 28,
  },
  hero: {
    gap: 12,
  },
  heroWide: {
    maxWidth: 520,
    alignSelf: "center",
    alignItems: "center",
  },
  brand: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 1,
    color: Colors.accent,
  },
  eyebrow: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: Colors.muted,
  },
  heading: {
    fontSize: 32,
    fontWeight: "800",
    color: Colors.primary,
  },
  copy: {
    fontSize: 15,
    color: Colors.muted,
    lineHeight: 22,
  },
  card: {
    backgroundColor: Colors.primary,
    borderRadius: 28,
    padding: 28,
    gap: 18,
    shadowColor: "#1F2937",
    shadowOpacity: 0.18,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 22 },
    elevation: 6,
  },
  cardWide: {
    maxWidth: 520,
    alignSelf: "center",
  },
  modeToggle: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: "center",
  },
  modeButtonActive: {
    backgroundColor: Colors.surface,
  },
  modeText: {
    color: "rgba(255,255,255,0.65)",
    fontWeight: "600",
  },
  modeTextActive: {
    color: Colors.primary,
  },
  field: {
    gap: 8,
  },
  label: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 13,
    letterSpacing: 0.4,
  },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 16,
    paddingVertical: Platform.select({ ios: 14, android: 12, default: 12 }),
    color: Colors.white,
    fontSize: 16,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  passwordInput: {
    flex: 1,
  },
  toggle: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  toggleText: {
    color: Colors.white,
    fontWeight: "600",
  },
  primaryButton: {
    backgroundColor: Colors.cta,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: "700",
  },
  subAction: {
    alignSelf: "flex-start",
  },
  subActionText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    textDecorationLine: "underline",
  },
  switchAction: {
    alignItems: "center",
    paddingTop: 4,
  },
  switchText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 13,
  },
  message: {
    backgroundColor: "rgba(244, 162, 97, 0.2)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: Colors.white,
    fontSize: 13,
  },
});

export default AuthScreen;
