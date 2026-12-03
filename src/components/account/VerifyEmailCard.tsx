import { MailCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import {
  refreshAccountStatus,
  sendVerificationEmail,
  useAccountStatus,
} from "@/api/accountStatus";
import { PrimaryButton } from "@/components/PrimaryButton";
import { colors, fonts, radii } from "@/theme";
import { haptics } from "@/utils/haptics";

/**
 * Profil : « Vérifiez votre adresse e-mail ». Tant qu'elle n'est pas vérifiée, pas d'achat ni de vente.
 * Le bouton envoie le lien (Resend) ; « J'ai vérifié » relit l'état une fois le lien touché.
 */
export function VerifyEmailCard() {
  const status = useAccountStatus((s) => s.status);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!status || status.emailVerified || !status.email) return null;

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await sendVerificationEmail();
      if (r.already) return;
      haptics.success();
      setSentTo(r.email ?? status.email ?? "");
      setWait(60);
    } catch (e) {
      haptics.medium();
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true);
    setMessage(null);
    const s = await refreshAccountStatus().catch(() => null);
    setBusy(false);
    if (s?.emailVerified) haptics.success();
    else
      setMessage({
        ok: false,
        text: "Pas encore vérifié. Ouvrez l’e-mail reçu et touchez « Vérifier mon e-mail ».",
      });
  };

  return (
    <Animated.View entering={FadeIn} style={styles.card}>
      <View style={styles.top}>
        <View style={styles.icon}>
          <MailCheck size={22} color={colors.cognac} strokeWidth={1.8} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.title}>Vérifiez votre adresse e-mail</Text>
          <Text style={styles.text}>
            {sentTo
              ? `E-mail envoyé à ${sentTo}. Ouvrez-le et touchez le lien (pensez aux courriers indésirables).`
              : `Pour commander et vendre sur BoutiQ, confirmez ${status.email}.`}
          </Text>
        </View>
      </View>
      {message ? (
        <Text style={[styles.message, message.ok && { color: colors.success }]}>
          {message.text}
        </Text>
      ) : null}
      {sentTo ? (
        <View style={{ gap: 8 }}>
          <PrimaryButton
            label={busy ? "Vérification…" : "J’ai vérifié"}
            onPress={check}
            disabled={busy}
            variant="caramel"
            style={{ height: 50 }}
          />
          <Text
            style={[styles.resend, wait > 0 && { color: colors.textMuted }]}
            onPress={wait > 0 ? undefined : send}
            accessibilityRole="button"
          >
            {wait > 0
              ? `Renvoyer l’e-mail dans ${wait} s`
              : "Renvoyer l’e-mail"}
          </Text>
        </View>
      ) : (
        <PrimaryButton
          label={busy ? "Envoi…" : "Vérifier mon e-mail"}
          onPress={send}
          disabled={busy}
          variant="caramel"
          style={{ height: 50 }}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    padding: 16,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.caramel,
  },
  top: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.tint,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  text: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSoft,
  },
  message: { fontFamily: fonts.medium, fontSize: 13, color: colors.promo },
  resend: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.cognac,
    textAlign: "center",
    paddingVertical: 4,
  },
});
