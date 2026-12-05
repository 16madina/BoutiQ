import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radii } from '@/theme';

import { stockTone } from '../tokens';

/** Pastille promotionnelle « -21 % » (rouge BoutiQ). Seulement pour une vraie remise. */
export function PromoBadge({ percent, size = 'md' }: { percent: number; size?: 'sm' | 'md' }) {
  return (
    <View style={[styles.promo, size === 'sm' && styles.promoSm]}>
      <Text style={[styles.promoText, size === 'sm' && { fontSize: 11 }]}>-{percent}{'\u00a0'}%</Text>
    </View>
  );
}

/** Disponibilité réelle : en stock, plus que N, épuisé. */
export function StockPill({ stock, low = 5 }: { stock?: number; low?: number }) {
  const out = stock === 0;
  const few = !out && stock != null && stock <= low;
  const tone = out ? stockTone.out : few ? stockTone.low : stockTone.ok;
  const label = out ? 'Épuisé pour le moment' : few ? `Plus que ${stock} en stock` : 'En stock';
  return (
    <View style={[styles.stock, { backgroundColor: tone.bg }]}>
      <View style={[styles.dot, { backgroundColor: tone.fg }]} />
      <Text style={[styles.stockText, { color: tone.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  promo: { alignSelf: 'flex-start', paddingHorizontal: 9, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: colors.promo },
  promoSm: { paddingHorizontal: 7, height: 22, borderRadius: 11 },
  promoText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.white },
  stock: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, height: 28, borderRadius: radii.pill },
  dot: { width: 7, height: 7, borderRadius: 4 },
  stockText: { fontFamily: fonts.semibold, fontSize: 12.5 },
});
