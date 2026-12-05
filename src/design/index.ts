/**
 * Design System BoutiQ — point d'entrée unique pour moderniser les écrans un par un.
 * Mode d'emploi : docs/design-system.md.
 *
 *   import { text, accents, GlassIconButton, Collapsible, PrimaryButton } from '@/design';
 */

// Jetons : couleurs, accents, typographie, espacements, rayons, ombres, dégradés, animations.
export * from './tokens';
export * from './motion';

// Nouveaux composants du Design System.
export { GlassBackdrop, GlassIconButton } from './components/GlassIconButton';
export { ChoiceChip, ColorSwatch, QuantityStepper } from './components/Choices';
export { Collapsible } from './components/Collapsible';
export { PromoBadge, StockPill } from './components/Badges';

// Composants existants qui font partie du système (référence : l'accueil).
export { GlassSurface, glassBorder } from '@/components/GlassSurface';
export { PrimaryButton } from '@/components/PrimaryButton';
export { PressableScale } from '@/components/PressableScale';
export { DiscountBadge } from '@/components/DiscountBadge';
export { ProductCard } from '@/components/ProductCard';
export { FavoriteButton } from '@/components/FavoriteButton';
export { AddToCartButton } from '@/components/AddToCartButton';
export { MasonrySkeleton, ProductSkeleton, SkeletonBlock } from '@/components/ProductSkeleton';
export { EmptyState } from '@/components/EmptyState';
export { SheetAction, StoreSheet as BottomSheet } from '@/components/storefront/StoreSheet';
export { FeedHeader as SectionTitle } from '@/components/feed/FeedHeader';
export { ProductGridSection as MasonrySection } from '@/components/feed/ProductGridSection';
