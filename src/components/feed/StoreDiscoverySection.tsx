import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ArrowRight, BadgeCheck } from 'lucide-react-native';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { feedProducts, getCategory } from '@/api/catalog';
import { FollowButton } from '@/components/FollowButton';
import { PressableScale } from '@/components/PressableScale';
import { StoreAvatar } from '@/components/StoreAvatar';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import type { CategoryId, Store } from '@/types';
import { formatCount } from '@/utils/format';
import { productImageUri, storeBannerUri } from '@/utils/images';

import { FeedHeader } from './FeedHeader';

const openStore = (id: string) => router.push({ pathname: '/store/[id]', params: { id } });

/** Spécialité (rayon le plus présent) et aperçu des produits d'une boutique. */
function useShowcase(store: Store, count: number) {
  return useMemo(() => {
    const items = feedProducts({ sort: 'relevance' }).filter((p) => p.storeId === store.id);
    const tally = new Map<CategoryId, number>();
    for (const p of items) tally.set(p.categoryId, (tally.get(p.categoryId) ?? 0) + 1);
    const main = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { products: items.slice(0, count), specialty: main ? getCategory(main)?.name : undefined, total: items.length };
  }, [store.id, count]);
}

/**
 * Vitrine d'une boutique : couverture, logo, nom, spécialité, aperçu de ses produits et
 * bouton « Visiter » aux couleurs de la boutique.
 */
export function StoreCard({ store, width, coverHeight, feature }: { store: Store; width: number; coverHeight: number; feature?: boolean }) {
  const thumbs = feature ? 4 : 3;
  const { products, specialty, total } = useShowcase(store, thumbs);
  const cover = storeBannerUri(store, width, coverHeight / width);
  const accent = store.logoColor || colors.caramel;
  const thumb = Math.floor((width - 24 - (thumbs - 1) * 6) / thumbs);
  const meta = [specialty, store.city].filter(Boolean).join(' · ');
  return (
    <PressableScale activeScale={0.98} onPress={() => openStore(store.id)} accessibilityRole="link" accessibilityLabel={`Visiter la boutique ${store.name}`} style={[styles.card, { width }]}>
      <View style={{ height: coverHeight, backgroundColor: accent }}>
        {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={220} /> : null}
        <LinearGradient colors={['rgba(16,10,6,0)', 'rgba(16,10,6,0.45)']} style={StyleSheet.absoluteFill} />
        {total > 0 ? (
          <View style={styles.count}>
            <Text style={styles.countText}>
              {total} produit{total > 1 ? 's' : ''}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <View style={styles.logo}>
          <StoreAvatar store={store} size={feature ? 58 : 48} />
        </View>
        <View style={styles.nameRow}>
          <Text style={[styles.name, feature && { fontSize: 19 }]} numberOfLines={1}>
            {store.name}
          </Text>
          {store.verified ? <BadgeCheck size={feature ? 17 : 15} color={accent} strokeWidth={2.2} /> : null}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {[meta, store.followers > 0 ? `${formatCount(store.followers)} abonné${store.followers > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ')}
        </Text>
        {feature && store.description ? (
          <Text style={styles.description} numberOfLines={2}>
            {store.description}
          </Text>
        ) : null}
        {products.length ? (
          <View style={styles.thumbs}>
            {products.map((p) => (
              <Image key={p.id} source={{ uri: productImageUri(p, thumb, 1) }} style={[styles.thumb, { width: thumb, height: thumb }]} contentFit="cover" cachePolicy="memory-disk" transition={200} />
            ))}
          </View>
        ) : null}
        <View style={styles.actions}>
          <View style={[styles.visit, { backgroundColor: accent }]}>
            <Text style={styles.visitText} numberOfLines={1}>
              {width < 220 ? 'Visiter' : 'Visiter la boutique'}
            </Text>
            <ArrowRight size={15} strokeWidth={2.2} color={colors.white} />
          </View>
          {feature ? <FollowButton storeId={store.id} compact /> : null}
        </View>
      </View>
    </PressableScale>
  );
}

const TITLES: Record<string, { kicker: string; title: string }> = {
  carousel: { kicker: 'Vitrines', title: 'Boutiques à découvrir' },
  feature: { kicker: 'Coup de projecteur', title: 'La boutique à l’honneur' },
  pair: { kicker: 'Encore plus', title: 'D’autres boutiques à visiter' },
};

/** Format D — boutiques à découvrir : en carrousel, une grande à l'honneur, ou deux côte à côte. */
export function StoreDiscoverySection({ title, layout, stores }: { title: string; layout: 'carousel' | 'feature' | 'pair'; stores: Store[] }) {
  const { width } = useWindowDimensions();
  const inner = width - spacing.screen * 2;
  const seeAll = () => router.push({ pathname: '/categories', params: { view: 'stores' } });
  const head = TITLES[layout];
  return (
    <View style={layout === 'feature' ? styles.featureBand : undefined}>
      <FeedHeader kicker={head?.kicker} title={head?.title ?? title} serif onAction={seeAll} actionLabel="Voir toutes les boutiques" />
      {layout === 'carousel' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={Math.min(270, inner * 0.8) + 12} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: spacing.screen, gap: 12, paddingBottom: 6 }}>
          {stores.map((s) => (
            <StoreCard key={s.id} store={s} width={Math.min(270, inner * 0.8)} coverHeight={118} />
          ))}
        </ScrollView>
      ) : layout === 'feature' ? (
        <View style={{ paddingHorizontal: spacing.screen }}>
          <StoreCard store={stores[0]} width={inner} coverHeight={170} feature />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: spacing.screen }}>
          {stores.slice(0, 2).map((s) => (
            <StoreCard key={s.id} store={s} width={Math.floor((inner - 10) / 2)} coverHeight={96} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // La boutique à l'honneur se détache sur une bande champagne.
  featureBand: { paddingVertical: spacing.xl, backgroundColor: colors.backgroundAlt },
  card: { borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.soft },
  count: { position: 'absolute', right: 10, top: 10, paddingHorizontal: 9, height: 24, borderRadius: 12, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.88)' },
  countText: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.text },
  body: { paddingHorizontal: 12, paddingBottom: 12, gap: 3 },
  logo: { marginTop: -26, marginBottom: 4, alignSelf: 'flex-start', borderRadius: 40, borderWidth: 3, borderColor: colors.surface },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 16, color: colors.text, letterSpacing: -0.2 },
  meta: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textSecondary },
  description: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.textSoft, marginTop: 4 },
  thumbs: { flexDirection: 'row', gap: 6, marginTop: 10 },
  thumb: { borderRadius: 12, backgroundColor: colors.placeholder },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  visit: { flex: 1, flexDirection: 'row', height: 38, paddingHorizontal: 14, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', gap: 6 },
  visitText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.white },
});
