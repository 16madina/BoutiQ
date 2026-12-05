import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ChoiceChip, ColorSwatch, durations, useReducedMotion } from '@/design';
import { colors, fonts } from '@/theme';
import { formatFCFA } from '@/utils/format';
import { COLOR_PRESETS } from '@/utils/productForm';
import { isAvailable, variantParts, type ProductVariant, type VariantDimension } from '@/utils/variants';

const hexOf = (name: string) => COLOR_PRESETS.find((c) => c.name.toLowerCase() === name.toLowerCase())?.hex;

/**
 * Choix d'une variante, une dimension à la fois (Couleur, Taille, Longueur, Contenance…).
 * Couleurs en pastilles, le reste en boutons ; une valeur impossible avec les autres choix
 * (ou épuisée) est grisée. Avec une seule dimension, chaque bouton montre son prix s'il diffère.
 */
export function VariantPicker({
  variants,
  dims,
  picked,
  onPick,
}: {
  variants: ProductVariant[];
  dims: VariantDimension[];
  picked: (string | undefined)[];
  onPick: (dim: number, value: string) => void;
}) {
  const reduce = useReducedMotion();
  const single = dims.length === 1;
  const prices = new Set(variants.map((v) => v.price));

  return (
    <View style={{ gap: 18 }}>
      {dims.map((dim, d) => (
        <View key={dim.name + d} style={{ gap: 10 }}>
          <Text style={styles.title}>
            {dim.name}
            {picked[d] ? (
              <Animated.Text key={picked[d]} entering={reduce ? undefined : FadeIn.duration(durations.fast)} style={styles.value}>
                {`  ${picked[d]}`}
              </Animated.Text>
            ) : null}
          </Text>
          <View style={[styles.wrap, dim.kind === 'color' && { gap: 6 }]}>
            {dim.values.map((value) => {
              const available = isAvailable(variants, dims, picked, d, value);
              const selected = picked[d] === value;
              if (dim.kind === 'color' && hexOf(value)) {
                return (
                  <View key={value} style={!available && styles.off}>
                    <ColorSwatch name={available ? value : `${value}, indisponible`} hex={hexOf(value)} selected={selected} onPress={available ? () => onPick(d, value) : undefined} />
                  </View>
                );
              }
              const variant = single ? variants.find((v) => variantParts(v, dims)[0] === value) : undefined;
              const detail = single && variant ? (variant.stock <= 0 ? 'Épuisé' : prices.size > 1 ? formatFCFA(variant.price) : undefined) : !available ? 'Indisponible' : undefined;
              return <ChoiceChip key={value} label={value} detail={detail} selected={selected} disabled={!available} onPress={() => onPick(d, value)} />;
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  value: { fontFamily: fonts.regular, color: colors.textSecondary },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  off: { opacity: 0.35 },
});
