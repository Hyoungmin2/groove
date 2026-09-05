import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { supabase } from "../lib/supabase";

// Week 1 deliverable: real phone/email signup wired to Supabase auth.
// Visual design is a placeholder — the designer's locked screens land in Week 2.

type Mode = "choose" | "email" | "verify-otp";

export default function OnboardingScreen() {
  const [mode, setMode] = useState<Mode>("choose");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usePhone, setUsePhone] = useState(false);

  async function sendCode() {
    setError(null);
    setLoading(true);
    const { error } = usePhone
      ? await supabase.auth.signInWithOtp({ phone })
      : await supabase.auth.signInWithOtp({ email });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setMode("verify-otp");
  }

  async function verifyCode() {
    setError(null);
    setLoading(true);
    const { data, error } = usePhone
      ? await supabase.auth.verifyOtp({ phone, token: otp, type: "sms" })
      : await supabase.auth.verifyOtp({ email, token: otp, type: "email" });

    if (error || !data.user) {
      setLoading(false);
      setError(error?.message ?? "Verification failed — try again.");
      return;
    }

    // First-time signup: create the row in public.users the rest of the
    // app (habits, feed, follows) all foreign-key against.
    const { error: profileError } = await supabase.from("users").upsert({
      id: data.user.id,
      username: username || `user_${data.user.id.slice(0, 8)}`,
      email: usePhone ? null : email || null,
      phone: usePhone ? phone || null : null,
    });

    setLoading(false);
    if (profileError) {
      setError(profileError.message);
      return;
    }
    // Navigation to Main happens automatically once RootNavigator sees a
    // session — see src/navigation/RootNavigator.tsx.
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Text style={styles.title}>Groove</Text>
      <Text style={styles.subtitle}>Snap it. Streak it. Share it.</Text>

      {mode === "choose" && (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="Username"
            autoCapitalize="none"
            value={username}
            onChangeText={setUsername}
          />
          <TextInput
            style={styles.input}
            placeholder={usePhone ? "Phone number" : "Email"}
            autoCapitalize="none"
            keyboardType={usePhone ? "phone-pad" : "email-address"}
            value={usePhone ? phone : email}
            onChangeText={usePhone ? setPhone : setEmail}
          />
          <Pressable
            style={styles.link}
            onPress={() => setUsePhone((v) => !v)}
          >
            <Text style={styles.linkText}>
              {usePhone ? "Use email instead" : "Use phone instead"}
            </Text>
          </Pressable>
          <Pressable
            style={styles.button}
            onPress={sendCode}
            disabled={loading || (!usePhone && !email) || (usePhone && !phone)}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Send code</Text>
            )}
          </Pressable>
        </View>
      )}

      {mode === "verify-otp" && (
        <View style={styles.form}>
          <Text style={styles.subtitle}>
            Enter the code sent to {usePhone ? phone : email}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="6-digit code"
            keyboardType="number-pad"
            value={otp}
            onChangeText={setOtp}
          />
          <Pressable style={styles.button} onPress={verifyCode} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Verify & continue</Text>
            )}
          </Pressable>
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#fff" },
  title: { fontSize: 36, fontWeight: "700", textAlign: "center" },
  subtitle: { fontSize: 15, color: "#666", textAlign: "center", marginBottom: 24 },
  form: { gap: 12 },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  link: { alignSelf: "center", paddingVertical: 4 },
  linkText: { color: "#4A55A2", fontSize: 14 },
  button: {
    backgroundColor: "#111",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  error: { color: "#C0392B", marginTop: 16, textAlign: "center" },
});
