import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { ArrowRight, BadgeCheck } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { feedProducts, getCategory, getStore } from '@/api/catalog';
import { remoteStores, useRemoteCatalog } from '@/api/remoteCatalog';
import { isStoreBlocked } from '@/api/safety';
import { PressableScale } from '@/components/PressableScale';
import { StoreAvatar } from '@/components/StoreAvatar';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import { accents } from '@/theme/accents';
import type { CategoryId, Product, Store } from '@/types';
import { discountPercent, formatFCFA } from '@/utils/format';
import { productImageUri, storeBannerUri } from '@/utils/images';

const GAP = 12;

/**
 * Campagnes de l'accueil, construites à partir du vrai catalogue (aucune fausse promotion) :
 * chaque affiche n'apparaît que si les produits annoncés existent. Quatre compositions
 * différentes pour que deux affiches voisines ne se ressemblent jamais.
 */
type Campaign =
  | { kind: 'editorial'; id: string; kicker: string; title: string; tone: string; product: Product; link: Href }
  | { kind: 'split'; id: string; kicker: string; title: string; tone: string; product: Product; tag: string; link: Href }
  | { kind: 'stack'; id: string; kicker: string; title: string; tone: string; products: Product[]; link: Href }
  | { kind: 'store'; id: string; kicker: string; tone: string; store: Store; products: Product[]; specialty?: string; link: Href };

const search = (params: Record<string, string>): Href => ({ pathname: '/search', params });

function useCampaigns(): Campaign[] {
  const syncedAt = useRemoteCatalog((s) => s.syncedAt);
  const ownSlug = useSeller((s) => s.store?.slug);
  return useMemo(() => {
    const all = feedProducts({ sort: 'relevance' }).filter((p) => p.storeId !== ownSlug && !isStoreBlocked(p.storeId));
    const of = (cat: CategoryId) => all.filter((p) => p.categoryId === cat);
    const out: Campaign[] = [];

    // 1. Mode : grande photo éditoriale (wax s'il y en a).
    const mode = of('mode');
    const wax = mode.find((p) => /wax|pagne|bogolan|kente/i.test(p.name));
    if (wax || mode[0]) {
      out.push({
        kind: 'editorial',
        id: 'mode',
        kicker: wax ? 'Créateurs d’ici' : 'Mode',
        title: wax ? 'Le wax,\nversion couture' : 'La mode\ndu moment',
        tone: accents.bordeaux,
        product: (wax ?? mode[0])!,
        link: search({ category: 'mode' }),
      });
    }

    // 2. Vraies remises en cours : trois produits posés en éventail.
    const promos = all.filter((p) => discountPercent(p.price, p.oldPrice) != null).sort((a, b) => (discountPercent(b.price, b.oldPrice) ?? 0) - (discountPercent(a.price, a.oldPrice) ?? 0));
    if (promos.length >= 3) {
      const best = discountPercent(promos[0].price, promos[0].oldPrice) ?? 0;
      out.push({ kind: 'stack', id: 'promos', kicker: 'Offres en cours', title: `Jusqu’à\n-${best} %`, tone: accents.terracotta, products: promos.slice(0, 3), link: search({ promo: '1' }) });
    }

    // 3. Électronique : composition coupée en deux, prix d'appel réel.
    const tech = of('electronique');
    if (tech.length) {
      const cheapest = tech.reduce((a, b) => (b.price < a.price ? b : a));
      out.push({ kind: 'split', id: 'tech', kicker: 'Électronique', title: 'Le coin\ntech', tone: accents.deepBlue, product: tech[0], tag: `Dès ${formatFCFA(cheapest.price)}`, link: search({ category: 'electronique' }) });
    }

    // 4. Une boutique à l'honneur (vérifiée, avec bannière et produits).
    const shops = remoteStores().filter((s) => s.id !== ownSlug && !isStoreBlocked(s.id) && s.verified && s.bannerUri);
    const daily = shops.length ? shops[new Date().getDate() % shops.length] : undefined;
    const shop = daily ?? (ownSlug ? undefined : getStore(all[0]?.storeId ?? ''));
    if (shop) {
      const items = all.filter((p) => p.storeId === shop.id);
      if (items.length >= 2) {
        const main = items[0].categoryId;
        out.push({ kind: 'store', id: `store-${shop.id}`, kicker: 'Boutique à l’honneur', tone: accents.emerald, store: shop, products: items.slice(0, 3), specialty: getCategory(main)?.name, link: { pathname: '/store/[id]', params: { id: shop.id } } });
      }
    }

    // 5. Beauté, puis 6. Maison : en alternance avec les autres formats.
    const beauty = of('beaute');
    if (beauty.length) {
      const cheapest = beauty.reduce((a, b) => (b.price < a.price ? b : a));
      out.push({ kind: 'split', id: 'beaute', kicker: 'Beauté', title: 'Soins\net cheveux', tone: accents.caramel, product: beauty[0], tag: `Dès ${formatFCFA(cheapest.price)}`, link: search({ category: 'beaute' }) });
    }
    const home = of('maison');
    if (home.length) out.push({ kind: 'editorial', id: 'maison', kicker: 'Maison', title: 'Un intérieur\nqui vous ressemble', tone: accents.chocolate, product: home[0], link: search({ category: 'maison' }) });

    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncedAt, ownSlug]);
}

/** Petit décalage de la photo pendant le défilement (parallaxe), coupé si moins d'animations demandé. */
function useParallax(scrollX: SharedValue<number>, index: number, step: number) {
  const reduce = useReducedMotion();
  return useAnimatedStyle(() => {
    if (reduce) return {};
    const offset = interpolate(scrollX.value, [(index - 1) * step, index * step, (index + 1) * step], [-18, 0, 18]);
    return { transform: [{ translateX: offset }] };
  });
}

function Cta({ label, light }: { label: string; light?: boolean }) {
  return (
    <View style={[styles.cta, light && styles.ctaLight]}>
      <Text style={[styles.ctaText, light && { color: colors.white }]}>{label}</Text>
      <ArrowRight size={14} strokeWidth={2.2} color={light ? colors.white : '#2A1A10'} />
    </View>
  );
}

function Editorial({ c, width, height, parallax }: { c: Extract<Campaign, { kind: 'editorial' }>; width: number; height: number; parallax: ReturnType<typeof useParallax> }) {
  return (
    <>
      <Animated.View style={[styles.parallax, parallax]}>
        <Image source={{ uri: productImageUri(c.product, width, height / width) }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" cachePolicy="memory-disk" transition={250} />
      </Animated.View>
      <LinearGradient colors={[`${c.tone}F2`, `${c.tone}99`, `${c.tone}00`]} start={{ x: 0, y: 1 }} end={{ x: 0.9, y: 0.1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.editorialBody}>
        <Text style={styles.kickerLight}>{c.kicker.toUpperCase()}</Text>
        <Text style={styles.serifTitle}>{c.title}</Text>
        <Cta label="Découvrir" light />
      </View>
    </>
  );
}

function Split({ c, width, height, parallax }: { c: Extract<Campaign, { kind: 'split' }>; width: number; height: number; parallax: ReturnType<typeof useParallax> }) {
  const photoW = Math.round(width * 0.5);
  return (
    <>
      <View style={[styles.splitPhoto, { width: photoW, height: height - 20 }]}>
        <Animated.View style={[styles.parallax, parallax]}>
          <Image source={{ uri: productImageUri(c.product, photoW, (height - 20) / photoW) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={250} />
        </Animated.View>
        <View style={styles.tag}>
          <Text style={styles.tagText}>{c.tag}</Text>
        </View>
      </View>
      {/* Cercles décoratifs : profondeur sans image. */}
      <View style={[styles.ring, { width: height, height, borderRadius: height / 2, left: -height * 0.45, top: -height * 0.35 }]} />
      <View style={[styles.splitBody, { width: width - photoW - 16 }]}>
        <Text style={styles.kickerLight}>{c.kicker.toUpperCase()}</Text>
        <Text style={styles.boldTitle}>{c.title}</Text>
        <Cta label="Explorer" />
      </View>
    </>
  );
}

function Stack({ c, width, height }: { c: Extract<Campaign, { kind: 'stack' }>; width: number; height: number }) {
  // Les photos restent dans la moitié droite ; le titre garde la gauche.
  const zone = Math.round(width * 0.54);
  const big = Math.round(Math.min(height * 0.6, zone * 0.8));
  const small = Math.round(zone * 0.5);
  const layout = [
    { size: big, right: 14, top: 14, rotate: '5deg', z: 2 },
    { size: small, right: zone - Math.round(small * 0.9), top: height - small - 16, rotate: '-7deg', z: 3 },
    { size: Math.round(small * 0.92), right: 8, top: height - Math.round(small * 0.62), rotate: '-3deg', z: 1 },
  ];
  return (
    <>
      <View style={[styles.ring, { width: height * 1.1, height: height * 1.1, borderRadius: height, right: -height * 0.3, top: -height * 0.2 }]} />
      {c.products.map((p, i) => {
        const l = layout[i];
        const percent = discountPercent(p.price, p.oldPrice);
        return (
          <View key={p.id} style={[styles.polaroid, { width: l.size, height: l.size, right: l.right, top: l.top, zIndex: l.z, transform: [{ rotate: l.rotate }] }]}>
            <Image source={{ uri: productImageUri(p, l.size, 1) }} style={styles.polaroidImage} contentFit="cover" cachePolicy="memory-disk" transition={200} />
            {percent ? (
              <View style={styles.percent}>
                <Text style={styles.percentText}>-{percent} %</Text>
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={[styles.stackBody, { width: width * 0.42 }]}>
        <Text style={styles.kickerLight}>{c.kicker.toUpperCase()}</Text>
        <Text style={[styles.boldTitle, { fontSize: 30, lineHeight: 32 }]}>{c.title}</Text>
        <Cta label="J’en profite" />
      </View>
    </>
  );
}

function StoreSpot({ c, width, height, parallax }: { c: Extract<Campaign, { kind: 'store' }>; width: number; height: number; parallax: ReturnType<typeof useParallax> }) {
  const cover = storeBannerUri(c.store, width, height / width);
  const thumb = Math.round(height * 0.26);
  return (
    <>
      <Animated.View style={[styles.parallax, parallax]}>
        {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={250} /> : null}
      </Animated.View>
      <LinearGradient colors={['rgba(12,8,5,0.15)', 'rgba(12,8,5,0.55)', `${c.tone}F5`]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.storeKicker}>
        <Text style={styles.kickerLight}>{c.kicker.toUpperCase()}</Text>
      </View>
      <View style={styles.storeBody}>
        <View style={styles.storeRow}>
          <View style={styles.storeLogo}>
            <StoreAvatar store={c.store} size={44} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Text style={styles.storeName} numberOfLines={1}>
                {c.store.name}
              </Text>
              {c.store.verified ? <BadgeCheck size={15} color={colors.white} strokeWidth={2} /> : null}
            </View>
            {c.specialty ? <Text style={styles.storeMeta}>{[c.specialty, c.store.city].filter(Boolean).join(' · ')}</Text> : null}
          </View>
        </View>
        <View style={styles.storeThumbs}>
          {c.products.map((p) => (
            <Image key={p.id} source={{ uri: productImageUri(p, thumb, 1) }} style={[styles.storeThumb, { width: thumb, height: thumb }]} contentFit="cover" cachePolicy="memory-disk" transition={200} />
          ))}
          <View style={{ flex: 1 }} />
          <Cta label="Visiter" />
        </View>
      </View>
    </>
  );
}

function PosterCard({ c, index, width, height, scrollX }: { c: Campaign; index: number; width: number; height: number; scrollX: SharedValue<number> }) {
  const parallax = useParallax(scrollX, index, width + GAP);
  const label = c.kind === 'store' ? `${c.kicker} : ${c.store.name}` : `${c.kicker}. ${c.title.replace('\n', ' ')}`;
  return (
    <PressableScale activeScale={0.975} onPress={() => router.push(c.link)} accessibilityRole="link" accessibilityLabel={label} style={[styles.poster, { width, height, backgroundColor: c.tone }]}>
      {c.kind === 'editorial' ? (
        <Editorial c={c} width={width} height={height} parallax={parallax} />
      ) : c.kind === 'split' ? (
        <Split c={c} width={width} height={height} parallax={parallax} />
      ) : c.kind === 'stack' ? (
        <Stack c={c} width={width} height={height} />
      ) : (
        <StoreSpot c={c} width={width} height={height} parallax={parallax} />
      )}
    </PressableScale>
  );
}

/** Campagnes de l'accueil : affiches basses et variées, à faire défiler sur le côté. */
export function PosterRail() {
  const campaigns = useCampaigns();
  const { width: screen } = useWindowDimensions();
  // L'affiche suivante dépasse à droite : on comprend tout de suite que ça défile.
  const width = Math.min(screen - spacing.screen * 2 - 34, 380);
  const height = Math.round(Math.min(width * 0.78, 260));
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });
  if (campaigns.length === 0) return null;

  return (
    <Animated.ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={width + GAP}
      decelerationRate="fast"
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingHorizontal: spacing.screen, gap: GAP, paddingBottom: 8 }}
    >
      {campaigns.map((c, i) => (
        <PosterCard key={c.id} c={c} index={i} width={width} height={height} scrollX={scrollX} />
      ))}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  // Photo un peu plus large que l'affiche : elle peut glisser sans laisser de bord vide.
  parallax: { position: 'absolute', top: 0, bottom: 0, left: -20, right: -20 },
  poster: { borderRadius: radii.xl, overflow: 'hidden', ...shadows.card },
  kickerLight: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 1.8, color: 'rgba(255,248,238,0.86)' },
  serifTitle: { fontFamily: fonts.serif, fontSize: 27, lineHeight: 31, color: '#FFF8EE', marginTop: 6 },
  boldTitle: { fontFamily: fonts.extrabold, fontSize: 25, lineHeight: 27, letterSpacing: -0.8, color: '#FFF8EE', marginTop: 6 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, height: 34, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: '#FFF3E2' },
  ctaLight: { backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)' },
  ctaText: { fontFamily: fonts.semibold, fontSize: 13, color: '#2A1A10' },
  editorialBody: { position: 'absolute', left: 18, bottom: 18, right: 60 },
  splitPhoto: { position: 'absolute', right: 10, top: 10, borderRadius: 22, borderTopLeftRadius: 90, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)' },
  splitBody: { position: 'absolute', left: 18, top: 0, bottom: 0, justifyContent: 'center' },
  tag: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 10, height: 26, borderRadius: radii.pill, backgroundColor: 'rgba(16,10,6,0.72)', justifyContent: 'center' },
  tagText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.white },
  ring: { position: 'absolute', borderWidth: 26, borderColor: 'rgba(255,255,255,0.07)' },
  polaroid: { position: 'absolute', padding: 5, borderRadius: 16, backgroundColor: '#FFF8EE', ...shadows.card },
  polaroidImage: { flex: 1, borderRadius: 12 },
  percent: { position: 'absolute', left: -6, top: -8, paddingHorizontal: 7, height: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: colors.promo },
  percentText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
  stackBody: { position: 'absolute', left: 18, top: 18, bottom: 18, justifyContent: 'flex-end' },
  storeKicker: { position: 'absolute', left: 16, top: 14, paddingHorizontal: 10, height: 24, borderRadius: radii.pill, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  storeBody: { position: 'absolute', left: 14, right: 14, bottom: 14, gap: 12 },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  storeLogo: { borderRadius: 26, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
  storeName: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 18, color: colors.white, letterSpacing: -0.3 },
  storeMeta: { fontFamily: fonts.medium, fontSize: 12.5, color: 'rgba(255,248,238,0.85)', marginTop: 1 },
  storeThumbs: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  storeThumb: { borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)', backgroundColor: 'rgba(255,255,255,0.15)' },
});
