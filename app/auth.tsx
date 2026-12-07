import { router, useLocalSearchParams, type Href } from "expo-router";
import { Image } from "expo-image";
import {
  Lock,
  Mail,
  MailCheck,
  MessageSquareText,
  ShieldCheck,
  X,
} from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  FadeInDown,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  checkEmailConfirmed,
  isEmail,
  MIN_PASSWORD,
  recordConsent,
  requestPasswordReset,
  resendConfirmation,
  signInWithEmail,
  signUpWithEmail,
} from "@/api/authAccount";
import { continueWith } from "@/api/nativeAuth";
import { type SocialProvider } from "@/api/socialAuth";
import { AgeTermsCheck } from "@/components/AgeTermsCheck";
import {
  AUTH,
  useCompact,
  AuthBackground,
  AuthButton,
  AuthCard,
  AuthInput,
  AuthTitle,
  OrDivider,
  SocialButtons,
} from "@/components/auth/AuthUI";
import { FormField, SelectField } from "@/components/seller/FormField";
import {
  AUTH_DEMO_MODE,
  COUNTRIES,
  DEMO_OTP_CODE,
  SMS_AUTH_AVAILABLE,
  useAuth,
  type CountryCode,
} from "@/store/useAuth";
import { usePicker, usePickerResult } from "@/store/usePicker";
import { colors, fonts, radii, spacing } from "@/theme";
import { haptics } from "@/utils/haptics";

const RESEND_SECONDS = 30;
const LOGO = require("../assets/brand/logo-horizontal.png");

/**
 * Connexion : par e-mail et mot de passe (toujours), et par SMS quand un fournisseur est configuré.
 * Créer un compte garde tout ce qui a déjà été fait sur l'appareil (boutique, commandes, favoris).
 */
/**
 * embedded : affiché directement dans l'onglet Profil quand on n'a pas encore de compte
 * (plein écran, sans barre d'onglets). Une fois connecté, le Profil s'affiche à sa place ;
 * la croix ramène à l'Accueil.
 */
export function AuthScreen({ embedded = false }: { embedded?: boolean }) {
  const params = useLocalSearchParams<{ next?: string; mode?: string }>();
  const next = embedded ? undefined : params.next;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Maquette : la photo reste visible à gauche, le formulaire est décalé à droite.
  const wide = width >= 900;
  const compact = useCompact();
  // L'écran ne défile pas : seulement quand le clavier est ouvert (pour atteindre les champs).
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboard(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboard(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const leftSpace = wide
    ? Math.max(width * 0.42, width - 620)
    : width < 420
      ? Math.round(width * 0.07)
      : Math.min(Math.round(width * 0.18), 140);
  const requestOtp = useAuth((s) => s.requestOtp);
  const verifyOtp = useAuth((s) => s.verifyOtp);
  const openPicker = usePicker((s) => s.open);

  // E-mail et mot de passe
  const [method, setMethod] = useState<"email" | "sms">("email");
  // Session expirée : on propose directement de se reconnecter.
  const expired = useAuth((s) => s.expired);
  const [mode, setMode] = useState<"signup" | "signin">(
    // « boutiq://auth?mode=signin » (après un nouveau mot de passe) : directement « Se connecter ».
    useAuth.getState().expired || params.mode === "signin" ? "signin" : "signup",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailStep, setEmailStep] = useState<"form" | "confirm" | "forgot">("form");
  const [info, setInfo] = useState<string | null>(null);

  const [countryCode, setCountryCode] = useState<CountryCode>("CI");
  const [local, setLocal] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Inscription : 18 ans ou plus + conditions et confidentialité acceptées (obligatoire).
  const [accepted, setAccepted] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const codeInput = useRef<ComponentRef<typeof TextInput>>(null);
  const shake = useSharedValue(0);

  usePickerResult("country", (v) => setCountryCode(v as CountryCode));

  const country = COUNTRIES.find((c) => c.code === countryCode) ?? COUNTRIES[0];
  const digits = local.replace(/\D/g, "");
  const phoneValid =
    digits.length >= country.digits - 1 && digits.length <= country.digits + 1;
  const fullPhone = `${country.dial} ${digits}`;

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.value }],
  }));

  const sendCode = async () => {
    if (!accepted) {
      setConsentMissing(true);
      return;
    }
    if (!phoneValid) {
      setError(`Numéro à ${country.digits} chiffres attendu`);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await requestOtp(fullPhone);
    } catch (e) {
      setLoading(false);
      setError((e as Error).message);
      return;
    }
    setLoading(false);
    haptics.light();
    setStep("code");
    setCode("");
    setCooldown(RESEND_SECONDS);
    setTimeout(() => codeInput.current?.focus(), 350);
  };

  const submitCode = async (value: string) => {
    setLoading(true);
    const ok = await verifyOtp(fullPhone, value);
    setLoading(false);
    if (!ok) {
      haptics.medium();
      setError("Code incorrect. Vérifiez le SMS reçu.");
      shake.value = withSequence(
        withTiming(-10, { duration: 50 }),
        withTiming(10, { duration: 50 }),
        withTiming(-6, { duration: 50 }),
        withTiming(0, { duration: 50 }),
      );
      setCode("");
      return;
    }
    await recordConsent();
    haptics.success();
    leave();
  };

  // Connecté : retour à la page demandée. Dans l'onglet Profil, le Profil remplace tout seul cet écran.
  const leave = () => {
    if (!embedded) router.replace((next as Href) ?? "/account");
  };
  const done = () => {
    haptics.success();
    leave();
  };

  const submitEmail = async () => {
    if (loading) return;
    if (!isEmail(email)) return setError("Entrez une adresse e-mail valide.");
    if (password.length < MIN_PASSWORD)
      return setError(
        `Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`,
      );
    if (mode === "signup" && !accepted) {
      setConsentMissing(true);
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "signin") {
        await signInWithEmail(email, password);
        done();
      } else if ((await signUpWithEmail(email, password)) === "done") {
        done();
      } else {
        haptics.light();
        setEmailStep("confirm");
      }
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // « Mot de passe oublié » : lien envoyé par e-mail, le nouveau mot de passe se choisit sur boutiq.pro.
  const [resetSent, setResetSent] = useState(false);
  const sendReset = async () => {
    if (loading) return;
    if (!isEmail(email)) return setError("Entrez une adresse e-mail valide.");
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      await requestPasswordReset(email);
      haptics.light();
      setResetSent(true);
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  const openForgot = () => {
    setEmailStep("forgot");
    setResetSent(false);
    setError(null);
    setInfo(null);
  };

  const confirmEmail = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    const ok = await checkEmailConfirmed(email).catch(() => false);
    setLoading(false);
    if (ok) done();
    else
      setError(
        "Pas encore confirmé. Ouvrez l’e-mail reçu, touchez le lien, puis revenez ici.",
      );
  };

  const resend = async () => {
    setError(null);
    try {
      await resendConfirmation(email);
      setInfo(
        "E-mail renvoyé. Pensez à regarder dans les courriers indésirables.",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const back = () => {
    if (method === "sms" && step === "code") setStep("phone");
    else if (method === "email" && emailStep !== "form") {
      setEmailStep("form");
      setError(null);
      setInfo(null);
    }
    else if (embedded) router.navigate("/");
    else router.back();
  };

  const switchMode = () => {
    setMode(mode === "signup" ? "signin" : "signup");
    setError(null);
    setInfo(null);
    setConsentMissing(false);
  };
  // Google / Apple : à l'inscription, la case 18 ans doit être cochée avant.
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
  const [socialError, setSocialError] = useState<string | null>(null);
  const social = async (provider: SocialProvider) => {
    setError(null);
    setInfo(null);
    setSocialError(null);
    if (mode === "signup" && !accepted) {
      setConsentMissing(true);
      return;
    }
    setSocialBusy(provider);
    try {
      const ok = await continueWith(provider, {
        consent: mode === "signup" && accepted,
        next,
      });
      if (ok) done();
    } catch (e) {
      haptics.medium();
      setSocialError((e as Error).message);
    } finally {
      setSocialBusy(null);
    }
  };


  const consent = (
    <AgeTermsCheck
      checked={accepted}
      onChange={(v) => {
        setAccepted(v);
        setConsentMissing(false);
        setError(null);
      }}
      error={consentMissing}
    />
  );

  const heading =
    method === "email" && emailStep === "forgot"
      ? {
          title: "Mot de passe oublié",
          subtitle: "Recevez un lien pour en choisir un nouveau.",
        }
      : method === "email" && emailStep === "confirm"
      ? {
          title: "Confirmez votre e-mail",
          subtitle: "Plus qu’une étape avant de commencer.",
        }
      : method === "sms"
        ? {
            title: step === "code" ? "Code reçu par SMS" : "Connexion",
            subtitle: "Pas de mot de passe à retenir.",
          }
        : mode === "signup"
          ? {
              title: "Créer mon compte",
              subtitle: "Votre univers shopping commence ici.",
            }
          : { title: "Connexion", subtitle: "Heureux de vous revoir." };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <AuthBackground wide={wide} />

      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <Pressable
          onPress={back}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={8}
        >
          <X size={22} strokeWidth={2} color="#fff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          {
            paddingTop: insets.top + (wide ? 24 : compact ? 34 : 40),
            paddingBottom: insets.bottom + (compact ? 12 : 36),
            paddingLeft: leftSpace,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        // L'écran reste fixe : pas d'effet élastique au doigt ; il ne défile que si le contenu dépasse (clavier ouvert).
        scrollEnabled={Platform.OS === "web" || keyboard}
        bounces={false}
        alwaysBounceVertical={false}
        overScrollMode="never"
      >
        <View style={[styles.column, compact && { gap: 14 }]}>
          <Animated.View
            entering={FadeInDown.duration(350)}
            style={{ alignItems: "center", gap: compact ? 8 : 14 }}
          >
            <Image
              source={LOGO}
              style={[styles.logo, compact && { width: 170, height: 52 }]}
              contentFit="contain"
              accessibilityLabel="BoutiQ"
            />
            <AuthTitle title={heading.title} subtitle={heading.subtitle} />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(80).duration(380)}>
            <AuthCard>
              {SMS_AUTH_AVAILABLE &&
                emailStep === "form" &&
                step === "phone" && (
                  <View style={styles.methods} accessibilityRole="tablist">
                    {(["email", "sms"] as const).map((m) => {
                      const on = m === method;
                      return (
                        <Pressable
                          key={m}
                          onPress={() => {
                            setMethod(m);
                            setError(null);
                          }}
                          style={[styles.method, on && styles.methodOn]}
                          accessibilityRole="tab"
                          accessibilityState={{ selected: on }}
                        >
                          <Text
                            style={[
                              styles.methodText,
                              on && { color: colors.white },
                            ]}
                          >
                            {m === "email" ? "E-mail" : "Téléphone (SMS)"}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

              {method === "email" && emailStep === "forgot" ? (
                <Animated.View
                  key="forgot"
                  entering={FadeInRight.duration(320)}
                  style={{ gap: 18 }}
                >
                  {resetSent ? (
                    <>
                      <View style={styles.mailIcon}>
                        <MailCheck size={30} color={AUTH.link} strokeWidth={1.6} />
                      </View>
                      <Text style={styles.cardText}>
                        Si un compte existe avec{" "}
                        <Text style={{ fontFamily: fonts.semibold, color: AUTH.ink }}>
                          {email.trim()}
                        </Text>
                        , un lien vient de partir. Ouvrez-le pour choisir un nouveau mot de passe, puis revenez vous connecter. Pensez à regarder dans les courriers indésirables.
                      </Text>
                      <AuthButton
                        label="Revenir à la connexion"
                        onPress={() => {
                          setEmailStep("form");
                          setPassword("");
                        }}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={styles.cardText}>
                        Entrez l’adresse e-mail de votre compte. Nous vous envoyons un lien pour choisir un nouveau mot de passe.
                      </Text>
                      <AuthInput
                        label="Adresse e-mail"
                        icon={Mail}
                        value={email}
                        error={error}
                        onChangeText={(t) => {
                          setEmail(t);
                          setError(null);
                        }}
                        keyboardType="email-address"
                        textContentType="emailAddress"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect={false}
                        placeholder="nom@exemple.com"
                        onSubmitEditing={sendReset}
                        returnKeyType="send"
                      />
                      <AuthButton
                        label={loading ? "Envoi…" : "Recevoir le lien"}
                        onPress={sendReset}
                        loading={loading}
                        disabled={!email.trim()}
                      />
                    </>
                  )}
                </Animated.View>
              ) : method === "email" && emailStep === "confirm" ? (
                <Animated.View
                  key="confirm"
                  entering={FadeInRight.duration(320)}
                  style={{ gap: 18 }}
                >
                  <View style={styles.mailIcon}>
                    <MailCheck size={30} color={AUTH.link} strokeWidth={1.6} />
                  </View>
                  <Text style={styles.cardText}>
                    Nous avons envoyé un message à{" "}
                    <Text
                      style={{ fontFamily: fonts.semibold, color: AUTH.ink }}
                    >
                      {email.trim()}
                    </Text>
                    . Ouvrez-le, touchez le lien, puis revenez ici.
                  </Text>
                  {error ? <Text style={styles.errorLeft}>{error}</Text> : null}
                  {info ? <Text style={styles.info}>{info}</Text> : null}
                  <AuthButton
                    label={
                      loading ? "Vérification…" : "J’ai confirmé mon e-mail"
                    }
                    onPress={confirmEmail}
                    loading={loading}
                  />
                  <Text
                    onPress={resend}
                    style={styles.resend}
                    accessibilityRole="button"
                  >
                    Renvoyer l’e-mail
                  </Text>
                </Animated.View>
              ) : method === "email" ? (
                <Animated.View
                  key={`email-${mode}`}
                  entering={FadeInDown.duration(320)}
                  style={{ gap: compact ? 12 : 16 }}
                >
                  {expired && mode === "signin" ? (
                    <Text style={styles.info}>
                      Votre session a expiré. Reconnectez-vous pour retrouver votre compte.
                    </Text>
                  ) : null}
                  <AuthInput
                    label="Adresse e-mail"
                    icon={Mail}
                    value={email}
                    onChangeText={(t) => {
                      setEmail(t);
                      setError(null);
                    }}
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="nom@exemple.com"
                    returnKeyType="next"
                  />
                  <AuthInput
                    label="Mot de passe"
                    icon={Lock}
                    secure
                    hint={
                      mode === "signup"
                        ? `Au moins ${MIN_PASSWORD} caractères.`
                        : undefined
                    }
                    error={error}
                    value={password}
                    onChangeText={(t) => {
                      setPassword(t);
                      setError(null);
                    }}
                    textContentType={
                      mode === "signup" ? "newPassword" : "password"
                    }
                    autoComplete={
                      mode === "signup" ? "new-password" : "current-password"
                    }
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="••••••••"
                    onSubmitEditing={submitEmail}
                    returnKeyType="go"
                  />
                  {mode === "signup" && consent}
                  {mode === "signin" ? (
                    <Text
                      onPress={openForgot}
                      style={styles.forgot}
                      accessibilityRole="button"
                    >
                      Mot de passe oublié ?
                    </Text>
                  ) : null}
                  <AuthButton
                    label={
                      loading
                        ? "Un instant…"
                        : mode === "signup"
                          ? "Créer mon compte"
                          : "Me connecter"
                    }
                    onPress={submitEmail}
                    loading={loading}
                    disabled={!email.trim() || !password}
                  />
                  <OrDivider />
                  <SocialButtons onPress={social} busy={socialBusy} />
                  {socialError ? (
                    <Text style={styles.errorLeft}>{socialError}</Text>
                  ) : null}
                  {info ? <Text style={styles.info}>{info}</Text> : null}
                  <Text style={styles.switchText}>
                    {mode === "signup"
                      ? "J’ai déjà un compte ? "
                      : "Pas encore de compte ? "}
                    <Text
                      onPress={switchMode}
                      style={styles.switchLink}
                      accessibilityRole="button"
                    >
                      {mode === "signup" ? "Se connecter" : "Créer un compte"}
                    </Text>
                  </Text>
                  <View style={styles.reassure}>
                    <ShieldCheck
                      size={18}
                      color={AUTH.brown}
                      strokeWidth={1.8}
                    />
                    <Text style={styles.reassureText}>
                      Votre e-mail n’est jamais affiché publiquement.
                    </Text>
                  </View>
                </Animated.View>
              ) : step === "phone" ? (
                <Animated.View
                  key="phone"
                  entering={FadeInDown.duration(320)}
                  style={{ gap: 16 }}
                >
                  <Text style={styles.cardText}>
                    Entrez votre numéro : nous vous envoyons un code par SMS.
                  </Text>
                  <SelectField
                    label="Pays"
                    value={`${country.name} (${country.dial})`}
                    placeholder="Choisir"
                    leading={
                      <Text style={{ fontSize: 20 }}>{country.flag}</Text>
                    }
                    onPress={() => openPicker("country", countryCode)}
                  />
                  <FormField
                    label="Numéro de téléphone"
                    value={local}
                    onChangeText={(t) => {
                      setLocal(t.replace(/[^\d ]/g, ""));
                      setError(null);
                    }}
                    keyboardType="phone-pad"
                    textContentType="telephoneNumber"
                    autoComplete="tel"
                    placeholder={"0"
                      .repeat(country.digits)
                      .replace(/(\d{2})(?=\d)/g, "$1 ")}
                    prefix={<Text style={styles.dial}>{country.dial}</Text>}
                    error={error}
                    onSubmitEditing={sendCode}
                    returnKeyType="send"
                  />
                  {consent}
                  <AuthButton
                    label={loading ? "Envoi…" : "Recevoir le code"}
                    onPress={sendCode}
                    loading={loading}
                    disabled={digits.length === 0}
                  />
                  <View style={styles.reassure}>
                    <ShieldCheck
                      size={18}
                      color={AUTH.brown}
                      strokeWidth={1.8}
                    />
                    <Text style={styles.reassureText}>
                      Votre numéro n’est jamais affiché publiquement.
                    </Text>
                  </View>
                </Animated.View>
              ) : (
                <Animated.View
                  key="code"
                  entering={FadeInRight.duration(320)}
                  style={{ gap: 18 }}
                >
                  <Text style={styles.cardText}>
                    Saisissez le code à 6 chiffres envoyé au{" "}
                    <Text
                      style={{ fontFamily: fonts.semibold, color: AUTH.ink }}
                    >
                      {fullPhone}
                    </Text>
                  </Text>
                  {AUTH_DEMO_MODE && (
                    <View style={styles.demo}>
                      <MessageSquareText
                        size={18}
                        color={colors.chocolate}
                        strokeWidth={1.8}
                      />
                      <Text style={styles.demoText}>
                        Mode démo : aucun SMS n’est envoyé. Code :{" "}
                        <Text style={{ fontFamily: fonts.bold }}>
                          {DEMO_OTP_CODE}
                        </Text>
                      </Text>
                    </View>
                  )}
                  <Pressable
                    onPress={() => codeInput.current?.focus()}
                    accessibilityLabel="Saisir le code"
                  >
                    <Animated.View style={[styles.codeRow, shakeStyle]}>
                      {Array.from({ length: 6 }).map((_, i) => {
                        const filled = i < code.length;
                        const current = i === code.length;
                        return (
                          <View
                            key={i}
                            style={[
                              styles.codeBox,
                              current && styles.codeBoxActive,
                              filled && styles.codeBoxFilled,
                            ]}
                          >
                            <Text style={styles.codeDigit}>
                              {code[i] ?? ""}
                            </Text>
                          </View>
                        );
                      })}
                    </Animated.View>
                    <TextInput
                      ref={codeInput}
                      value={code}
                      onChangeText={(t) => {
                        const v = t.replace(/\D/g, "").slice(0, 6);
                        setCode(v);
                        setError(null);
                        if (v.length === 6) submitCode(v);
                      }}
                      keyboardType="number-pad"
                      textContentType="oneTimeCode"
                      autoComplete="sms-otp"
                      maxLength={6}
                      autoFocus
                      style={styles.hiddenInput}
                      caretHidden
                    />
                  </Pressable>
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <AuthButton
                    label={loading ? "Vérification…" : "Valider"}
                    onPress={() => submitCode(code)}
                    loading={loading}
                    disabled={code.length < 6}
                  />
                  <Text
                    onPress={cooldown > 0 ? undefined : sendCode}
                    style={[
                      styles.resend,
                      cooldown > 0 && { color: colors.textMuted },
                    ]}
                    accessibilityRole="button"
                  >
                    {cooldown > 0
                      ? `Renvoyer le code dans ${cooldown} s`
                      : "Renvoyer le code"}
                  </Text>
                </Animated.View>
              )}
            </AuthCard>
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3E7DA" },
  top: { position: "absolute", zIndex: 2, left: spacing.screen, top: 0 },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(43,26,16,0.62)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  body: { flexGrow: 1, paddingRight: 12, justifyContent: "center" },
  column: { width: "100%", maxWidth: 540, alignSelf: "center", gap: 22 },
  logo: { width: 210, height: 68 },
  cardText: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: AUTH.body,
  },
  errorLeft: { fontFamily: fonts.medium, fontSize: 13.5, color: AUTH.error },
  switchText: {
    fontFamily: fonts.regular,
    fontSize: 15.5,
    color: AUTH.link,
    textAlign: "center",
  },
  switchLink: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: AUTH.brown,
    textDecorationLine: "underline",
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 21,
  },
  dial: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  reassure: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    justifyContent: "center",
  },
  reassureText: { fontFamily: fonts.regular, fontSize: 13.5, color: AUTH.body },
  demo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: radii.md,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: colors.champagne,
  },
  demoText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.chocolate,
  },
  codeRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  codeBox: {
    flex: 1,
    aspectRatio: 0.85,
    maxWidth: 56,
    borderRadius: radii.md,
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  codeBoxActive: { borderColor: colors.caramel, borderWidth: 2 },
  codeBoxFilled: {
    backgroundColor: colors.surface,
    borderColor: colors.champagne,
  },
  codeDigit: { fontFamily: fonts.bold, fontSize: 24, color: colors.text },
  hiddenInput: { position: "absolute", opacity: 0, width: 1, height: 1 },
  error: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.promo,
    textAlign: "center",
    marginTop: -8,
  },
  methods: {
    flexDirection: "row",
    gap: 8,
    padding: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.backgroundAlt,
    alignSelf: "stretch",
  },
  method: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  methodOn: { backgroundColor: colors.buttonPrimary },
  methodText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  mailIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.tint,
    alignItems: "center",
    justifyContent: "center",
  },
  info: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.successText,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.successBg,
    lineHeight: 19,
  },
  forgot: {
    alignSelf: "flex-end",
    marginTop: -6,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: AUTH.link,
  },
  resend: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    color: colors.cognac,
    textAlign: "center",
  },
});

export default function AuthRoute() {
  return <AuthScreen />;
}
