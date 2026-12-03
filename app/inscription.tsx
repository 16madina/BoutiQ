import { router } from "expo-router";
import { Store } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { saveSignupForm, useAccountStatus } from "@/api/accountStatus";
import { PrimaryButton } from "@/components/PrimaryButton";
import {
  FormField,
  SegmentedChoice,
  SelectField,
} from "@/components/seller/FormField";
import { COUNTRIES } from "@/data/countries";
import { supabase } from "@/lib/supabase";
import { usePicker, usePickerResult } from "@/store/usePicker";
import { useProfile } from "@/store/useProfile";
import { colors, fonts, radii, spacing } from "@/theme";
import { haptics } from "@/utils/haptics";
import { deviceCountry } from "@/utils/prefill";

/**
 * Formulaire d'inscription, juste après la création du compte (e-mail, ou Google / Apple s'il manque
 * des informations) : prénom, nom, pays, téléphone, et la boutique éventuelle. Ensuite : le Profil.
 */
export default function SignupFormScreen() {
  const insets = useSafeAreaInsets();
  const status = useAccountStatus((s) => s.status);
  const profile = useProfile();
  const openPicker = usePicker((s) => s.open);

  const [firstName, setFirstName] = useState(status?.firstName ?? "");
  const [lastName, setLastName] = useState(status?.lastName ?? "");
  const [countryCode, setCountryCode] = useState(
    status?.country ?? deviceCountry() ?? "CI",
  );
  const country = COUNTRIES.find((c) => c.code === countryCode) ?? COUNTRIES[0];
  const [local, setLocal] = useState(() => {
    // Numéro déjà connu : on retire l'indicatif pour ne garder que le numéro local.
    const known = profile.phone.trim();
    return known.startsWith(country.dial)
      ? known.slice(country.dial.length).trim()
      : known.replace(/^\+\d+\s*/, "");
  });
  const [hasStore, setHasStore] = useState<"yes" | "no" | "">(
    status?.hasStore == null ? "" : status.hasStore ? "yes" : "no",
  );
  const [storeName, setStoreName] = useState(status?.plannedStoreName ?? "");
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  usePickerResult("country", (v) => setCountryCode(v));

  // Compte Google / Apple : prénom et nom fournis par le compte.
  useEffect(() => {
    if (firstName || lastName || !supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      const m = (data.user?.user_metadata ?? {}) as Record<
        string,
        string | undefined
      >;
      const full = (m.full_name ?? m.name ?? profile.fullName ?? "").trim();
      const given = m.given_name ?? full.split(/\s+/)[0] ?? "";
      const family = m.family_name ?? full.split(/\s+/).slice(1).join(" ");
      if (given) setFirstName((v) => v || given);
      if (family) setLastName((v) => v || family);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const digits = local.replace(/\D/g, "");
  const errors = {
    firstName: firstName.trim().length < 2 ? "Indiquez votre prénom." : null,
    lastName: lastName.trim().length < 2 ? "Indiquez votre nom." : null,
    phone:
      digits.length < Math.max(country.digits - 1, 6) ||
      digits.length > country.digits + 1
        ? `Numéro à ${country.digits} chiffres attendu.`
        : null,
    hasStore: !hasStore ? "Répondez à cette question." : null,
    storeName:
      hasStore === "yes" && storeName.trim().length < 2
        ? "Indiquez le nom de votre boutique."
        : null,
  };
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

  const submit = async () => {
    if (busyRef.current) return;
    if (Object.values(errors).some(Boolean)) {
      setShowErrors(true);
      haptics.medium();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await saveSignupForm({
        firstName,
        lastName,
        country: country.code,
        phone: `${country.dial} ${digits}`,
        hasStore: hasStore === "yes",
        storeName,
      });
      haptics.success();
      router.replace("/account");
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 28,
          paddingHorizontal: spacing.screen,
          gap: spacing.lg,
          paddingBottom: 150 + insets.bottom,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View entering={FadeInDown.duration(380)} style={{ gap: 8 }}>
          <Text style={styles.title} accessibilityRole="header">
            Bienvenue sur Bouti<Text style={{ color: colors.cognac }}>Q</Text>
          </Text>
          <Text style={styles.subtitle}>
            Encore quelques informations pour terminer votre inscription.
          </Text>
        </Animated.View>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <FormField
              label="Prénom"
              required
              value={firstName}
              onChangeText={(t) => setFirstName(t.slice(0, 40))}
              autoCapitalize="words"
              textContentType="givenName"
              placeholder="Ex. Aïcha"
              error={err("firstName")}
            />
          </View>
          <View style={{ flex: 1 }}>
            <FormField
              label="Nom"
              required
              value={lastName}
              onChangeText={(t) => setLastName(t.slice(0, 40))}
              autoCapitalize="words"
              textContentType="familyName"
              placeholder="Ex. Koné"
              error={err("lastName")}
            />
          </View>
        </View>

        <SelectField
          label="Pays"
          required
          value={country.name}
          placeholder="Choisir votre pays"
          onPress={() => openPicker("country", country.code)}
          leading={<Text style={styles.flag}>{country.flag}</Text>}
        />

        <FormField
          label="Téléphone"
          required
          value={local}
          onChangeText={setLocal}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          placeholder={"0"
            .repeat(country.digits)
            .replace(/(\d{2})(?=\d)/g, "$1 ")}
          prefix={<Text style={styles.dial}>{country.dial}</Text>}
          hint="Les boutiques vous appellent pour la livraison."
          error={err("phone")}
        />

        <View style={{ gap: 6 }}>
          <SegmentedChoice
            label="Avez-vous une boutique ?"
            value={hasStore as "yes" | "no"}
            onChange={setHasStore}
            options={[
              { value: "yes", label: "Oui", caption: "Je vends" },
              { value: "no", label: "Non", caption: "Je viens acheter" },
            ]}
          />
          {err("hasStore") ? (
            <Text style={styles.error}>{err("hasStore")}</Text>
          ) : null}
        </View>

        {hasStore === "yes" ? (
          <Animated.View entering={FadeIn} style={{ gap: 10 }}>
            <FormField
              label="Nom de votre boutique"
              required
              value={storeName}
              onChangeText={(t) => setStoreName(t.slice(0, 60))}
              autoCapitalize="words"
              placeholder="Ex. Maison Élégance"
              error={err("storeName")}
            />
            <View style={styles.note}>
              <Store size={18} color={colors.cognac} strokeWidth={1.8} />
              <Text style={styles.noteText}>
                Vous terminerez votre boutique depuis votre Profil : photos,
                produits et vérification.
              </Text>
            </View>
          </Animated.View>
        ) : null}
      </ScrollView>

      <View
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}
      >
        {error ? (
          <Text style={[styles.error, { textAlign: "center" }]}>{error}</Text>
        ) : null}
        <PrimaryButton
          label={busy ? "Enregistrement…" : "Créer mon compte"}
          onPress={submit}
          disabled={busy}
          variant="caramel"
          style={{ height: 56 }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: colors.text,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15.5,
    color: colors.textSoft,
    lineHeight: 22,
  },
  row: { flexDirection: "row", gap: 12 },
  flag: { fontSize: 20, marginRight: 4 },
  dial: {
    fontFamily: fonts.semibold,
    fontSize: 15.5,
    color: colors.text,
    marginRight: 6,
  },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.promo },
  note: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.tint,
  },
  noteText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.text,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 8,
    paddingHorizontal: spacing.screen,
    paddingTop: 12,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
