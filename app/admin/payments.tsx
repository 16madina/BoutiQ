import { router, useFocusEffect } from "expo-router";
import {
  Banknote,
  Check,
  Gavel,
  RotateCcw,
  Send,
  TriangleAlert,
  X,
} from "lucide-react-native";
import { useCallback, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { timeAgo } from "@/api/account";
import {
  fetchDisputes,
  fetchPayoutsReview,
  fetchRefunds,
  markRefunded,
  resolveDispute,
  resolvePayout,
  type AdminDispute,
  type AdminPayoutReview,
  type AdminRefund,
} from "@/api/admin";
import { channelLabel, refundOrder, type PayChannel } from "@/api/payments";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SheetAction, StoreSheet } from "@/components/storefront/StoreSheet";
import { colors, fonts, radii, spacing } from "@/theme";
import { formatFCFA } from "@/utils/format";
import { haptics } from "@/utils/haptics";

/** Une décision de l'équipe, confirmée dans une feuille avant d'agir (argent réel). */
type Pending =
  | { kind: "dispute"; item: AdminDispute; decision: "release" | "refund" }
  | { kind: "refund"; item: AdminRefund }
  | { kind: "manual"; item: AdminRefund }
  | {
      kind: "payout";
      item: AdminPayoutReview;
      outcome: "paid" | "failed" | "retry";
    };

/**
 * Espace Administrateur → Paiements : litiges ouverts (payer le vendeur ou rembourser), commandes à
 * rembourser (envoi Mobile Money au client, ou remboursement fait à la main) et retraits dont la réponse
 * de FeexPay est inconnue (à vérifier dans le tableau de bord FeexPay avant de décider).
 */
export default function AdminPaymentsScreen() {
  const insets = useSafeAreaInsets();
  const [disputes, setDisputes] = useState<AdminDispute[] | null>(null);
  const [refunds, setRefunds] = useState<AdminRefund[] | null>(null);
  const [payouts, setPayouts] = useState<AdminPayoutReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [d, r, p] = await Promise.all([
        fetchDisputes(),
        fetchRefunds(),
        fetchPayoutsReview(),
      ]);
      setDisputes(d);
      setRefunds(r);
      setPayouts(p);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const ask = (p: Pending) => {
    setNote("");
    setNotice(null);
    setPending(p);
  };

  const run = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (pending.kind === "dispute") {
        await resolveDispute(pending.item.id, pending.decision, note);
        setNotice(
          pending.decision === "release"
            ? "Litige réglé : le vendeur est payé."
            : "Litige réglé : commande annulée, le client est à rembourser.",
        );
      } else if (pending.kind === "refund") {
        const r = await refundOrder(pending.item.orderId);
        setNotice(
          r.status === "paid"
            ? "Remboursement envoyé."
            : r.status === "processing"
              ? "Remboursement en cours d’envoi : il sera marqué payé automatiquement."
              : r.status === "review"
                ? "Réponse de FeexPay inconnue : vérifiez dans FeexPay avant de relancer."
                : "Le remboursement n’est pas parti. Voir la raison dans la liste.",
        );
      } else if (pending.kind === "manual") {
        await markRefunded(pending.item.orderId, note);
        setNotice("Commande marquée remboursée. Le client est prévenu.");
      } else {
        await resolvePayout(pending.item.id, pending.outcome, note);
        setNotice(
          pending.outcome === "paid"
            ? "Retrait marqué envoyé."
            : pending.outcome === "failed"
              ? "Retrait marqué échoué : le montant revient dans le portefeuille du vendeur."
              : "Retrait remis en file : il repart dans les 5 minutes.",
        );
      }
      haptics.success();
      setPending(null);
      await load();
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const loading = disputes === null && !error;
  const empty =
    disputes?.length === 0 && refunds?.length === 0 && payouts?.length === 0;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Paiements" />
      <ScrollView
        contentContainerStyle={{
          padding: spacing.screen,
          gap: 22,
          paddingBottom: 40 + insets.bottom,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {loading ? (
          <ActivityIndicator color={colors.caramel} style={{ marginTop: 30 }} />
        ) : null}
        {empty ? (
          <View style={styles.emptyBox}>
            <Check size={22} color={colors.success} strokeWidth={2} />
            <Text style={styles.emptyText}>
              Rien à traiter : aucun litige, aucun remboursement ni retrait à
              vérifier.
            </Text>
          </View>
        ) : null}

        {disputes?.length ? (
          <Section
            icon={<Gavel size={18} color={colors.cognac} strokeWidth={1.9} />}
            title={`Litiges ouverts (${disputes.length})`}
          >
            {disputes.map((d) => (
              <View key={d.id} style={styles.card}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/order/[id]",
                      params: { id: d.id },
                    })
                  }
                  accessibilityRole="button"
                >
                  <Text style={styles.cardTitle}>
                    {d.store} · {formatFCFA(d.total)}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {d.paymentStatus === "paid"
                      ? "Payée en ligne"
                      : "Paiement à la livraison"}{" "}
                    · {d.status === "shipped" ? "en route" : "confirmée"} ·
                    signalé {timeAgo(d.openedAt)}
                  </Text>
                </Pressable>
                <Text style={styles.reason}>« {d.reason} »</Text>
                <Text style={styles.cardMeta}>
                  Client : {d.buyerName} · {d.buyerPhone}
                  {d.sellerPhone ? `   Vendeur : ${d.sellerPhone}` : ""}
                </Text>
                <View style={styles.buttons}>
                  <Small
                    label="Payer le vendeur"
                    onPress={() =>
                      ask({ kind: "dispute", item: d, decision: "release" })
                    }
                  />
                  <Small
                    label="Rembourser le client"
                    danger
                    onPress={() =>
                      ask({ kind: "dispute", item: d, decision: "refund" })
                    }
                  />
                </View>
              </View>
            ))}
          </Section>
        ) : null}

        {refunds?.length ? (
          <Section
            icon={
              <Banknote size={18} color={colors.cognac} strokeWidth={1.9} />
            }
            title={`À rembourser (${refunds.length})`}
          >
            {refunds.map((r) => {
              const running =
                r.refundStatus === "pending" || r.refundStatus === "processing";
              return (
                <View key={r.orderId} style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {formatFCFA(r.total)} · {r.buyerName}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {r.store} ·{" "}
                    {r.channel
                      ? channelLabel(r.channel as PayChannel)
                      : "Mobile Money"}{" "}
                    {r.phone ? `· ${r.phone}` : ""}
                    {r.env === "test" ? " · mode test" : ""}
                    {r.cancelledAt
                      ? ` · annulée ${timeAgo(r.cancelledAt)}`
                      : ""}
                  </Text>
                  {running ? (
                    <Text style={styles.status}>Remboursement en cours…</Text>
                  ) : null}
                  {r.refundError ? (
                    <Text style={styles.errorSmall}>{r.refundError}</Text>
                  ) : null}
                  <View style={styles.buttons}>
                    {!running && r.phone ? (
                      <Small
                        label={`Rembourser ${formatFCFA(r.total)}`}
                        onPress={() => ask({ kind: "refund", item: r })}
                      />
                    ) : null}
                    <Small
                      label="Déjà remboursé à la main"
                      onPress={() => ask({ kind: "manual", item: r })}
                    />
                  </View>
                </View>
              );
            })}
          </Section>
        ) : null}

        {payouts?.length ? (
          <Section
            icon={
              <TriangleAlert
                size={18}
                color={colors.cognac}
                strokeWidth={1.9}
              />
            }
            title={`Retraits à vérifier (${payouts.length})`}
          >
            <Text style={styles.help}>
              La réponse de FeexPay a été perdue : ces retraits sont peut-être
              déjà arrivés. Vérifiez dans votre tableau de bord FeexPay avant de
              décider.
            </Text>
            {payouts.map((p) => (
              <View key={p.id} style={styles.card}>
                <Text style={styles.cardTitle}>
                  {formatFCFA(p.amount - p.fee)} → {p.phone}
                </Text>
                <Text style={styles.cardMeta}>
                  {p.store} · {channelLabel(p.channel as PayChannel)} ·{" "}
                  {timeAgo(p.createdAt)} · {p.attempts} envoi
                  {p.attempts > 1 ? "s" : ""}
                  {p.env === "test" ? " · mode test" : ""}
                </Text>
                {p.error ? (
                  <Text style={styles.errorSmall}>{p.error}</Text>
                ) : null}
                <View style={styles.buttons}>
                  <Small
                    label="Bien reçu"
                    onPress={() =>
                      ask({ kind: "payout", item: p, outcome: "paid" })
                    }
                  />
                  <Small
                    label="Jamais parti"
                    danger
                    onPress={() =>
                      ask({ kind: "payout", item: p, outcome: "failed" })
                    }
                  />
                  <Small
                    label="Renvoyer"
                    onPress={() =>
                      ask({ kind: "payout", item: p, outcome: "retry" })
                    }
                  />
                </View>
              </View>
            ))}
          </Section>
        ) : null}
      </ScrollView>

      <StoreSheet
        visible={!!pending}
        title={titleOf(pending)}
        subtitle={subtitleOf(pending)}
        onClose={() => setPending(null)}
      >
        {pending && pending.kind !== "refund" ? (
          <TextInput
            value={note}
            onChangeText={(t) => setNote(t.slice(0, 200))}
            placeholder={
              pending.kind === "payout" && pending.outcome === "paid"
                ? "Référence FeexPay (facultatif)"
                : "Note (facultatif)"
            }
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            accessibilityLabel="Note"
          />
        ) : null}
        <SheetAction
          icon={
            busy ? (
              <ActivityIndicator color={colors.white} />
            ) : pending?.kind === "refund" ? (
              <Send size={18} color={colors.white} strokeWidth={2.2} />
            ) : pending?.kind === "payout" && pending.outcome === "retry" ? (
              <RotateCcw size={18} color={colors.white} strokeWidth={2.2} />
            ) : (
              <Check size={18} color={colors.white} strokeWidth={2.4} />
            )
          }
          tint={
            pending &&
            (pending.kind === "dispute"
              ? pending.decision === "refund"
              : pending.kind === "payout" && pending.outcome === "failed")
              ? colors.promo
              : colors.success
          }
          label={busy ? "Un instant…" : "Confirmer"}
          onPress={run}
        />
        <SheetAction
          icon={<X size={18} color={colors.cognac} strokeWidth={2} />}
          label="Retour"
          onPress={() => setPending(null)}
        />
      </StoreSheet>
    </View>
  );
}

function titleOf(p: Pending | null) {
  if (!p) return "";
  if (p.kind === "dispute")
    return p.decision === "release"
      ? "Payer le vendeur ?"
      : "Rembourser le client ?";
  if (p.kind === "refund") return `Rembourser ${formatFCFA(p.item.total)} ?`;
  if (p.kind === "manual") return "Marquer comme remboursée ?";
  return p.outcome === "paid"
    ? "Le vendeur a bien reçu l’argent ?"
    : p.outcome === "failed"
      ? "Le retrait n’est jamais parti ?"
      : "Renvoyer ce retrait ?";
}

function subtitleOf(p: Pending | null) {
  if (!p) return undefined;
  if (p.kind === "dispute")
    return p.decision === "release"
      ? "La commande passe « Reçue » et le montant devient disponible pour le vendeur."
      : "La commande est annulée, le stock rendu. Si elle a été payée en ligne, elle passe dans « À rembourser ».";
  if (p.kind === "refund")
    return `Envoi Mobile Money de ${formatFCFA(p.item.total)} au ${p.item.phone ?? "numéro du client"}. Un envoi ne s’annule pas.`;
  if (p.kind === "manual")
    return "À utiliser seulement si vous avez déjà remboursé le client vous-même. Il sera prévenu.";
  return p.outcome === "retry"
    ? "Vérifiez d’abord dans FeexPay qu’il n’est PAS arrivé : sinon le vendeur serait payé deux fois."
    : p.outcome === "failed"
      ? "Le montant revient dans le portefeuille du vendeur."
      : "Le retrait est marqué envoyé.";
}

function Section({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.sectionHead}>
        {icon}
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Small({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.small,
        danger && styles.smallDanger,
        pressed && { opacity: 0.7 },
      ]}
      accessibilityRole="button"
    >
      <Text style={[styles.smallText, danger && { color: colors.promo }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  error: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.promo },
  errorSmall: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.promo },
  notice: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.successBg,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.successText,
  },
  emptyBox: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    padding: 16,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  emptyText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSoft,
    lineHeight: 20,
  },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  help: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  card: {
    gap: 6,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardTitle: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.text },
  cardMeta: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  reason: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  status: { fontFamily: fonts.semibold, fontSize: 13, color: colors.cognac },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  small: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  smallDanger: { borderColor: colors.promo },
  smallText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  input: {
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.field,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
});
