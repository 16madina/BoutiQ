import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ArrowRight, BadgeCheck, MapPin, MessageCircle, Star } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { feedProducts, getCategory } from '@/api/catalog';
import { FollowButton } from '@/components/FollowButton';
import { PressableScale } from '@/components/PressableScale';
import { StoreAvatar } from '@/components/StoreAvatar';
import { text } from '@/design/tokens';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import type { CategoryId, Store } from '@/types';
import { formatCount } from '@/utils/format';
import { productImageUri, storeBannerUri } from '@/utils/images';

/**
 * Mini-vitrine du vendeur dans la fiche produit : couverture, logo, nom, spécialité, note
 * (si elle existe), aperçu de ses autres produits, et les actions Visiter / Suivre / Contacter.
 */
export function StoreShowcase({ store, excludeId, own, onMessage }: { store: Store; excludeId: string; own: boolean; onMessage?: () => void }) {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 760) - spacing.screen * 2;
  const coverHeight = 120;
  const cover = storeBannerUri(store, inner, coverHeight / inner);
  const accent = store.logoColor || colors.caramel;

  const { products, specialty, total } = useMemo(() => {
    const items = feedProducts({ sort: 'relevance' }).filter((p) => p.storeId === store.id);
    const tally = new Map<CategoryId, number>();
    for (const p of items) tally.set(p.categoryId, (tally.get(p.categoryId) ?? 0) + 1);
    const main = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { products: items.filter((p) => p.id !== excludeId).slice(0, 4), specialty: main ? getCategory(main)?.name : undefined, total: items.length };
  }, [store.id, excludeId]);

  const open = () => router.push({ pathname: '/store/[id]', params: { id: store.id } });
  const thumb = Math.floor((inner - 28 - 3 * 8) / 4);
  const place = [store.city, store.country].filter(Boolean).join(', ');

  return (
    <View style={styles.card}>
      <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Voir la boutique ${store.name}`}>
        <View style={{ height: coverHeight, backgroundColor: accent }}>
          {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={220} /> : null}
          <LinearGradient colors={['rgba(16,10,6,0)', 'rgba(16,10,6,0.5)']} style={StyleSheet.absoluteFill} />
          <Text style={styles.kicker}>LA BOUTIQUE</Text>
        </View>
        <View style={styles.identity}>
          <View style={styles.logo}>
            <StoreAvatar store={store} size={62} />
          </View>
          <View style={{ flex: 1, paddingTop: 10 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {store.name}
              </Text>
              {store.verified ? <BadgeCheck size={17} color={accent} strokeWidth={2.2} /> : null}
            </View>
            {specialty ? (
              <Text style={styles.meta} numberOfLines={1}>
                {specialty}
              </Text>
            ) : null}
            {place ? (
              <View style={styles.placeRow}>
                <MapPin size={13} strokeWidth={1.9} color={colors.textSecondary} />
                <Text style={styles.meta} numberOfLines={1}>
                  {place}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      <View style={styles.facts}>
        {store.reviewsCount > 0 ? (
          <View style={styles.fact}>
            <Star size={13} color={colors.gold} fill={colors.gold} strokeWidth={1.6} />
            <Text style={styles.factText}>
              {store.rating.toFixed(1).replace('.', ',')} <Text style={styles.factMuted}>({store.reviewsCount} avis)</Text>
            </Text>
          </View>
        ) : null}
        {total > 0 ? (
          <Text style={styles.factText}>
            {total} <Text style={styles.factMuted}>produit{total > 1 ? 's' : ''}</Text>
          </Text>
        ) : null}
        {store.followers > 0 ? (
          <Text style={styles.factText}>
            {formatCount(store.followers)} <Text style={styles.factMuted}>abonné{store.followers > 1 ? 's' : ''}</Text>
          </Text>
        ) : null}
      </View>

      {store.description ? (
        <Text style={styles.description} numberOfLines={2}>
          {store.description}
        </Text>
      ) : null}

      {products.length ? (
        <View style={styles.thumbs}>
          {products.map((p) => (
            <PressableScale key={p.id} onPress={() => router.push({ pathname: '/product/[id]', params: { id: p.id } })} accessibilityLabel={p.name} style={{ width: thumb, height: thumb }}>
              <Image source={{ uri: productImageUri(p, thumb, 1) }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" transition={200} />
            </PressableScale>
          ))}
        </View>
      ) : null}

      <View style={styles.actions}>
        <PressableScale onPress={open} accessibilityRole="button" style={[styles.visit, { backgroundColor: accent }]}>
          <Text style={styles.visitText}>Voir la boutique</Text>
          <ArrowRight size={16} strokeWidth={2.2} color={colors.white} />
        </PressableScale>
        {!own ? <FollowButton storeId={store.id} compact /> : null}
        {!own && onMessage ? (
          <PressableScale onPress={onMessage} accessibilityRole="button" accessibilityLabel="Écrire au vendeur" style={styles.message}>
            <MessageCircle size={18} strokeWidth={1.9} color={colors.text} />
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingBottom: 14, ...shadows.card },
  kicker: { ...text.kicker, position: 'absolute', left: 14, top: 12, color: 'rgba(255,248,238,0.92)' },
  identity: { flexDirection: 'row', gap: 12, paddingHorizontal: 14 },
  logo: { marginTop: -30, borderRadius: 40, borderWidth: 3, borderColor: colors.surface, alignSelf: 'flex-start' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  meta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 14, marginTop: 12 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  factText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.text },
  factMuted: { fontFamily: fonts.regular, color: colors.textSecondary },
  description: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.textSoft, paddingHorizontal: 14, marginTop: 8 },
  thumbs: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, marginTop: 12 },
  thumb: { flex: 1, borderRadius: 12, backgroundColor: colors.placeholder },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, marginTop: 14 },
  visit: { flex: 1, flexDirection: 'row', height: 42, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', gap: 7 },
  visitText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  message: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundAlt, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
