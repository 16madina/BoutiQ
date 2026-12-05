import * as Linking from "expo-linking";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import {
  Check,
  ChevronLeft,
  CircleHelp,
  Flag,
  ListChecks,
  MessageCircle,
  SearchX,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  TicketPercent,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getCategory, getStore, peekProduct } from "@/api/catalog";
import { openConversation } from "@/api/messages";
import { promoSummary, usePublicPromos } from "@/api/promo";
import { recommendationsFor } from "@/api/recommend";
import { useRemoteCatalog } from "@/api/remoteCatalog";
import { blockStore } from "@/api/safety";
import { getStorefront } from "@/api/storefront";
import { CartIconButton } from "@/components/CartIconButton";
import { EmptyState } from "@/components/EmptyState";
import { FavoriteButton } from "@/components/FavoriteButton";
import { ProductGridSection } from "@/components/feed/ProductGridSection";
import { GlassSurface } from "@/components/GlassSurface";
import { PressableScale } from "@/components/PressableScale";
import { SkeletonBlock } from "@/components/ProductSkeleton";
import { ProductRail } from "@/components/ProductRail";
import { useSafetyFlow } from "@/components/SafetySheets";
import { DeliveryInfo } from "@/components/product/DeliveryInfo";
import { ProductGallery } from "@/components/product/ProductGallery";
import { ProtectionDetails, ReviewsSummary } from "@/components/product/ProductTrust";
import { StoreShowcase } from "@/components/product/StoreShowcase";
import { VariantPicker } from "@/components/product/VariantPicker";
import {
  ChoiceChip,
  Collapsible,
  ColorSwatch,
  GlassBackdrop,
  GlassIconButton,
  PromoBadge,
  QuantityStepper,
  StockPill,
  shape,
  springs,
  text,
  useEnter,
  useFade,
  useReducedMotion,
} from "@/design";
import { trackAd } from "@/feed/campaigns";
import { supabaseEnabled } from "@/lib/supabase";
import { useAuth } from "@/store/useAuth";
import { useHistory } from "@/store/useHistory";
import { useProfile } from "@/store/useProfile";
import { useSeller } from "@/store/useSeller";
import { useShop } from "@/store/useShop";
import { colors, fonts, gradients, radii, spacing } from "@/theme";
import type { Product } from "@/types";
import { discountPercent, formatFCFA } from "@/utils/format";
import { haptics } from "@/utils/haptics";
import { demoGallery, photoUrl, productImageUri } from "@/utils/images";
import { COLOR_PRESETS } from "@/utils/productForm";
import { findVariant, variantDimensions } from "@/utils/variants";

const LOW_STOCK = 5;
/** La feuille d'informations chevauche le bas de la galerie. */
const OVERLAP = 28;
/** Largeur maximale du contenu (tablette, site). */
const MAX_CONTENT = 760;

/** « 12 000 » et « FCFA » séparés, pour écrire le prix en grand et la devise en petit. */
function priceParts(value: number): [string, string] {
  const t = formatFCFA(value);
  const cut = t.lastIndexOf("FCFA");
  return [t.slice(0, cut).trim(), "FCFA"];
}

type Method = "online" | "cash_on_delivery" | "mobile_money";
const ALL_METHODS: Method[] = ["online", "cash_on_delivery", "mobile_money"];
const paymentSummaryText = (methods?: Method[]) => {
  const m = methods?.length ? methods : ALL_METHODS;
  return m.includes("online") ? "Paiement en ligne protégé ou à la livraison" : "Paiement à la livraison";
};

function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} color={colors.gold} fill={n <= Math.round(rating) ? colors.gold : "transparent"} strokeWidth={1.6} />
      ))}
    </View>
  );
}

/** Pendant le premier chargement du catalogue (lien ouvert directement) : silhouette de la fiche. */
function ProductPageSkeleton() {
  const { width, height } = useWindowDimensions();
  return (
    <View style={styles.screen}>
      <SkeletonBlock style={{ width, height: Math.round(height * 0.48) }} />
      <View style={[styles.sheet, { alignItems: "flex-start", gap: 14 }]}>
        <SkeletonBlock style={{ width: "80%", height: 28, borderRadius: 8 }} />
        <SkeletonBlock style={{ width: 150, height: 30, borderRadius: 8 }} />
        <SkeletonBlock style={{ width: 110, height: 24, borderRadius: 12 }} />
        <SkeletonBlock style={{ width: "100%", height: 110, borderRadius: radii.lg }} />
      </View>
    </View>
  );
}

/** Titre d'un bloc de la fiche (« Taille », « Couleur ») avec la valeur choisie. */
function BlockTitle({ title, value }: { title: string; value?: string }) {
  return (
    <Text style={styles.blockTitle}>
      {title}
      {value ? <Text style={styles.blockValue}>{`  ${value}`}</Text> : null}
    </Text>
  );
}

export default function ProductScreen() {
  const { id, ad } = useLocalSearchParams<{ id: string; ad?: string }>();
  const product = peekProduct(id);
  const catalogStatus = useRemoteCatalog((s) => s.status);
  if (!product && (catalogStatus === "idle" || catalogStatus === "loading")) return <ProductPageSkeleton />;
  return <ProductView key={product?.id ?? id} product={product} ad={ad} />;
}

function ProductView({ product, ad }: { product: Product | undefined; ad?: string }) {
  const { width, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const addToCart = useShop((s) => s.addToCart);
  const signedIn = useAuth((s) => !!s.session) || !supabaseEnabled;
  // Ville du client (profil) : le prix de livraison pour chez lui est mis en avant.
  const buyerCity = useProfile((s) => s.city);
  const ownSlug = useSeller((s) => s.store?.slug);
  const syncedAt = useRemoteCatalog((s) => s.syncedAt);
  const recentIds = useHistory((s) => s.products);
  const [size, setSize] = useState<string | undefined>();
  const [picks, setPicks] = useState<(string | undefined)[]>([]);
  const [pickedColor, setPickedColor] = useState<string | undefined>();
  const [quantity, setQuantity] = useState(1);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [opening, setOpening] = useState(false);
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (addedTimer.current) clearTimeout(addedTimer.current);
    },
    [],
  );

  const enter0 = useEnter(0);
  const enter1 = useEnter(1);
  const enter2 = useEnter(2);
  const fade = useFade();

  // Recommandations : même famille de produits, caractéristiques communes, complémentaires, puis catégorie.
  const recos = useMemo(
    () => (product ? recommendationsFor(product) : { sameStore: [], similar: [] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product?.id, syncedAt],
  );
  const recent = useMemo(
    () =>
      recentIds
        .filter((rid) => rid !== product?.id)
        .map((rid) => peekProduct(rid))
        .filter((p): p is Product => !!p)
        .slice(0, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product?.id, syncedAt],
  );
  const storeOffer = useMemo(
    () => (product ? getStorefront(product.storeId)?.settings.promoMessage : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product?.storeId, syncedAt],
  );

  // Codes promo que la boutique affiche à ses clients.
  const storeRemoteId = product ? getStore(product.storeId)?.remoteId : undefined;
  const promos = usePublicPromos((s) => (storeRemoteId ? s.byStore[storeRemoteId] : undefined));
  const loadPromos = usePublicPromos((s) => s.load);
  const activeCode = useShop((s) => (product ? s.promoCodes[product.storeId] : undefined));
  const setPromoCode = useShop((s) => s.setPromoCode);
  useEffect(() => {
    if (storeRemoteId) loadPromos(storeRemoteId);
  }, [storeRemoteId, loadPromos]);

  // Sert aux sections « Pour vous » et « Récemment consultés » de l'accueil.
  const viewedId = product?.id;
  const viewedCategory = product?.categoryId;
  useEffect(() => {
    if (viewedId && viewedCategory) useHistory.getState().viewProduct({ id: viewedId, categoryId: viewedCategory });
  }, [viewedId, viewedCategory]);

  // Signaler le produit, ou bloquer sa boutique (pas pour ses propres produits).
  const sellerStore = product ? getStore(product.storeId) : undefined;
  const ownProduct = !!ownSlug && ownSlug === product?.storeId;
  const safety = useSafetyFlow({
    subject: { target: "product", productId: product?.id, storeId: sellerStore?.remoteId, ref: product?.id, label: product?.name },
    menuTitle: product?.name ?? "Produit",
    reportLabel: "Signaler ce produit",
    block: sellerStore
      ? {
          name: sellerStore.name,
          kind: "store",
          label: "Bloquer cette boutique",
          run: () => blockStore(sellerStore),
          onDone: () => (router.canGoBack() ? router.back() : router.replace("/")),
        }
      : undefined,
  });

  // Galerie : environ la moitié de l'écran visible.
  const galleryHeight = Math.round(Math.min(screenHeight * 0.5, Math.max(screenHeight * 0.46, width * 1.05)));
  // En-tête en verre : apparaît quand la galerie est passée.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const headerStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [galleryHeight - 160, galleryHeight - 90], [0, 1], "clamp") }));

  // Confirmation d'ajout au panier : le bouton rebondit.
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (!product) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 60 }]}>
        <EmptyState icon={SearchX} title="Produit introuvable" message="Ce produit n’est plus disponible." actionLabel="Retour à l’accueil" onAction={() => router.replace("/")} />
        <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
          <GlassIconButton onPress={back} accessibilityLabel="Retour">
            <ChevronLeft size={22} strokeWidth={2} color={colors.text} />
          </GlassIconButton>
        </View>
      </View>
    );
  }

  const store = getStore(product.storeId);
  const isOwn = !!ownSlug && ownSlug === product.storeId;
  const category = getCategory(product.categoryId);
  const contentWidth = Math.min(width, MAX_CONTENT) - spacing.screen * 2;

  // Photos : toutes celles du vendeur, sinon la photo d'exemple.
  const photos = product.imageUris?.length
    ? product.imageUris
    : product.imageUri
      ? [productImageUri(product, width, galleryHeight / width)]
      : demoGallery(product.photoId, width, galleryHeight / width);

  // Variantes saisies par le vendeur, découpées en dimensions (Couleur, Taille, Longueur…).
  const variants = product.variants ?? [];
  const dims = variantDimensions(variants, product.colors, product.sizes);
  const hasVariants = dims.length > 0;
  const chosen = hasVariants ? findVariant(variants, dims, dims.map((_, i) => picks[i])) : undefined;
  // Sans variantes : tailles et couleurs simples ; avec variantes, elles en font déjà partie.
  const needsSize = !!product.sizes?.length && (!hasVariants || !dims.some((d) => d.kind === "size"));
  const colorChoice = !hasVariants && !!product.colors?.length;
  const color = colorChoice ? (product.colors!.length === 1 ? product.colors![0] : pickedColor) : undefined;

  const soldOut = hasVariants ? variants.every((v) => v.stock <= 0) : product.stock === 0;
  const canBuy = !soldOut && product.salesEnabled !== false;

  const prices = variants.map((v) => v.price);
  const fromPrice = hasVariants && !chosen && new Set(prices).size > 1 ? Math.min(...prices) : undefined;
  const price = chosen?.price ?? fromPrice ?? (hasVariants ? prices[0] : product.price);
  const oldPrice = hasVariants ? undefined : product.oldPrice;
  const percent = discountPercent(price, oldPrice);
  const [amount, currency] = priceParts(price);
  const available = hasVariants ? chosen?.stock : product.stock;
  const maxQuantity = Math.max(1, Math.min(available ?? 99, 99));
  const count = Math.min(quantity, maxQuantity);

  const pick = (dim: number, value: string) => {
    setPicks((prev) => {
      const next = dims.map((_, i) => prev[i]);
      next[dim] = next[dim] === value ? undefined : value;
      return next;
    });
    setChoiceError(null);
  };

  const missingChoice = (): string | null => {
    if (hasVariants && !chosen) {
      const missing = dims.find((_, i) => !picks[i]);
      return missing ? `Choisissez : ${missing.name.toLowerCase()}.` : "Cette combinaison n’est pas disponible.";
    }
    if (colorChoice && !color) return "Choisissez une couleur.";
    if (needsSize && !size) return "Choisissez votre taille.";
    return null;
  };

  const onAdd = (buyNow = false) => {
    const missing = missingChoice();
    if (missing) {
      haptics.light();
      setChoiceError(missing);
      return;
    }
    if (hasVariants && (chosen?.stock ?? 0) <= 0) {
      haptics.light();
      setChoiceError("Cette option est épuisée.");
      return;
    }
    setChoiceError(null);
    for (let i = 0; i < count; i += 1) addToCart(product.id, size, chosen?.label, color);
    // Arrivée par une annonce sponsorisée : l'ajout au panier lui est attribué.
    if (ad) trackAd({ id: ad }, "add_to_cart");
    haptics.success();
    if (buyNow) {
      router.push("/cart");
      return;
    }
    if (!reduce) pop.value = withSequence(withSpring(1.06, springs.pop), withSpring(1, springs.select));
    setAdded(true);
    if (addedTimer.current) clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => setAdded(false), 1600);
  };

  const onShare = () => Share.share({ message: `${product.name} sur BoutiQ — ${Linking.createURL(`/product/${product.id}`)}` }).catch(() => {});

  // Messagerie : la conversation s'ouvre avec l'article rappelé et un premier message modifiable.
  const onMessage = async () => {
    if (!store?.remoteId || opening) return;
    if (!signedIn) {
      router.push({ pathname: "/auth", params: { next: `/product/${product.id}` } });
      return;
    }
    haptics.light();
    setOpening(true);
    try {
      const conversation = await openConversation(store.remoteId);
      router.push({ pathname: "/chat/[id]", params: { id: conversation, title: store.name, sub: "Boutique", productId: product.id } });
    } catch (e) {
      Alert.alert("Message impossible", (e as Error).message);
    } finally {
      setOpening(false);
    }
  };
  const canMessage = !isOwn && !!store?.remoteId;

  // Caractéristiques réelles uniquement (rien d'inventé).
  const details: [string, string][] = [
    ...(category ? ([["Catégorie", category.name]] as [string, string][]) : []),
    ...(product.collection ? ([["Collection", product.collection]] as [string, string][]) : []),
    ...(product.colors?.length ? ([["Couleurs", product.colors.join(", ")]] as [string, string][]) : []),
    ...(product.sizes?.length ? ([["Tailles", product.sizes.join(", ")]] as [string, string][]) : []),
    ...(hasVariants ? ([["Options", variants.map((v) => v.label).join(", ")]] as [string, string][]) : []),
    ...(store ? ([["Expédié depuis", [store.city, store.country].filter(Boolean).join(", ")]] as [string, string][]) : []),
  ];
  const longDescription = product.description.length > 180;
  const kicker = [category?.name, product.collection].filter(Boolean).join(" · ");

  return (
    <View style={styles.screen}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 150 + insets.bottom }}>
        <ProductGallery
          images={photos}
          width={width}
          height={galleryHeight}
          firstAspect={product.imageUri ? undefined : product.aspect}
          bottomInset={OVERLAP}
          placeholder={product.imageUri ? undefined : photoUrl(product.photoId, 180, product.aspect)}
        />

        <View style={styles.sheet}>
          <View style={[styles.column, { width: contentWidth }]}>
            {/* 1. Nom, note, prix, disponibilité */}
            <Animated.View entering={enter0} style={{ gap: 10 }}>
              {kicker ? <Text style={styles.kicker}>{kicker.toUpperCase()}</Text> : null}
              <Text style={styles.name} accessibilityRole="header">
                {product.name}
              </Text>
              {product.reviewsCount > 0 ? (
                <View style={styles.rating}>
                  <Stars rating={product.rating} />
                  <Text style={styles.ratingText}>
                    {product.rating.toFixed(1).replace(".", ",")} <Text style={styles.ratingCount}>({product.reviewsCount} avis)</Text>
                  </Text>
                </View>
              ) : null}
              <View style={styles.priceRow}>
                {fromPrice ? <Text style={styles.fromLabel}>À partir de</Text> : null}
                <Animated.View key={price} entering={fade} style={styles.priceMain}>
                  <Text style={text.priceHero}>{amount}</Text>
                  <Text style={[text.priceHeroCurrency, { marginBottom: 5 }]}>{currency}</Text>
                </Animated.View>
                {percent && oldPrice ? (
                  <View style={styles.oldBlock}>
                    <Text style={styles.oldPrice} accessibilityLabel={`Ancien prix ${formatFCFA(oldPrice)}`}>
                      {formatFCFA(oldPrice)}
                    </Text>
                    <PromoBadge percent={percent} size="sm" />
                  </View>
                ) : null}
              </View>
              {percent && oldPrice ? <Text style={styles.saving}>Vous économisez {formatFCFA(oldPrice - price)}</Text> : null}
              {product.salesEnabled !== false && (!hasVariants || chosen || soldOut) ? <StockPill stock={soldOut ? 0 : available} low={LOW_STOCK} /> : null}
            </Animated.View>

            {/* Offres et codes promo de la boutique */}
            {storeOffer || promos?.length ? (
              <Animated.View entering={enter1} style={{ gap: 10 }}>
                {storeOffer ? (
                  <View style={styles.offer}>
                    <Tag size={17} strokeWidth={1.9} color={colors.cognac} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.offerTitle}>Offre de la boutique</Text>
                      <Text style={styles.offerText}>{storeOffer}</Text>
                    </View>
                  </View>
                ) : null}
                {promos?.map((promo) => {
                  const on = activeCode === promo.code;
                  return (
                    <View key={promo.id} style={[styles.offer, on && styles.couponOn]}>
                      <TicketPercent size={19} strokeWidth={1.8} color={on ? colors.successText : colors.cognac} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.offerTitle, on && { color: colors.successText }]}>Code promo {promo.code}</Text>
                        <Text style={[styles.offerText, on && { color: colors.successText }]}>{on ? "Activé : la réduction s’applique à la commande." : promoSummary(promo)}</Text>
                      </View>
                      {!isOwn ? (
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setPromoCode(product.storeId, on ? null : promo.code);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={on ? `Retirer le code ${promo.code}` : `Activer le code ${promo.code}`}
                          style={({ pressed }) => [styles.couponButton, on && styles.couponButtonOn, pressed && { opacity: 0.7 }]}
                        >
                          {on ? <Check size={15} strokeWidth={2.4} color={colors.successText} /> : null}
                          <Text style={[styles.couponButtonText, on && { color: colors.successText }]}>{on ? "Activé" : "Activer"}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </Animated.View>
            ) : null}

            {/* 2. Variantes et quantité (seulement ce que le vendeur propose) */}
            {hasVariants || product.colors?.length || needsSize || canBuy ? (
              <Animated.View entering={enter1} style={styles.choices}>
                {hasVariants ? <VariantPicker variants={variants} dims={dims} picked={dims.map((_, i) => picks[i])} onPick={pick} /> : null}

                {!hasVariants && product.colors?.length ? (
                  <View style={{ gap: 10 }}>
                    <BlockTitle title={colorChoice ? "Couleur" : "Couleurs disponibles"} value={colorChoice ? color : undefined} />
                    <View style={[styles.wrap, { gap: 6 }]}>
                      {product.colors.map((c) => (
                        <ColorSwatch
                          key={c}
                          name={c}
                          hex={COLOR_PRESETS.find((preset) => preset.name === c)?.hex}
                          selected={colorChoice && c === color}
                          onPress={
                            colorChoice
                              ? () => {
                                  setPickedColor(c);
                                  setChoiceError(null);
                                }
                              : undefined
                          }
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {needsSize ? (
                  <View style={{ gap: 12 }}>
                    <BlockTitle title="Taille" value={size} />
                    <View style={styles.wrap}>
                      {product.sizes!.map((s) => (
                        <ChoiceChip
                          key={s}
                          label={s}
                          selected={s === size}
                          onPress={() => {
                            setSize(s === size ? undefined : s);
                            setChoiceError(null);
                          }}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {canBuy ? (
                  <View style={styles.quantityRow}>
                    <BlockTitle title="Quantité" />
                    <QuantityStepper value={count} max={maxQuantity} onChange={setQuantity} />
                  </View>
                ) : null}
              </Animated.View>
            ) : null}

            {/* 3. Livraison : zones, frais et délais fixés par le vendeur */}
            <Animated.View entering={enter2}>
              <DeliveryInfo zones={product.deliveryZones} note={product.deliveryNote} fallback="Frais et délai à convenir avec le vendeur avant l’envoi." city={buyerCity || undefined} />
            </Animated.View>

            {/* 4. Paiement et protection, puis description et caractéristiques */}
            <View style={{ gap: 10 }}>
              <Collapsible title="Paiement et protection" icon={ShieldCheck} summary={paymentSummaryText(store?.paymentMethods)}>
                <ProtectionDetails methods={store?.paymentMethods} />
              </Collapsible>
              {product.description ? (
                <Collapsible title="À propos du produit" icon={CircleHelp} summary={product.description} defaultOpen={!longDescription}>
                  <Text style={text.body}>{product.description}</Text>
                </Collapsible>
              ) : null}
              {details.length ? (
                <Collapsible
                  title="Caractéristiques"
                  icon={ListChecks}
                  summary={details
                    .map(([, v]) => v)
                    .slice(0, 2)
                    .join(" · ")}
                >
                  <View>
                    {details.map(([label, value], i) => (
                      <View key={label} style={[styles.tableRow, i > 0 && styles.tableDivider]}>
                        <Text style={styles.tableLabel}>{label}</Text>
                        <Text style={styles.tableValue}>{value}</Text>
                      </View>
                    ))}
                  </View>
                </Collapsible>
              ) : null}
            </View>

            {/* 5. La boutique : une vraie mini-vitrine */}
            {store ? <StoreShowcase store={store} excludeId={product.id} own={isOwn} onMessage={canMessage ? onMessage : undefined} /> : null}

            {/* 6. Avis clients : seulement de vrais avis */}
            <View style={{ gap: 12 }}>
              <Text style={styles.sectionLabel}>Avis clients</Text>
              <ReviewsSummary rating={product.rating} count={product.reviewsCount} />
            </View>
          </View>

          {/* 7. Recommandations : grilles asymétriques de l'accueil, sans doublons */}
          {recos.similar.length >= 2 ? (
            <View style={styles.more}>
              <ProductGridSection title="Vous aimerez aussi" products={recos.similar} offset={4} kicker="Sélection pour vous" />
            </View>
          ) : null}
          {recos.sameStore.length >= 2 ? (
            <View style={styles.more}>
              <ProductGridSection title="Dans la même boutique" products={recos.sameStore} offset={1} kicker={store ? `Découvrez aussi chez ${store.name}` : undefined} />
            </View>
          ) : null}
          {recent.length >= 2 ? (
            <View style={styles.moreRail}>
              <ProductRail title="Récemment consultés" subtitle="Reprenez là où vous en étiez" products={recent} />
            </View>
          ) : null}

          {!ownProduct ? (
            <Pressable onPress={safety.openMenu} style={({ pressed }) => [styles.reportLink, pressed && { opacity: 0.6 }]} accessibilityRole="button">
              <Flag size={15} color={colors.textSecondary} strokeWidth={1.9} />
              <Text style={styles.reportText}>Signaler ce produit ou bloquer la boutique</Text>
            </Pressable>
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* En-tête en verre (apparaît après la galerie) */}
      <Animated.View pointerEvents="none" style={[styles.header, { height: insets.top + 58 }, headerStyle]}>
        <GlassSurface borderRadius={0} />
        <Text style={[styles.headerTitle, { marginTop: insets.top + 18 }]} numberOfLines={1}>
          {product.name}
        </Text>
      </Animated.View>

      {/* Boutons flottants discrets : retour à gauche ; partage et favori réunis, panier à droite */}
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <GlassIconButton onPress={back} accessibilityLabel="Retour" size={40}>
          <ChevronLeft size={22} strokeWidth={2} color={colors.text} />
        </GlassIconButton>
        <View style={styles.topActions}>
          <View style={styles.capsule}>
            <GlassBackdrop radius={20} />
            <Pressable onPress={onShare} accessibilityRole="button" accessibilityLabel="Partager" hitSlop={4} style={styles.capsuleButton}>
              <Share2 size={17} strokeWidth={1.9} color={colors.text} />
            </Pressable>
            <View style={styles.capsuleDivider} />
            <View style={styles.capsuleButton}>
              <FavoriteButton productId={product.id} size={36} bare />
            </View>
          </View>
          <CartIconButton variant="frosted" size={40} />
        </View>
      </View>

      {/* Barre d'achat flottante : message, ajouter au panier, acheter */}
      <View style={[styles.buyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <GlassSurface borderRadius={0} />
        {choiceError ? (
          <View style={[styles.choiceError, { width: contentWidth }]} accessibilityLiveRegion="polite">
            <Text style={styles.choiceErrorText}>{choiceError}</Text>
          </View>
        ) : null}
        <View style={[styles.buyRow, { width: contentWidth }]}>
          {canMessage ? (
            <PressableScale onPress={onMessage} accessibilityRole="button" accessibilityLabel="Écrire au vendeur" style={styles.messageButton}>
              <View>{opening ? <ActivityIndicator size="small" color={colors.text} /> : <MessageCircle size={21} strokeWidth={1.9} color={colors.text} />}</View>
            </PressableScale>
          ) : null}
          {soldOut ? (
            <View style={styles.unavailable}>
              <Text style={styles.unavailableText}>Épuisé pour le moment</Text>
            </View>
          ) : product.salesEnabled === false ? (
            <View style={styles.unavailable}>
              <ShieldCheck size={17} strokeWidth={1.8} color={colors.cognac} />
              <Text style={styles.unavailableText} numberOfLines={2}>
                Boutique en vérification : achats bientôt possibles
              </Text>
            </View>
          ) : (
            <>
              <Animated.View style={[{ flex: 1 }, popStyle]}>
                <PressableScale onPress={() => onAdd(false)} accessibilityRole="button" accessibilityLabel={added ? "Ajouté au panier" : "Ajouter au panier"} style={[styles.addButton, added && styles.addButtonDone]}>
                  <View style={styles.addContent}>
                    {added ? <Check size={18} color={colors.white} strokeWidth={2.4} /> : <ShoppingBag size={18} color={colors.text} strokeWidth={1.9} />}
                    <Text style={[styles.addText, added && { color: colors.white }]} numberOfLines={1}>
                      {added ? "Ajouté" : "Ajouter"}
                    </Text>
                  </View>
                </PressableScale>
              </Animated.View>
              <PressableScale onPress={() => onAdd(true)} accessibilityRole="button" accessibilityLabel={`Acheter maintenant, ${formatFCFA(price * count)}`} style={styles.buyNow}>
                <LinearGradient colors={gradients.activeTab} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                {/* Enveloppé dans une View : sur le web, le dégradé positionné passerait devant le texte. */}
                <View style={styles.buyContent}>
                  <Text style={styles.buyNowText}>Acheter</Text>
                  <Animated.Text key={price * count} entering={fade} style={styles.buyNowPrice} numberOfLines={1}>
                    {formatFCFA(price * count)}
                  </Animated.Text>
                </View>
              </PressableScale>
            </>
          )}
        </View>
      </View>
      {!ownProduct && safety.sheets}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  topBar: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.screen },
  topActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  capsule: { flexDirection: "row", alignItems: "center", height: 40, borderRadius: 20, paddingHorizontal: 2 },
  capsuleButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  capsuleDivider: { width: StyleSheet.hairlineWidth, height: 18, backgroundColor: "rgba(25,25,25,0.18)" },
  // Titre entre le bouton retour (gauche) et les boutons de droite.
  header: { position: "absolute", left: 0, right: 0, top: 0, paddingLeft: spacing.screen + 52, paddingRight: spacing.screen + 140, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  headerTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },

  // Feuille d'informations : chevauche la galerie, coins hauts très arrondis.
  sheet: { marginTop: -OVERLAP, borderTopLeftRadius: shape.sheet, borderTopRightRadius: shape.sheet, backgroundColor: colors.background, paddingTop: 24, paddingHorizontal: spacing.screen, alignItems: "center" },
  column: { gap: 22 },
  kicker: { ...text.kicker },
  name: { ...text.display },
  sectionLabel: { ...text.section },
  rating: { flexDirection: "row", alignItems: "center", gap: 8 },
  ratingText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.text },
  ratingCount: { fontFamily: fonts.regular, color: colors.textSecondary },
  priceRow: { flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap", gap: 10 },
  fromLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSecondary, marginBottom: 7 },
  priceMain: { flexDirection: "row", alignItems: "flex-end", gap: 5 },
  oldBlock: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  oldPrice: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary, textDecorationLine: "line-through" },
  saving: { fontFamily: fonts.semibold, fontSize: 13, color: colors.successText },

  offer: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radii.md, borderWidth: 1, borderStyle: "dashed", borderColor: colors.caramel, backgroundColor: colors.tintSoft },
  couponOn: { borderColor: colors.successBorder, backgroundColor: colors.successBg },
  couponButton: { height: 34, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: colors.buttonPrimary },
  couponButtonOn: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.successBorder },
  couponButtonText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.white },
  offerTitle: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.cognac },
  offerText: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.chocolate, marginTop: 1 },

  choices: { gap: 20, padding: 16, borderRadius: radii.xl, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  blockTitle: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  blockValue: { fontFamily: fonts.regular, color: colors.textSecondary },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quantityRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },

  tableRow: { flexDirection: "row", gap: 12, paddingVertical: 10 },
  tableDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tableLabel: { width: 120, fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  tableValue: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },

  more: { alignSelf: "stretch", marginHorizontal: -spacing.screen, marginTop: spacing.xxxl },
  moreRail: { alignSelf: "stretch", marginHorizontal: -spacing.screen },
  reportLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: spacing.xl, marginTop: spacing.lg },
  reportText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },

  buyBar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: spacing.screen, alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  buyRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  messageButton: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  addButton: { height: 52, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.text },
  addButtonDone: { backgroundColor: colors.success, borderColor: colors.success },
  addContent: { flexDirection: "row", alignItems: "center", gap: 7 },
  addText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  buyNow: { flex: 1.35, height: 52, borderRadius: radii.pill, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  buyContent: { alignItems: "center" },
  buyNowText: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.white },
  buyNowPrice: { fontFamily: fonts.medium, fontSize: 11.5, color: "rgba(255,255,255,0.85)", marginTop: -1 },
  unavailable: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 52, borderRadius: radii.pill, backgroundColor: colors.backgroundAlt, paddingHorizontal: 14 },
  unavailableText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.cognac, textAlign: "center" },
  choiceError: { marginBottom: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.md, backgroundColor: colors.dangerBg },
  choiceErrorText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.promo, textAlign: "center" },
});
