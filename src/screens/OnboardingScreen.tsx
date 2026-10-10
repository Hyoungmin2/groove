import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  useFonts,
  AveriaSerifLibre_400Regular,
  AveriaSerifLibre_700Bold,
} from "@expo-google-fonts/averia-serif-libre";
import { Archivo_400Regular, Archivo_600SemiBold } from "@expo-google-fonts/archivo";
import { supabase } from "../lib/supabase";
import type { User } from "../types";

// Full onboarding flow, matching the designer's Figma (Onboarding section,
// node 3122:12634) as of Week 3. Auth backend is now email+password
// (supabase.auth.signUp / signInWithPassword) instead of OTP — see
// supabase/migrations/002_password_auth_and_profile.sql for the matching
// schema change.
//
// Flow (Sign up): Welcome -> Email -> Password -> [signUp()] -> Verify
// (6-digit code from the "Confirm signup" email template, which is
// configured to send `{{ .Token }}` — see the SMTP/Brevo setup notes) ->
// Name -> Username (live availability check) -> Better together (friend
// suggestions) -> Landing -> Main.
// Flow (Sign in): Welcome -> Log in (email+password) -> Main.
//
// Known deviations from the Figma file (flagged here on purpose, per the
// project's "spec-deviation tracking" habit):
//  - The "01- LogIn" screen shows Username + Email inputs with no password
//    field. Since the backend is password-based, this screen is
//    implemented as Email + Password instead (username isn't needed to
//    sign in).
//  - There's no Figma screen for the signup-verification step (it doesn't
//    exist in the design because the design assumes email-link
//    confirmation). It's built here to match the *existing* OTP-input
//    style already used elsewhere in the app, with no progress bar.
//  - The back chevron is only wired up on Welcome/Email/Password/Log in.
//    Once signUp() succeeds you have a real (if incomplete) account, so
//    Verify/Name/Username/Friends are forward-only rather than letting you
//    "go back" into a half-created account.
//  - The "02- Landing" (return-user "Welcome back") screen isn't shown on
//    sign-in — signing in takes you straight to Main. Only the "05 -
//    Landing" (post-signup) screen is implemented, since it fits naturally
//    into the new-account wizard.

type Mode =
  | "welcome"
  | "login"
  | "signup-email"
  | "signup-password"
  | "signup-verify"
  | "signup-name"
  | "signup-username"
  | "signup-friends"
  | "signup-landing";

type UsernameStatus = "idle" | "checking" | "available" | "taken";

type Props = {
  // True if a Supabase session already exists when this screen mounts —
  // i.e. the app was relaunched after email verification but before the
  // profile (name/username/friends) was finished. See RootNavigator.
  hasSession?: boolean;
  onProfileComplete?: () => void;
};

export default function OnboardingScreen({ hasSession, onProfileComplete }: Props) {
  const [mode, setMode] = useState<Mode>(hasSession ? "signup-name" : "welcome");
  const [fontsLoaded] = useFonts({
    AveriaSerifLibre_400Regular,
    AveriaSerifLibre_700Bold,
    Archivo_400Regular,
    Archivo_600SemiBold,
  });

  // Sign up
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>("idle");
  const [suggestedFriends, setSuggestedFriends] = useState<User[]>([]);
  const [selectedFriendIds, setSelectedFriendIds] = useState<Set<string>>(new Set());

  // Log in
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live username-availability check, debounced. Only reachable once a
  // session exists (post email-verification), which is what the "users are
  // publicly readable to signed-in users" RLS policy requires.
  useEffect(() => {
    const trimmed = username.trim().toLowerCase();
    if (trimmed.length < 3) {
      setUsernameStatus("idle");
      return;
    }
    setUsernameStatus("checking");
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from("users")
        .select("id")
        .eq("username", trimmed)
        .maybeSingle();
      setUsernameStatus(data ? "taken" : "available");
    }, 400);
    return () => clearTimeout(timer);
  }, [username]);

  async function handleSignUp() {
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.signUp({ email: email.trim(), password });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setMode("signup-verify");
  }

  async function handleVerify() {
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: otp,
      type: "signup",
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setMode("signup-name");
  }

  async function handleResendCode() {
    setError(null);
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim() });
    if (error) setError(error.message);
  }

  async function handleCreateProfile() {
    setError(null);
    setLoading(true);
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) {
      setLoading(false);
      setError("Your session expired — please sign up again.");
      setMode("signup-email");
      return;
    }
    // NOTE: intentionally NOT writing email here. public.users.email has no
    // SELECT grant for authenticated (privacy — see supabase/schema.sql
    // "users column privacy"), and an upsert()'s ON CONFLICT DO UPDATE
    // references EXCLUDED.<col> for every column in the payload, which
    // requires SELECT on that column too — including it caused a
    // "permission denied for table users" (42501) on every signup. Your own
    // email is already available via supabase.auth.getUser() when needed.
    const { error: profileError } = await supabase.from("users").upsert({
      id: uid,
      username: username.trim().toLowerCase(),
      first_name: firstName.trim() || null,
      last_name: lastName.trim() || null,
    });
    setLoading(false);
    if (profileError) {
      setError(profileError.message);
      return;
    }
    setMode("signup-friends");
    loadSuggestedFriends(uid);
  }

  async function loadSuggestedFriends(uid: string) {
    const { data } = await supabase
      .from("users")
      .select("id, username, first_name, last_name, avatar_url, created_at")
      .neq("id", uid)
      .order("created_at", { ascending: false })
      .limit(6);
    const friends = (data ?? []) as User[];
    setSuggestedFriends(friends);
    // Everyone starts pre-selected, matching the Figma "4 friends selected"
    // default — tapping a card toggles them off/on.
    setSelectedFriendIds(new Set(friends.map((f) => f.id)));
  }

  function toggleFriend(id: string) {
    setSelectedFriendIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleConfirmFriends() {
    setError(null);
    setLoading(true);
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (uid && selectedFriendIds.size > 0) {
      const rows = Array.from(selectedFriendIds).map((following_id) => ({
        follower_id: uid,
        following_id,
      }));
      // Best-effort: an individual duplicate/RLS hiccup here shouldn't block
      // finishing onboarding.
      await supabase.from("follows").insert(rows);
    }
    setLoading(false);
    setMode("signup-landing");
  }

  async function handleLogin() {
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPassword,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
    }
    // On success RootNavigator picks up the new session (and finds an
    // existing profile row) and switches to Main automatically.
  }

  if (!fontsLoaded) {
    return <View style={styles.welcomeContainer} />;
  }

  // --- Welcome (Figma: node 3122:12635) ---
  if (mode === "welcome") {
    return (
      <View style={styles.welcomeContainer}>
        <View style={styles.welcomeTitleBlock}>
          <Text style={styles.welcomeLogo}>groove</Text>
          <Text style={styles.welcomeTagline}>
            Joyful ride of building healthy habits
          </Text>
        </View>
        <View style={styles.welcomeCtaBlock}>
          <Text style={styles.welcomeCtaCaption}>
            Share live actions of your habits
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => setMode("signup-email")}
          >
            <Text style={styles.primaryButtonText}>Create an account</Text>
          </Pressable>
          <Pressable style={styles.textButton} onPress={() => setMode("login")}>
            <Text style={styles.textButtonText}>Sign In</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // --- Log in (Figma: node 3122:12651 / 3122:12656 — email+password, see
  // the deviation note at the top of this file) ---
  if (mode === "login") {
    return (
      <OnboardingLayout onBack={() => setMode("welcome")}>
        <View style={styles.form}>
          <Text style={styles.heading}>Let's log back in!</Text>
          <View style={styles.inputStack}>
            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor="#A6A39F"
              autoCapitalize="none"
              keyboardType="email-address"
              value={loginEmail}
              onChangeText={setLoginEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#A6A39F"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={loginPassword}
              onChangeText={setLoginPassword}
            />
          </View>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <View style={styles.bottomBlock}>
          <LegalFooter />
          <ContinueButton
            label="Continue"
            loading={loading}
            disabled={!loginEmail.trim() || !loginPassword}
            onPress={handleLogin}
          />
        </View>
      </OnboardingLayout>
    );
  }

  // --- 01 - Email (Figma: node 3122:12646 / 3122:12708) ---
  if (mode === "signup-email") {
    const valid = /\S+@\S+\.\S+/.test(email.trim());
    return (
      <OnboardingLayout progress={0} onBack={() => setMode("welcome")}>
        <View style={styles.form}>
          <Text style={styles.heading}>What's your email?</Text>
          <View style={styles.inputStack}>
            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor="#A6A39F"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </View>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <View style={styles.bottomBlock}>
          <LegalFooter />
          <ContinueButton
            label="Continue"
            disabled={!valid}
            onPress={() => setMode("signup-password")}
          />
        </View>
      </OnboardingLayout>
    );
  }

  // --- 02 - Password (Figma: node 3122:12661 / 3122:12705) ---
  if (mode === "signup-password") {
    return (
      <OnboardingLayout progress={1} onBack={() => setMode("signup-email")}>
        <View style={styles.form}>
          <Text style={styles.heading}>Create a password</Text>
          <View style={styles.inputStack}>
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#A6A39F"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={setPassword}
            />
          </View>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <ContinueButton
          label="Continue"
          loading={loading}
          disabled={password.length < 6}
          onPress={handleSignUp}
        />
      </OnboardingLayout>
    );
  }

  // --- Verify (not in Figma — see deviation note at top of file) ---
  if (mode === "signup-verify") {
    return (
      <OnboardingLayout>
        <View style={styles.form}>
          <Text style={styles.heading}>Check your email</Text>
          <Text style={styles.subheadingText}>
            Enter the code we sent to {email}
          </Text>
          <View style={styles.inputStack}>
            <TextInput
              style={styles.input}
              placeholder="Code"
              placeholderTextColor="#A6A39F"
              keyboardType="number-pad"
              value={otp}
              onChangeText={setOtp}
            />
          </View>
          <Pressable onPress={handleResendCode}>
            <Text style={styles.linkText}>Resend code</Text>
          </Pressable>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <ContinueButton
          label="Verify & continue"
          loading={loading}
          disabled={otp.trim().length === 0}
          onPress={handleVerify}
        />
      </OnboardingLayout>
    );
  }

  // --- 03 - Name (Figma: node 3122:12664 / 3122:12702) ---
  if (mode === "signup-name") {
    return (
      <OnboardingLayout progress={2}>
        <View style={styles.form}>
          <Text style={styles.heading}>What's your name?</Text>
          <View style={styles.inputStack}>
            <TextInput
              style={styles.input}
              placeholder="First name"
              placeholderTextColor="#A6A39F"
              value={firstName}
              onChangeText={setFirstName}
            />
            <TextInput
              style={styles.input}
              placeholder="Last name"
              placeholderTextColor="#A6A39F"
              value={lastName}
              onChangeText={setLastName}
            />
          </View>
        </View>
        <ContinueButton
          label="Continue"
          disabled={!firstName.trim() || !lastName.trim()}
          onPress={() => setMode("signup-username")}
        />
      </OnboardingLayout>
    );
  }

  // --- 04 - Username (Figma: node 3122:12667 / 3122:12670 / 3122:12673) ---
  if (mode === "signup-username") {
    return (
      <OnboardingLayout progress={3}>
        <View style={styles.form}>
          <Text style={styles.heading}>Pick your username</Text>
          <View style={styles.inputStack}>
            <TextInput
              style={styles.input}
              placeholder="Username"
              placeholderTextColor="#A6A39F"
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
            />
          </View>
          {usernameStatus === "available" && (
            <View style={styles.tagPositive}>
              <Text style={styles.tagPositiveText}>This username is available</Text>
            </View>
          )}
          {usernameStatus === "taken" && (
            <View style={styles.tagNegative}>
              <Text style={styles.tagNegativeText}>This username is not available</Text>
            </View>
          )}
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <ContinueButton
          label="Continue"
          loading={loading}
          disabled={usernameStatus !== "available"}
          onPress={handleCreateProfile}
        />
      </OnboardingLayout>
    );
  }

  // --- 05 - Better together (Figma: node 3122:12676) ---
  if (mode === "signup-friends") {
    const selectedCount = selectedFriendIds.size;
    return (
      <OnboardingLayout progress={4}>
        <View style={[styles.form, { flex: 1 }]}>
          <Text style={styles.heading}>Better together</Text>
          <Text style={styles.subheadingText}>
            Invite a few friends and turn small daily wins into a shared rhythm.
          </Text>
          <View style={styles.starterCircleCard}>
            <Text style={styles.starterCircleTitle}>Your starter circle</Text>
            <Text style={styles.starterCircleSubtitle}>
              {selectedCount} friend{selectedCount === 1 ? "" : "s"} selected
            </Text>
          </View>
          <ScrollView style={styles.friendStack} showsVerticalScrollIndicator={false}>
            {suggestedFriends.map((friend) => {
              const selected = selectedFriendIds.has(friend.id);
              const displayName =
                [friend.first_name, friend.last_name].filter(Boolean).join(" ") ||
                friend.username;
              const initial = displayName.charAt(0).toUpperCase();
              return (
                <Pressable
                  key={friend.id}
                  style={[styles.friendCard, selected ? styles.friendCardSelected : styles.friendCardUnselected]}
                  onPress={() => toggleFriend(friend.id)}
                >
                  <View style={styles.friendAvatar}>
                    <Text style={styles.friendAvatarText}>{initial}</Text>
                  </View>
                  <View>
                    <Text
                      style={selected ? styles.friendNameSelected : styles.friendNameUnselected}
                    >
                      {displayName}
                    </Text>
                    <Text
                      style={selected ? styles.friendHandleSelected : styles.friendHandleUnselected}
                    >
                      @{friend.username}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            {suggestedFriends.length === 0 && (
              <Text style={styles.subheadingText}>
                No other Groove users yet — invite friends once they've joined!
              </Text>
            )}
          </ScrollView>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <ContinueButton label="Continue" loading={loading} onPress={handleConfirmFriends} />
      </OnboardingLayout>
    );
  }

  // --- 06 - Landing (Figma: node 3122:12644) ---
  if (mode === "signup-landing") {
    return (
      <Pressable style={styles.landingContainer} onPress={onProfileComplete}>
        <View style={styles.landingTitleBlock}>
          <Text style={styles.landingHeading}>Welcome to Groove</Text>
          <Text style={styles.landingSubheading}>Let's make your first routine</Text>
        </View>
      </Pressable>
    );
  }

  return null;
}

// --- Shared onboarding-step chrome (back button + progress bar + bottom
// safe area), used by every step except Welcome/Landing. ---

function OnboardingLayout({
  children,
  onBack,
  progress,
}: {
  children: React.ReactNode;
  onBack?: () => void;
  progress?: number;
}) {
  return (
    <KeyboardAvoidingView
      style={styles.stepContainer}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.stepTop}>
        {onBack ? (
          <Pressable style={styles.backButton} onPress={onBack}>
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>
        ) : (
          <View style={styles.backButtonSpacer} />
        )}
        {progress !== undefined && <ProgressBar active={progress} />}
        {children}
      </View>
    </KeyboardAvoidingView>
  );
}

function ProgressBar({ active }: { active: number }) {
  return (
    <View style={styles.progressBar}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View
          key={i}
          style={[styles.progressSegment, i === active && styles.progressSegmentActive]}
        />
      ))}
    </View>
  );
}

function ContinueButton({
  label,
  onPress,
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      style={[styles.continueButton, disabled && styles.continueButtonDisabled]}
      onPress={onPress}
      disabled={disabled || loading}
    >
      {loading ? (
        <ActivityIndicator color="#2A2B04" />
      ) : (
        <Text style={[styles.continueButtonText, disabled && styles.continueButtonTextDisabled]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function LegalFooter() {
  return (
    <Text style={styles.legalFooter}>
      By tapping Continue, you are agreeing to our{" "}
      <Text style={styles.legalFooterLink}>Terms of Service</Text> and{" "}
      <Text style={styles.legalFooterLink}>Privacy Policy</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  // --- Welcome / Landing (Figma: node 3122:12635, 3122:12644) ---
  welcomeContainer: {
    flex: 1,
    backgroundColor: "#FFFDF8",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 44,
    paddingBottom: 32,
  },
  welcomeTitleBlock: {
    alignItems: "center",
    gap: 8,
  },
  welcomeLogo: {
    fontFamily: "AveriaSerifLibre_700Bold",
    fontSize: 48,
    lineHeight: 48 * 1.2,
    letterSpacing: -0.96,
    color: "#393735",
  },
  welcomeTagline: {
    fontFamily: "Archivo_400Regular",
    fontSize: 16,
    lineHeight: 16 * 1.4,
    color: "#393735",
  },
  welcomeCtaBlock: {
    width: "100%",
    alignItems: "center",
    gap: 16,
    marginTop: 312,
  },
  welcomeCtaCaption: {
    fontFamily: "Archivo_400Regular",
    fontSize: 14,
    lineHeight: 14 * 1.4,
    color: "#706D6A",
    textAlign: "center",
    width: "100%",
  },
  landingContainer: {
    flex: 1,
    backgroundColor: "#FFFDF8",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  landingTitleBlock: {
    alignItems: "center",
    gap: 8,
  },
  landingHeading: {
    fontFamily: "AveriaSerifLibre_700Bold",
    fontSize: 24,
    lineHeight: 24 * 1.2,
    letterSpacing: -0.48,
    color: "#393735",
    textAlign: "center",
  },
  landingSubheading: {
    fontFamily: "Archivo_400Regular",
    fontSize: 20,
    lineHeight: 20 * 1.2,
    color: "#706D6A",
    textAlign: "center",
  },
  primaryButton: {
    width: "100%",
    backgroundColor: "#EFF621",
    borderWidth: 1,
    borderColor: "#F0F573",
    borderRadius: 9999,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 16,
    color: "#2A2B04",
  },
  textButton: {
    width: "100%",
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  textButtonText: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 16,
    color: "#706D6A",
  },

  // --- Shared onboarding-step chrome ---
  stepContainer: {
    flex: 1,
    backgroundColor: "#FFFDF8",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 44,
    paddingBottom: 36,
  },
  stepTop: {
    flex: 1,
    gap: 24,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 32,
    backgroundColor: "#F9F6EF",
    borderWidth: 1,
    borderColor: "#DDDAD4",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonSpacer: {
    height: 44,
  },
  backButtonText: {
    fontSize: 22,
    color: "#393735",
    marginRight: 2,
  },
  progressBar: {
    flexDirection: "row",
    gap: 6,
    height: 5,
    width: "100%",
  },
  progressSegment: {
    flex: 1,
    height: 5,
    borderRadius: 999,
    backgroundColor: "#DDDAD4",
  },
  progressSegmentActive: {
    backgroundColor: "#F0F573",
  },
  bottomBlock: {
    gap: 16,
    alignItems: "center",
    width: "100%",
  },

  // --- Form / input / heading, shared across onboarding steps ---
  form: { gap: 16 },
  heading: {
    fontFamily: "AveriaSerifLibre_400Regular",
    fontSize: 32,
    lineHeight: 32 * 1.2,
    color: "#393735",
  },
  subheadingText: {
    fontFamily: "Archivo_400Regular",
    fontSize: 16,
    lineHeight: 16 * 1.4,
    color: "#706D6A",
  },
  inputStack: { gap: 8 },
  input: {
    backgroundColor: "#FFFDF8",
    borderWidth: 1,
    borderColor: "#DDDAD4",
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: "Archivo_400Regular",
    fontSize: 16,
    color: "#393735",
  },
  linkText: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 14,
    color: "#706D6A",
  },
  legalFooter: {
    fontFamily: "Archivo_400Regular",
    fontSize: 14,
    lineHeight: 14 * 1.4,
    color: "#A6A39F",
    textAlign: "center",
  },
  legalFooterLink: {
    color: "#706D6A",
  },
  continueButton: {
    width: "100%",
    backgroundColor: "#F0F573",
    borderWidth: 1,
    borderColor: "#F0F573",
    borderRadius: 9999,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  continueButtonDisabled: {
    backgroundColor: "#DDDAD4",
    borderColor: "#C2BFBA",
  },
  continueButtonText: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 16,
    color: "#2A2B04",
  },
  continueButtonTextDisabled: {
    color: "#C2BFBA",
  },
  error: { color: "#C0392B", textAlign: "center", fontFamily: "Archivo_400Regular" },

  // --- Username availability tags (Figma: node 3122:12670 / 3122:12673) ---
  tagPositive: {
    alignSelf: "flex-start",
    backgroundColor: "#14AE5C",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tagPositiveText: {
    fontFamily: "Archivo_400Regular",
    fontSize: 16,
    color: "#EBFFEE",
  },
  tagNegative: {
    alignSelf: "flex-start",
    backgroundColor: "#C00F0C",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tagNegativeText: {
    fontFamily: "Archivo_400Regular",
    fontSize: 16,
    color: "#FEE9E7",
  },

  // --- Better together / friend suggestions (Figma: node 3122:12676) ---
  starterCircleCard: {
    backgroundColor: "#EFF621",
    borderWidth: 1,
    borderColor: "#DFE52B",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  starterCircleTitle: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 16,
    color: "#2A2B04",
  },
  starterCircleSubtitle: {
    fontFamily: "Archivo_400Regular",
    fontSize: 14,
    color: "#5F6104",
  },
  friendStack: { flex: 1 },
  friendCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
  },
  friendCardSelected: {
    backgroundColor: "#F0F573",
    borderColor: "#DFE52B",
  },
  friendCardUnselected: {
    backgroundColor: "#F9F6EF",
    borderColor: "#C2BFBA",
  },
  friendAvatar: {
    width: 40,
    height: 40,
    borderRadius: 9999,
    backgroundColor: "#DFE52B",
    borderWidth: 1,
    borderColor: "#F0F573",
    alignItems: "center",
    justifyContent: "center",
  },
  friendAvatarText: {
    fontFamily: "Archivo_400Regular",
    fontSize: 20,
    color: "#2A2B04",
  },
  friendNameSelected: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 16,
    color: "#2A2B04",
  },
  friendNameUnselected: {
    fontFamily: "Archivo_600SemiBold",
    fontSize: 16,
    color: "#706D6A",
  },
  friendHandleSelected: {
    fontFamily: "Archivo_400Regular",
    fontSize: 14,
    color: "#888B09",
  },
  friendHandleUnselected: {
    fontFamily: "Archivo_400Regular",
    fontSize: 14,
    color: "#A6A39F",
  },
});
