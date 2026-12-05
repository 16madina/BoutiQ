import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, CircleCheck, MapPin, MessageCircle, Phone, ReceiptText, TriangleAlert, Truck, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchOrder, MOBILE_MONEY, openOrderDispute, ORDER_STATUS, setOrderStatus, type Order, type OrderStatus } from '@/api/account';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SheetAction, StoreSheet } from '@/components/storefront/StoreSheet';
import { colors, fonts, radii, shadows, spacing, typography } from '@/theme';
import { formatFCFA, deName } from '@/utils/format';
import { haptics } from '@/utils/haptics';
import { delayOf } from '@/utils/delivery';

const STEPS: { status: OrderStatus; label: string; at: keyof Order }[] = [
  { status: 'pending', label: 'Commande passée', at: 'createdAt' },
  { status: 'confirmed', label: 'Confirmée par le vendeur', at: 'confirmedAt' },
  { status: 'shipped', label: 'En route', at: 'shippedAt' },
  { status: 'delivered', label: 'Reçue', at: 'deliveredAt' },
];

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

type Action = { status: OrderStatus; label: string; confirm: string; danger?: boolean };

/** Détail d'une commande : suivi, articles, livraison, actions (client ou vendeur). */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // « Signaler un problème » : le client décrit ce qui ne va pas, l'argent reste bloqué.
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeText, setDisputeText] = useState('');
  const [disputeError, setDisputeError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await fetchOrder(id));
    } catch {
      setOrder(null);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  if (order === undefined) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Commande" />
        <ActivityIndicator color={colors.caramel} style={{ marginTop: 40 }} />
      </View>
    );
  }
  if (!order) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Commande" />
        <EmptyState icon={ReceiptText} title="Commande introuvable" message="Elle a peut-être été supprimée, ou vous n’y avez pas accès." actionLabel="Retour" onAction={() => router.back()} />
      </View>
    );
  }

  const st = ORDER_STATUS[order.status];
  const seller = order.asSeller;
  const actions: Action[] = seller
    ? order.status === 'pending'
      ? [
          { status: 'confirmed', label: 'Confirmer la commande', confirm: 'Vous vous engagez à préparer et livrer cette commande.' },
          { status: 'cancelled', label: 'Refuser la commande', confirm: 'Le client sera prévenu et le stock sera rendu.', danger: true },
        ]
      : order.status === 'confirmed'
        ? [
            { status: 'shipped', label: 'Marquer comme expédiée', confirm: 'Le client sera prévenu que sa commande est en route.' },
            { status: 'cancelled', label: 'Annuler la commande', confirm: 'Le client sera prévenu et le stock sera rendu.', danger: true },
          ]
        : []
    : order.status === 'shipped'
      ? [{ status: 'delivered', label: 'J’ai reçu ma commande', confirm: 'Confirmez seulement si vous avez bien reçu tous vos articles : la vente sera validée pour le vendeur.' }]
      : order.status === 'pending'
        ? [{ status: 'cancelled', label: 'Annuler ma commande', confirm: 'Le vendeur sera prévenu.', danger: true }]
        : [];

  const run = async (a: Action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setPending(null);
    try {
      await setOrderStatus(order.id, a.status);
      haptics.success();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const sendDispute = async () => {
    if (busyRef.current) return;
    if (disputeText.trim().length < 5) return setDisputeError('Décrivez le problème en quelques mots.');
    busyRef.current = true;
    setBusy(true);
    setDisputeError(null);
    try {
      await openOrderDispute(order.id, disputeText);
      haptics.success();
      setDisputeOpen(false);
      setDisputeText('');
      await load();
    } catch (e) {
      setDisputeError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const disputeActive = !!order.dispute && !order.dispute.resolvedAt;
  const canDispute = !seller && !disputeActive && (order.status === 'confirmed' || order.status === 'shipped');

  const phoneDigits = order.delivery.phone.replace(/[^\d+]/g, '');
  const provider = MOBILE_MONEY.find((m) => m.id === order.mobileMoney);
  const primary = actions.find((a) => !a.danger);
  const secondary = actions.find((a) => a.danger);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={`Commande n° ${order.number}`} />
      <ScrollView contentContainerStyle={{ padding: spacing.screen, gap: 16, paddingBottom: 150 + insets.bottom }}>
        <View style={[styles.statusCard, { backgroundColor: st.bg }]}>
          <Text style={[styles.statusLabel, { color: st.fg }]}>{st.label}</Text>
          <Text style={styles.statusText}>
            {seller ? `Commande ${deName(order.delivery.name)}` : `Chez ${order.storeName}`} · {when(order.createdAt)}
          </Text>
        </View>

        {order.dispute ? (
          <View style={[styles.dispute, !disputeActive && styles.disputeDone]}>
            <TriangleAlert size={18} color={disputeActive ? colors.promo : colors.textSecondary} strokeWidth={2} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.disputeTitle}>{disputeActive ? 'Problème signalé' : 'Problème réglé par l’équipe BoutiQ'}</Text>
              <Text style={styles.disputeText}>« {order.dispute.reason} »</Text>
              <Text style={styles.disputeText}>
                {disputeActive
                  ? seller
                    ? 'L’équipe BoutiQ va vous contacter. L’argent de cette commande reste bloqué jusqu’à sa décision.'
                    : 'L’équipe BoutiQ va vous contacter. L’argent reste bloqué tant que le problème n’est pas réglé.'
                  : order.dispute.resolution ?? ''}
              </Text>
            </View>
          </View>
        ) : null}
        {!seller && order.status === 'shipped' && !disputeActive ? (
          <Text style={styles.autoNote}>Sans réponse de votre part, la commande sera considérée comme reçue 7 jours après son expédition.</Text>
        ) : null}

        {order.status !== 'cancelled' ? (
          <Card title="Suivi">
            {STEPS.map((s, i) => {
              const reached = STEPS.findIndex((x) => x.status === order.status) >= i;
              return (
                <View key={s.status} style={styles.step}>
                  <View style={[styles.stepDot, reached && styles.stepDotOn]}>{reached && <Check size={13} color={colors.white} strokeWidth={3} />}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.stepLabel, !reached && { color: colors.textMuted }]}>{s.label}</Text>
                    {reached && order[s.at] ? <Text style={typography.caption}>{when(order[s.at] as string)}</Text> : null}
                  </View>
                </View>
              );
            })}
          </Card>
        ) : (
          <Card title="Commande annulée">
            <Text style={typography.caption}>Annulée le {when(order.cancelledAt)}. Le stock a été rendu à la boutique.</Text>
          </Card>
        )}

        <Card title="Articles">
          {order.items.map((i) => (
            <View key={i.id} style={styles.item}>
              {i.imageUri ? <Image source={{ uri: i.imageUri }} style={styles.thumb} contentFit="cover" /> : <View style={styles.thumb} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={typography.productName} numberOfLines={2}>
                  {i.name}
                </Text>
                {i.variant || i.size || i.color ? <Text style={typography.caption}>{[i.variant, i.color, i.size ? `Taille ${i.size}` : null].filter(Boolean).join(' · ')}</Text> : null}
                <Text style={typography.caption}>
                  {i.quantity} × {formatFCFA(i.unitPrice)}
                </Text>
              </View>
              <Text style={styles.itemTotal}>{formatFCFA(i.unitPrice * i.quantity)}</Text>
            </View>
          ))}
          {order.discount > 0 && <Line label={`Code promo${order.promoCode ? ` ${order.promoCode}` : ''}`} value={`− ${formatFCFA(order.discount)}`} />}
          <Line
            label={`Livraison${order.delivery.city ? ` · ${order.delivery.city}` : ''}`}
            value={order.deliveryFee == null ? 'À convenir' : order.deliveryFee === 0 ? 'Gratuite' : formatFCFA(order.deliveryFee)}
          />
          {order.deliveryFee != null && delayOf(order.deliveryDelay) ? <Text style={[typography.caption, { color: colors.success }]}>Délai annoncé : {delayOf(order.deliveryDelay)!.label}</Text> : null}
          <View style={styles.sumRow}>
            <Text style={typography.h3}>Total</Text>
            <Text style={[typography.price, { fontSize: 19 }]}>{formatFCFA(order.total)}</Text>
          </View>
          {seller && (
            <>
              <Line label="Commission BoutiQ (5 %, sur les articles)" value={`− ${formatFCFA(order.commission)}`} />
              <Line label="Vous recevez" value={formatFCFA(order.total - order.commission)} strong />
            </>
          )}
        </Card>

        <Card title="Livraison et paiement">
          <Info icon={<MapPin size={17} color={colors.cognac} strokeWidth={1.8} />} text={[order.delivery.city, order.delivery.address].filter(Boolean).join(' · ')} />
          {seller && <Info icon={<Phone size={17} color={colors.cognac} strokeWidth={1.8} />} text={`${order.delivery.name} · ${order.delivery.phone}`} />}
          <Info
            icon={<Truck size={17} color={colors.cognac} strokeWidth={1.8} />}
            text={
              order.paymentMethod === 'online'
                ? order.paymentStatus === 'paid'
                  ? 'Payée en ligne (Mobile Money)'
                  : order.paymentStatus === 'refund_due'
                    ? 'Payée en ligne · remboursement à faire'
                    : order.paymentStatus === 'refunded'
                      ? 'Payée en ligne · remboursée'
                      : 'Paiement en ligne en attente'
                : order.paymentMethod === 'mobile_money'
                  ? `Mobile Money à la livraison${provider ? ` (${provider.label})` : ''}`
                  : 'Espèces à la livraison'
            }
          />
          {order.note ? <Info icon={<MessageCircle size={17} color={colors.cognac} strokeWidth={1.8} />} text={`« ${order.note} »`} /> : null}
          {seller && phoneDigits.length >= 8 && (
            <View style={styles.contactRow}>
              <Pressable onPress={() => Linking.openURL(`tel:${phoneDigits}`)} style={styles.contact} accessibilityRole="button">
                <Phone size={17} color={colors.text} strokeWidth={1.8} />
                <Text style={styles.contactText}>Appeler</Text>
              </Pressable>
              <Pressable onPress={() => Linking.openURL(`https://wa.me/${phoneDigits.replace('+', '')}`)} style={styles.contact} accessibilityRole="button">
                <MessageCircle size={17} color={colors.text} strokeWidth={1.8} />
                <Text style={styles.contactText}>WhatsApp</Text>
              </Pressable>
            </View>
          )}
        </Card>
        {order.status === 'delivered' && !seller && (
          <View style={styles.thanks}>
            <CircleCheck size={20} color={colors.success} strokeWidth={1.8} />
            <Text style={styles.thanksText}>Merci ! La vente est validée pour le vendeur.</Text>
          </View>
        )}
      </ScrollView>

      {(primary || secondary || error || canDispute) && (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {primary && <PrimaryButton label={busy ? 'Un instant…' : primary.label} onPress={() => setPending(primary)} disabled={busy} variant="caramel" style={{ height: 56 }} />}
          {secondary && (
            <Text style={[styles.danger, busy && { opacity: 0.4 }]} onPress={busy ? undefined : () => setPending(secondary)} accessibilityRole="button">
              {secondary.label}
            </Text>
          )}
          {canDispute && (
            <Text style={[styles.danger, busy && { opacity: 0.4 }]} onPress={busy ? undefined : () => setDisputeOpen(true)} accessibilityRole="button">
              Signaler un problème
            </Text>
          )}
        </View>
      )}

      <StoreSheet
        visible={disputeOpen}
        title="Signaler un problème"
        subtitle="Colis non reçu, article abîmé ou différent… L’équipe BoutiQ contacte le vendeur et vous. L’argent reste bloqué en attendant."
        onClose={() => setDisputeOpen(false)}
      >
        <TextInput
          value={disputeText}
          onChangeText={(t) => setDisputeText(t.slice(0, 500))}
          placeholder="Expliquez ce qui ne va pas"
          placeholderTextColor={colors.textMuted}
          multiline
          style={styles.disputeInput}
          accessibilityLabel="Description du problème"
        />
        {disputeError ? <Text style={styles.error}>{disputeError}</Text> : null}
        <SheetAction
          icon={<TriangleAlert size={18} color={colors.white} strokeWidth={2.2} />}
          tint={colors.promo}
          label={busy ? 'Envoi…' : 'Envoyer à l’équipe BoutiQ'}
          onPress={sendDispute}
        />
        <SheetAction icon={<X size={18} color={colors.cognac} strokeWidth={2} />} label="Retour" onPress={() => setDisputeOpen(false)} />
      </StoreSheet>

      <StoreSheet visible={!!pending} title={pending?.label ?? ''} subtitle={pending?.confirm} onClose={() => setPending(null)}>
        {pending && (
          <>
            <SheetAction
              icon={pending.danger ? <X size={18} color={colors.white} strokeWidth={2.2} /> : <Check size={18} color={colors.white} strokeWidth={2.4} />}
              tint={pending.danger ? colors.promo : colors.success}
              label={pending.danger ? 'Oui, annuler' : 'Oui, confirmer'}
              onPress={() => run(pending)}
            />
            <SheetAction icon={<X size={18} color={colors.cognac} strokeWidth={2} />} label="Retour" onPress={() => setPending(null)} />
          </>
        )}
      </StoreSheet>
    </View>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Info({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={styles.info}>
      {icon}
      <Text style={styles.infoText}>{text}</Text>
    </View>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={[styles.sumRow, { paddingTop: 6, borderTopWidth: 0 }]}>
      <Text style={[typography.caption, strong && { fontFamily: fonts.semibold, color: colors.text, fontSize: 14 }]}>{label}</Text>
      <Text style={[styles.itemTotal, strong && { color: colors.success }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  dispute: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.promo, backgroundColor: colors.surface },
  disputeDone: { borderColor: colors.border },
  disputeTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  disputeText: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.textSoft },
  disputeInput: { minHeight: 110, padding: 12, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.field, fontFamily: fonts.regular, fontSize: 15, color: colors.text, textAlignVertical: 'top' },
  autoNote: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.textSecondary, textAlign: 'center', paddingHorizontal: 8 },
  statusCard: { padding: 16, borderRadius: radii.xl, gap: 4 },
  statusLabel: { fontFamily: fonts.bold, fontSize: 20 },
  statusText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.textSoft },
  card: { gap: 12, padding: 16, borderRadius: radii.xl, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.soft },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16.5, color: colors.text },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.sand, alignItems: 'center', justifyContent: 'center' },
  stepDotOn: { backgroundColor: colors.success, borderColor: colors.success },
  stepLabel: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 62, borderRadius: 12, backgroundColor: colors.champagne },
  itemTotal: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.text },
  sumRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  info: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text, lineHeight: 19 },
  contactRow: { flexDirection: 'row', gap: 10 },
  contact: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  contactText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  thanks: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radii.lg, backgroundColor: colors.successBg },
  thanksText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.successText },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 8, paddingHorizontal: spacing.screen, paddingTop: 12, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  error: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.promo, textAlign: 'center' },
  danger: { fontFamily: fonts.semibold, fontSize: 15, color: colors.promo, textAlign: 'center', paddingVertical: 8 },
});
