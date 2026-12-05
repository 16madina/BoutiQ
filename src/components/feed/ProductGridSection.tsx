import { useMemo } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { ProductCard } from '@/components/ProductCard';
import { useMasonryMetrics } from '@/components/ProductMasonryGrid';
import { spacing } from '@/theme';
import type { Product } from '@/types';

import { FeedHeader } from './FeedHeader';

/**
 * Rythme de la grille (hauteur de la photo / largeur), répété au fil des produits :
 * cartes hautes, carrées ou légèrement rectangulaires. « immersive » = grande photo
 * pleine carte avec les informations posées dessus (une carte sur cinq environ).
 */
const RHYTHM: { aspect: number; immersive?: boolean }[] = [
  { aspect: 1.38 },
  { aspect: 1.02 },
  { aspect: 1.62, immersive: true },
  { aspect: 1.2 },
  { aspect: 0.94 },
  { aspect: 1.3 },
  { aspect: 1.12 },
  { aspect: 1.55, immersive: true },
  { aspect: 1.0 },
  { aspect: 1.26 },
];

/** Hauteur des informations sous la photo d'une carte classique (en largeurs de carte). */
const INFO = 0.46;

const TITLES: Record<string, string> = {
  'Tendances du moment': 'Sélection BoutiQ',
  'À découvrir': 'Nouveautés',
  'Sélection du jour': 'Coups de cœur',
};

/**
 * Format A — grille asymétrique façon magazine : deux colonnes décalées, photos de hauteurs
 * variées, une carte immersive de temps en temps. Chaque produit rejoint la colonne la moins
 * haute (pas de trou), et les cartes apparaissent l'une après l'autre.
 */
export function ProductGridSection({ title, products, offset = 0, kicker }: { title?: string; products: Product[]; offset?: number; kicker?: string }) {
  const { columns, gap, cardWidth } = useMasonryMetrics();
  const reduce = useReducedMotion();
  const cols = useMemo(() => {
    const lists: { product: Product; aspect: number; immersive: boolean; order: number }[][] = Array.from({ length: columns }, () => []);
    const heights = new Array(columns).fill(0);
    // La deuxième colonne démarre un peu plus bas (décalage naturel) : on en tient compte.
    if (columns > 1) heights[1] = 18 / cardWidth;
    products.forEach((product, i) => {
      const r = RHYTHM[(i + offset) % RHYTHM.length];
      const col = heights.indexOf(Math.min(...heights));
      lists[col].push({ product, aspect: r.aspect, immersive: !!r.immersive, order: i });
      heights[col] += r.aspect + (r.immersive ? 0 : INFO);
    });
    return lists;
  }, [products, columns, offset, cardWidth]);

  return (
    <View>
      {title ? <FeedHeader kicker={kicker ?? TITLES[title]} title={title} serif /> : null}
      <View style={{ flexDirection: 'row', gap, paddingHorizontal: spacing.screen }}>
        {cols.map((list, c) => (
          <View key={c} style={{ width: cardWidth, gap: gap + 2, paddingTop: c === 1 && columns > 1 ? 18 : 0 }}>
            {list.map(({ product, aspect, immersive, order }) => (
              <Animated.View key={product.id} entering={reduce ? undefined : FadeInDown.delay(Math.min(order, 8) * 60).duration(380)}>
                <ProductCard product={product} width={cardWidth} aspect={aspect} variant={immersive ? 'immersive' : 'standard'} />
              </Animated.View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
