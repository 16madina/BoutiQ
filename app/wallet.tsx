import { router, useFocusEffect } from 'expo-router';
import { ArrowDownToLine, Clock3, Info, Wallet as WalletIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgo } from '@/api/account';
import { channelLabel, countryPayments, fetchPayouts, fetchWallet, mobileMoneyPhoneOk, syncPayouts, usePaymentService, withdraw, type PayChannel, type Payout, type Wallet } from '@/api/payments';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { FormField } from '@/components/seller/FormField';
import { StoreSheet } from '@/components/storefront/StoreSheet';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, radii, spacing, typography } from '@/theme';
import { formatFCFA } from '@/utils/format';
import { haptics } from '@/utils/haptics';

const STATUS: Record<Payout['status'], { label: string; bg: keyof typeof colors; fg: keyof typeof colors }> = {
  pending: { label: 'En attente d’envoi', bg: 'tint', fg: 'cognac' },
  processing: { label: 'En cours d’envoi', bg: 'tint', fg: 'cognac' },
  paid: { label: 'Envoyé', bg: 'successBg', fg: 'success' },
  failed: { label: 'Échoué', bg: 'dangerBg', fg: 'promo' },
};

const number = (t: string) => Number(t.replace(/\D/g, '')) || 0;

/**
 * Portefeuille de la boutique : l'argent des commandes payées en ligne.
 * « En attente » tant que le client n'a pas reçu sa commande, puis « disponible » (commission déduite).
 */
export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const store = useSeller((s) => s.store);
  const details = useSeller((s) => s.details);
  const storeId = store?.remoteId;
  const service = usePaymentService((s) => s.service);
  const loadService = usePaymentService((s) => s.load);
  const env = service?.env ?? 'live';
  // Réseaux de retrait du pays de la boutique (FeexPay), sinon paiement à la livraison.
  const pay = countryPayments(store?.country);
  const online = pay.provider === 'feexpay';
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Retrait
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState<PayChannel | undefined>();
  const [phone, setPhone] = useState(details?.whatsapp || details?.phone || '');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!storeId) return;
    const s = service ?? (await loadService());
    const mode = s?.env ?? 'live';
    try {
      if (s?.available) await syncPayouts();
      const [w, list] = await Promise.all([fetchWallet(storeId, mode), fetchPayouts(storeId, mode)]);
      setWallet(w);
      setPayouts(list);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setWallet((w) => w ?? { pending: 0, available: 0, withdrawn: 0, inProgress: 0 });
    }
  }, [storeId, service, loadService]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const fee = Math.ceil(number(amount) * (service?.payoutFeeRate ?? 0.015));
  const received = Math.max(number(amount) - fee, 0);

  const openForm = () => {
    setAmount(wallet?.available ? String(wallet.available) : '');
    setFormError(null);
    setOpen(true);
  };

  const submit = async () => {
    if (!storeId || busy) return;
    const value = number(amount);
    if (!channel) return setFormError('Choisissez où recevoir l’argent.');
    if (!mobileMoneyPhoneOk(pay, phone)) return setFormError(`Numéro : ${pay.digits} chiffres, par exemple ${pay.example}.`);
    if (value < 100) return setFormError('Le retrait minimum est de 100 FCFA.');
    if (wallet && value > wallet.available) return setFormError('Ce montant dépasse votre solde disponible.');
    setBusy(true);
    setFormError(null);
    try {
      const r = await withdraw(storeId, value, channel, phone);
      haptics.success();
      setOpen(false);
      setNotice(
        r.status === 'paid'
          ? `${formatFCFA(received)} envoyés sur votre Mobile Money.`
          : r.status === 'failed'
            ? 'Le retrait n’a pas pu être envoyé. Le montant est resté dans votre portefeuille.'
            : r.status === 'queued'
              ? 'Retrait enregistré. Il part automatiquement dans quelques minutes, vous serez prévenu à l’arrivée.'
              : 'Retrait en cours d’envoi. Vous serez prévenu dès qu’il arrive.',
      );
      await load();
    } catch (e) {
      haptics.medium();
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!store || !storeId) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Portefeuille" />
        <EmptyState icon={WalletIcon} title="Boutique pas encore en ligne" message="Mettez d’abord votre boutique en ligne pour recevoir des paiements." />
      </View>
    );
  }

  const available = wallet?.available ?? 0;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Portefeuille" />
      <ScrollView
        contentContainerStyle={{ padding: spacing.screen, gap: 14, paddingBottom: 110 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.caramel}
            colors={[colors.caramel]}
          />
        }
      >
        {!online ? (
          <View style={styles.info}>
            <Info size={18} color={colors.cognac} strokeWidth={1.8} />
            <Text style={styles.infoText}>
              {pay.provider === 'card_soon'
                ? `Le paiement par carte et PayPal arrive bientôt pour ${store.country}. En attendant, vos clients paient à la livraison, directement à vous.`
                : `Le paiement en ligne n’est pas encore disponible pour ${store.country}. Vos clients paient à la livraison, directement à vous.`}
            </Text>
          </View>
        ) : service && !service.available ? (
          <View style={styles.info}>
            <Info size={18} color={colors.cognac} strokeWidth={1.8} />
            <Text style={styles.infoText}>Le paiement en ligne n’est pas encore ouvert. Vos clients paient pour l’instant à la livraison, directement à vous.</Text>
          </View>
        ) : null}
        {env === 'test' ? (
          <View style={styles.info}>
            <Info size={18} color={colors.cognac} strokeWidth={1.8} />
            <Text style={styles.infoText}>Mode test : les montants ci-dessous ne sont pas de l’argent réel.</Text>
          </View>
        ) : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.balance}>
          <Text style={styles.balanceLabel}>Disponible</Text>
          {wallet == null ? <ActivityIndicator color={colors.white} /> : <Text style={styles.balanceValue}>{formatFCFA(available)}</Text>}
          <Text style={styles.balanceHint}>Commission BoutiQ déjà déduite.</Text>
          <Pressable
            onPress={openForm}
            disabled={available < 100 || pay.payoutChannels.length === 0}
            accessibilityRole="button"
            style={({ pressed }) => [styles.withdrawBtn, (available < 100 || pay.payoutChannels.length === 0) && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}
          >
            <View>
              <ArrowDownToLine size={18} color="#58351F" strokeWidth={2} />
            </View>
            <Text style={styles.withdrawText}>Retirer</Text>
          </Pressable>
        </View>

        <View style={styles.row}>
          <View style={styles.tile}>
            <View style={styles.tileHead}>
              <Clock3 size={16} color={colors.cognac} strokeWidth={1.9} />
              <Text style={styles.tileLabel}>En attente</Text>
            </View>
            <Text style={styles.tileValue}>{formatFCFA(wallet?.pending ?? 0)}</Text>
            <Text style={typography.caption}>Disponible quand le client a reçu sa commande.</Text>
          </View>
          <View style={styles.tile}>
            <View style={styles.tileHead}>
              <ArrowDownToLine size={16} color={colors.cognac} strokeWidth={1.9} />
              <Text style={styles.tileLabel}>Déjà retiré</Text>
            </View>
            <Text style={styles.tileValue}>{formatFCFA(wallet?.withdrawn ?? 0)}</Text>
            {wallet?.inProgress ? <Text style={typography.caption}>{formatFCFA(wallet.inProgress)} en cours d’envoi.</Text> : null}
          </View>
        </View>

        <Text style={[typography.h3, { marginTop: 6 }]}>Mes retraits</Text>
        {payouts.length === 0 ? (
          <Text style={typography.caption}>Aucun retrait pour le moment.</Text>
        ) : (
          <View style={styles.list}>
            {payouts.map((p, i) => {
              const meta = STATUS[p.status];
              return (
                <View key={p.id} style={[styles.item, i < payouts.length - 1 && styles.itemBorder]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemTitle}>{formatFCFA(p.amount - p.fee)}</Text>
                    <Text style={typography.caption}>
                      {channelLabel(p.channel)} · {timeAgo(p.createdAt)}
                      {p.fee ? ` · frais ${formatFCFA(p.fee)}` : ''}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: colors[meta.bg] }]}>
                    <Text style={[styles.badgeText, { color: colors[meta.fg] }]}>{meta.label}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
        <Text style={styles.link} onPress={() => router.push('/seller/orders')} accessibilityRole="link">
          Voir mes commandes
        </Text>
      </ScrollView>

      <StoreSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Retirer de l’argent"
        subtitle={`Disponible : ${formatFCFA(available)}`}
        footer={<PrimaryButton label={busy ? 'Envoi…' : received ? `Recevoir ${formatFCFA(received)}` : 'Retirer'} onPress={submit} disabled={busy} variant="caramel" />}
      >
        <FormField
          label="Montant"
          required
          value={amount ? formatFCFA(number(amount)).replace(/\s*FCFA$/, '') : ''}
          onChangeText={(t) => setAmount(t.replace(/\D/g, '').slice(0, 9))}
          keyboardType="number-pad"
          suffix={<Text style={styles.suffix}>FCFA</Text>}
          hint={number(amount) ? `Frais d’envoi ${formatFCFA(fee)} · vous recevez ${formatFCFA(received)}` : 'Minimum 100 FCFA.'}
        />
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Recevoir sur</Text>
          <View style={styles.chips}>
            {pay.payoutChannels.map((m) => {
              const active = channel === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    haptics.selection();
                    setChannel(m.id);
                  }}
                  style={[styles.chip, active && { borderColor: colors.text, borderWidth: 2 }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <View style={[styles.dot, { backgroundColor: m.color }]} />
                  <Text style={styles.chipText}>{m.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <FormField label="Numéro" required value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={pay.example} prefix={<Text style={styles.suffix}>{pay.dial}</Text>} hint="Le numéro du compte qui reçoit l’argent." />
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
      </StoreSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  info: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.tint },
  infoText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.chocolate },
  notice: { padding: 12, borderRadius: radii.md, backgroundColor: colors.successBg, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.successText },
  error: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.promo },
  balance: { padding: 20, gap: 6, borderRadius: radii.xl, backgroundColor: '#58351F' },
  balanceLabel: { fontFamily: fonts.medium, fontSize: 14, color: 'rgba(255,249,241,0.8)' },
  balanceValue: { fontFamily: fonts.extrabold, fontSize: 34, letterSpacing: -0.8, color: '#FFF9F1' },
  balanceHint: { fontFamily: fonts.regular, fontSize: 12.5, color: 'rgba(255,249,241,0.7)' },
  withdrawBtn: { marginTop: 10, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 20, borderRadius: radii.pill, backgroundColor: '#F8E6CC' },
  withdrawText: { fontFamily: fonts.bold, fontSize: 15, color: '#58351F' },
  row: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, padding: 14, gap: 4, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary },
  tileValue: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
  list: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: 14 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  itemBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  itemTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: radii.pill },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12 },
  link: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.cognac, textAlign: 'center', paddingVertical: 8 },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  suffix: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dot: { width: 14, height: 14, borderRadius: 7 },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
});
