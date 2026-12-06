import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronLeft, Clock3, PackageOpen, Search, SearchX, SlidersHorizontal, WifiOff, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { syncRemoteCatalog, useRemoteCatalog } from '@/api/remoteCatalog';
import { CartIconButton } from '@/components/CartIconButton';
import { EmptyState } from '@/components/EmptyState';
import { FloatingArt } from '@/components/explore/BentoGrid';
import { FilterSheet } from '@/components/explore/FilterSheet';
import { ProductGridSection } from '@/components/feed/ProductGridSection';
import { StoreCard } from '@/components/feed/StoreDiscoverySection';
import { GlassSurface } from '@/components/GlassSurface';
import { MasonrySkeleton, SkeletonBlock } from '@/components/ProductSkeleton';
import { ProductRail } from '@/components/ProductRail';
import { GlassIconButton, SectionTitle, durations, useEnter, useReducedMotion } from '@/design';
import { categoryProducts, isPromo, storesIn } from '@/explore/data';
import { activePills, applyFilters, EMPTY_FILTERS, filterCount, filterOptions, SORT_LABELS, type ExploreFilters } from '@/explore/filters';
import { universeFor, useUniverseConfig } from '@/explore/universes';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, radii, spacing } from '@/theme';
import { haptics } from '@/utils/haptics';

const PAGE = 12;
const MAX = 900;

/**
 * Univers d'une catégorie : bannière à sa couleur avec ses objets 3D, recherche limitée à
 * l'univers, bons plans, nouveautés, boutiques spécialisées, puis tous les articles en grille
 * asymétrique avec filtres et tri. Seulement de vraies données.
 */
export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const inner = Math.min(width, MAX) - spacing.screen * 2;
  const reduce = useReducedMotion();
  const enter1 = useEnter(1);
  const enter2 = useEnter(2);

  const config = useUniverseConfig((s) => s.config);
  const loadConfig = useUniverseConfig((s) => s.load);
  const loaded = useUniverseConfig((s) => s.loaded);
  useEffect(() => {
    if (!loaded) loadConfig();
  }, [loaded, loadConfig]);
  const u = useMemo(() => universeFor(id, config), [id, config]);

  const status = useRemoteCatalog((s) => s.status);
  const syncedAt = useRemoteCatalog((s) => s.syncedAt);
  const ownProducts = useSeller((s) => s.products);
  const products = useMemo(() => (u ? categoryProducts(u.id) : []), [u, syncedAt, ownProducts]); // eslint-disable-line react-hooks/exhaustive-deps
  const stores = useMemo(() => storesIn(products), [products]);
  const allSubcategories = useRemoteCatalog((s) => s.subcategories);
  const subcategories = useMemo(() => (u ? allSubcategories.filter((s) => s.categoryId === u.id) : []), [allSubcategories, u]);
  const options = useMemo(() => filterOptions(products, subcategories), [products, subcategories]);

  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, 220);
  const [filters, setFilters] = useState<ExploreFilters>(EMPTY_FILTERS);
  const [sheet, setSheet] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const results = useMemo(() => applyFilters(products, filters, debounced), [products, filters, debounced]);
  // La sous-catégorie se voit déjà dans les pastilles du haut : ni pastille ni compte en double.
  const pills = activePills(filters, options).filter((p) => p.key !== 'sub');
  const nFilters = filterCount(filters) - Number(!!filters.subcategory);
  const browsing = !!debounced.trim() || nFilters > 0 || !!filters.subcategory;
  useEffect(() => setShown(PAGE), [filters, debounced]);

  const promos = useMemo(() => products.filter(isPromo).slice(0, 10), [products]);
  // Nouveautés sans répéter les bons plans juste au-dessus.
  const newest = useMemo(() => [...products].filter((p) => !promos.includes(p)).sort((a, b) => a.createdRank - b.createdRank).slice(0, 8), [products, promos]);

  // Barre en verre au défilement.
  const bannerH = Math.round(Math.min(300, Math.max(250, width * 0.66))) + insets.top;
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [bannerH - 140, bannerH - 80], [0, 1], 'clamp') }));

  const back = () => (router.canGoBack() ? router.back() : router.replace('/categories'));
  const loading = (status === 'idle' || status === 'loading') && !syncedAt;

  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
      <GlassIconButton onPress={back} accessibilityLabel="Retour" size={40}>
        <ChevronLeft size={22} strokeWidth={2} color={colors.text} />
      </GlassIconButton>
      <CartIconButton variant="frosted" size={40} />
    </View>
  );

  if (!u) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 70 }]}>
        <EmptyState icon={SearchX} title="Univers introuvable" message="Cet univers n’existe pas ou plus." actionLabel="Voir tous les univers" onAction={() => router.replace('/categories')} />
        {topBar}
      </View>
    );
  }

  const ink = u.ink;
  const header = (
    <View style={{ height: bannerH, backgroundColor: u.color, overflow: 'hidden' }}>
      <LinearGradient colors={['rgba(255,255,255,0.5)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View entering={reduce ? undefined : FadeIn.duration(durations.slow)} style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Objets à droite seulement : la moitié gauche reste au texte. */}
        <FloatingArt uri={u.art[0]} size={Math.min(200, width * 0.46)} style={{ right: 26, bottom: 40 }} />
        {u.art[1] ? <FloatingArt uri={u.art[1]} size={Math.min(78, width * 0.2)} delay={500} style={{ right: 4, bottom: 30 }} /> : null}
        {u.art[2] ? <FloatingArt uri={u.art[2]} size={Math.min(64, width * 0.16)} delay={900} style={{ right: 16, top: insets.top + 54 }} /> : null}
      </Animated.View>
      <View style={[styles.bannerText, { maxWidth: Math.min(width * 0.56, 380), bottom: 44 }]}>
        <Text style={[styles.kicker, { color: ink }]}>UNIVERS</Text>
        <Text style={[styles.bannerTitle, { color: ink }, u.name.length > 9 && { fontSize: 28, lineHeight: 34 }]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {u.name}
        </Text>
        <Text style={[styles.bannerTag, { color: ink }]} numberOfLines={2}>
          {u.tagline}
        </Text>
        {!loading && products.length ? (
          <Animated.Text entering={reduce ? undefined : FadeIn.duration(durations.base)} style={[styles.bannerMeta, { color: ink }]}>
            {products.length} article{products.length > 1 ? 's' : ''} · {stores.length} boutique{stores.length > 1 ? 's' : ''}
          </Animated.Text>
        ) : null}
      </View>
    </View>
  );

  // États particuliers : univers fermé, erreur de connexion, chargement, univers vide.
  let state: React.ReactNode = null;
  if (u.unavailable) {
    state = <EmptyState icon={Clock3} title="Univers momentanément fermé" message="Cet univers revient bientôt. En attendant, découvrez les autres." actionLabel="Voir les autres univers" onAction={back} />;
  } else if (status === 'error' && !syncedAt) {
    state = <EmptyState icon={WifiOff} title="Connexion impossible" message="Vérifiez votre connexion internet, puis réessayez." actionLabel="Réessayer" onAction={() => syncRemoteCatalog()} />;
  } else if (loading) {
    state = (
      <View style={{ gap: 14, width: inner }}>
        <SkeletonBlock style={{ width: inner, height: 50, borderRadius: radii.pill }} />
        <SkeletonBlock style={{ width: 180, height: 22, borderRadius: 8 }} />
        <MasonrySkeleton columns={2} cardWidth={Math.floor((inner - spacing.gridGap) / 2)} gap={spacing.gridGap} />
      </View>
    );
  } else if (!products.length) {
    state = <EmptyState icon={PackageOpen} title="Bientôt de nouveaux articles" message={`Aucune boutique ne vend encore dans l’univers ${u.name}. Revenez bientôt.`} actionLabel="Explorer d’autres univers" onAction={back} />;
  }

  return (
    <View style={styles.screen}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {header}
        <View style={styles.sheet}>
          {state ? (
            <View style={{ alignItems: 'center', paddingTop: 10 }}>{state}</View>
          ) : (
            <>
              {/* Recherche limitée à l'univers */}
              <View style={[styles.column, { width: inner }]}>
                <View style={styles.search}>
                  <Search size={20} strokeWidth={1.9} color={colors.textSecondary} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={`Rechercher dans ${u.name}`}
                    placeholderTextColor={colors.textMuted}
                    style={styles.searchInput}
                    returnKeyType="search"
                    accessibilityLabel={`Rechercher dans l’univers ${u.name}`}
                  />
                  {query ? (
                    <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Effacer la recherche">
                      <X size={18} strokeWidth={2} color={colors.textSecondary} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* Sous-catégories : seulement celles qui ont des articles (liste gérée par la modération). */}
              {options.subcategories.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subs} style={{ marginTop: 14 }}>
                  {[{ id: undefined as string | undefined, name: 'Tout', count: products.length }, ...options.subcategories].map((s) => {
                    const on = filters.subcategory === s.id;
                    return (
                      <Pressable
                        key={s.id ?? 'all'}
                        onPress={() => {
                          haptics.selection();
                          setFilters((f) => ({ ...f, subcategory: s.id }));
                        }}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`${s.name}, ${s.count} article${s.count > 1 ? 's' : ''}`}
                        style={[styles.sub, on ? { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary } : { backgroundColor: u.color, borderColor: u.color }]}
                      >
                        <Text style={[styles.subText, { color: on ? colors.white : ink }]}>{s.name}</Text>
                        <Text style={[styles.subCount, { color: on ? 'rgba(255,255,255,0.75)' : ink }]}>{s.count}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              {!browsing ? (
                <>
                  {promos.length ? (
                    <Animated.View entering={enter1} style={styles.band}>
                      <ProductRail title="Bons plans" subtitle={`Les réductions de l’univers ${u.name}`} products={promos} />
                    </Animated.View>
                  ) : null}
                  {newest.length >= 4 ? (
                    <Animated.View entering={enter1} style={styles.band}>
                      <ProductRail title="Nouveautés" subtitle="Les derniers arrivés" products={newest} />
                    </Animated.View>
                  ) : null}
                  {stores.length ? (
                    <Animated.View entering={enter2} style={styles.band}>
                      <SectionTitle kicker={`Spécialistes ${u.name.toLowerCase()}`} title="Boutiques à découvrir" serif />
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.screen, gap: 12, paddingBottom: 6 }}>
                        {stores.slice(0, 8).map((s) => (
                          <StoreCard key={s.id} store={s} width={Math.min(270, inner * 0.8)} coverHeight={110} />
                        ))}
                      </ScrollView>
                    </Animated.View>
                  ) : null}
                </>
              ) : null}

              {/* Tous les articles : filtres, tri, pastilles, nombre réel */}
              <View style={[styles.column, { width: inner, marginTop: browsing ? 18 : 30, gap: 12 }]}>
                {!browsing ? <Text style={styles.allTitle}>Tous les articles</Text> : null}
                <View style={styles.tools}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setSheet(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={nFilters ? `Filtres, ${nFilters} actif${nFilters > 1 ? 's' : ''}` : 'Filtres'}
                    style={[styles.tool, nFilters > 0 && { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary }]}
                  >
                    <SlidersHorizontal size={16} strokeWidth={2} color={nFilters ? colors.white : colors.text} />
                    <Text style={[styles.toolText, nFilters > 0 && { color: colors.white }]}>Filtres{nFilters ? ` · ${nFilters}` : ''}</Text>
                  </Pressable>
                  <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel={`Trier : ${SORT_LABELS[filters.sort]}`} style={styles.tool}>
                    <Text style={styles.toolText}>{SORT_LABELS[filters.sort]}</Text>
                    <ChevronDown size={15} strokeWidth={2} color={colors.text} />
                  </Pressable>
                  <Text style={styles.count} accessibilityLiveRegion="polite">
                    {results.length} article{results.length > 1 ? 's' : ''}
                  </Text>
                </View>
                {pills.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {pills.map((p) => (
                      <Pressable
                        key={p.key}
                        onPress={() => {
                          haptics.selection();
                          setFilters(p.remove);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Retirer le filtre ${p.label}`}
                        style={[styles.pill, { backgroundColor: u.color }]}
                      >
                        <Text style={[styles.pillText, { color: ink }]}>{p.label}</Text>
                        <X size={14} strokeWidth={2.2} color={ink} />
                      </Pressable>
                    ))}
                    <Pressable onPress={() => setFilters((f) => ({ ...EMPTY_FILTERS, sort: f.sort }))} accessibilityRole="button" style={styles.pillClear}>
                      <Text style={styles.pillClearText}>Tout effacer</Text>
                    </Pressable>
                  </ScrollView>
                ) : null}
              </View>

              {results.length ? (
                <View style={{ marginTop: 6 }}>
                  <ProductGridSection products={results.slice(0, shown)} offset={2} />
                  {results.length > shown ? (
                    <Pressable onPress={() => setShown((n) => n + PAGE)} accessibilityRole="button" style={styles.more}>
                      <Text style={styles.moreText}>Voir plus d’articles ({results.length - shown})</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <View style={{ alignItems: 'center', paddingTop: 10 }}>
                  <EmptyState
                    icon={SearchX}
                    title="Aucun article trouvé"
                    message={debounced ? `Rien ne correspond à « ${debounced.trim()} » dans ${u.name}.` : 'Aucun article ne correspond à ces filtres.'}
                    actionLabel="Effacer la recherche et les filtres"
                    onAction={() => {
                      setQuery('');
                      setFilters((f) => ({ ...EMPTY_FILTERS, sort: f.sort }));
                    }}
                    compact
                  />
                </View>
              )}
            </>
          )}
        </View>
      </Animated.ScrollView>

      {/* En-tête en verre au défilement */}
      <Animated.View pointerEvents="none" style={[styles.bar, { height: insets.top + 56 }, barStyle]}>
        <GlassSurface borderRadius={0} />
        <Text style={[styles.barTitle, { marginTop: insets.top + 18 }]} numberOfLines={1}>
          {u.name}
        </Text>
      </Animated.View>
      {topBar}

      <FilterSheet visible={sheet} onClose={() => setSheet(false)} value={filters} onApply={setFilters} options={options} products={products} query={debounced} accent={colors.caramel} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.screen },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', paddingHorizontal: 70, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  barTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  bannerText: { position: 'absolute', left: spacing.screen + 2 },
  kicker: { fontFamily: fonts.bold, fontSize: 11.5, letterSpacing: 1.6, opacity: 0.75 },
  bannerTitle: { fontFamily: fonts.serif, fontSize: 36, lineHeight: 42, marginTop: 4, letterSpacing: -0.4 },
  bannerTag: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, marginTop: 4, opacity: 0.85 },
  bannerMeta: { fontFamily: fonts.semibold, fontSize: 12.5, marginTop: 10, opacity: 0.8 },
  // Feuille ivoire qui chevauche la bannière (comme la fiche produit).
  sheet: { marginTop: -26, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: colors.background, paddingTop: 20, alignItems: 'stretch' },
  column: { alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 16, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text, height: '100%' },
  band: { marginTop: 26 },
  allTitle: { fontFamily: fonts.serif, fontSize: 24, color: colors.text },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  toolText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  count: { marginLeft: 'auto', fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: radii.pill },
  pillText: { fontFamily: fonts.semibold, fontSize: 13 },
  pillClear: { height: 32, paddingHorizontal: 8, justifyContent: 'center' },
  pillClearText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary, textDecorationLine: 'underline' },
  subs: { paddingHorizontal: spacing.screen, gap: 8 },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 15, borderRadius: radii.pill, borderWidth: 1 },
  subText: { fontFamily: fonts.semibold, fontSize: 13.5 },
  subCount: { fontFamily: fonts.medium, fontSize: 12, opacity: 0.75 },
  more: { alignSelf: 'center', marginTop: 18, height: 46, paddingHorizontal: 22, borderRadius: radii.pill, justifyContent: 'center', backgroundColor: colors.backgroundAlt },
  moreText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
});
