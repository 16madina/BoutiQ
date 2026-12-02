import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  LayoutGrid,
  LifeBuoy,
  Link2,
  MessageCircle,
  Pencil,
  Settings,
  Share2,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getCategory } from '@/api/catalog';
import { toPublicStore } from '@/api/sellerCatalog';
import { getStorefront } from '@/api/storefront';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { switchSpace } from '@/components/seller/SpaceSwitch';
import { STATUS_META } from '@/components/seller/StatusBadge';
import { StoreInsights } from '@/components/seller/StoreInsights';
import { StoreAvatar } from '@/components/StoreAvatar';
import { StoreSheet } from '@/components/storefront/StoreSheet';
import { PaymentMethodsSettings } from '@/components/seller/PaymentMethodsSettings';
import { SUPPORT_EMAIL } from '@/config/legal';
import { shareAnywhere, shareOnWhatsApp, storeDisplayAddress, storeShareMessage } from '@/config/links';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, radii, shadows, spacing, typography } from '@/theme';
import { haptics } from '@/utils/haptics';
import { photoUrl } from '@/utils/images';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const created = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/**
 * Onglet « Boutique » : la page profil du vendeur.
 * Bannière, logo et nom ; « Voir ma boutique » comme un client ; accès au Dashboard (tous les réglages),
 * au portefeuille et au lien de partage. Plus bas : mes chiffres et les informations légales.
 */
export default function SellerProfile() {
  const insets = useSafeAreaInsets();
  const bottomSpace = useTabBarSpace();
  const store = useSeller((s) => s.store);
  // Relu quand les produits changent (la vitrine en dépend).
  useSeller((s) => s.products);
  const [shareOpen, setShareOpen] = useState(false);
  // Photo de bannière introuvable (fichier resté sur un autre téléphone) : on passe à la suivante.
  const [coverSkip, setCoverSkip] = useState(0);

  if (!store) return null;
  const pub = toPublicStore(store);
  // Même bannière que la vitrine : photos de la boutique, ou photos du modèle choisi.
  const sf = getStorefront(store.slug);
  const covers = [
    ...(sf?.heroImages ?? []).map((h) => h.uri ?? (h.photoId ? photoUrl(h.photoId, 900, 0.4) : undefined)),
    ...(sf?.template.defaultHeroPhotoIds ?? []).slice(0, 1).map((id) => photoUrl(id, 900, 0.4)),
  ].filter((u): u is string => !!u);
  const cover = covers[coverSkip];
  const nextCover = () => setCoverSkip((n) => n + 1);
  const status = STATUS_META[store.status];
  const verified = store.status === 'verified';
  const tags = [getCategory(store.categoryId)?.name, ...store.collections.map((c) => c.name)].filter(Boolean).slice(0, 3) as string[];
  const subtitle = tags.length ? tags.join(' • ') : `${store.city}, ${store.country}`;
  const message = storeShareMessage(store.name, store.slug);
  const mail = () => SUPPORT_EMAIL && Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Aide vendeur · ${store.name}`)}`).catch(() => {});

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={() => switchSpace('buyer')} style={styles.round} accessibilityRole="button" accessibilityLabel="Revenir à l’espace acheteur">
          <ChevronLeft size={22} color={colors.text} strokeWidth={2} />
        </Pressable>
        <Text style={styles.title}>Ma boutique</Text>
        <Pressable onPress={() => router.push('/settings')} style={styles.round} accessibilityRole="button" accessibilityLabel="Paramètres">
          <Settings size={21} color={colors.text} strokeWidth={1.8} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingTop: 6, paddingBottom: bottomSpace + 24, gap: 22 }}>
        {/* Bannière + carte d'identité */}
        <View style={styles.profile}>
          <View style={styles.banner}>
            {cover ? (
              <Image key={cover} source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" onError={nextCover} />
            ) : (
              <LinearGradient colors={['#C08750', '#7A4A2B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            )}
          </View>
          <View style={styles.sheet}>
            <View style={styles.idRow}>
              <View style={styles.avatarRing}>
                <StoreAvatar store={pub} size={96} />
              </View>
              <View style={{ flex: 1, gap: 4, paddingTop: 12 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={2}>
                    {store.name}
                  </Text>
                  {verified ? <BadgeCheck size={22} color={colors.white} fill={colors.success} strokeWidth={2} /> : null}
                </View>
                <Text style={styles.tags} numberOfLines={1}>
                  {subtitle}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                haptics.light();
                router.push('/customize');
              }}
              style={({ pressed }) => [styles.editBtn, pressed && { opacity: 0.75 }]}
              accessibilityRole="button"
            >
              <Pencil size={17} color={colors.text} strokeWidth={1.9} />
              <Text style={styles.editText}>Modifier la boutique</Text>
            </Pressable>

            {/* Voir ma boutique comme un client */}
            <Pressable
              onPress={() => {
                haptics.light();
                router.push({ pathname: '/store/[id]', params: { id: store.slug } });
              }}
              style={({ pressed }) => [pressed && { transform: [{ scale: 0.985 }] }]}
              accessibilityRole="button"
              accessibilityLabel="Voir ma boutique comme un client"
            >
              <LinearGradient colors={['#8A5530', '#5A3420', '#3F2416']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.view}>
                <Eye size={34} color="#FFF6EA" strokeWidth={1.7} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.viewTitle}>Voir ma boutique</Text>
                  <View style={styles.viewSubRow}>
                    <Text style={styles.viewSub}>Comme un client</Text>
                    <ArrowRight size={17} color="rgba(255,246,234,0.85)" strokeWidth={2} />
                  </View>
                </View>
                <View style={styles.phone} pointerEvents="none">
                  <View style={styles.phoneNotch} />
                  <View style={styles.phoneScreen}>
                    <View style={styles.phoneHead}>
                      <StoreAvatar store={pub} size={12} />
                      <Text style={styles.phoneName} numberOfLines={1}>
                        {store.name}
                      </Text>
                    </View>
                    <View style={styles.phoneCover}>
                      {cover ? <Image key={cover} source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: '#D9B48A' }]} />}
                    </View>
                  </View>
                </View>
              </LinearGradient>
            </Pressable>

            {/* Raccourcis */}
            <View style={styles.tiles}>
              <Tile icon={LayoutGrid} title="Dashboard" sub="Gérer ma boutique" highlight onPress={() => router.push('/seller-dashboard')} />
              <Tile icon={Wallet} title="Mon portefeuille" sub="Gains et retraits" onPress={() => router.push('/wallet')} />
              <Tile icon={Link2} title="Mon lien boutique" sub="Partager ma boutique" onPress={() => setShareOpen(true)} />
            </View>

            {/* Statut et date de création */}
            <View style={styles.meta}>
              <Pressable onPress={() => router.push('/verification')} style={styles.metaItem} accessibilityRole="button">
                <ShieldCheck size={20} color={verified ? colors.success : status.fg} strokeWidth={1.9} />
                <Text style={[styles.metaText, { color: verified ? colors.success : status.fg, fontFamily: fonts.semibold }]} numberOfLines={1}>
                  {status.label}
                </Text>
              </Pressable>
              <View style={styles.metaDivider} />
              <View style={styles.metaItem}>
                <CalendarDays size={19} color={colors.textSecondary} strokeWidth={1.8} />
                <Text style={styles.metaText} numberOfLines={1}>
                  Créée le {created(store.createdAt)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Paiements acceptés */}
        <View style={{ gap: 10 }}>
          <Text style={typography.h3}>Paiements acceptés</Text>
          <PaymentMethodsSettings />
        </View>

        {/* Mes chiffres */}
        <View style={{ gap: 10 }}>
          <Text style={typography.h3}>Mes chiffres</Text>
          <StoreInsights />
        </View>

        {/* Informations */}
        <View style={{ gap: 10 }}>
          <Text style={typography.h3}>Informations</Text>
          <View style={styles.list}>
            <Row icon={ShieldCheck} title="Politique de confidentialité" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'confidentialite' } })} />
            <Row icon={FileText} title="Conditions d’utilisation" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'conditions' } })} />
            {SUPPORT_EMAIL ? <Row icon={LifeBuoy} title="Aide et contact" detail={SUPPORT_EMAIL} onPress={mail} /> : null}
            <Row icon={Settings} title="Paramètres de l’application" detail="Notifications, apparence, compte" onPress={() => router.push('/settings')} />
            <Row icon={ArrowLeftRight} title="Passer à l’espace acheteur" onPress={() => switchSpace('buyer')} last />
          </View>
        </View>
      </ScrollView>

      {/* Mon lien boutique */}
      <StoreSheet visible={shareOpen} onClose={() => setShareOpen(false)} title="Mon lien boutique" subtitle="Partagez votre boutique : vos clients l’ouvrent en un toucher.">
        <View style={styles.address}>
          <Link2 size={17} color={colors.cognac} strokeWidth={1.8} />
          <Text style={styles.addressText} numberOfLines={1} selectable>
            {storeDisplayAddress(store.slug)}
          </Text>
        </View>
        <View style={styles.shareRow}>
          <Pressable onPress={() => shareOnWhatsApp(message)} style={[styles.shareBtn, { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary }]} accessibilityRole="button">
            <MessageCircle size={17} color={colors.white} strokeWidth={1.9} />
            <Text style={[styles.shareText, { color: colors.white }]}>WhatsApp</Text>
          </Pressable>
          <Pressable onPress={() => shareAnywhere(message)} style={styles.shareBtn} accessibilityRole="button">
            <Share2 size={17} color={colors.text} strokeWidth={1.8} />
            <Text style={styles.shareText}>Autres réseaux</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>L’adresse est définitive pour que vos liens partagés restent valides.</Text>
      </StoreSheet>
    </View>
  );
}

function Tile({ icon: Icon, title, sub, onPress, highlight }: { icon: LucideIcon; title: string; sub: string; onPress: () => void; highlight?: boolean }) {
  const body = (
    <>
      <Icon size={34} color={colors.cognac} strokeWidth={1.6} />
      <Text style={styles.tileTitle} numberOfLines={2} adjustsFontSizeToFit>
        {title}
      </Text>
      <View style={styles.tileSubRow}>
        <Text style={styles.tileSub} numberOfLines={2}>
          {sub}
        </Text>
        <ChevronRight size={14} color={colors.textSecondary} strokeWidth={2} />
      </View>
    </>
  );
  return (
    <Pressable
      onPress={() => {
        haptics.light();
        onPress();
      }}
      style={({ pressed }) => [styles.tileWrap, pressed && { transform: [{ scale: 0.97 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${sub}`}
    >
      {highlight ? (
        <LinearGradient colors={[colors.tintSoft, colors.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.tile, { borderColor: colors.champagne }]}>
          {body}
        </LinearGradient>
      ) : (
        <View style={styles.tile}>{body}</View>
      )}
    </Pressable>
  );
}

function Row({ icon: Icon, title, detail, onPress, last }: { icon: LucideIcon; title: string; detail?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <View style={styles.rowIcon}>
        <Icon size={18} color={colors.cognac} strokeWidth={1.8} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {detail ? (
          <Text style={styles.rowDetail} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.screen, paddingBottom: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.soft },
  title: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: -0.4, color: colors.text },

  profile: { borderRadius: 28, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.card },
  banner: { height: 150, backgroundColor: colors.tint },
  sheet: { marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.surface, paddingHorizontal: 14, paddingBottom: 16, gap: 16 },
  idRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: -34 },
  avatarRing: { padding: 4, borderRadius: 60, backgroundColor: colors.tint, borderWidth: 2, borderColor: colors.champagne, ...shadows.soft },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 30 },
  name: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.4, color: colors.text },
  tags: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  editBtn: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: radii.pill, borderWidth: 1.5, borderColor: colors.champagne, backgroundColor: colors.background },
  editText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },

  view: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 104, paddingLeft: 20, borderRadius: 22, overflow: 'hidden' },
  viewTitle: { fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.3, color: '#FFF6EA' },
  viewSubRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  viewSub: { fontFamily: fonts.regular, fontSize: 15, color: 'rgba(255,246,234,0.85)' },
  phone: { width: 84, height: 150, marginRight: 14, marginTop: 50, borderRadius: 18, backgroundColor: '#1B1411', padding: 4, transform: [{ rotate: '14deg' }] },
  phoneNotch: { position: 'absolute', top: 6, alignSelf: 'center', width: 26, height: 6, borderRadius: 3, backgroundColor: '#000', zIndex: 2 },
  phoneScreen: { flex: 1, borderRadius: 14, backgroundColor: '#FFF9F1', overflow: 'hidden', paddingTop: 14, paddingHorizontal: 5, gap: 4 },
  phoneHead: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  phoneName: { flex: 1, fontFamily: fonts.bold, fontSize: 6.5, color: '#2B1C12' },
  phoneCover: { flex: 1, borderRadius: 8, overflow: 'hidden' },

  tiles: { flexDirection: 'row', gap: 10 },
  tileWrap: { flex: 1 },
  tile: { flex: 1, minHeight: 138, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  tileTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, textAlign: 'center' },
  tileSubRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  tileSub: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary, textAlign: 'center' },

  meta: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  metaItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  metaDivider: { width: 1, height: 26, backgroundColor: colors.border },
  metaText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 13.5, color: colors.textSecondary },

  list: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  rowDetail: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },

  address: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 48, borderRadius: radii.md, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  addressText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  shareRow: { flexDirection: 'row', gap: 10 },
  shareBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: radii.pill, backgroundColor: colors.tint, borderWidth: 1, borderColor: colors.champagne },
  shareText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
});
