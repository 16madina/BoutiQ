import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ChevronLeft, CircleHelp, Clock3, Coins, Info, Nfc, Package, ShoppingCart, Wallet as WalletIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, G, Path } from 'react-native-svg';

import { channelLabel, countryPayments, dayTime, fetchWallet, fetchWalletHistory, mobileMoneyPhoneOk, syncPayouts, usePaymentService, withdraw, type PayChannel, type Wallet, type WalletEntry } from '@/api/payments';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { PayChannelPicker } from '@/components/PayChannelPicker';
import { FormField } from '@/components/seller/FormField';
import { StoreSheet } from '@/components/storefront/StoreSheet';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, isDark, radii, shadows, spacing } from '@/theme';
import { formatFCFA } from '@/utils/format';
import { haptics } from '@/utils/haptics';

const BAG = require('../assets/brand/bag.png');
const number = (t: string) => Number(t.replace(/\D/g, '')) || 0;
/** « +225 07 07 00 00 00 » → « 0707000000 » (sans l'indicatif du pays). */
function localNumber(raw: string, dial?: string) {
  const code = (dial ?? '').replace('+', '');
  let d = raw.replace(/\D/g, '').replace(/^00/, '');
  if (code && d.startsWith(code) && d.length > code.length + 6) d = d.slice(code.length);
  return d;
}
/** « 0151005050 » → « 01 51 00 50 50 » (par deux, plus facile à vérifier). */
const spaced = (d: string) => (d.length % 2 ? `${d.slice(0, 3)} ${d.slice(3).replace(/(\d{2})(?=\d)/g, '$1 ')}` : d.replace(/(\d{2})(?=\d)/g, '$1 '));
/** « 1 247 500 » sans « FCFA » (affiché à part, plus petit). */
const digits = (v: number) => formatFCFA(v).replace(/\s*FCFA$/, '');

/**
 * Portefeuille vendeur : l'argent des commandes payées en ligne.
 * « En attente de versement » tant que le client n'a pas reçu sa commande, puis « disponible » (commission déduite).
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
  const [history, setHistory] = useState<WalletEntry[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [help, setHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Retrait
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState<PayChannel | undefined>();
  // Numéros de la boutique (donnés à la vérification) : les seuls vers lesquels on peut retirer.
  const storeNumbers = [...new Set([details?.phone, details?.whatsapp].map((n) => localNumber(n || '', pay.dial)).filter((n) => n.replace(/\D/g, '').length >= 8))];
  // Numéro local, sans l'indicatif (affiché à part devant le champ).
  const [phone, setPhone] = useState(() => storeNumbers[0] ?? '');
  // Étape de vérification avant l'envoi : un envoi Mobile Money ne s'annule pas.
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!storeId) return;
    const s = service ?? (await loadService());
    const mode = s?.env ?? 'live';
    try {
      if (s?.available) await syncPayouts();
      const [w, list] = await Promise.all([fetchWallet(storeId, mode), fetchWalletHistory(storeId, mode)]);
      setWallet(w);
      setHistory(list);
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
    setConfirming(false);
    setOpen(true);
  };

  // 1re étape : on vérifie le formulaire, puis on montre le récapitulatif en grand.
  const review = () => {
    const value = number(amount);
    if (!channel) return setFormError('Choisissez où recevoir l’argent.');
    if (!mobileMoneyPhoneOk(pay, phone)) return setFormError(`Numéro : ${pay.digits} chiffres, par exemple ${pay.example}.`);
    if (value < 100) return setFormError('Le retrait minimum est de 100 FCFA.');
    if (wallet && value > wallet.available) return setFormError('Ce montant dépasse votre solde disponible.');
    setFormError(null);
    haptics.light();
    setConfirming(true);
  };

  // 2e étape : envoi, seulement après « Oui, envoyer ».
  const submit = async () => {
    if (!storeId || busy || !channel) return;
    const value = number(amount);
    setBusy(true);
    setFormError(null);
    try {
      const r = await withdraw(storeId, value, channel, phone);
      haptics.success();
      setOpen(false);
      setConfirming(false);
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
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  if (!store || !storeId) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Portefeuille vendeur" />
        <EmptyState icon={WalletIcon} title="Boutique pas encore en ligne" message="Mettez d’abord votre boutique en ligne pour recevoir des paiements." />
      </View>
    );
  }

  const available = wallet?.available ?? 0;
  const pending = wallet?.pending ?? 0;
  const withdrawn = wallet?.withdrawn ?? 0;
  const inProgress = wallet?.inProgress ?? 0;
  // Tout ce que la boutique a gagné en ligne : disponible + en attente + déjà retiré (ou en cours d'envoi).
  const total = available + pending + withdrawn + inProgress;
  const canWithdraw = online && available >= 100 && pay.payoutChannels.length > 0;
  const entries = history ?? [];
  const shown = showAll ? entries : entries.slice(0, 5);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/seller'))} style={styles.round} accessibilityRole="button" accessibilityLabel="Retour">
          <ChevronLeft size={22} color={colors.text} strokeWidth={2} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Portefeuille vendeur</Text>
          <Text style={styles.subtitle}>Gérez vos revenus sur BoutiQ</Text>
        </View>
        <Pressable onPress={() => setHelp(true)} style={styles.round} accessibilityRole="button" accessibilityLabel="Comment ça marche">
          <CircleHelp size={21} color={colors.text} strokeWidth={1.8} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingTop: 8, gap: 16, paddingBottom: 60 + insets.bottom }}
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
        {/* Total cumulé */}
        <View style={styles.totalRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Pressable onPress={() => setHelp(true)} style={styles.kickerRow} accessibilityRole="button">
              <Text style={styles.kicker}>TOTAL CUMULÉ</Text>
              <Info size={15} color={colors.textSecondary} strokeWidth={1.8} />
            </Pressable>
            {wallet == null ? (
              <ActivityIndicator color={colors.caramel} style={{ alignSelf: 'flex-start', marginVertical: 14 }} />
            ) : (
              <Text style={styles.total} adjustsFontSizeToFit numberOfLines={1}>
                {digits(total)}
                <Text style={styles.totalUnit}> FCFA</Text>
              </Text>
            )}
            <Text style={styles.caption}>Gains totaux depuis le début de vos ventes.</Text>
          </View>
          <SellerBadge />
        </View>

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
            <Text style={styles.infoText}>Mode test : les montants ne sont pas de l’argent réel.</Text>
          </View>
        ) : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* Carte : solde disponible */}
        <LinearGradient colors={['#7A4A2B', '#5A3420', '#3A2114']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
          <LinearGradient
            colors={['rgba(255,226,180,0)', 'rgba(255,226,180,0.22)', 'rgba(255,226,180,0)']}
            start={{ x: 0.1, y: 0.2 }}
            end={{ x: 0.9, y: 0.75 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <Image source={BAG} style={styles.watermark} contentFit="contain" tintColor="#F3DDB8" />
          <View style={styles.cardTop}>
            <View style={styles.chipCard}>
              <View style={styles.chipLineH} />
              <View style={styles.chipLineV} />
            </View>
            <Nfc size={26} color="#F3DDB8" strokeWidth={1.7} style={{ marginLeft: 10 }} />
            <View style={{ flex: 1 }} />
            <Image source={BAG} style={styles.cardLogo} contentFit="contain" />
            <Text style={styles.cardBrand}>
              Bouti<Text style={{ color: '#E5B85B' }}>Q</Text>
            </Text>
          </View>
          <View style={{ gap: 4, marginTop: 26 }}>
            <Text style={styles.cardLabel}>Solde disponible</Text>
            {wallet == null ? (
              <ActivityIndicator color="#FFF6EA" style={{ alignSelf: 'flex-start', marginVertical: 8 }} />
            ) : (
              <Text style={styles.cardAmount} adjustsFontSizeToFit numberOfLines={1}>
                {digits(available)}
                <Text style={styles.cardUnit}> FCFA</Text>
              </Text>
            )}
            <Text style={styles.cardHint}>Commission BoutiQ déjà déduite.</Text>
          </View>
        </LinearGradient>

        {/* En attente / déjà retiré */}
        <View style={styles.row}>
          <View style={styles.tile}>
            <View style={styles.tileHead}>
              <Clock3 size={17} color={colors.cognac} strokeWidth={1.9} />
              <Text style={styles.tileLabel} numberOfLines={2}>En attente de versement</Text>
            </View>
            <View style={styles.tileBody}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.tileValue} adjustsFontSizeToFit numberOfLines={1}>{formatFCFA(pending)}</Text>
                <Text style={styles.tileCaption}>Disponible quand le client a reçu sa commande.</Text>
              </View>
              <Package size={34} color={colors.caramel} strokeWidth={1.3} style={{ opacity: 0.55 }} />
            </View>
          </View>
          <View style={styles.tile}>
            <View style={styles.tileHead}>
              <ArrowDownToLine size={17} color={colors.cognac} strokeWidth={1.9} />
              <Text style={styles.tileLabel} numberOfLines={1}>Déjà retiré</Text>
            </View>
            <View style={styles.tileBody}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.tileValue} adjustsFontSizeToFit numberOfLines={1}>{formatFCFA(withdrawn)}</Text>
                {inProgress ? <Text style={styles.tileCaption}>{formatFCFA(inProgress)} en cours d’envoi.</Text> : null}
              </View>
              <Coins size={34} color={colors.caramel} strokeWidth={1.3} style={{ opacity: 0.55 }} />
            </View>
          </View>
        </View>

        {/* Retirer */}
        <Pressable
          onPress={() => {
            if (!canWithdraw) return;
            haptics.light();
            openForm();
          }}
          disabled={!canWithdraw}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canWithdraw }}
          style={({ pressed }) => [styles.withdrawWrap, !canWithdraw && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.98 }] }]}
        >
          <LinearGradient colors={['#C08750', '#9A6237']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.withdraw}>
            <ArrowDownToLine size={22} color="#FFF8EF" strokeWidth={2} />
            <Text style={styles.withdrawText}>Retirer mes gains</Text>
          </LinearGradient>
        </Pressable>
        {online && !canWithdraw && wallet ? (
          <Text style={[styles.caption, { textAlign: 'center', marginTop: -6 }]}>
            {pending > 0 ? 'Vos gains deviennent disponibles quand vos clients ont reçu leur commande.' : 'Retrait possible à partir de 100 FCFA disponibles.'}
          </Text>
        ) : null}

        {/* Historique */}
        <View style={styles.histHead}>
          <Text style={styles.histTitle}>Historique des transactions</Text>
          {entries.length > 5 ? (
            <Pressable onPress={() => setShowAll((v) => !v)} style={styles.seeAll} accessibilityRole="button">
              <Text style={styles.seeAllText}>{showAll ? 'Réduire' : 'Voir tout'}</Text>
              <ArrowRight size={16} color={colors.textSecondary} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.list}>
          {history == null ? (
            <ActivityIndicator color={colors.caramel} style={{ marginVertical: 24 }} />
          ) : shown.length === 0 ? (
            <Text style={[styles.caption, { padding: 18, textAlign: 'center' }]}>Vos ventes payées en ligne et vos retraits apparaîtront ici.</Text>
          ) : (
            shown.map((e, i) => <EntryRow key={e.id} entry={e} last={i === shown.length - 1} />)
          )}
        </View>
      </ScrollView>

      <StoreSheet
        visible={open}
        onClose={() => {
          if (busy) return;
          setOpen(false);
          setConfirming(false);
        }}
        title={confirming ? 'Vérifiez avant d’envoyer' : 'Retirer de l’argent'}
        subtitle={confirming ? 'Un envoi Mobile Money ne peut pas être annulé.' : `Disponible : ${formatFCFA(available)}`}
        footer={
          confirming ? (
            <View style={{ gap: 8 }}>
              <PrimaryButton label={busy ? 'Envoi…' : 'Oui, envoyer'} onPress={submit} disabled={busy} variant="caramel" />
              <Text style={styles.fix} onPress={() => !busy && setConfirming(false)} accessibilityRole="button">
                Non, corriger
              </Text>
            </View>
          ) : (
            <PrimaryButton label={received ? `Continuer · ${formatFCFA(received)}` : 'Continuer'} onPress={review} variant="caramel" />
          )
        }
      >
        {confirming ? (
          <View style={styles.recap}>
            <Text style={styles.recapLabel}>Vous recevez</Text>
            <Text style={styles.recapAmount}>{formatFCFA(received)}</Text>
            <Text style={styles.recapLabel}>sur {channelLabel(channel ?? '')} au numéro</Text>
            <Text style={styles.recapPhone} selectable>
              {pay.dial} {spaced(localNumber(phone, pay.dial))}
            </Text>
            <View style={styles.recapWarn}>
              <Info size={16} color={colors.promo} strokeWidth={2} />
              <Text style={styles.recapWarnText}>Vérifiez chaque chiffre : si le numéro est faux, l’argent part chez quelqu’un d’autre.</Text>
            </View>
            {formError ? <Text style={styles.error}>{formError}</Text> : null}
          </View>
        ) : (
          <>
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
          <PayChannelPicker channels={pay.payoutChannels} selected={channel} onSelect={setChannel} />
        </View>
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Numéro qui reçoit</Text>
          {storeNumbers.length ? (
            <View style={styles.numbers}>
              {storeNumbers.map((n) => (
                <Pressable
                  key={n}
                  onPress={() => setPhone(n)}
                  style={[styles.number, phone === n && styles.numberOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: phone === n }}
                >
                  <Text style={[styles.numberText, phone === n && { color: colors.white }]}>
                    {pay.dial} {spaced(n)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.error}>Aucun numéro enregistré pour votre boutique.</Text>
          )}
          <Text style={styles.numberHint}>Par sécurité, l’argent part uniquement vers le numéro de votre boutique. Pour le changer, contactez le support BoutiQ.</Text>
        </View>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
          </>
        )}
      </StoreSheet>

      <StoreSheet visible={help} onClose={() => setHelp(false)} title="Comment ça marche" footer={<PrimaryButton label="J’ai compris" onPress={() => setHelp(false)} variant="caramel" />}>
        <HelpLine title="Total cumulé" text="Tout ce que vous avez gagné avec les paiements en ligne depuis le début, commission BoutiQ déduite." />
        <HelpLine title="En attente de versement" text="Commandes payées par le client mais pas encore reçues. L’argent devient disponible quand le client confirme la réception." />
        <HelpLine title="Solde disponible" text="Ce que vous pouvez retirer maintenant vers votre Mobile Money (frais d’envoi de l’opérateur déduits au retrait)." />
        <HelpLine title="Paiement à la livraison" text="Les commandes payées en espèces ou en Mobile Money à la livraison vous sont réglées directement : elles n’apparaissent pas ici." />
      </StoreSheet>
    </View>
  );
}

function HelpLine({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ gap: 3 }}>
      <Text style={styles.helpTitle}>{title}</Text>
      <Text style={styles.helpText}>{text}</Text>
    </View>
  );
}

function EntryRow({ entry, last }: { entry: WalletEntry; last: boolean }) {
  const sale = entry.kind === 'sale';
  const Icon = sale ? ShoppingCart : ArrowUpFromLine;
  const amountColor = entry.tone === 'in' ? colors.success : entry.tone === 'pending' ? colors.cognac : entry.tone === 'failed' ? colors.textMuted : colors.promo;
  const sign = entry.amount > 0 ? '+ ' : '− ';
  const row = (
    <View style={[styles.entry, !last && styles.entryBorder]}>
      <View style={[styles.entryIcon, { backgroundColor: sale ? colors.successBg : colors.tint }]}>
        <Icon size={20} color={sale ? colors.success : colors.cognac} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.entryTitle} numberOfLines={1}>{entry.title}</Text>
        <Text style={styles.entrySub} numberOfLines={1}>{entry.subtitle}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[styles.entryAmount, { color: amountColor }, entry.tone === 'failed' && { textDecorationLine: 'line-through' }]}>
          {sign}
          {formatFCFA(Math.abs(entry.amount))}
        </Text>
        <Text style={styles.entrySub}>{dayTime(entry.date)}</Text>
      </View>
    </View>
  );
  if (!entry.orderId) return row;
  return (
    <Pressable onPress={() => router.push({ pathname: '/order/[id]', params: { id: entry.orderId! } })} style={({ pressed }) => pressed && { opacity: 0.7 }} accessibilityRole="button">
      {row}
    </Pressable>
  );
}

/** Médaille « Vendeur BoutiQ » : sac doré entre deux branches de laurier. */
function SellerBadge() {
  // Branche gauche : de bas (120°) vers le haut (235°) d'un cercle ; la droite en miroir.
  const cx = 46;
  const cy = 50;
  const r = 37;
  const branch = (side: 1 | -1) => {
    const leaves = [];
    for (let i = 0; i < 7; i++) {
      const deg = 118 + i * 19;
      const a = (deg * Math.PI) / 180;
      const x = cx - side * r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      // Feuille couchée le long de la branche, légèrement ouverte vers l'extérieur.
      const tangent = side === -1 ? deg + 90 - 28 : 180 - (deg + 90) + 28;
      const size = 1 - i * 0.05;
      leaves.push(<Ellipse key={i} cx={x} cy={y} rx={3.6 * size} ry={8.4 * size} fill={colors.gold} transform={`rotate(${tangent} ${x} ${y})`} />);
    }
    const start = ((118 * Math.PI) / 180);
    const end = ((232 * Math.PI) / 180);
    const p0 = { x: cx - side * r * Math.cos(start), y: cy + r * Math.sin(start) };
    const p1 = { x: cx - side * r * Math.cos(end), y: cy + r * Math.sin(end) };
    const sweep = side === -1 ? 1 : 0;
    return (
      <G key={side}>
        <Path d={`M ${p0.x} ${p0.y} A ${r} ${r} 0 0 ${sweep} ${p1.x} ${p1.y}`} stroke={colors.gold} strokeWidth={1.6} fill="none" strokeLinecap="round" />
        {leaves}
      </G>
    );
  };
  return (
    <View style={styles.badge} accessibilityLabel="Vendeur BoutiQ">
      <Svg width={92} height={96} viewBox="0 0 92 96" style={StyleSheet.absoluteFill}>
        {branch(-1)}
        {branch(1)}
      </Svg>
      <Image source={BAG} style={{ width: 32, height: 32, marginTop: 2 }} contentFit="contain" />
      <Text style={styles.badgeText}>Vendeur{'\n'}BoutiQ</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.screen, paddingBottom: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.soft },
  title: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.4, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSecondary, marginTop: 1 },

  totalRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  kicker: { fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 1.6, color: colors.textSecondary },
  total: { fontFamily: fonts.serif, fontSize: 40, letterSpacing: -1, color: colors.text, marginTop: 2 },
  totalUnit: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textSecondary },

  badge: { width: 92, height: 96, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 10.5, lineHeight: 12, textAlign: 'center', color: isDark ? colors.gold : '#7A4A2B', marginTop: 1 },

  info: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.tint },
  infoText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.chocolate },
  notice: { padding: 12, borderRadius: radii.md, backgroundColor: colors.successBg, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.successText },
  error: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.promo },

  card: { borderRadius: 26, padding: 22, paddingBottom: 24, overflow: 'hidden', minHeight: 196, ...shadows.floating },
  watermark: { position: 'absolute', right: -22, bottom: -30, width: 168, height: 168, opacity: 0.1 },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  chipCard: { width: 46, height: 34, borderRadius: 7, backgroundColor: '#E2BC72', borderWidth: 1, borderColor: '#B8893C', overflow: 'hidden' },
  chipLineH: { position: 'absolute', left: 0, right: 0, top: 16, height: 1, backgroundColor: '#A87A30' },
  chipLineV: { position: 'absolute', top: 0, bottom: 0, left: 22, width: 1, backgroundColor: '#A87A30' },
  cardLogo: { width: 30, height: 30, marginRight: 6 },
  cardBrand: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: -0.4, color: '#F3DDB8' },
  cardLabel: { fontFamily: fonts.medium, fontSize: 15.5, color: 'rgba(255,246,234,0.88)' },
  cardAmount: { fontFamily: fonts.serif, fontSize: 40, letterSpacing: -0.8, color: '#FFF6EA' },
  cardUnit: { fontFamily: fonts.serif, fontSize: 26, color: '#FFF6EA' },
  cardHint: { fontFamily: fonts.regular, fontSize: 13.5, color: 'rgba(255,246,234,0.78)' },

  row: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, padding: 14, gap: 10, borderRadius: 20, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.soft },
  tileHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, minHeight: 34 },
  tileLabel: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary },
  tileBody: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  tileValue: { fontFamily: fonts.bold, fontSize: 19, color: colors.text },
  tileCaption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: colors.textSecondary },

  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  number: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  numberOn: { backgroundColor: colors.cognac, borderColor: colors.cognac },
  numberText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  numberHint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.textSecondary },
  withdrawWrap: { borderRadius: radii.pill, ...shadows.button },
  withdraw: { height: 60, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  withdrawText: { fontFamily: fonts.bold, fontSize: 18, color: '#FFF8EF' },

  histHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  histTitle: { fontFamily: fonts.bold, fontSize: 19, letterSpacing: -0.3, color: colors.text },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  seeAllText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.textSecondary },
  list: { borderRadius: 20, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: 14, ...shadows.soft },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  entryBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  entryIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  entrySub: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
  entryAmount: { fontFamily: fonts.bold, fontSize: 15 },

  recap: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  recapLabel: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary },
  recapAmount: { fontFamily: fonts.serif, fontSize: 38, color: colors.text, marginBottom: 6 },
  recapPhone: { fontFamily: fonts.extrabold, fontSize: 30, letterSpacing: 1, color: colors.text, marginTop: 2 },
  recapWarn: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, padding: 12, borderRadius: radii.md, backgroundColor: colors.dangerBg },
  recapWarnText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.promo },
  fix: { fontFamily: fonts.semibold, fontSize: 15, color: colors.cognac, textAlign: 'center', paddingVertical: 10 },
  helpTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  helpText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  suffix: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary },
});
