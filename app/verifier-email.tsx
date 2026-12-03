import { router, useLocalSearchParams } from "expo-router";
import { CircleCheck, CircleX } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { verifyEmailToken } from "@/api/accountStatus";
import { PrimaryButton } from "@/components/PrimaryButton";
import { colors, fonts } from "@/theme";
import { haptics } from "@/utils/haptics";

const REASONS: Record<string, string> = {
  expired:
    "Ce lien a expiré (il est valable 24 heures). Demandez-en un nouveau depuis votre Profil.",
  email_changed:
    "L’adresse de votre compte a changé depuis l’envoi. Demandez un nouveau lien depuis votre Profil.",
  invalid:
    "Ce lien n’est pas valide. Demandez-en un nouveau depuis votre Profil.",
  offline:
    "Vérification impossible pour le moment. Vérifiez votre connexion, puis rouvrez le lien.",
};

/** Lien « Vérifier mon e-mail » reçu par e-mail : https://boutiq.pro/verifier-email?token=… */
export default function VerifyEmailScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [result, setResult] = useState<{
    ok: boolean;
    reason?: string;
    email?: string;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    verifyEmailToken(String(token ?? "")).then((r) => {
      if (!alive) return;
      if (r.ok) haptics.success();
      setResult(r);
    });
    return () => {
      alive = false;
    };
  }, [token]);

  const openApp = () => {
    // Sur le site (ouvert depuis l'e-mail) : on propose d'ouvrir l'application si elle est installée.
    if (Platform.OS === "web")
      Linking.openURL("boutiq://account").catch(() =>
        router.replace("/account"),
      );
    else router.replace("/account");
  };

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + 80, paddingBottom: insets.bottom + 24 },
      ]}
    >
      {!result ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.caramel} size="large" />
          <Text style={styles.text}>Vérification de votre e-mail…</Text>
        </View>
      ) : (
        <Animated.View
          entering={FadeInDown.duration(380)}
          style={styles.center}
        >
          <View
            style={[
              styles.icon,
              { backgroundColor: result.ok ? colors.successBg : colors.tint },
            ]}
          >
            {result.ok ? (
              <CircleCheck size={40} color={colors.success} strokeWidth={1.8} />
            ) : (
              <CircleX size={40} color={colors.promo} strokeWidth={1.8} />
            )}
          </View>
          <Text style={styles.title}>
            {result.ok ? "E-mail vérifié !" : "Lien non valide"}
          </Text>
          <Text style={styles.text}>
            {result.ok
              ? `${result.email ? `${result.email} est vérifiée. ` : ""}Vous pouvez maintenant commander et vendre sur BoutiQ.`
              : (REASONS[result.reason ?? "invalid"] ?? REASONS.invalid)}
          </Text>
        </Animated.View>
      )}
      {result ? (
        <View style={{ alignSelf: "stretch", gap: 10 }}>
          <PrimaryButton
            label={
              Platform.OS === "web"
                ? "Ouvrir l’application BoutiQ"
                : "Aller à mon Profil"
            }
            onPress={openApp}
            variant="caramel"
            style={{ height: 56 }}
          />
          {Platform.OS === "web" ? (
            <Text
              style={styles.link}
              onPress={() => router.replace("/account")}
              accessibilityRole="button"
            >
              Continuer sur le site
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
    justifyContent: "space-between",
    alignItems: "center",
  },
  center: { alignItems: "center", gap: 14, maxWidth: 420 },
  icon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 26,
    color: colors.text,
    textAlign: "center",
  },
  text: {
    fontFamily: fonts.regular,
    fontSize: 15.5,
    lineHeight: 22,
    color: colors.textSoft,
    textAlign: "center",
  },
  link: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.cognac,
    textAlign: "center",
    paddingVertical: 6,
  },
});
