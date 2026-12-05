import { router, useLocalSearchParams } from 'expo-router';
import { WifiOff } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { syncRemoteCatalog, useRemoteCatalog } from '@/api/remoteCatalog';
import { CartIconButton } from '@/components/CartIconButton';
import { BENTO_GAP, BentoGrid, SmallCard } from '@/components/explore/BentoGrid';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { GlassSurface } from '@/components/GlassSurface';
import { SkeletonBlock } from '@/components/ProductSkeleton';
import { SearchBar } from '@/components/SearchBar';
import { StoresList } from '@/components/StoresList';
import { text } from '@/design/tokens';
import { exploreStats } from '@/explore/data';
import { art3d, bentoRows, universes, useUniverseConfig } from '@/explore/universes';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, radii, spacing } from '@/theme';
import { pastel } from '@/theme/accents';
import { haptics } from '@/utils/haptics';

type Tab = 'universes' | 'stores';
const MAX = 900;

/**
 * Onglet Explorer : univers en grille Bento (couleur, objets 3D, accroche), puis accès aux
 * boutiques et aux bons plans. « Boutiques » reste accessible (et ouvert directement par
 * les liens « Voir toutes les boutiques » de l'app).
 */
export default function ExploreScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  const [tab, setTab] = useState<Tab>(params.view === 'stores' ? 'stores' : 'universes');
  useEffect(() => {
    if (params.view === 'stores') setTab('stores');
    if (params.view === 'categories') setTab('universes');
  }, [params.view]);

  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const inner = Math.min(width, MAX) - spacing.screen * 2;
  const bottomSpace = useTabBarSpace();

  const status = useRemoteCatalog((s) => s.status);
  const syncedAt = useRemoteCatalog((s) => s.syncedAt);
  const ownProducts = useSeller((s) => s.products);
  const config = useUniverseConfig((s) => s.config);
  const loadConfig = useUniverseConfig((s) => s.load);
  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const stats = useMemo(exploreStats, [syncedAt, ownProducts]);
  const visible = useMemo(() => universes(config).filter((u) => !u.hidden), [config]);
  const rows = useMemo(() => bentoRows(visible), [visible]);
  const loading = (status === 'idle' || status === 'loading') && !syncedAt;

  // En-tête en verre : apparaît quand le grand titre est passé.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [30, 80], [0, 1], 'clamp') }));

  const switchTo = (t: Tab) => {
    if (t === tab) return;
    haptics.selection();
    setTab(t);
  };

  const header = (
    <View style={[styles.column, { width: inner }]}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header">
            Explorer
          </Text>
          <Text style={styles.subtitle}>Découvrez tous nos univers</Text>
        </View>
        <CartIconButton variant="surface" size={44} />
      </View>
      <SearchBar asButton />
      <View style={styles.segment} accessibilityRole="tablist">
        {(
          [
            ['universes', 'Univers'],
            ['stores', 'Boutiques'],
          ] as const
        ).map(([id, label]) => {
          const on = tab === id;
          return (
            <Pressable key={id} onPress={() => switchTo(id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.segmentItem, on && styles.segmentOn]}>
              <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  if (tab === 'stores') {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={{ alignItems: 'center' }}>{header}</View>
        <StoresList />
      </View>
    );
  }

  const half = (inner - BENTO_GAP) / 2;

  return (
    <View style={styles.screen}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: bottomSpace + 12, alignItems: 'center' }}>
        {header}

        <View style={[styles.column, { width: inner, marginTop: 18 }]}>
          {status === 'error' && !syncedAt ? (
            <View style={styles.error}>
              <WifiOff size={18} strokeWidth={1.9} color={colors.cognac} />
              <Text style={styles.errorText}>Connexion impossible : les articles ne sont pas à jour.</Text>
              <Pressable onPress={() => syncRemoteCatalog()} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.retry}>Réessayer</Text>
              </Pressable>
            </View>
          ) : null}

          {loading ? (
            <View style={{ gap: BENTO_GAP }}>
              <View style={{ flexDirection: 'row', gap: BENTO_GAP }}>
                <SkeletonBlock style={{ width: half, height: Math.min(half, 230) * 2 + BENTO_GAP, borderRadius: 28 }} />
                <View style={{ gap: BENTO_GAP }}>
                  <SkeletonBlock style={{ width: half, height: Math.min(half, 230), borderRadius: 28 }} />
                  <SkeletonBlock style={{ width: half, height: Math.min(half, 230), borderRadius: 28 }} />
                </View>
              </View>
              <SkeletonBlock style={{ width: inner, height: 140, borderRadius: 28 }} />
            </View>
          ) : (
            <BentoGrid rows={rows} width={inner} counts={stats.counts} />
          )}

          {/* Petites cartes complémentaires, seulement avec de vraies données. */}
          {!loading && (stats.stores > 0 || stats.promos > 0) ? (
            <View style={[styles.smallRow, { marginTop: BENTO_GAP }]}>
              {stats.stores > 0 ? (
                <SmallCard
                  index={8}
                  width={stats.promos > 0 ? half : inner}
                  title="Boutiques"
                  subtitle={`${stats.stores} vitrine${stats.stores > 1 ? 's' : ''}`}
                  art={art3d('Convenience store')}
                  tint={pastel('#EFE6D8', '#2F2820')}
                  onPress={() => switchTo('stores')}
                />
              ) : null}
              {stats.promos > 0 ? (
                <SmallCard
                  index={9}
                  width={stats.stores > 0 ? half : inner}
                  title="Bons plans"
                  subtitle={`${stats.promos} en réduction`}
                  art={art3d('Label')}
                  tint={pastel('#F6DEDA', '#3A2422')}
                  onPress={() => router.push({ pathname: '/search', params: { promo: '1' } })}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* Barre en verre au défilement */}
      <Animated.View pointerEvents="box-none" style={[styles.bar, { height: insets.top + 52 }, barStyle]}>
        <GlassSurface borderRadius={0} />
        <Text style={[styles.barTitle, { marginTop: insets.top + 14 }]}>Explorer</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  column: { gap: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { ...text.display, fontSize: 34, lineHeight: 40 },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary, marginTop: 2 },
  segment: { flexDirection: 'row', alignSelf: 'flex-start', padding: 4, gap: 4, borderRadius: radii.pill, backgroundColor: colors.backgroundAlt },
  segmentItem: { height: 36, paddingHorizontal: 18, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', minWidth: 96 },
  segmentOn: { backgroundColor: colors.buttonPrimary },
  segmentText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary },
  segmentTextOn: { color: colors.white },
  smallRow: { flexDirection: 'row', gap: BENTO_GAP },
  error: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 12, borderRadius: radii.lg, backgroundColor: colors.tintSoft },
  errorText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, color: colors.chocolate },
  retry: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.cognac },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  barTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
});
