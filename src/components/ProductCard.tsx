import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Star, Store as StoreIcon } from 'lucide-react-native';
import { memo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { getStore } from '@/api/catalog';
import { AddToCartButton } from '@/components/AddToCartButton';
import { FavoriteButton } from '@/components/FavoriteButton';
import { PressableScale } from '@/components/PressableScale';
import { ProductPrice } from '@/components/ProductPrice';
import { StoreLink } from '@/components/StoreLink';
import { colors, fonts, radii, shadows, spacing, typography } from '@/theme';
import type { Product } from '@/types';
import { discountPercent, formatFCFA } from '@/utils/format';
import { productImageUri } from '@/utils/images';

interface Props {
  product: Product;
  /** Largeur exacte de la carte (calculée par la grille) */
  width: number;
  /** Hauteur de la photo / largeur, imposée par la grille de l'accueil (rythme varié). */
  aspect?: number;
  /**
   * « immersive » : grande photo pleine carte, informations posées sur un dégradé
   * (cartes « magazine » de la grille de l'accueil).
   */
  variant?: 'standard' | 'immersive';
}

/**
 * Carte éditoriale : grande photo aux proportions naturelles,
 * informations sous l'image (nom, prix, réduction, boutique).
 */
function ProductCardBase({ product, width, aspect, variant = 'standard' }: Props) {
  const imageHeight = Math.round(width * (aspect ?? product.aspect));
  const open = () => router.push({ pathname: '/product/[id]', params: { id: product.id } });
  const onChoose =
    product.sizes?.length || product.variants?.length || (product.colors?.length ?? 0) > 1 ? open : undefined;
  const canBuy = product.salesEnabled !== false && product.stock !== 0;

  if (variant === 'immersive') {
    const percent = discountPercent(product.price, product.oldPrice);
    const store = getStore(product.storeId);
    return (
      <View style={[styles.shadow, { width }]}>
        <PressableScale
          activeScale={0.975}
          onPress={open}
          accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
          accessibilityLabel={`${product.name}, ${formatFCFA(product.price)}${store ? `, ${store.name}` : ''}`}
          style={[styles.card, { height: imageHeight }]}
        >
          <Image
            source={{ uri: productImageUri(product, width) }}
            style={styles.image}
            contentFit="cover"
            transition={250}
            cachePolicy="memory-disk"
            recyclingKey={product.id}
            accessibilityIgnoresInvertColors
          />
          <LinearGradient colors={['rgba(16,10,6,0)', 'rgba(16,10,6,0.35)', 'rgba(16,10,6,0.86)']} locations={[0.45, 0.65, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.favorite}>
            <FavoriteButton productId={product.id} />
          </View>
          {percent ? (
            <View style={styles.immersiveBadge}>
              <Text style={styles.immersiveBadgeText}>-{percent} %</Text>
            </View>
          ) : null}
          <View style={styles.immersiveInfo}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.immersiveName} numberOfLines={2}>
                {product.name}
              </Text>
              <View style={styles.immersivePriceRow}>
                <Text style={styles.immersivePrice}>
                  {formatFCFA(product.price)}
                </Text>
                {percent && product.oldPrice ? (
                  <Text style={styles.immersiveOld} numberOfLines={1}>
                    {formatFCFA(product.oldPrice)}
                  </Text>
                ) : null}
              </View>
              {store ? (
                <View style={styles.immersiveStore}>
                  <StoreIcon size={12} strokeWidth={1.8} color="rgba(255,248,238,0.8)" />
                  <Text style={styles.immersiveStoreText} numberOfLines={1}>
                    {store.name}
                  </Text>
                </View>
              ) : null}
            </View>
            {canBuy ? <AddToCartButton productId={product.id} onChoose={onChoose} /> : null}
          </View>
        </PressableScale>
      </View>
    );
  }

  return (
    <View style={[styles.shadow, { width }]}>
      <PressableScale
        activeScale={0.975}
        onPress={open}
        // Web : pas de rôle « button » sur la carte, elle contient déjà des boutons (HTML invalide sinon).
        accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
        accessibilityLabel={product.name}
        style={styles.card}
      >
        <View style={{ width, height: imageHeight }}>
          <Image
            source={{ uri: productImageUri(product, width) }}
            style={styles.image}
            contentFit="cover"
            transition={250}
            cachePolicy="memory-disk"
            recyclingKey={product.id}
            accessibilityIgnoresInvertColors
          />
          <View style={styles.favorite}>
            <FavoriteButton productId={product.id} />
          </View>
          {canBuy && (
            <View style={styles.cart}>
              <AddToCartButton productId={product.id} onChoose={onChoose} />
            </View>
          )}
        </View>

        <View style={styles.info}>
          <Text style={typography.productName} numberOfLines={1}>
            {product.name}
          </Text>
          <ProductPrice price={product.price} oldPrice={product.oldPrice} />
          {product.reviewsCount > 0 ? (
            <View style={styles.rating}>
              <Star size={12} color={colors.gold} fill={colors.gold} strokeWidth={1.6} />
              <Text style={styles.ratingText}>
                {product.rating.toFixed(1).replace('.', ',')} <Text style={styles.ratingCount}>({product.reviewsCount})</Text>
              </Text>
            </View>
          ) : null}
          <View style={styles.store}>
            <StoreLink storeId={product.storeId} />
          </View>
        </View>
      </PressableScale>
    </View>
  );
}

export const ProductCard = memo(ProductCardBase);

const styles = StyleSheet.create({
  shadow: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  image: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.placeholder,
    borderRadius: radii.lg,
  },
  favorite: { position: 'absolute', top: 10, right: 10 },
  cart: { position: 'absolute', bottom: 10, right: 10 },
  info: {
    paddingHorizontal: spacing.md - 1,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 5,
  },
  store: { marginTop: 2 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.text },
  ratingCount: { fontFamily: fonts.regular, color: colors.textSecondary },
  immersiveBadge: { position: 'absolute', top: 12, left: 12, paddingHorizontal: 8, height: 24, borderRadius: 12, justifyContent: 'center', backgroundColor: colors.promo },
  immersiveBadgeText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },
  immersiveInfo: { position: 'absolute', left: 12, right: 10, bottom: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  immersiveName: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 18, color: '#FFF8EE' },
  immersivePriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  immersivePrice: { flexShrink: 0, fontFamily: fonts.extrabold, fontSize: 16.5, color: colors.white, letterSpacing: -0.3 },
  immersiveOld: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,248,238,0.7)', textDecorationLine: 'line-through' },
  immersiveStore: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  immersiveStoreText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 12, color: 'rgba(255,248,238,0.85)' },
});
